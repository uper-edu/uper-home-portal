import {customerAwaitingEmailQualification} from '../../src/utils/crmEmailVerification.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {parseContactPhone} from '../../src/utils/contactPhone.ts';
import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash,randomUUID} from 'node:crypto';
import {BlockList,isIP} from 'node:net';
import type {Request,Response,Express} from 'express';
import {enrollmentMetaCourse,metaCourseContext,metaCourseData,type MetaCourseContext} from '../../src/utils/metaCourseContext.ts';
import {normalizeEnrollmentChatSelection} from '../../src/utils/enrollmentChatJourney.ts';
import {metaRetentionMs,metaPolicyVersion,metaSource,metaSourceFromHeader,hasMetaSource,parseMetaBrowserView,type MetaSource,type MetaEventName,type MetaBrowserEvent,type MetaBrowserView,type MetaEnvironment} from '../../src/utils/metaConversions.ts';

import {openCredential,readCredentialKeyring,sealCredential} from './integrationCredentialCrypto.ts';
import {readMetaSettings,metaEnvironment,type MetaDb} from './metaConversionSettings.ts';

export const metaTimestamp=(value:unknown)=>value instanceof Date?value.getTime():typeof value==='string'?(crmInstant(value)?.getTime()??NaN):NaN;
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const scope=(environment:string)=>({environment,type:'meta-capi-data',resource:'default'});
export function sealMetaData(environment:string,id:string,value:Record<string,string>){return sealCredential(readCredentialKeyring(undefined,environment),scope(environment),id,'v1',value);}
export function openMetaData(environment:string,id:string,sealed:string){return openCredential(readCredentialKeyring(undefined,environment),scope(environment),id,'v1',sealed);}
export const metaEventId=(environment:string,event:MetaEventName,key:string)=>digest(JSON.stringify(['uper-meta-v1',environment,event,key]));
const context=new AsyncLocalStorage<{source:MetaSource;firstSource:MetaSource;userAgent:string;clientIp?:string;fbp?:string;fbc?:string;publicRequest:boolean}>();
// req.ip is resolved by configureAccessTransport; never trust raw forwarding headers here.
const privateNetworks=new BlockList();
for(const [ip,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.168.0.0',16],['224.0.0.0',3]] as const)privateNetworks.addSubnet(ip,bits,'ipv4');
for(const [ip,bits] of [['::',128],['::1',128],['fc00::',7],['fe80::',10],['ff00::',8]] as const)privateNetworks.addSubnet(ip,bits,'ipv6');
export function metaClientIp(value:unknown):string|undefined{
  if(typeof value!=='string')return;
  const ip=value.startsWith('::ffff:')&&isIP(value.slice(7))===4?value.slice(7):value;
  const kind=isIP(ip);if(!kind||privateNetworks.check(ip,kind===4?'ipv4':'ipv6'))return;
  return ip;
}
/** Stable pseudonym of the submitted contact, never the learner, employee or order ID. */
export function metaContactId(env:string,contact:Record<string,string>):string|undefined{
  const kind=contact.em?'email':contact.ph?'phone':undefined,value=contact.em||contact.ph;
  return kind&&/^[a-f0-9]{64}$/.test(value)?digest(JSON.stringify(['uper-meta-contact-v1',env,kind,value])):undefined;
}
const requestCookie=(q:Request,name:string)=>q.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='))?.slice(name.length+1);
export function usableMetaIdentifier(value:unknown,kind:'fbp'|'fbc',now=Date.now()):value is string{
  if(typeof value!=='string'||!(kind==='fbp'?/^fb\.\d\.\d{13}\.\d{1,30}$/:/^fb\.\d\.\d{13}\.[A-Za-z0-9_-]{1,500}$/).test(value))return false;
  const created=Number(value.split('.')[2]);return created<=now+60_000&&now-created<=90*86400000;
}
export function metaRequestContext(q:Request,_r:Response,next:()=>void){
  const publicRequest=!/^\/api\/(crm|admin|access|system|finance|academics)(?:\/|$)/.test(q.path);
  context.run({source:metaSourceFromHeader(q.get('X-Marketing-Source')),firstSource:metaSourceFromHeader(q.get('X-Marketing-First-Source')),userAgent:String(q.get('user-agent')||'').slice(0,512),clientIp:metaClientIp(q.ip),fbp:requestCookie(q,'_fbp'),fbc:requestCookie(q,'_fbc'),publicRequest},next);
}
function configuredEnvironment():MetaEnvironment|undefined{
  return ['dev','test','prod'].includes(process.env.PORTAL_ENV||'')?metaEnvironment():undefined;
}
async function installed(db:MetaDb){
  const env=configuredEnvironment();if(!env)return;
  const settings=await readMetaSettings(db,env);
  // Missing configuration never creates state at runtime.
  return settings.revision>0?{env,settings}:undefined;
}
export function metaContact(input:{email?:unknown;phone?:unknown;age?:unknown;verifiedEmailOnly?:boolean}){
  if(typeof input.age==='number'&&input.age<18)return {};
  const result:Record<string,string>={};
  if(typeof input.email==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim()))result.em=digest(input.email.trim().toLowerCase());
  // The public registration contract validates international contact formats before this hook.
  if(!input.verifiedEmailOnly&&typeof input.phone==='string'){
    const phone=parseContactPhone(input.phone)?.number.slice(1);if(phone)result.ph=digest(phone);
  }
  return result;
}
export async function verifyMetaSource(db:MetaDb,env:MetaEnvironment,source:MetaSource):Promise<MetaSource>{
  if(source.conflicts.length||!source.parameters.meta_ad_id)return source;
  const selected=(await db.query('SELECT state FROM integration_credentials WHERE environment=:p1 AND kind=\'meta-ads\' AND resource=\'default\'',[env])).rows[0]?.state?.active?.metaAds?.accountId;
  if(!selected)return source;
  const reports=(await db.query("SELECT value FROM portal_settings WHERE id LIKE :p1 ORDER BY id DESC LIMIT 180",['meta_ads_daily_v1:'+env+':%'])).rows;
  for(const report of reports){
    if(report.value?.accountId!==selected)continue;
    const ad=report.value?.ads?.find((row:any)=>row.adId===source.parameters.meta_ad_id);
    if(!ad)continue;
    const conflicts=[...source.conflicts];
    if(source.parameters.meta_campaign_id&&source.parameters.meta_campaign_id!==ad.campaignId)conflicts.push('meta_campaign_id');
    if(source.parameters.meta_adset_id&&source.parameters.meta_adset_id!==ad.adsetId)conflicts.push('meta_adset_id');
    return {...source,conflicts,status:conflicts.length?'conflict':'verified',verifiedAccountId:selected,verifiedAt:new Date().toISOString()};
  }
  return source;
}
function requestMatching(contact:Record<string,string>){
 const req=context.getStore();if(!req?.publicRequest||!Object.keys(contact).length)return contact;
 return {...contact,capturedAt:new Date().toISOString(),userAgent:req.userAgent,...(req.clientIp?{clientIp:req.clientIp}:{}),...(usableMetaIdentifier(req.fbp,'fbp')?{fbp:req.fbp}:{}),...(usableMetaIdentifier(req.fbc,'fbc')?{fbc:req.fbc}: {})};
}
function anonymousRequestMatching(){
 const req=context.getStore();if(!req?.publicRequest)return {};
 return {capturedAt:new Date().toISOString(),userAgent:req.userAgent,...(req.clientIp?{clientIp:req.clientIp}:{}),
  ...(usableMetaIdentifier(req.fbp,'fbp')?{fbp:req.fbp}:{}),...(usableMetaIdentifier(req.fbc,'fbc')?{fbc:req.fbc}:{})};
}
function preserveMetaBrowser(contact:Record<string,string>,previous:Record<string,string>){
  const sameContact=!!(contact.em&&contact.em===previous.em||!contact.em&&contact.ph&&contact.ph===previous.ph);
  // A direct return or blocked cookie must not erase a still-valid click belonging to this contact.
  if(sameContact)for(const key of ['fbc','fbp'] as const)if(!usableMetaIdentifier(contact[key],key)&&usableMetaIdentifier(previous[key],key))contact[key]=previous[key];
}
async function writeTouch(db:MetaDb,kind:string,id:string,leadId:string|null,source:MetaSource,consent:any,contact:Record<string,string>,env:MetaEnvironment,snapshotFirst?:MetaSource){
  const old=(await db.query('SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind=:p2 AND business_id=:p3 FOR UPDATE',[env,kind,id])).rows[0];
  const initial=context.getStore()?.firstSource;
  const first=old?.first_source??snapshotFirst??(context.getStore()?.publicRequest&&initial&&hasMetaSource(initial)?await verifyMetaSource(db,env,initial):source),last=hasMetaSource(source)?source:old?.last_source??source;
  const consentId=null;
  const touchId=old?.id??randomUUID();
  // Match the submitting contact, never a consolidated student profile.
  let payload:string|null=null;
  if(Object.keys(contact).length){try{
    let previous:Record<string,string>={};if(old?.payload)try{previous=openMetaData(env,touchId,old.payload);}catch{/* a fresh capture can replace unreadable old data */}
    preserveMetaBrowser(contact,previous);
    const externalId=metaContactId(env,contact);
    payload=sealMetaData(env,touchId,{...contact,...(externalId?{external_id:externalId}:{})});
  }catch{/* unavailable matching encryption must not block enrollment/payment */}}
  await db.query(`INSERT INTO meta_conversion_touches(environment,id,business_kind,business_id,lead_id,first_source,last_source,consent_id,payload,created_at,updated_at)
    VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,:p8,:p9,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6))
    ON DUPLICATE KEY UPDATE last_source=:p7,consent_id=:p8,payload=:p9,updated_at=UTC_TIMESTAMP(6)`,[env,touchId,kind,id,leadId,first,last,consentId,payload]);
  return {id:touchId,consent_id:consentId,payload,first_source:first,last_source:last};
}
function capturedCourse(contact:Record<string,string>):MetaCourseContext {
  try{return metaCourseContext(JSON.parse(contact.courseContext||'null'));}catch{return {};}
}
function withCourse(contact:Record<string,string>,course:unknown){
  const {courseContext:_previous,...matching}=contact,selected=metaCourseContext(course);
  return {...matching,...(Object.keys(selected).length?{courseContext:JSON.stringify(selected)}:{})};
}
const browserEvent=(event:MetaEventName):event is MetaBrowserEvent=>event==='PageView'||event==='ViewContent';
function browserSnapshot(env:string,id:string,path:string){
 try{return {id,payload:sealMetaData(env,id,anonymousRequestMatching()),last_source:metaSource('',path)};}catch{return undefined;}
}
export async function queueMetaEvent(db:MetaDb,event:MetaEventName,key:string,touch:any,options:{amount?:number;courseId?:string;course?:MetaCourseContext;occurredAt?:Date;actionSource?:string;eventId?:string;path?:string}={}){
  const config=await installed(db);if(!config)return;
  const {env,settings}=config,at=options.occurredAt??new Date(),id=options.eventId??metaEventId(env,event,key);
  const snapshot=options.path===undefined?touch:browserSnapshot(env,id,options.path);
  let reason=!settings.datasetId?'target_missing':!snapshot?.payload?(options.path===undefined?'no_contact':'matching_unavailable'):null;
  let payload:string|null=null;
  if(!reason){
    let contact:Record<string,string>={},browser:Record<string,string>={};
    try{contact=openMetaData(env,snapshot.id,snapshot.payload);browser=contact;}catch{reason='matching_unavailable';}
    if(contact.capturedAt&&at.getTime()-Date.parse(contact.capturedAt)>metaRetentionMs)reason='matching_expired';
    else if(!contact.em&&!contact.ph&&event!=='SubmitApplication'&&!browserEvent(event)&&!(contact.unresolvedIdentity==='true'&&['InitiateCheckout','Purchase'].includes(event)&&(options.actionSource??'website')==='website'&&(usableMetaIdentifier(browser.fbc,'fbc',at.getTime())||usableMetaIdentifier(browser.fbp,'fbp',at.getTime())||metaClientIp(browser.clientIp))))reason='no_contact';
    else if((event==='SubmitApplication'||browserEvent(event))&&!usableMetaIdentifier(browser.fbc,'fbc',at.getTime())&&!usableMetaIdentifier(browser.fbp,'fbp',at.getTime())&&!metaClientIp(browser.clientIp))reason='browser_context_missing';
    else if((options.actionSource??'website')==='website'&&!browser.userAgent)reason='browser_context_missing';
    else {
      const source=options.actionSource??'website';
      const userData={...(/^[a-f0-9]{64}$/.test(contact.external_id||'')?{external_id:contact.external_id}:{}),...(contact.em?{em:contact.em}:{}),...(contact.ph?{ph:contact.ph}:{}),...(usableMetaIdentifier(browser.fbc,'fbc',at.getTime())?{fbc:browser.fbc}:{}),...(usableMetaIdentifier(browser.fbp,'fbp',at.getTime())?{fbp:browser.fbp}:{}),...(source==='website'?{client_user_agent:browser.userAgent,...(metaClientIp(browser.clientIp)?{client_ip_address:metaClientIp(browser.clientIp)}:{})}:{})};
      const course=metaCourseData(options.course??{courseId:options.courseId});
      const customData={...course,...(options.amount!==undefined?{currency:'IDR',value:options.amount}:{})};
      const eventPayload={event_name:event,event_id:id,event_time:Math.floor(at.getTime()/1000),action_source:source,user_data:userData,
        ...(source==='website'?{event_source_url:'https://uperedu.com'+(snapshot.last_source?.landingPath||'/enrollment')} : {}),
        ...(Object.keys(customData).length?{custom_data:customData}:{})};
      try{payload=sealMetaData(env,id,{event:JSON.stringify(eventPayload)});}catch{reason='matching_unavailable';}
    }
  }
  await db.query(`INSERT INTO meta_conversion_events(environment,id,event_name,business_key,touch_id,consent_id,generation,dataset_id,mode,occurred_at,state,reason,payload,created_at,next_at)
    VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,:p8,:p9,:p10,:p11,:p12,:p13,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6))
    ON DUPLICATE KEY UPDATE id=id`,[env,id,event,key,touch?.id??null,null,settings.generation,settings.datasetId,settings.mode,at,reason?'suppressed':'pending',reason,payload]);
}
export async function recordMetaBrowserEvent(db:MetaDb,view:MetaBrowserView){
 const config=await installed(db);if(!config)return;
 let course:MetaCourseContext={};
 if(view.classId){
  const {readPublicEnrollmentClasses}=await import('./enrollmentCatalog.ts');
  const [selected]=await readPublicEnrollmentClasses(db,{classIds:[view.classId],includeAvailability:false,summaryOnly:true});
  course=metaCourseContext(selected?.metaCourse);
 }
 await queueMetaEvent(db,view.event,'view:'+view.eventId,undefined,{course,eventId:view.eventId,path:view.path,actionSource:'website'});
}
export async function recordMetaApplicationIntent(db:MetaDb,id:string,source:MetaSource,course:MetaCourseContext){
 const config=await installed(db);if(!config)return;
 const touch=await writeTouch(db,'intent',id,null,await verifyMetaSource(db,config.env,source),null,withCourse(anonymousRequestMatching(),course),config.env);
 await queueMetaEvent(db,'SubmitApplication','intent:'+id,touch,{course,actionSource:'website'});
}
export async function recordMetaCustomer(db:MetaDb,id:string,input:{email?:unknown;phone?:unknown;age?:unknown;verifiedEmailOnly?:boolean;isNew:boolean;pending:boolean;course?:MetaCourseContext;selection?:unknown;intentId?:string}){
  const config=await installed(db);if(!config)return;
  if(customerAwaitingEmailQualification((await db.query('SELECT profile FROM portal_leads WHERE id=:p1',[id])).rows[0]?.profile))return;
  const req=context.getStore();if(!req?.publicRequest)return;
  const contact=metaContact(input),source=await verifyMetaSource(db,config.env,req.source),consent=null;
  let course=metaCourseContext(input.course);
  const selection=normalizeEnrollmentChatSelection(input.selection);
  if(!Object.keys(course).length&&selection?.kind==='class'){
    // Resolve the public selection on the server. Client-provided course attributes are never trusted.
    const {readPublicEnrollmentClasses}=await import('./enrollmentCatalog.ts');
    const [selected]=await readPublicEnrollmentClasses(db,{classIds:[selection.classId],includeAvailability:false,summaryOnly:true});
    course=metaCourseContext(selected?.metaCourse);
  }
  const matching=requestMatching(contact);
  const intent=input.intentId?(await db.query("SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind='intent' AND business_id=:p2",[config.env,input.intentId])).rows[0]:undefined;
  if(intent?.payload)try{
    const previous=openMetaData(config.env,intent.id,intent.payload);
    for(const key of ['fbc','fbp'] as const)if(!usableMetaIdentifier(matching[key],key)&&usableMetaIdentifier(previous[key],key))matching[key]=previous[key];
  }catch{/* An unavailable snapshot cannot replace current verified contact data. */}
  const selectedSource=!hasMetaSource(source)&&intent?.last_source?intent.last_source:source;
  const touch=await writeTouch(db,'lead',id,id,selectedSource,consent,withCourse(matching,course),config.env,intent?.first_source);
  if(input.isNew&&!input.pending)await queueMetaEvent(db,'Lead','lead:'+id,touch,{course});
}
export async function releaseMetaCustomer(db:MetaDb,id:string){
  const config=await installed(db);if(!config)return;
  if(customerAwaitingEmailQualification((await db.query('SELECT profile FROM portal_leads WHERE id=:p1',[id])).rows[0]?.profile))return;
  // Only a previously captured website registration is eligible; existing CRM records are not backfilled.
  const touch=(await db.query("SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind='lead' AND business_id=:p2",[config.env,id])).rows[0];
  if(!touch)return;
  const previous=(await db.query(`SELECT e.id FROM meta_conversion_events e JOIN portal_leads l ON e.business_key=CONCAT('lead:',l.id)
    WHERE e.environment=:p1 AND e.event_name='Lead' AND (l.id=:p2 OR l.profile->>'$.identityMergedInto'=:p2) LIMIT 1`,[config.env,id])).rows;
  let course:MetaCourseContext={};if(touch.payload)try{course=capturedCourse(openMetaData(config.env,touch.id,touch.payload));}catch{/* keep the existing matching failure classification */}
  if(!previous.length)await queueMetaEvent(db,'Lead','lead:'+id,touch,{course});
}
async function metaOrder(db:MetaDb,orderId:string){
  return (await db.query(`SELECT o.*,r.lead_id,b.id AS meta_class_id,b.course_id AS meta_course_id,b.data AS meta_class_data
    FROM enrollment_orders o LEFT JOIN enrollment_customer_records r ON r.kind='order' AND r.record_id=o.id
    LEFT JOIN enrollment_classes b ON b.id=o.class_id WHERE o.id=:p1`,[orderId])).rows[0];
}
function orderCourse(order:any){return enrollmentMetaCourse({...order?.meta_class_data,id:order?.meta_class_id,courseId:order?.meta_course_id});}
export async function recordMetaOrder(db:MetaDb,orderId:string,query:unknown,options:{selfEnrollment?:boolean;contactSubmission?:boolean}={}){
  const config=await installed(db);if(!config)return;
  const order=await metaOrder(db,orderId);
  if(!order)return;
  const req=context.getStore();
  const fromQuery=metaSource(typeof query==='string'?query:'','/enrollment'),raw=hasMetaSource(fromQuery)?fromQuery:req?.source??fromQuery;
  const pendingContact=options.contactSubmission===true&&order.lead_id&&(await db.query('SELECT profile FROM portal_leads WHERE id=:p1',[order.lead_id])).rows[0]?.profile?.identityLifecycle==='pending';
  const contact=metaContact({email:order.email,phone:order.data?.phone,verifiedEmailOnly:options.selfEnrollment!==true&&options.contactSubmission!==true});
  const source=await verifyMetaSource(db,config.env,raw),consent=null;
  // V2 explicitly labels the submitting contact's phone, including parent bookings. Unresolved identities use browser context only.
  const matching=pendingContact?{...anonymousRequestMatching(),unresolvedIdentity:'true'}:requestMatching(contact);
  if(order.lead_id){
    const previous=(await db.query("SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind='lead' AND business_id=:p2",[config.env,order.lead_id])).rows[0];
    if(previous?.payload)try{preserveMetaBrowser(matching,openMetaData(config.env,previous.id,previous.payload));}catch{/* unreadable history cannot replace current contact data */}
  }
  const course=orderCourse(order);
  const touch=await writeTouch(db,'order',orderId,order.lead_id??null,source,consent,withCourse(matching,course),config.env);
  await queueMetaEvent(db,'InitiateCheckout','order:'+orderId,touch,{amount:Number(order.price),course,actionSource:'website'});
}
async function snapshotMetaBusiness(db:MetaDb,leadId:string,kind:'project'|'order',id:string,course?:MetaCourseContext){
  const config=await installed(db);if(!config)return;
  const touch=(await db.query("SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind='lead' AND business_id=:p2",[config.env,leadId])).rows[0];
  if(!touch)return;
  const consent=null;
  let contact:Record<string,string>={};try{contact=touch.payload?openMetaData(config.env,touch.id,touch.payload):{};}catch{/* no source matching is available */}
  // An earlier enquiry may concern a different course. A sale gets its own business snapshot.
  await writeTouch(db,kind,id,leadId,{...touch.last_source,conversionChannel:'other'} as MetaSource,consent,withCourse(contact,course),config.env,touch.first_source);
}
export const snapshotMetaProject=(db:MetaDb,leadId:string,projectId:string,course?:MetaCourseContext)=>snapshotMetaBusiness(db,leadId,'project',projectId,course);
/** Staff-created orders reuse only the customer's captured permission, never the employee's browser. */
export async function snapshotMetaAssistedOrder(db:MetaDb,orderId:string){
  if(!await installed(db))return;
  const row=await metaOrder(db,orderId);
  if(row?.lead_id)await snapshotMetaBusiness(db,row.lead_id,'order',orderId,orderCourse(row));
}
export async function queueMetaPurchase(db:MetaDb,kind:'order'|'project',id:string,amount:number,courseInput:string|MetaCourseContext|undefined,at=new Date(),linkedOrderId?:string){
  if(!Number.isSafeInteger(amount)||amount<=0)return;
  const config=await installed(db);if(!config)return;
  const actualKind=linkedOrderId?'order':kind,actualId=linkedOrderId??id;
  // Read the original business snapshot; the unique event key prevents a second purchase.
  const touch=(await db.query('SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind=:p2 AND business_id=:p3',[config.env,actualKind,actualId])).rows[0];
  let course:MetaCourseContext={};if(touch?.payload)try{course=capturedCourse(openMetaData(config.env,touch.id,touch.payload));}catch{/* queueMetaEvent reports matching failures */}
  if(!Object.keys(course).length)course=metaCourseContext(typeof courseInput==='string'?{courseId:courseInput}:courseInput);
  await queueMetaEvent(db,'Purchase',actualKind+':'+actualId,touch,{amount,course,occurredAt:at,actionSource:actualKind==='order'&&touch?.last_source?.conversionChannel!=='other'?'website':'other'});
}
/** Call only after the normal CRM record-access check. This projection never changes first touch. */
export async function attachMetaCustomerSource(db:MetaDb,profile:any){
  const config=await installed(db);if(!config)return;
  const ids=[profile.id,...(profile.identitySources??[]).map((source:any)=>source.id)].filter(Boolean);
  if(!ids.length)return;
  const rows=(await db.query(`SELECT lead_id,first_source,last_source,created_at,updated_at FROM meta_conversion_touches
    WHERE environment=:p1 AND business_kind='lead' AND lead_id IN (:p2) ORDER BY created_at,id`,[config.env,ids])).rows;
  if(!rows.length)return;
  const first=rows.find(row=>hasMetaSource(row.first_source)),latest=[...rows].sort((a,b)=>metaTimestamp(b.updated_at)-metaTimestamp(a.updated_at)).find(row=>hasMetaSource(row.last_source));
  profile.metaAdvertisingSource={first:first?await verifyMetaSource(db,config.env,first.first_source):null,last:latest?await verifyMetaSource(db,config.env,latest.last_source):null};
}

type Transaction=<T>(work:(db:MetaDb)=>Promise<T>)=>Promise<T>;
export function mountMetaPublic(app:Express,{pool,tx,wrap}:{pool:MetaDb;tx:Transaction;wrap:(fn:any)=>any}){
  const base='/api/portal/marketing';
  app.get(base+'/config',wrap(async(_q:Request,r:Response)=>{
    const settings=await readMetaSettings(pool,metaEnvironment());
    r.set('Cache-Control','no-store').json({datasetId:settings.datasetId});
  }));
  const windowMs=600_000,windowLimit=1000,visitorLimit=300;
  let windowStart=Date.now(),received=0;const visitors=new Map<string,number>();
  app.post(base+'/view',wrap(async(q:Request,r:Response)=>{
    const view=parseMetaBrowserView(q.body);
    if(!view){r.status(400).json({error:'meta_view_invalid'});return;}
    const now=Date.now();
    if(now-windowStart>windowMs){windowStart=now;received=0;visitors.clear();}
    const key=q.ip||'',count=(visitors.get(key)??0)+1;
    if(received>=windowLimit||count>visitorLimit){r.status(429).json({error:'meta_view_rate_limited'});return;}
    visitors.set(key,count);received++;
    await tx(db=>recordMetaBrowserEvent(db,view));
    r.status(202).end();
  }));
}

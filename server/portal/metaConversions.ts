import {reportFailure} from '../failures.ts';
import {extendConversionSourceProjection,type ConversionSourceProjection} from '../../src/utils/conversionSourceProjection.ts';
import {customerAwaitingEmailQualification} from '../../src/utils/crmEmailVerification.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {parseContactPhone} from '../../src/utils/contactPhone.ts';
import {inheritConversionBrowser,usableMetaIdentifier,freshConversionMatching,sameConversionContact} from '../../src/utils/conversionMatching.ts';
export {usableMetaIdentifier} from '../../src/utils/conversionMatching.ts';
import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash,randomUUID} from 'node:crypto';
import {BlockList,isIP} from 'node:net';
import type {Request,Response,Express} from 'express';
import {enrollmentMetaCourse,metaCourseContext,metaCourseData,type MetaCourseContext} from '../../src/utils/metaCourseContext.ts';
import {normalizeEnrollmentChatSelection} from '../../src/utils/enrollmentChatJourney.ts';
import {metaRetentionMs,metaPolicyVersion,metaSource,metaSourceFromHeader,hasMetaSource,parseMetaBrowserView,type MetaSource,type MetaEventName,type MetaBrowserEvent,type MetaBrowserView,type MetaEnvironment} from '../../src/utils/metaConversions.ts';

import {openCredential,readCredentialKeyring,sealCredential} from './integrationCredentialCrypto.ts';
import {readMetaSettings,metaEnvironment,type MetaDb} from './metaConversionSettings.ts';
import {claimedMetaLead} from './metaLeadDelivery.ts';
import {validMutationOrigin} from './accessTransport.ts';
import {portalVisitorToken} from './enrollmentVisitorSession.ts';
import {readWhatsAppConversionAttribution,readWhatsAppCustomerAttribution,mergeWhatsAppAcquisition} from './whatsappConversionAttribution.ts';
import {usableCtwaMatching,preserveCtwaMatching,withoutCtwaMatching} from '../../src/utils/metaWhatsApp.ts';

export const metaTimestamp=(value:unknown)=>value instanceof Date?value.getTime():typeof value==='string'?(crmInstant(value)?.getTime()??NaN):NaN;
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const scope=(environment:string)=>({environment,type:'meta-capi-data',resource:'default'});
export function sealMetaData(environment:string,id:string,value:Record<string,string>){return sealCredential(readCredentialKeyring(undefined,environment),scope(environment),id,'v1',value);}
export function openMetaData(environment:string,id:string,sealed:string){return openCredential(readCredentialKeyring(undefined,environment),scope(environment),id,'v1',sealed);}
export const metaEventId=(environment:string,event:MetaEventName,key:string)=>digest(JSON.stringify(['uper-meta-v1',environment,event,key]));
const context=new AsyncLocalStorage<{source:MetaSource;firstSource:MetaSource;sourceQuery?:string;visitorToken?:string;captureState?:string;userAgent:string;clientIp?:string;fbp?:string;fbc?:string;publicRequest:boolean}>();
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
export function metaRequestContext(q:Request,_r:Response,next:()=>void){
  const publicRequest=!/^\/api\/(crm|admin|access|system|finance|academics)(?:\/|$)/.test(q.path);
  const sourceQuery=typeof q.body?.source==='string'&&q.body.source.length<=16000?q.body.source:undefined;
  context.run({source:metaSourceFromHeader(q.get('X-Marketing-Source')),firstSource:metaSourceFromHeader(q.get('X-Marketing-First-Source')),sourceQuery,visitorToken:portalVisitorToken(q.headers.cookie),captureState:q.get('X-Marketing-Capture-State')==='unconfirmed'?'unconfirmed':undefined,userAgent:String(q.get('user-agent')||'').slice(0,512),clientIp:metaClientIp(q.ip),fbp:requestCookie(q,'_fbp'),fbc:requestCookie(q,'_fbc'),publicRequest},next);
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
export async function verifyMetaSource(db:MetaDb,env:MetaEnvironment,source:MetaSource,enrichHierarchy=false):Promise<MetaSource>{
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
    return {...source,...(enrichHierarchy&&!conflicts.length?{parameters:{...source.parameters,...(ad.campaignId?{meta_campaign_id:ad.campaignId}:{}),...(ad.adsetId?{meta_adset_id:ad.adsetId}:{})}}:{}),conflicts,status:conflicts.length?'conflict':'verified',verifiedAccountId:selected,verifiedAt:new Date().toISOString()};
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
export function consultationObservationKey(){
 const req=context.getStore();if(!req?.publicRequest)return undefined;
 return digest(JSON.stringify([usableMetaIdentifier(req.fbc,'fbc')?req.fbc:'',req.source.observedAt??'']));
}
export function consultationObservedSource(query:unknown,surface:string){
 const req=context.getStore(),declared=metaSource(typeof query==='string'?query:'',surface);
 const same=req&&JSON.stringify(declared.parameters)===JSON.stringify(req.source.parameters)&&JSON.stringify(declared.conflicts)===JSON.stringify(req.source.conflicts);
 return {...declared,...(same&&req.source.observedAt?{observedAt:req.source.observedAt}:{})};
}
export async function recordMetaConsultationSource(db:MetaDb,reference:string,visitor:string,query:unknown,surface:string,observedSource?:MetaSource){
 const config=await installed(db),req=context.getStore();if(!config||!req?.publicRequest)return;
 const declared=consultationObservedSource(query,surface);
 const source=observedSource??(hasMetaSource(declared)?declared:req.source);
 const {captureBrowserJourney}=await import('./conversionJourney.ts');
 await captureBrowserJourney(db,visitor,{captureId:reference,source:(await import('../../src/utils/metaConversions.ts')).metaSourceHeader({...source,observedAt:source.observedAt??new Date().toISOString()})},anonymousRequestMatching());
}
function preserveMetaBrowser(contact:Record<string,string>,previous:Record<string,string>){
  // A direct return or blocked cookie must not erase a still-valid click belonging to this contact.
  inheritConversionBrowser(contact,previous);
  preserveCtwaMatching(contact,previous);
}
async function conversionHistory(db:MetaDb,leadId:string,contact:Record<string,string>,bind=false){
  const {bindBrowserJourney,customerConversionHistory}=await import('./conversionJourney.ts'),req=context.getStore();
  if(bind&&req?.publicRequest&&req.visitorToken)await bindBrowserJourney(db,req.visitorToken,leadId,contact);
  return await customerConversionHistory(db,leadId,contact);
}
async function writeTouch(db:MetaDb,kind:string,id:string,leadId:string|null,source:MetaSource,consent:any,contact:Record<string,string>,env:MetaEnvironment,snapshotFirst?:MetaSource,sourceProjection?:ConversionSourceProjection,newCustomer?:boolean){
  const old=(await db.query('SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind=:p2 AND business_id=:p3 FOR UPDATE',[env,kind,id])).rows[0];
  const initial=context.getStore()?.firstSource;
  const capturedFirst=old?.first_source??snapshotFirst??(context.getStore()?.publicRequest&&initial&&hasMetaSource(initial)?await verifyMetaSource(db,env,initial):source);
  const first=!old&&kind==='lead'&&typeof newCustomer==='boolean'?{...capturedFirst,journeyNew:newCustomer}:capturedFirst;
  const last={...(hasMetaSource(source)?source:old?.last_source??source),...(context.getStore()?.captureState?{browserCaptureState:context.getStore()!.captureState}:{})} as MetaSource&{whatsappMatchingExpiresAt?:string};
  const consentId=null;
  const touchId=old?.id??randomUUID();
  Object.assign(last,{attributionVersion:1,sourceProjection:extendConversionSourceProjection(sourceProjection??old?.last_source?.sourceProjection,{id:touchId,business_kind:kind,business_id:id,first_source:first,last_source:source})});
  // Match the submitting contact, never a consolidated student profile.
  let payload:string|null=null;
  if(Object.keys(contact).length){try{
    let previous:Record<string,string>={};if(old?.payload)try{previous=openMetaData(env,touchId,old.payload);}catch(error){reportFailure('meta.history_unreadable',error,'warn');/* a fresh capture can replace unreadable old data */}
    preserveMetaBrowser(contact,previous);
    if(contact.ctwa_clid&&!usableCtwaMatching(contact))contact=withoutCtwaMatching(contact);
    const externalId=metaContactId(env,contact);
    payload=sealMetaData(env,touchId,{...contact,...(externalId?{external_id:externalId}:{})});
  }catch(error){reportFailure('meta.matching_failed',error);/* unavailable matching encryption must not block enrollment/payment */}}
  if(usableCtwaMatching(contact))last.whatsappMatchingExpiresAt=new Date(Date.parse(contact.ctwa_observed_at)+metaRetentionMs).toISOString();else delete last.whatsappMatchingExpiresAt;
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
 try{return {id,payload:sealMetaData(env,id,anonymousRequestMatching()),last_source:metaSource('',path)};}catch(error){reportFailure('meta.anonymous_matching_failed',error,'warn');return undefined;}
}
export async function queueMetaEvent(db:MetaDb,event:MetaEventName,key:string,touch:any,options:{amount?:number;courseId?:string;course?:MetaCourseContext;occurredAt?:Date;actionSource?:string;anonymousConsultation?:boolean;acquisitionId?:string;eventId?:string;path?:string}={}){
  if(event==='Lead'&&key.startsWith('lead:')){
    await db.query('SELECT id FROM portal_leads WHERE id=:p1 FOR UPDATE',[key.slice(5)]);
    if(await claimedMetaLead(db,metaEnvironment(),key.slice(5),options.acquisitionId))return;
  }
  const config=await installed(db);if(!config)return;
  const {env,settings}=config,at=options.occurredAt??new Date(),id=options.eventId??metaEventId(env,event,key);
  const snapshot=options.path===undefined?touch:browserSnapshot(env,id,options.path);
  const identityReason=['known_child','identity_conflict','identity_unconfirmed'].includes(snapshot?.last_source?.matchingStatus)?snapshot.last_source.matchingStatus:null;
  let reason=!settings.datasetId?'target_missing':identityReason??(!snapshot?.payload?(options.path===undefined?'no_contact':'matching_unavailable'):null);
  let payload:string|null=null;
  if(!reason){
    let contact:Record<string,string>={},browser:Record<string,string>={};
    try{contact=openMetaData(env,snapshot.id,snapshot.payload);browser=contact;}catch(error){reportFailure('meta.snapshot_unreadable',error,'warn');reason='matching_unavailable';}
    if(contact.capturedAt&&at.getTime()-Date.parse(contact.capturedAt)>metaRetentionMs)reason='matching_expired';
    else if(!contact.em&&!contact.ph&&event!=='SubmitApplication'&&!browserEvent(event)&&!(options.anonymousConsultation&&event==='Lead'&&key.startsWith('consultation:')&&(usableMetaIdentifier(browser.fbc,'fbc',at.getTime())||usableMetaIdentifier(browser.fbp,'fbp',at.getTime())||metaClientIp(browser.clientIp)))&&!(contact.unresolvedIdentity==='true'&&['InitiateCheckout','Purchase'].includes(event)&&(options.actionSource??'website')==='website'&&(usableMetaIdentifier(browser.fbc,'fbc',at.getTime())||usableMetaIdentifier(browser.fbp,'fbp',at.getTime())||metaClientIp(browser.clientIp))))reason='no_contact';
    else if((event==='SubmitApplication'||browserEvent(event))&&!usableMetaIdentifier(browser.fbc,'fbc',at.getTime())&&!usableMetaIdentifier(browser.fbp,'fbp',at.getTime())&&!metaClientIp(browser.clientIp))reason='browser_context_missing';
    else if((options.actionSource??'website')==='website'&&!browser.userAgent)reason='browser_context_missing';
    else {
      const source=options.actionSource??'website';
      const userData={...(/^[a-f0-9]{64}$/.test(contact.external_id||'')?{external_id:contact.external_id}:{}),...(contact.em?{em:contact.em}:{}),...(contact.ph?{ph:contact.ph}:{}),...(usableMetaIdentifier(browser.fbc,'fbc',at.getTime())?{fbc:browser.fbc}:{}),...(usableMetaIdentifier(browser.fbp,'fbp',at.getTime())?{fbp:browser.fbp}:{}),...(source==='website'?{client_user_agent:browser.userAgent,...(metaClientIp(browser.clientIp)?{client_ip_address:metaClientIp(browser.clientIp)}:{})}:{})};
      let ctwaObservedAt:string|undefined;
      if(contact.ctwa_clid){
        const {readWhatsAppSettings}=await import('./whatsappSettings.ts');const whatsapp=await readWhatsAppSettings(db);
        const valid=usableCtwaMatching(contact,at.getTime()),target=whatsapp.messagingDatasetId===settings.datasetId&&whatsapp.wabaId===contact.whatsapp_business_account_id;
        if(valid&&target){Object.assign(userData,{ctwa_clid:contact.ctwa_clid,whatsapp_business_account_id:contact.whatsapp_business_account_id});ctwaObservedAt=contact.ctwa_observed_at;}
        await db.query('INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)',['system','meta.ctwa.matching',{environment:env,eventId:id,eventName:event,status:valid&&target?'included':!valid?'expired':'dataset_mismatch'}]);
      }
      const course=metaCourseData(options.course??{courseId:options.courseId});
      const customData={...course,...(options.amount!==undefined?{currency:'IDR',value:options.amount}:{})};
      const eventPayload={event_name:event,event_id:id,event_time:Math.floor(at.getTime()/1000),action_source:source,user_data:userData,
        ...(source==='website'?{event_source_url:'https://uperedu.com'+(snapshot.last_source?.landingPath||'/enrollment')} : {}),
        ...(Object.keys(customData).length?{custom_data:customData}:{})};
      try{payload=sealMetaData(env,id,{event:JSON.stringify(eventPayload),...(ctwaObservedAt?{ctwaObservedAt}:{})});}catch(error){reportFailure('meta.event_seal_failed',error);reason='matching_unavailable';}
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
/** Only called after shared evidence is saved to a locked consultation record.
 * Matching may use this visitor's explicit self-contact facts, never a proposed
 * CRM identity match or another visitor's profile. This grants no order access.
 */
export async function recordMetaConsultationLead(db:MetaDb,record:import('./consultationRecords.ts').ConsultationRecord,conversation:any,key:string,clock=new Date(),acquisitionId?:string){
 const config=await installed(db),req=context.getStore();if(!config||!req?.publicRequest)return;
 const customer=record.lead_id?await (await import('./identityConsolidation.ts')).canonicalIdentity(db,record.lead_id):undefined;
 if(customer?.profile.identityLifecycle==='pending'||typeof customer?.profile.age==='number'&&customer.profile.age<18)return;
 const {ownedBrowserJourney}=await import('./conversionJourney.ts');
 const journal=req.visitorToken?await ownedBrowserJourney(db,req.visitorToken,customer?.id):undefined;
 const own=typeof conversation.visitor_id==='string'?await (await import('./contactPrefill.ts')).readBrowserContactPrefill(db,conversation.visitor_id,clock):undefined;
 const fields=own?.available?own.contact:customer?.profile;
 const contact=fields?metaContact({email:fields.email,phone:fields.whatsapp,age:customer?.profile.age}):{};
 const browser={...anonymousRequestMatching()};
 for(const identifier of ['fbc','fbp'] as const)if(!usableMetaIdentifier(browser[identifier],identifier)&&journal?.matching[identifier])browser[identifier]=journal.matching[identifier];
 const source=await verifyMetaSource(db,config.env,hasMetaSource(req.source)?req.source:journal?.last??metaSource(conversation.source??'','chat'));
 const touch=await writeTouch(db,'consultation',record.id,customer?.id??null,source,null,{...contact,...browser},config.env,journal?.first,journal?.projection);
 await queueMetaEvent(db,'Lead',key,touch,{occurredAt:clock,actionSource:'website',anonymousConsultation:!customer,acquisitionId});
 return metaEventId(config.env,'Lead',key);
}
async function linkedWhatsAppSource(db:MetaDb,env:MetaEnvironment,source:MetaSource,linked:Awaited<ReturnType<typeof readWhatsAppConversionAttribution>>){
 if(linked){
  const same=JSON.stringify([linked.first.parameters,linked.first.conflicts])===JSON.stringify([linked.last.parameters,linked.last.conflicts]);
  linked.first=await verifyMetaSource(db,env,linked.first,true);linked.last=same?linked.first:await verifyMetaSource(db,env,linked.last,true);
 }
 const merged=mergeWhatsAppAcquisition(source,linked);return {...merged,last:merged.last===linked?.last?merged.last:await verifyMetaSource(db,env,merged.last)};
}
function firstConversionSource(...sources:(MetaSource|undefined)[]){
 const present=sources.filter((source):source is MetaSource=>!!source&&hasMetaSource(source));
 if(present.some(source=>!Number.isFinite(Date.parse(source.observedAt??''))))return present[0];
 return present.sort((a,b)=>Date.parse(a.observedAt!)-Date.parse(b.observedAt!))[0];
}
export async function recordMetaApplicationIntent(db:MetaDb,id:string,source:MetaSource,course:MetaCourseContext,submission?:{leadId:string;phone:string;email?:string;source:unknown}){
 const config=await installed(db);if(!config)return;
 const linked=submission?(await readWhatsAppConversionAttribution(db,{query:submission.source,leadId:submission.leadId,phoneHash:metaContact({phone:submission.phone}).ph})
   ??await readWhatsAppCustomerAttribution(db,submission.leadId,metaContact({phone:submission.phone}).ph)):null;
 const req=context.getStore();
 const journal=req?.publicRequest&&req.visitorToken?await (await import('./conversionJourney.ts')).ownedBrowserJourney(db,req.visitorToken,submission?.leadId):undefined;
 const acquisition=await linkedWhatsAppSource(db,config.env,hasMetaSource(source)?source:journal?.last??source,linked);
 const browser={...anonymousRequestMatching()};
 for(const key of ['fbc','fbp'] as const)if(!usableMetaIdentifier(browser[key],key)&&journal?.matching[key])browser[key]=journal.matching[key];
 const contact=submission?metaContact({email:submission.email,phone:submission.phone}):{};
 const touch=await writeTouch(db,'intent',id,submission?.leadId??null,acquisition.last,null,withCourse({...browser,...contact,...linked?.matching},course),config.env,firstConversionSource(journal?.first,acquisition.first),journal?.projection);
 await queueMetaEvent(db,'SubmitApplication','intent:'+id,touch,{course,actionSource:'website'});
}
export async function recordMetaCustomer(db:MetaDb,id:string,input:{email?:unknown;phone?:unknown;age?:unknown;verifiedEmailOnly?:boolean;isNew:boolean;pending:boolean;course?:MetaCourseContext;selection?:unknown;intentId?:string}){
  const config=await installed(db);if(!config)return;
  const profile=(await db.query('SELECT profile FROM portal_leads WHERE id=:p1',[id])).rows[0]?.profile;
  if(customerAwaitingEmailQualification(profile))return;
  const req=context.getStore();if(!req?.publicRequest)return;
  const contact=metaContact({...input,age:profile?.age??input.age}),source=await verifyMetaSource(db,config.env,req.source),consent=null;
  const pending=input.pending||profile?.identityLifecycle==='pending';
  if(!pending&&req.visitorToken){
    // A valid visitor cookie locates only its own records. Linking still checks the
    // proposed contact against the customer and grants no history/order access.
    const visitor=(await db.query('SELECT id FROM visitor_sessions WHERE id=:p1 AND expires_at>UTC_TIMESTAMP(6)',[req.visitorToken])).rows[0];
    if(visitor)await (await import('./consultationRecords.ts')).linkConsultationCustomer(db,visitor.id,id);
  }
  const history=await conversionHistory(db,id,contact,!pending);
  const linked=await readWhatsAppConversionAttribution(db,{query:req.sourceQuery,leadId:id,phoneHash:contact.ph})
    ??(!pending&&!input.intentId?await readWhatsAppCustomerAttribution(db,id,contact.ph):null);
  const acquisition=await linkedWhatsAppSource(db,config.env,source,linked);
  let course=metaCourseContext(input.course);
  const selection=normalizeEnrollmentChatSelection(input.selection);
  if(!Object.keys(course).length&&selection?.kind==='class'){
    // Resolve the public selection on the server. Client-provided course attributes are never trusted.
    const {readPublicEnrollmentClasses}=await import('./enrollmentCatalog.ts');
    const [selected]=await readPublicEnrollmentClasses(db,{classIds:[selection.classId],includeAvailability:false,summaryOnly:true});
    course=metaCourseContext(selected?.metaCourse);
  }
  const matching={...requestMatching(contact),...linked?.matching};
  preserveMetaBrowser(matching,history.matching);
  const intent=input.intentId?(await db.query("SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind='intent' AND business_id=:p2",[config.env,input.intentId])).rows[0]:undefined;
  if(intent?.payload)try{
    const previous=openMetaData(config.env,intent.id,intent.payload);
    for(const key of ['fbc','fbp'] as const)if(!usableMetaIdentifier(matching[key],key)&&usableMetaIdentifier(previous[key],key))matching[key]=previous[key];
    preserveCtwaMatching(matching,previous);
  }catch(error){reportFailure('meta.snapshot_unreadable',error,'warn');/* An unavailable snapshot cannot replace current verified contact data. */}
  const selectedSource=hasMetaSource(acquisition.last)?acquisition.last:intent?.last_source??history.last??acquisition.last;
  const touch=await writeTouch(db,'lead',id,id,selectedSource,consent,withCourse(matching,course),config.env,firstConversionSource(intent?.first_source,history.first,acquisition.first),history.projection,input.isNew);
  if(input.isNew&&!pending)await queueMetaEvent(db,'Lead','lead:'+id,touch,{course});
}
export async function releaseMetaCustomer(db:MetaDb,id:string){
  const config=await installed(db);if(!config)return;
  if(customerAwaitingEmailQualification((await db.query('SELECT profile FROM portal_leads WHERE id=:p1',[id])).rows[0]?.profile))return;
  await (await import('./consultationRecords.ts')).reconcileConsultationCustomer(db,id);
  // Only a previously captured website registration is eligible; existing CRM records are not backfilled.
  const touch=(await db.query("SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind='lead' AND business_id=:p2",[config.env,id])).rows[0];
  if(!touch)return;
  let course:MetaCourseContext={};if(touch.payload)try{course=capturedCourse(openMetaData(config.env,touch.id,touch.payload));}catch(error){reportFailure('meta.course_unreadable',error,'warn');/* keep the existing matching failure classification */}
  await queueMetaEvent(db,'Lead','lead:'+id,touch,{course});
}
async function metaOrder(db:MetaDb,orderId:string){
  return (await db.query(`SELECT o.*,r.lead_id,b.id AS meta_class_id,b.course_id AS meta_course_id,b.data AS meta_class_data
    FROM enrollment_orders o LEFT JOIN enrollment_customer_records r ON r.kind='order' AND r.record_id=o.id
    LEFT JOIN enrollment_classes b ON b.id=o.class_id WHERE o.id=:p1`,[orderId])).rows[0];
}
function orderCourse(order:any){return enrollmentMetaCourse({...order?.meta_class_data,id:order?.meta_class_id,courseId:order?.meta_course_id});}
export async function recordMetaOrder(db:MetaDb,orderId:string,query:unknown,options:{selfEnrollment?:boolean;contactSubmission?:boolean;assistedConfirmation?:boolean}={}){
  const config=await installed(db);if(!config)return;
  const order=await metaOrder(db,orderId);
  if(!order)return;
  const req=context.getStore();
  const fromQuery=metaSource(typeof query==='string'?query:'','/enrollment'),raw=hasMetaSource(fromQuery)?fromQuery:req?.source??fromQuery;
  const profile=order.lead_id?(await db.query('SELECT profile FROM portal_leads WHERE id=:p1',[order.lead_id])).rows[0]?.profile:undefined;
  const pendingContact=profile?.identityLifecycle==='pending';
  const knownChild=typeof profile?.age==='number'&&profile.age<18;
  let confirmedAssistedContact=false;
  if(options.assistedConfirmation&&order.lead_id){
    const profile=(await db.query('SELECT profile FROM portal_leads WHERE id=:p1',[order.lead_id])).rows[0]?.profile;
    const submitted=metaContact({email:order.email,phone:order.data?.phone}),known=metaContact({email:profile?.email,phone:profile?.whatsapp??profile?.phone});
    confirmedAssistedContact=!!submitted.ph&&submitted.ph===known.ph&&sameConversionContact(submitted,known)&&profile?.identityLifecycle!=='pending';
  }
  const contact=metaContact({email:order.email,phone:order.data?.phone,verifiedEmailOnly:options.selfEnrollment!==true&&options.contactSubmission!==true&&!confirmedAssistedContact});
  const linked=await readWhatsAppConversionAttribution(db,{record:{kind:'order',id:orderId},leadId:order.lead_id,phoneHash:contact.ph})
    ??(order.lead_id&&!pendingContact?await readWhatsAppCustomerAttribution(db,order.lead_id,contact.ph):null);
  const acquisition=await linkedWhatsAppSource(db,config.env,raw,linked),source=acquisition.last,consent=null;
  // V2 explicitly labels the submitting contact's phone, including parent bookings. Unresolved identities use browser context only.
  const matching=knownChild?{}:pendingContact?{...anonymousRequestMatching(),unresolvedIdentity:'true'}:{...requestMatching(contact),...linked?.matching};
  const history=order.lead_id&&!pendingContact&&!knownChild?await conversionHistory(db,order.lead_id,contact,true):undefined;
  if(history)preserveMetaBrowser(matching,history.matching);
  if(order.lead_id&&!knownChild){
    const previous=(await db.query("SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind='lead' AND business_id=:p2",[config.env,order.lead_id])).rows[0];
    if(previous?.payload)try{preserveMetaBrowser(matching,openMetaData(config.env,previous.id,previous.payload));}catch(error){reportFailure('meta.history_unreadable',error,'warn');/* unreadable history cannot replace current contact data */}
  }
  const course=orderCourse(order);
  const touch=await writeTouch(db,'order',orderId,order.lead_id??null,{...(hasMetaSource(source)?source:history?.last??source),...(knownChild?{matchingStatus:'known_child'}:{})} as MetaSource,consent,withCourse(matching,course),config.env,firstConversionSource(history?.first,acquisition.first),history?.projection);
  await queueMetaEvent(db,'InitiateCheckout','order:'+orderId,touch,{amount:Number(order.price),course,actionSource:'website'});
}
async function snapshotMetaBusiness(db:MetaDb,leadId:string,kind:'project'|'order',id:string,course?:MetaCourseContext){
  const config=await installed(db);if(!config)return;
  // A business snapshot is immutable. In particular a finance action cannot rewrite
  // the original contact or refresh the age of a captured advertising touch.
  const existing=(await db.query('SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind=:p2 AND business_id=:p3 FOR UPDATE',[config.env,kind,id])).rows[0];
  if(existing)return existing;
  const {canonicalIdentity}=await import('./identityConsolidation.ts');
  const customer=await canonicalIdentity(db,leadId),profile=customer?.profile??{};
  const touch=(await db.query("SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind='lead' AND business_id=:p2",[config.env,customer?.id??leadId])).rows[0];
  const conflict=customer?(await db.query("SELECT lead_id,candidate_id FROM identity_candidates WHERE (lead_id=:p1 OR candidate_id=:p1) AND decision IN ('pending','different','shared')",[customer.id])).rows.length>0:false;
  const matchingStatus=!customer||profile.identityLifecycle==='pending'?'identity_unconfirmed':typeof profile.age==='number'&&profile.age<18?'known_child':conflict?'identity_conflict':'confirmed';
  const allowed=matchingStatus==='confirmed';
  const contact:Record<string,string>=allowed?{...metaContact({email:profile.email,phone:profile.whatsapp??profile.phone,age:profile.age}),capturedAt:new Date().toISOString()}:{};
  let previous:Record<string,string>={};try{previous=touch?.payload?openMetaData(config.env,touch.id,touch.payload):{};}catch(error){reportFailure('meta.touch_unreadable',error,'warn');/* unreadable evidence does not authorize matching */}
  if(allowed&&sameConversionContact(contact,previous)&&freshConversionMatching(previous))preserveMetaBrowser(contact,previous);
  const history=allowed?await conversionHistory(db,customer.id,contact):undefined;
  if(history)preserveMetaBrowser(contact,history.matching);
  const linked=allowed?await readWhatsAppCustomerAttribution(db,customer.id,contact.ph):null;
  let retained=history?.last??touch?.last_source??metaSource('','/enrollment');
  if(linked&&Number.isFinite(Date.parse(linked.last.observedAt??''))&&Number.isFinite(Date.parse(retained.observedAt??''))&&Date.parse(linked.last.observedAt!)>Date.parse(retained.observedAt!))retained=metaSource('','/enrollment');
  const acquisition=await linkedWhatsAppSource(db,config.env,retained,linked);
  Object.assign(contact,linked?.matching??{});
  // Earlier course interest is not reused as the sale's selected course. No employee
  // request IP, UA or cookie is ever consulted by this shared CRM adapter.
  return await writeTouch(db,kind,id,customer?.id??leadId,{...acquisition.last,conversionChannel:'other',matchingStatus} as MetaSource,null,withCourse(contact,course),config.env,firstConversionSource(touch?.first_source,history?.first,acquisition.first),history?.projection);
}
/** Preserve each interest's attribution independently of future changes to the customer profile.
 * A source record is not an identity assertion and creates no additional conversion event.
 */
export async function snapshotMetaEnrollmentInterest(db:MetaDb,kind:'demand'|'waitlist',id:string,course?:MetaCourseContext){
 const config=await installed(db);if(!config)return;
 const record=(await db.query('SELECT lead_id FROM enrollment_customer_records WHERE kind=:p1 AND record_id=:p2',[kind,id])).rows[0];
 if(!record?.lead_id)return;
 const existing=(await db.query('SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind=:p2 AND business_id=:p3 FOR UPDATE',[config.env,kind,id])).rows[0];
 if(existing)return existing;
 const previous=(await db.query("SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind='lead' AND business_id=:p2",[config.env,record.lead_id])).rows[0];
 let matching:Record<string,string>={};try{if(previous?.payload)matching=openMetaData(config.env,previous.id,previous.payload);}catch(error){reportFailure('meta.history_unreadable',error,'warn');/* source evidence remains visible without matching data */}
 const profile=(await db.query('SELECT profile FROM portal_leads WHERE id=:p1',[record.lead_id])).rows[0]?.profile;
 const conflicts=(await db.query("SELECT lead_id FROM identity_candidates WHERE (lead_id=:p1 OR candidate_id=:p1) AND decision IN ('pending','different','shared')",[record.lead_id])).rows;
 const allowed=profile&&profile.identityLifecycle!=='pending'&&!(typeof profile.age==='number'&&profile.age<18)&&!conflicts.length;
 const contact:Record<string,string>={...(matching.em?{em:matching.em}:{}),...(matching.ph?{ph:matching.ph}:{})};
 const history=allowed?await conversionHistory(db,record.lead_id,contact,true):undefined;
 const current=allowed?{...requestMatching(contact)}:{};
 if(allowed&&freshConversionMatching(matching))preserveMetaBrowser(current,matching);
 if(history)preserveMetaBrowser(current,history.matching);
 const req=context.getStore(),reported=req&&hasMetaSource(req.source)?req.source:metaSource(req?.sourceQuery??'','/enrollment');
 const source=await verifyMetaSource(db,config.env,reported);
 return await writeTouch(db,kind,id,record.lead_id,hasMetaSource(source)?source:history?.last??previous?.last_source??source,null,withCourse(current,course??capturedCourse(matching)),config.env,firstConversionSource(previous?.first_source,history?.first),history?.projection??previous?.last_source?.sourceProjection);
}
export const snapshotMetaProject=(db:MetaDb,leadId:string,projectId:string,course?:MetaCourseContext)=>snapshotMetaBusiness(db,leadId,'project',projectId,course);
/** Staff-created orders reuse only the customer's captured permission, never the employee's browser. */
export async function snapshotMetaAssistedOrder(db:MetaDb,orderId:string){
  if(!await installed(db))return;
  const row=await metaOrder(db,orderId);
  if(row?.lead_id){
    const touch=await snapshotMetaBusiness(db,row.lead_id,'order',orderId,orderCourse(row));
    await queueMetaEvent(db,'InitiateCheckout','order:'+orderId,touch,{amount:Number(row.price),course:orderCourse(row),actionSource:'other'});
  }
}
/** A newly verified payment may use a now-resolved contact. Previously sent
 * event payloads remain immutable; this does not resend the earlier Checkout. */
async function resolvedMetaOrderTouch(db:MetaDb,config:{env:MetaEnvironment},orderId:string,touch:any){
 let previous:Record<string,string>={};try{if(touch?.payload)previous=openMetaData(config.env,touch.id,touch.payload);}catch(error){reportFailure('meta.touch_unreadable',error,'warn');return touch;}
 if(previous.unresolvedIdentity!=='true'&&!['identity_unconfirmed','identity_conflict'].includes(touch?.last_source?.matchingStatus))return touch;
 const order=await metaOrder(db,orderId);if(!order?.lead_id)return touch;
 const {canonicalIdentity}=await import('./identityConsolidation.ts'),customer=await canonicalIdentity(db,order.lead_id);
 if(!customer||customer.profile.identityLifecycle==='pending'||typeof customer.profile.age==='number'&&customer.profile.age<18)return touch;
 if((await db.query("SELECT lead_id,candidate_id FROM identity_candidates WHERE (lead_id=:p1 OR candidate_id=:p1) AND decision IN ('pending','different','shared')",[customer.id])).rows.length)return touch;
 const original=(await db.query('SELECT profile FROM portal_leads WHERE id=:p1',[order.lead_id])).rows[0]?.profile;
 if(typeof original?.age==='number'&&original.age<18)return touch;
 const contact=metaContact({email:order.email,phone:order.data?.phone});
 if(!sameConversionContact(contact,metaContact({email:original?.email,phone:original?.whatsapp??original?.phone})))return touch;
 const matching:Record<string,string>={...contact,capturedAt:previous.capturedAt??new Date().toISOString()};
 // These fields came from the original public submission, never this finance request.
 if(touch.last_source?.conversionChannel!=='other'){
  if(previous.userAgent)matching.userAgent=previous.userAgent;
  if(metaClientIp(previous.clientIp))matching.clientIp=previous.clientIp;
 }
 for(const key of ['fbc','fbp'] as const)if(usableMetaIdentifier(previous[key],key))matching[key]=previous[key];
 const history=await conversionHistory(db,customer.id,contact);preserveMetaBrowser(matching,history.matching);
 const linked=await readWhatsAppConversionAttribution(db,{record:{kind:'order',id:orderId},leadId:customer.id,phoneHash:contact.ph})??await readWhatsAppCustomerAttribution(db,customer.id,contact.ph);
 const acquisition=await linkedWhatsAppSource(db,config.env,touch.last_source,linked);Object.assign(matching,linked?.matching??{});
 return await writeTouch(db,'order',orderId,order.lead_id,{...acquisition.last,matchingStatus:'confirmed',matchingRevision:2} as MetaSource,null,withCourse(matching,capturedCourse(previous)),config.env,touch.first_source,history.projection);
}
export async function queueMetaPurchase(db:MetaDb,kind:'order'|'project',id:string,amount:number,courseInput:string|MetaCourseContext|undefined,at=new Date(),linkedOrderId?:string){
  if(!Number.isSafeInteger(amount)||amount<=0)return;
  const config=await installed(db);if(!config)return;
  const actualKind=linkedOrderId?'order':kind,actualId=linkedOrderId??id;
  // Read the original business snapshot; the unique event key prevents a second purchase.
  let touch=(await db.query('SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind=:p2 AND business_id=:p3',[config.env,actualKind,actualId])).rows[0];
  if(actualKind==='order'&&touch)touch=await resolvedMetaOrderTouch(db,config,actualId,touch);
  let course:MetaCourseContext={};if(touch?.payload)try{course=capturedCourse(openMetaData(config.env,touch.id,touch.payload));}catch(error){reportFailure('meta.course_unreadable',error,'warn');/* queueMetaEvent reports matching failures */}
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
export function mountMetaPublic(app:Express,{pool,tx,wrap,visitor}:{pool:MetaDb;tx:Transaction;wrap:(fn:any)=>any;visitor?:(q:Request,r:Response)=>Promise<{id:string}>}){
  const base='/api/portal/marketing';
  app.get(base+'/config',wrap(async(_q:Request,r:Response)=>{
    const settings=await readMetaSettings(pool,metaEnvironment());
    r.set('Cache-Control','no-store').json({datasetId:settings.datasetId});
  }));
  if(visitor)app.post(base+'/journey',wrap(async(q:Request,r:Response)=>{
    if(!validMutationOrigin(q))throw Object.assign(Error('marketing_origin_rejected'),{status:403});
    const scope=await visitor(q,r);
    const {captureBrowserJourney}=await import('./conversionJourney.ts');
    const result=await tx(db=>captureBrowserJourney(db,scope.id,q.body,anonymousRequestMatching()));
    r.set('Cache-Control','no-store').json(result);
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

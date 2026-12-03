import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {parseContactPhone} from '../../src/utils/contactPhone.ts';
import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import type {Request,Response,Express} from 'express';
import {metaRetentionMs,metaPolicyVersion,metaSource,metaSourceFromHeader,hasMetaSource,type MetaSource,type MetaEventName,type MetaEnvironment} from '../../src/utils/metaConversions.ts';
import {validMutationOrigin} from './accessTransport.ts';
import {openCredential,readCredentialKeyring,sealCredential} from './integrationCredentialCrypto.ts';
import {readMetaSettings,metaEnvironment,type MetaDb} from './metaConversionSettings.ts';

const cookieName='uper_meta_choice';
export const metaTimestamp=(value:unknown)=>value instanceof Date?value.getTime():typeof value==='string'?(crmInstant(value)?.getTime()??NaN):NaN;
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const scope=(environment:string)=>({environment,type:'meta-capi-data',resource:'default'});
export function sealMetaData(environment:string,id:string,value:Record<string,string>){return sealCredential(readCredentialKeyring(undefined,environment),scope(environment),id,'v1',value);}
export function openMetaData(environment:string,id:string,sealed:string){return openCredential(readCredentialKeyring(undefined,environment),scope(environment),id,'v1',sealed);}
export const metaEventId=(environment:string,event:MetaEventName,key:string)=>digest(JSON.stringify(['uper-meta-v1',environment,event,key]));
const context=new AsyncLocalStorage<{token?:string;source:MetaSource;firstSource:MetaSource;userAgent:string;fbp?:string;fbc?:string;publicRequest:boolean;blocked:boolean}>();
const requestCookie=(q:Request,name:string)=>q.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='))?.slice(name.length+1);
const cookieToken=(q:Request)=>requestCookie(q,cookieName);
export function usableMetaIdentifier(value:unknown,kind:'fbp'|'fbc',now=Date.now()):value is string{
  if(typeof value!=='string'||!(kind==='fbp'?/^fb\.\d\.\d{13}\.\d{1,30}$/:/^fb\.\d\.\d{13}\.[A-Za-z0-9_-]{1,500}$/).test(value))return false;
  const created=Number(value.split('.')[2]);return created<=now+60_000&&now-created<=90*86400000;
}
const validToken=(token:unknown):token is string=>typeof token==='string'&&/^[a-f0-9]{64}$/.test(token);
export function metaRequestContext(q:Request,_r:Response,next:()=>void){
  const token=cookieToken(q),publicRequest=!/^\/api\/(crm|admin|access|system|finance|academics)(?:\/|$)/.test(q.path);
  context.run({token:validToken(token)?token:undefined,source:metaSourceFromHeader(q.get('X-Marketing-Source')),firstSource:metaSourceFromHeader(q.get('X-Marketing-First-Source')),userAgent:String(q.get('user-agent')||'').slice(0,512),fbp:requestCookie(q,'_fbp'),fbc:requestCookie(q,'_fbc'),publicRequest,blocked:q.get('X-Marketing-Blocked')==='1'},next);
}
function configuredEnvironment():MetaEnvironment|undefined{
  return ['dev','test','prod'].includes(process.env.PORTAL_ENV||'')?metaEnvironment():undefined;
}
async function installed(db:MetaDb){
  const env=configuredEnvironment();if(!env)return;
  const settings=await readMetaSettings(db,env);
  // SQL initializes a disabled setting. Missing configuration never creates state at runtime.
  return settings.revision>0?{env,settings}:undefined;
}
export function metaContact(input:{email?:unknown;phone?:unknown;age?:unknown;verifiedEmailOnly?:boolean}){
  if(typeof input.age==='number'&&input.age<18)return {};
  const result:Record<string,string>={};
  if(typeof input.email==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim()))result.em=digest(input.email.trim().toLowerCase());
  // The public registration contract validates international contact formats before this hook.
  if(!result.em&&!input.verifiedEmailOnly&&typeof input.phone==='string'){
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
async function consentForRequest(db:MetaDb,env:MetaEnvironment,contact:Record<string,string>){
  const current=context.getStore();if(!current?.publicRequest||!current.token||current.blocked)return;
  const row=(await db.query(`SELECT * FROM meta_conversion_consents WHERE environment=:p1 AND token_hash=:p2
    AND choice='accepted' AND expires_at>UTC_TIMESTAMP(6) FOR UPDATE`,[env,digest(current.token)])).rows[0];
  if(!row)return;
  const actor=contact.em?'email:'+contact.em:contact.ph?'phone:'+contact.ph:undefined;
  if(!actor)return;
  const actorKey=digest(actor);
  if(row.actor_key&&row.actor_key!==actorKey)return;
  if(!row.actor_key)await db.query('UPDATE meta_conversion_consents SET actor_key=:p3 WHERE environment=:p1 AND id=:p2',[env,row.id,actorKey]);
  // Pixel may create _fbp after the original choice. Refresh only an already-consenting actor;
  // never fabricate a browser ID, alter its timestamp, or borrow an employee's browser.
  try{
    const browser=row.payload?openMetaData(env,row.id,row.payload):{};
    const next={...browser};
    for(const kind of ['fbp','fbc'] as const)if(usableMetaIdentifier(current[kind],kind)&&current[kind]!==browser[kind]&&(!browser[kind]||Number(current[kind]!.split('.')[2])>=Number(browser[kind].split('.')[2])))next[kind]=current[kind]!;
    if(JSON.stringify(next)!==JSON.stringify(browser)){row.payload=sealMetaData(env,row.id,next);await db.query('UPDATE meta_conversion_consents SET payload=:p3 WHERE environment=:p1 AND id=:p2',[env,row.id,row.payload]);}
  }catch{return;}
  return row;
}
async function writeTouch(db:MetaDb,kind:string,id:string,leadId:string|null,source:MetaSource,consent:any,contact:Record<string,string>,env:MetaEnvironment,snapshotFirst?:MetaSource){
  const old=(await db.query('SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind=:p2 AND business_id=:p3 FOR UPDATE',[env,kind,id])).rows[0];
  const initial=context.getStore()?.firstSource;
  const first=old?.first_source??snapshotFirst??(context.getStore()?.publicRequest&&initial&&hasMetaSource(initial)?await verifyMetaSource(db,env,initial):source),last=hasMetaSource(source)?source:old?.last_source??source;
  const consentId=consent?.id??null;
  const touchId=old?.id??randomUUID();
  // Contact matching belongs to the current consenting actor, never a consolidated student profile.
  let payload:string|null=null;
  if(consent&&Object.keys(contact).length){try{payload=sealMetaData(env,touchId,contact);}catch{/* unavailable matching encryption must not block enrollment/payment */}}
  await db.query(`INSERT INTO meta_conversion_touches(environment,id,business_kind,business_id,lead_id,first_source,last_source,consent_id,payload,created_at,updated_at)
    VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,:p8,:p9,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6))
    ON DUPLICATE KEY UPDATE last_source=:p7,consent_id=:p8,payload=:p9,updated_at=UTC_TIMESTAMP(6)`,[env,touchId,kind,id,leadId,first,last,consentId,payload]);
  return {id:touchId,consent_id:consentId,payload,first_source:first,last_source:last};
}
export async function queueMetaEvent(db:MetaDb,event:MetaEventName,key:string,touch:any,options:{amount?:number;courseId?:string;occurredAt?:Date;actionSource?:string}={}){
  const config=await installed(db);if(!config)return;
  const {env,settings}=config,at=options.occurredAt??new Date(),id=metaEventId(env,event,key);
  const consent=touch?.consent_id?(await db.query('SELECT * FROM meta_conversion_consents WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,touch.consent_id])).rows[0]:undefined;
  let reason=!settings.enabled?'disabled':!settings.enabledAt||at.getTime()<Date.parse(settings.enabledAt)?'before_activation':
    !consent||consent.choice!=='accepted'?'no_consent':(!Number.isFinite(metaTimestamp(consent.expires_at))||metaTimestamp(consent.expires_at)<=at.getTime())?'consent_expired':
    (!Number.isFinite(metaTimestamp(consent.accepted_at))||metaTimestamp(consent.accepted_at)>at.getTime())?'before_consent':consent.policy_version!==metaPolicyVersion?'policy_changed':
    !touch?.payload?'no_contact':null;
  let payload:string|null=null;
  if(!reason){
    let contact:Record<string,string>={},browser:Record<string,string>={};
    try{contact=openMetaData(env,touch.id,touch.payload);browser=consent.payload?openMetaData(env,consent.id,consent.payload):{};}catch{reason='matching_unavailable';}
    if(!contact.em&&!contact.ph)reason='no_contact';
    else if((options.actionSource??'website')==='website'&&!browser.userAgent)reason='browser_context_missing';
    else {
      const source=options.actionSource??'website';
      const userData={...contact,...(usableMetaIdentifier(browser.fbc,'fbc',at.getTime())?{fbc:browser.fbc}:{}),...(usableMetaIdentifier(browser.fbp,'fbp',at.getTime())?{fbp:browser.fbp}:{}),...(source==='website'?{client_user_agent:browser.userAgent}:{})};
      const eventPayload={event_name:event,event_id:id,event_time:Math.floor(at.getTime()/1000),action_source:source,user_data:userData,
        ...(source==='website'?{event_source_url:'https://uperedu.com'+(touch.last_source?.landingPath||'/enrollment')} : {}),
        ...(options.amount!==undefined?{custom_data:{currency:'IDR',value:options.amount,...(options.courseId?{content_ids:[options.courseId],content_type:'product'}:{})}}:{})};
      try{payload=sealMetaData(env,id,{event:JSON.stringify(eventPayload)});}catch{reason='matching_unavailable';}
    }
  }
  await db.query(`INSERT INTO meta_conversion_events(environment,id,event_name,business_key,touch_id,consent_id,generation,dataset_id,mode,occurred_at,state,reason,payload,created_at,next_at)
    VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,:p8,:p9,:p10,:p11,:p12,:p13,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6))
    ON DUPLICATE KEY UPDATE id=id`,[env,id,event,key,touch?.id??null,consent?.id??null,settings.generation,settings.datasetId,settings.mode,at,reason?'suppressed':'pending',reason,payload]);
}
export async function recordMetaCustomer(db:MetaDb,id:string,input:{email?:unknown;phone?:unknown;age?:unknown;verifiedEmailOnly?:boolean;isNew:boolean;pending:boolean}){
  const config=await installed(db);if(!config)return;
  const req=context.getStore();if(!req?.publicRequest)return;
  const contact=metaContact(input),source=await verifyMetaSource(db,config.env,req.source),consent=await consentForRequest(db,config.env,contact);
  const touch=await writeTouch(db,'lead',id,id,source,consent,contact,config.env);
  if(input.isNew&&!input.pending)await queueMetaEvent(db,'Lead','lead:'+id,touch);
}
export async function releaseMetaCustomer(db:MetaDb,id:string){
  const config=await installed(db);if(!config)return;
  // Only a previously captured website registration is eligible; existing CRM records are not backfilled.
  const touch=(await db.query("SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind='lead' AND business_id=:p2",[config.env,id])).rows[0];
  if(!touch)return;
  const previous=(await db.query(`SELECT e.id FROM meta_conversion_events e JOIN portal_leads l ON e.business_key=CONCAT('lead:',l.id)
    WHERE e.environment=:p1 AND e.event_name='Lead' AND (l.id=:p2 OR l.profile->>'$.identityMergedInto'=:p2) LIMIT 1`,[config.env,id])).rows;
  if(!previous.length)await queueMetaEvent(db,'Lead','lead:'+id,touch);
}
export async function recordMetaOrder(db:MetaDb,orderId:string,query:unknown){
  const config=await installed(db);if(!config)return;
  const order=(await db.query(`SELECT o.*,r.lead_id FROM enrollment_orders o LEFT JOIN enrollment_customer_records r ON r.kind='order' AND r.record_id=o.id WHERE o.id=:p1`,[orderId])).rows[0];
  if(!order)return;
  const req=context.getStore();
  const fromQuery=metaSource(typeof query==='string'?query:'','/enrollment'),raw=hasMetaSource(fromQuery)?fromQuery:req?.source??fromQuery;
  const contact=metaContact({email:order.email,verifiedEmailOnly:true});
  const source=await verifyMetaSource(db,config.env,raw),consent=await consentForRequest(db,config.env,contact);
  // Enrollment OTP authenticates the contact email; learner name/phone may belong to another person.
  const touch=await writeTouch(db,'order',orderId,order.lead_id??null,source,consent,contact,config.env);
  await queueMetaEvent(db,'InitiateCheckout','order:'+orderId,touch,{amount:Number(order.price),actionSource:'website'});
}
async function snapshotMetaBusiness(db:MetaDb,leadId:string,kind:'project'|'order',id:string){
  const config=await installed(db);if(!config)return;
  const touch=(await db.query("SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind='lead' AND business_id=:p2",[config.env,leadId])).rows[0];
  if(!touch)return;
  const consent=touch.consent_id?(await db.query('SELECT * FROM meta_conversion_consents WHERE environment=:p1 AND id=:p2 FOR UPDATE',[config.env,touch.consent_id])).rows[0]:null;
  let contact:Record<string,string>={};try{contact=touch.payload?openMetaData(config.env,touch.id,touch.payload):{};}catch{/* no source matching is available */}
  await writeTouch(db,kind,id,leadId,{...touch.last_source,conversionChannel:'other'} as MetaSource,consent,contact,config.env,touch.first_source);
}
export const snapshotMetaProject=(db:MetaDb,leadId:string,projectId:string)=>snapshotMetaBusiness(db,leadId,'project',projectId);
/** Staff-created orders reuse only the customer's captured permission, never the employee's browser. */
export async function snapshotMetaAssistedOrder(db:MetaDb,orderId:string){
  if(!await installed(db))return;
  const row=(await db.query("SELECT lead_id FROM enrollment_customer_records WHERE kind='order' AND record_id=:p1",[orderId])).rows[0];
  if(row?.lead_id)await snapshotMetaBusiness(db,row.lead_id,'order',orderId);
}
export async function queueMetaPurchase(db:MetaDb,kind:'order'|'project',id:string,amount:number,courseId:string,at=new Date(),linkedOrderId?:string){
  if(!Number.isSafeInteger(amount)||amount<=0)return;
  const config=await installed(db);if(!config)return;
  const actualKind=linkedOrderId?'order':kind,actualId=linkedOrderId??id;
  // Read the touch without locking it: queueMetaEvent locks consent first, matching withdrawal.
  const touch=(await db.query('SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind=:p2 AND business_id=:p3',[config.env,actualKind,actualId])).rows[0];
  await queueMetaEvent(db,'Purchase',actualKind+':'+actualId,touch,{amount,courseId,occurredAt:at,actionSource:actualKind==='order'&&touch?.last_source?.conversionChannel!=='other'?'website':'other'});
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
  app.get(base+'/config',wrap(async(q:Request,r:Response)=>{
    const env=metaEnvironment(),settings=await readMetaSettings(pool,env),token=cookieToken(q);
    const consent=settings.revision>0&&validToken(token)?(await pool.query('SELECT choice,policy_version,expires_at FROM meta_conversion_consents WHERE environment=:p1 AND token_hash=:p2',[env,digest(token)])).rows[0]:null;
    const choice=consent&&consent.policy_version===metaPolicyVersion&&metaTimestamp(consent.expires_at)>Date.now()?consent.choice:'unknown';
    r.set('Cache-Control','no-store').json({enabled:settings.enabled,pixelEnabled:settings.pixelEnabled===true,mode:settings.mode,datasetId:settings.datasetId,policyVersion:metaPolicyVersion,choice});
  }));
  app.post(base+'/consent',wrap(async(q:Request,r:Response)=>{
    if(!validMutationOrigin(q))throw Object.assign(Error('meta_origin_rejected'),{status:403});
    const choice=q.body?.choice;
    if(!['accepted','rejected','revoked'].includes(choice)||q.body?.policyVersion!==metaPolicyVersion)throw Object.assign(Error('meta_consent_invalid'),{status:400});
    const prior=cookieToken(q);let token=validToken(prior)?prior:randomBytes(32).toString('hex');const env=metaEnvironment();
    await tx(async db=>{
      let old=(await db.query('SELECT * FROM meta_conversion_consents WHERE environment=:p1 AND token_hash=:p2 FOR UPDATE',[env,digest(token)])).rows[0];
      if(choice==='accepted'&&old&&(q.body?.renew===true&&old.actor_key||old.choice!=='accepted'||old.policy_version!==metaPolicyVersion||metaTimestamp(old.expires_at)<=Date.now())){
        await db.query("UPDATE meta_conversion_consents SET choice='revoked',payload=NULL,actor_key=NULL WHERE environment=:p1 AND id=:p2",[env,old.id]);
        await db.query("UPDATE meta_conversion_events SET state='cancelled',reason='consent_replaced',payload=NULL WHERE environment=:p1 AND consent_id=:p2 AND state IN ('pending','sending')",[env,old.id]);
        await db.query('UPDATE meta_conversion_touches SET payload=NULL,consent_id=NULL WHERE environment=:p1 AND consent_id=:p2',[env,old.id]);
        token=randomBytes(32).toString('hex');old=undefined;
      }
      const id=old?.id??randomUUID(),at=new Date();
      const accepted=choice==='accepted',browser:Record<string,string>={userAgent:String(q.get('user-agent')||'').slice(0,512)};
      if(accepted){
        const {fbp,fbc}=q.body??{};
        if(usableMetaIdentifier(fbp,'fbp'))browser.fbp=fbp;
        if(usableMetaIdentifier(fbc,'fbc'))browser.fbc=fbc;
      }
      const unchanged=accepted&&old?.choice==='accepted'&&old.policy_version===metaPolicyVersion&&metaTimestamp(old.expires_at)>at.getTime();
      const previous=unchanged&&old.payload?openMetaData(env,id,old.payload):{};
      const payload=accepted?sealMetaData(env,id,{...previous,...browser}):null;
      await db.query(`INSERT INTO meta_conversion_consents(environment,id,token_hash,choice,policy_version,accepted_at,expires_at,payload,updated_at)
        VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,:p8,:p9)
        ON DUPLICATE KEY UPDATE choice=:p4,policy_version=:p5,accepted_at=:p6,expires_at=:p7,payload=:p8,updated_at=:p9`,
      [env,id,digest(token),choice,metaPolicyVersion,accepted?(unchanged?old.accepted_at:at):null,unchanged?old.expires_at:new Date(at.getTime()+metaRetentionMs),payload,at]);
      if(!accepted){
        await db.query("UPDATE meta_conversion_events SET state='cancelled',reason='consent_withdrawn',payload=NULL WHERE environment=:p1 AND consent_id=:p2 AND state IN ('pending','sending')",[env,id]);
        await db.query('UPDATE meta_conversion_touches SET payload=NULL,consent_id=NULL WHERE environment=:p1 AND consent_id=:p2',[env,id]);
        await db.query('UPDATE meta_conversion_consents SET actor_key=NULL WHERE environment=:p1 AND id=:p2',[env,id]);
      }
    });
    r.cookie(cookieName,token,{httpOnly:true,sameSite:'lax',secure:q.secure,path:'/api',maxAge:metaRetentionMs});
    r.set('Cache-Control','no-store').json({choice,policyVersion:metaPolicyVersion});
  }));
}

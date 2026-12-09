import {createHash,randomUUID} from 'node:crypto';
import {readWhatsAppSettings,waEnvironment} from './whatsappSettings.ts';
import {readWhatsAppEnrollmentSource} from './whatsappEnrollment.ts';
import {parseWhatsAppPrefillText,whatsAppPrefillText,type WhatsAppContactPrefill} from '../../src/utils/whatsappPrefill.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {invalid} from './trustWorkflow.ts';
import {normalizeContactPhone} from './trustWorkflow.ts';
import {canonicalIdentity} from './identityConsolidation.ts';
import {enrollmentLearnerNameKey} from '../../src/utils/enrollmentOrderStatus.ts';
import {readCredentialKeyring,sealCredential,openCredential} from './integrationCredentialCrypto.ts';
type Db={query:(sql:string,args?:any[])=>Promise<{rows:any[]}>};
type Codec={seal:(env:string,id:string,value:Record<string,string>)=>string|Promise<string>;open:(env:string,id:string,value:string)=>Record<string,string>|Promise<Record<string,string>>};
const scope=(environment:string)=>({environment,type:'whatsapp-enrollment-prefill',resource:'default'});
const codec:Codec={seal:(env,id,value)=>sealCredential(readCredentialKeyring(undefined,env),scope(env),id,'v1',value),open:(env,id,value)=>openCredential(readCredentialKeyring(undefined,env),scope(env),id,'v1',value)};
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
const browserKey=(id:string)=>hash('whatsapp-prefill-v1:'+id);
const nonceValue=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{32}$/.test(v);
const alive=(row:any,clock:Date)=>!!row&&(crmInstant(row.expires_at)?.getTime()??0)>clock.getTime();
export async function prepareWhatsAppPrefill(db:Db,visitorId:string,input:any,clock=new Date()){
  if(!nonceValue(input?.nonce)||typeof input.context!=='string')invalid('whatsapp_prefill_invalid');
  const scope=await readWhatsAppEnrollmentSource(db,input.context,clock);if(!scope)invalid('whatsapp_prefill_unavailable',404);
  const settings=await readWhatsAppSettings(db),number=settings.displayNumber.replace(/[^0-9]/g,'');if(!/^\d{6,20}$/.test(number)||!settings.phoneNumberId)invalid('whatsapp_prefill_unavailable',409);
  const id=hash(input.nonce),requestKey=browserKey(visitorId),contextHash=hash(input.context),env=waEnvironment();
  const recent=Number((await db.query('SELECT COUNT(*) AS n FROM whatsapp_entries WHERE environment=:p1 AND request_key=:p2 AND created_at>:p3',[env,requestKey,new Date(clock.getTime()-60000)])).rows[0]?.n??0);
  const previous=(await db.query('SELECT * FROM whatsapp_entries WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,id])).rows[0];
  if(previous&&(previous.source?.kind!=='enrollment_contact_prefill'||previous.request_key!==requestKey||previous.source.contextHash!==contextHash||!alive(previous,clock)))invalid('whatsapp_prefill_invalid',409);
  if(!previous){
    if(recent>=5)invalid('whatsapp_prefill_wait',429);
    await db.query('INSERT INTO whatsapp_entries(environment,id,phone_number_id,request_key,source,used_by,expires_at,created_at) VALUES(:p1,:p2,:p3,:p4,:p5,NULL,:p6,:p7)',[env,id,settings.phoneNumberId,requestKey,{kind:'enrollment_contact_prefill',contextHash,conversationId:scope.conversation_id},new Date(clock.getTime()+10*60000),clock]);
  }
  const language=input.language==='zh'||input.language==='id'?input.language:'en';
  const url=new URL('https://wa.me/'+number);url.searchParams.set('text',whatsAppPrefillText(input.nonce,language));
  return {state:'pending',href:url.href};
}
/** Called only after the Meta webhook signature and account/number have been verified. */
export async function confirmWhatsAppPrefill(db:Db,message:any,sender:{key:string;bsuid?:string;waId?:string},phoneId:string,clock=new Date(),encryption:Codec=codec){
  const nonce=parseWhatsAppPrefillText(message?.text?.body);if(!nonce)return null;
  const env=waEnvironment(),id=hash(nonce),entry=(await db.query('SELECT * FROM whatsapp_entries WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,id])).rows[0];
  // Even an expired/forwarded control message is not a new sales enquiry.
  if(!alive(entry,clock)||entry.source?.kind!=='enrollment_contact_prefill'||entry.phone_number_id!==phoneId||entry.used_by)return {handled:true};
  const identity=(await db.query('SELECT c.id AS conversation_id,i.external_id,i.data FROM whatsapp_conversations c JOIN whatsapp_identities i ON i.environment=c.environment AND i.id=c.identity_id WHERE c.environment=:p1 AND c.id=:p2 FOR SHARE',[env,entry.source.conversationId])).rows[0];
  const same=identity&&(identity.data?.bsuid?sender.bsuid===identity.data.bsuid:sender.waId&&sender.waId===identity.data?.waId);
  if(!same)return {handled:true};
  const at=Number(message.timestamp)*1000;if(!Number.isFinite(at)||at<Math.floor((crmInstant(entry.created_at)?.getTime()??Infinity)/1000)*1000||at>clock.getTime()+300000)return {handled:true};
  const observations=(await db.query("SELECT data FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='out' AND state NOT IN ('failed','cancelled','unknown') AND data->'$.contactObservation' IS NOT NULL ORDER BY created_at DESC,id DESC LIMIT 30",[env,identity.conversation_id])).rows;
  const current=(await db.query("SELECT data FROM consultation_records WHERE environment=:p1 AND channel='whatsapp' AND conversation_id=:p2",[env,identity.conversation_id])).rows[0]?.data?.contact;
  const fields:Record<string,string>={};if(current?.whatsapp!==null&&/^\d{6,20}$/.test(identity.data?.waId??''))fields.phone='+'+identity.data.waId;
  if(current){
    const {mergeContactPrefill}=await import('../../src/utils/contactPrefill.ts');const contact=mergeContactPrefill({},current);
    if(contact.email)fields.email=contact.email;if(contact.fullName)fields.contactName=contact.fullName;
    if(contact.whatsapp)fields.phone=contact.whatsapp;
  }else for(const observation of observations){const contact=observation.data?.contactObservation;if(contact?.subject!=='contact')continue;
    if(!fields.email&&typeof contact.email==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email))fields.email=contact.email;
    if(!fields.contactName&&typeof contact.name==='string'&&contact.name.length<=120)fields.contactName=contact.name;
  }
  const sealed=await encryption.seal(env,id,fields),source={...entry.source,confirmedAt:clock.toISOString(),encryptedContact:sealed,confirmationMessageId:message.id};
  await db.query('UPDATE whatsapp_entries SET used_by=:p3,source=:p4 WHERE environment=:p1 AND id=:p2',[env,id,sender.key,source]);
  const messageId=randomUUID();await db.query("INSERT INTO whatsapp_messages(environment,id,conversation_id,provider_id,request_id,direction,actor,kind,body,state,data,created_at) VALUES(:p1,:p2,:p3,:p4,NULL,'in','customer','text',:p5,'received',:p6,:p7)",[env,messageId,identity.conversation_id,message.id,message.text.body,{purpose:'enrollment_prefill',entryId:id},new Date(at)]);
  await db.query('UPDATE whatsapp_conversations SET last_inbound_at=GREATEST(last_inbound_at,:p3) WHERE environment=:p1 AND id=:p2',[env,identity.conversation_id,new Date(at)]);
  return {handled:true,conversationId:identity.conversation_id,messageId};
}
export async function readWhatsAppPrefill(db:Db,visitorId:string,input:any,clock=new Date(),encryption:Codec=codec){
  if(!nonceValue(input?.nonce)||typeof input.context!=='string')invalid('whatsapp_prefill_invalid');
  const env=waEnvironment(),id=hash(input.nonce),entry=(await db.query('SELECT * FROM whatsapp_entries WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,id])).rows[0];
  if(!alive(entry,clock)||entry.source?.kind!=='enrollment_contact_prefill'||entry.request_key!==browserKey(visitorId)||entry.source.contextHash!==hash(input.context))return {state:'expired'};
  if(!entry.used_by||!entry.source.encryptedContact)return {state:'pending'};
  const contact=await encryption.open(env,id,entry.source.encryptedContact),prefill:WhatsAppContactPrefill={};
  if(typeof contact.phone==='string'&&/^\+\d{6,20}$/.test(contact.phone))prefill.phone=contact.phone;
  if(typeof contact.email==='string'&&contact.email.length<=191&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email))prefill.email=contact.email;
  if(typeof contact.contactName==='string'&&contact.contactName.length<=120)prefill.contactName=contact.contactName;
  return {state:'ready',prefill,emailVerified:false};
}

/** Called under the identity registry lock, only on an explicit guest form submission.
 * A source link alone is never identity evidence. This associates the new submission,
 * without creating a visitor login, proving email, merging people or granting old orders.
 */
export async function confirmedWhatsAppEnrollmentCustomer(db:Db,visitorId:string,input:{name:string;contactName?:string;email:string;phone:string;forAnother:boolean},source:unknown,clock=new Date(),encryption:Codec=codec){
  if(typeof source!=='string'||source.length>16000)return null;
  let contexts:string[];try{contexts=(source.startsWith('/')?new URL(source,'https://uper.invalid').searchParams:new URLSearchParams(source)).getAll('wa_context');}catch{return null;}
  if(contexts.length!==1)return null;
  const context=await readWhatsAppEnrollmentSource(db,contexts[0],clock);if(!context)return null;
  const env=waEnvironment(),entries=(await db.query("SELECT * FROM whatsapp_entries WHERE environment=:p1 AND request_key=:p2 AND source->>'$.kind'='enrollment_contact_prefill' AND source->>'$.contextHash'=:p3 AND used_by IS NOT NULL AND expires_at>:p4 ORDER BY expires_at DESC,id DESC LIMIT 5 FOR UPDATE",[env,browserKey(visitorId),hash(contexts[0]),clock])).rows;
  if(!entries.length)return null;
  const conversation=(await db.query('SELECT c.lead_id,i.external_id,i.data FROM whatsapp_conversations c JOIN whatsapp_identities i ON i.environment=c.environment AND i.id=c.identity_id WHERE c.environment=:p1 AND c.id=:p2 FOR SHARE',[env,context.conversation_id])).rows[0];
  if(!conversation?.lead_id)return null;
  const name=input.forAnother?input.contactName:input.name;
  if(!name?.trim())return null;
  for(const entry of entries){
    if(!alive(entry,clock)||entry.source?.conversationId!==context.conversation_id||!entry.source.encryptedContact||entry.used_by!==conversation.external_id)continue;
    let contact:Record<string,string>;try{contact=await encryption.open(env,entry.id,entry.source.encryptedContact);}catch{continue;}
    const phone=normalizeContactPhone(input.phone);
    // Meta's wa_id is already an international number without a plus sign.
    // Only this platform identifier gets the prefix; free-text input keeps its
    // existing country/format validation and cannot gain identity authority.
    const platformPhone=typeof conversation.data?.waId==='string'&&/^\d{6,20}$/.test(conversation.data.waId)?normalizeContactPhone('+'+conversation.data.waId):'';
    if(!phone||phone!==normalizeContactPhone(contact.phone)||phone!==platformPhone||contact.email&&contact.email.trim().toLowerCase()!==input.email)continue;
    const lead=await canonicalIdentity(db,conversation.lead_id),p=lead?.profile;
    if(!p||p.identityLifecycle==='pending'||p.email?.trim().toLowerCase()!==input.email||normalizeContactPhone(p.whatsapp)!==phone||enrollmentLearnerNameKey(p.fullName??'')!==enrollmentLearnerNameKey(name))continue;
    const conflicts=(await db.query("SELECT lead_id,candidate_id FROM identity_candidates WHERE (lead_id=:p1 OR candidate_id=:p1) AND decision IN ('pending','different','shared') FOR UPDATE",[lead.id])).rows;
    if(conflicts.length)return null;
    return lead;
  }
  return null;
}

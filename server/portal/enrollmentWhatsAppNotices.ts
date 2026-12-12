import {reportFailure} from '../failures.ts';
import {recordBillingSend} from './whatsappBilling.ts';
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {readWhatsAppSettings,whatsAppCredential,waEnvironment} from './whatsappSettings.ts';
import {enrollmentNoticeOrder,enrollmentNoticePhone,enrollmentNoticeHash} from './enrollmentWhatsAppConsent.ts';
import {readCredentialKeyring,sealCredential,openCredential} from './integrationCredentialCrypto.ts';
import {createOrderRecoveryToken,orderRecoveryPath} from './enrollmentOrderRecovery.ts';
import {contactStop} from '../../src/utils/contactPreferences.ts';
import {canonicalIdentity} from './identityConsolidation.ts';
import {readEnrollmentRules} from './enrollmentRules.ts';
import {enrollmentClassTitle} from '../../src/utils/enrollmentCatalog.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {customerWindow,advanceDelivery} from '../../src/utils/whatsapp.ts';
import {enrollmentWhatsAppKinds,enrollmentNoticeMessage,enrollmentNoticeTemplateValid,enrollmentNoticeLinkPattern,enrollmentNoticeUrl,type EnrollmentWhatsAppKind,type EnrollmentNoticeLanguage} from '../../src/utils/enrollmentWhatsAppNotifications.ts';
import {sendWhatsApp} from './whatsappDelivery.ts';
import {publishReceptionChange} from './receptionEvents.ts';
import {invalid} from './trustWorkflow.ts';
type Db={query:(sql:string,args?:any[])=>Promise<{rows:any[]}>};
type Transaction=<T>(work:(db:Db)=>Promise<T>)=>Promise<T>;
const scope=(id:string)=>({environment:waEnvironment(),type:'enrollment-whatsapp-notice',resource:id});
const seal=(id:string,value:any)=>sealCredential(readCredentialKeyring(),scope(id),'v1','notice',{value:JSON.stringify(value)});
const open=(id:string,value:string)=>JSON.parse(openCredential(readCredentialKeyring(),scope(id),'v1','notice',value).value);
const eventId=(kind:string,orderId:string,key:string)=>createHash('sha256').update(JSON.stringify([waEnvironment(),kind,orderId,key])).digest('hex');
const receiptKey=(id:string)=>'whatsapp:'+waEnvironment()+':'+id;
const noticeMessageId=(id:string)=>id.slice(0,8)+'-'+id.slice(8,12)+'-'+id.slice(12,16)+'-'+id.slice(16,20)+'-'+id.slice(20,32);
export async function enrollmentNoticePermissionReason(db:Db,order:any,settings:any){
 if(!settings.enrollmentNotices?.enabled)return 'disabled';
 const p=order?.data?.whatsappUpdates;
 if(!p||p.state!=='active')return p?.state==='revoked'?'permission_revoked':'permission_missing';
 if(p.phoneHash!==enrollmentNoticeHash(enrollmentNoticePhone(order.data.phone))||p.recipient?.waId!==enrollmentNoticePhone(order.data.phone)||p.phoneNumberId!==settings.phoneNumberId||p.wabaId!==settings.wabaId)return 'contact_changed';
 const lead=order.lead_id?await canonicalIdentity(db,order.lead_id):null;
 if(!lead)return 'contact_changed';
 const stopped=crmInstant(contactStop(lead.profile)?.at)?.getTime(),confirmed=crmInstant(p.confirmedAt)?.getTime();
 if(stopped&&(!confirmed||stopped>=confirmed))return 'contact_stopped';
 const permission=(await db.query("SELECT data,created_at FROM crm_facts WHERE kind='whatsapp.followup_permission' AND (lead_id=:p1 OR lead_id IN (SELECT id FROM portal_leads WHERE profile->>'$.identityMergedInto'=:p1)) ORDER BY created_at DESC,id DESC LIMIT 1",[lead.id])).rows[0];
 if(permission?.data?.allowed===false&&(!confirmed||(crmInstant(permission.created_at)?.getTime()??Infinity)>=confirmed))return 'contact_stopped';
 return undefined;
}
async function obsolete(db:Db,order:any,kind:string,key:string,clock:Date){
 if(kind==='seat_reserved'&&(order.state!=='awaiting_payment'||Number(order.received)>0||(crmInstant(order.deadline)?.getTime()??0)<=clock.getTime()))return true;
 if(kind==='proof_received'&&!['proof_review','partial'].includes(order.state))return true;
 if(kind==='payment_confirmed'&&(Number(order.received)<Number(order.price)||['refunding','refunded','ended'].includes(order.state)))return true;
 if(kind==='class_cancelled'&&order.class_state!=='cancelled')return true;
 if(kind==='transfer_invitation'){
  const invitation=(await db.query("SELECT state,expires_at FROM enrollment_transfer_invitations WHERE id=:p1 AND order_id=:p2",[key,order.id])).rows[0];
  if(invitation?.state!=='offered'||(crmInstant(invitation.expires_at)?.getTime()??0)<=clock.getTime())return true;
 }
 return false;
}
/** Called from the same business transaction as the existing email notice. No network here. */
export async function queueEnrollmentWhatsAppNotice(db:Db,kind:EnrollmentWhatsAppKind,orderId:string,key='',extra:any={},clock=new Date()){
 if(!enrollmentWhatsAppKinds.includes(kind)||key.startsWith('resend-'))return;
 const settings=await readWhatsAppSettings(db);if(!settings.enrollmentNotices?.enabled)return;
 const id=eventId(kind,orderId,key),eventKey=receiptKey(id);
 if((await db.query('SELECT event_key FROM enrollment_notification_receipts WHERE event_key=:p1',[eventKey])).rows.length)return;
 const order=await enrollmentNoticeOrder(db,orderId,true);if(!order)return;
 const permission=order.data?.whatsappUpdates;
 let reason=await enrollmentNoticePermissionReason(db,order,settings),state='suppressed',sealed:string|undefined,tokenHash:string|undefined,expiresAt:string|undefined;
 const lang:EnrollmentNoticeLanguage=['zh','id'].includes(order.attribution?.lang)?order.attribution.lang:'en';
 if(!reason&&await obsolete(db,order,kind,key,clock))reason='superseded';
 if(!reason){
  try{
   const rules=await readEnrollmentRules(db),hours=rules.emailSessionHours;
   const payment=kind==='seat_reserved'||kind==='subscription_confirmed'&&order.state==='awaiting_payment';
   const view=kind==='transfer_invitation'?'invitation':['refund_accepted','refund_recorded'].includes(kind)?'refund':'';
   const target=kind==='transfer_invitation'?key:'';
   const recovery=createOrderRecoveryToken(orderId,order.email,payment,view,target,clock.getTime(),hours);
   if(!recovery)throw Error('payload_unavailable');
   const token=randomBytes(32).toString('base64url'),link=id+'.'+token;
   const actionUrl=settings.enrollmentOrigin+'/go/enrollment/notice/'+link;
   const text=enrollmentNoticeMessage(kind,{orderCode:orderId.slice(0,8).toUpperCase(),className:enrollmentClassTitle({...order.class_data,id:order.class_id},lang),
    orderState:order.state,price:Math.max(0,Number(order.price)-Number(order.received)),received:Number(order.received),deadline:order.deadline,firstLesson:order.class_data.firstLesson,timeZone:order.class_data.timeZone,
    ...(typeof extra.replyBy==='string'?{replyBy:extra.replyBy}:{}),...(Number.isSafeInteger(extra.installment)?{installment:extra.installment}:{}),...(Number.isSafeInteger(extra.expected)?{expected:extra.expected}:{})},lang);
   sealed=seal(id,{...text,actionUrl,buttonValue:link,recoveryPath:orderRecoveryPath(orderId,lang,recovery,false,{payment,view,target}),recipient:permission.recipient});
   tokenHash=enrollmentNoticeHash(token);expiresAt=new Date(clock.getTime()+hours*3600000).toISOString();state='queued';
  }catch(error){reportFailure('enrollment.notice_payload_failed',error);reason='payload_unavailable';state='failed';}
 }
 const payload={version:1,environment:waEnvironment(),id,kind,key,orderId,classId:order.class_id,occurredAt:clock.toISOString(),language:lang,
  consentId:permission?.id??null,phoneHash:permission?.phoneHash??null,conversationId:permission?.conversationId??null,
  mode:settings.mode,settingsRevision:settings.revision,origin:settings.enrollmentOrigin,...(sealed?{sealed,tokenHash,expiresAt}:{}),...(reason?{reason}:{})};
 if(kind==='payment_confirmed'&&state==='queued')await db.query("UPDATE enrollment_notification_receipts SET state='cancelled',payload=JSON_SET(payload,'$.reason','superseded') WHERE channel='whatsapp' AND subject_id=:p1 AND payload->>'$.environment'=:p2 AND kind IN ('seat_reserved','proof_received','subscription_confirmed') AND state='queued'",[orderId,waEnvironment()]);
 await db.query("INSERT INTO enrollment_notification_receipts(event_key,channel,kind,subject_id,payload,state,recorded_at) VALUES(:p1,'whatsapp',:p2,:p3,:p4,:p5,:p6) ON DUPLICATE KEY UPDATE event_key=event_key",[eventKey,kind,orderId,payload,state,clock]);
}
/** Relay GET is read-only. Recovery still requires the existing explicit, single-order POST. */
export async function enrollmentWhatsAppNoticeDestination(db:Db,link:unknown,clock=new Date()){
 const parts=typeof link==='string'?enrollmentNoticeLinkPattern.exec(link):null;if(!parts)invalid('enrollment_access_link_invalid',410);
 const row=(await db.query("SELECT * FROM enrollment_notification_receipts WHERE event_key=:p1 AND channel='whatsapp'",[receiptKey(parts![1])])).rows[0],p=row?.payload;
 const expected=p?.tokenHash;
 if(!p||p.environment!==waEnvironment()||typeof expected!=='string'||!/^[a-f0-9]{64}$/.test(expected)||!timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(enrollmentNoticeHash(parts![2]),'hex'))||!['sending','accepted','sent','delivered','read','unknown','simulated'].includes(row.state)||(crmInstant(p.expiresAt)?.getTime()??0)<=clock.getTime())invalid('enrollment_access_link_invalid',410);
 const order=await enrollmentNoticeOrder(db,row.subject_id);if(!order||p.phoneHash!==enrollmentNoticeHash(enrollmentNoticePhone(order.data.phone)))invalid('enrollment_access_link_invalid',410);
 let content:any;try{content=open(p.id,p.sealed);}catch{invalid('enrollment_access_link_invalid',410);}
 if(typeof content.recoveryPath!=='string'||!content.recoveryPath.startsWith('/enrollment/recover?'))invalid('enrollment_access_link_invalid',410);
 return content.recoveryPath as string;
}
export async function dispatchEnrollmentWhatsAppNotices({transaction,request=fetch,clock=new Date()}:{transaction:Transaction;request?:typeof fetch;clock?:Date}){
 const env=waEnvironment();
 const claim=await transaction(async db=>{
  const interrupted=(await db.query("SELECT event_key,subject_id FROM enrollment_notification_receipts WHERE channel='whatsapp' AND payload->>'$.environment'=:p1 AND state='sending' AND payload->>'$.startedAt'<:p2 ORDER BY subject_id,event_key",[env,new Date(clock.getTime()-60000).toISOString()])).rows;
  for(const stale of interrupted){await enrollmentNoticeOrder(db,stale.subject_id,true);await db.query("UPDATE enrollment_notification_receipts SET state='unknown',payload=JSON_SET(payload,'$.reason','transport_result_unknown') WHERE event_key=:p1 AND state='sending' AND payload->>'$.startedAt'<:p2",[stale.event_key,new Date(clock.getTime()-60000).toISOString()]);}
  const candidate=(await db.query("SELECT event_key,subject_id FROM enrollment_notification_receipts WHERE channel='whatsapp' AND payload->>'$.environment'=:p1 AND state='queued' AND (payload->>'$.retryAt' IS NULL OR payload->>'$.retryAt'<=:p2) ORDER BY recorded_at,event_key LIMIT 1",[env,clock.toISOString()])).rows[0];
  if(!candidate)return;
  await enrollmentNoticeOrder(db,candidate.subject_id,true);
  const row=(await db.query('SELECT * FROM enrollment_notification_receipts WHERE event_key=:p1 FOR UPDATE',[candidate.event_key])).rows[0];if(row?.state!=='queued')return;
  await db.query("UPDATE enrollment_notification_receipts SET state='sending',payload=JSON_SET(payload,'$.startedAt',:p2,'$.attempts',COALESCE(payload->'$.attempts',0)+1) WHERE event_key=:p1",[row.event_key,clock.toISOString()]);return row.event_key;
 });
 if(!claim)return;
 const result=await transaction(async db=>{
  const settings=await readWhatsAppSettings(db,true),hint=(await db.query('SELECT subject_id FROM enrollment_notification_receipts WHERE event_key=:p1',[claim])).rows[0];if(!hint)return;
  const order=await enrollmentNoticeOrder(db,hint.subject_id,true),row=(await db.query('SELECT * FROM enrollment_notification_receipts WHERE event_key=:p1 FOR UPDATE',[claim])).rows[0];if(row?.state!=='sending')return;
  const p=row.payload;let state='cancelled',reason:string|undefined,providerId:string|undefined,retryAt:string|null=null,content:any,attempted=false;
  if(!order)reason='contact_changed';
  else if(settings.revision!==p.settingsRevision||settings.mode!==p.mode||settings.enrollmentOrigin!==p.origin)reason='settings_changed';
  else reason=await enrollmentNoticePermissionReason(db,order,settings);
  if(!reason&&(order.data.whatsappUpdates.id!==p.consentId||order.class_id!==p.classId||await obsolete(db,order,p.kind,p.key,clock)))reason='superseded';
  if(!reason&&(crmInstant(p.expiresAt)?.getTime()??0)<=clock.getTime())reason='link_expired';
  if(!reason){try{content=open(p.id,p.sealed);if(!enrollmentNoticeUrl(settings.enrollmentOrigin,content.actionUrl)||content.recipient.waId!==enrollmentNoticePhone(order.data.phone))throw Error();}catch(error){reportFailure('enrollment.notice_unreadable',error);reason='payload_unavailable';state='failed';}}
  if(!reason){
   const permission=order.data.whatsappUpdates,conversation=permission.conversationId?(await db.query('SELECT id,last_inbound_at FROM whatsapp_conversations WHERE environment=:p1 AND id=:p2',[env,permission.conversationId])).rows[0]:null;
   const isWindow=customerWindow(conversation?.last_inbound_at,clock.getTime());
   const selected=settings.enrollmentNotices!.templates[p.language as EnrollmentNoticeLanguage];
   let template:any;
   if(!isWindow){template=(await db.query("SELECT data FROM whatsapp_templates WHERE environment=:p1 AND name=:p2 AND language=:p3 AND status='APPROVED' AND category='UTILITY'",[env,selected.name,selected.language])).rows[0];if(!enrollmentNoticeTemplateValid(template?.data,settings.enrollmentOrigin,p.language))reason='template_unavailable';}
   if(!reason){
    if(settings.mode==='simulation')state='simulated';
    else if(settings.mode==='test'&&!settings.testRecipients.includes(content.recipient.waId)&&!settings.testRecipients.includes(content.recipient.bsuid)){state='failed';reason='test_recipient_not_allowed';}
    else if(env!=='prod'&&settings.mode==='live'){state='failed';reason='live_requires_production';}
    else{const credential=await whatsAppCredential(db,settings);if(!credential?.accessToken){state='failed';reason='credential_unavailable';}else{
     attempted=true;const outcome=await sendWhatsApp(settings,credential,content.recipient,{id:'enrollment:'+p.id,body:content.body,kind:'text',data:{enrollmentNotice:{actionUrl:content.actionUrl,button:content.button},...(!isWindow?{template:{...selected,parameters:content.parameters,buttonValue:content.buttonValue}}:{})}},request);
     ({state,reason,providerId}=outcome);if(outcome.retryable&&Number(p.attempts)<3){state='queued';retryAt=new Date(clock.getTime()+60000*2**Number(p.attempts)).toISOString();}
    }}
    if(attempted||state==='simulated')await recordBillingSend(db,settings,{id:noticeMessageId(p.id),actor:'enrollment'}, {id:permission.conversationId},content.recipient,state,providerId,clock,isWindow?'service':(await db.query('SELECT category FROM whatsapp_templates WHERE environment=:p1 AND name=:p2 AND language=:p3',[env,selected.name,selected.language])).rows[0]?.category?.toLowerCase()??'utility');
    if(permission.conversationId&&(attempted||state==='simulated')){
     await db.query("INSERT INTO whatsapp_messages(environment,id,conversation_id,provider_id,request_id,direction,actor,kind,body,state,data,created_at) VALUES(:p1,:p2,:p3,:p4,:p5,'out','enrollment','text',:p6,:p7,:p8,:p9) ON DUPLICATE KEY UPDATE state=:p7,provider_id=COALESCE(provider_id,:p4),data=:p8",[env,noticeMessageId(p.id),permission.conversationId,providerId??null,'enrollment:'+p.id,content.body,state==='queued'?'failed':state,{purpose:'enrollment_notice',noticeKind:p.kind,noticeKey:claim,buttonLabel:content.button,orderId:order.id},clock]);
     await db.query('UPDATE whatsapp_conversations SET updated_at=:p3 WHERE environment=:p1 AND id=:p2',[env,permission.conversationId,clock]);
    }
   }
  }
  await db.query("UPDATE enrollment_notification_receipts SET state=:p2,payload=JSON_SET(payload,'$.reason',:p3,'$.providerId',:p4,'$.retryAt',:p5) WHERE event_key=:p1",[claim,state,reason??null,providerId??null,retryAt]);
  return {eventKey:claim,state,reason,conversationId:order?.data?.whatsappUpdates?.conversationId};
 });
 if(result?.conversationId)publishReceptionChange('whatsapp',result.conversationId);return result;
}
/** Provider receipts can resolve an unknown result; they never create another send. */
export async function receiveEnrollmentWhatsAppNoticeStatus(db:Db,status:any,clock=new Date()){
 const callback=typeof status.biz_opaque_callback_data==='string'?/^enrollment:([a-f0-9]{64})$/.exec(status.biz_opaque_callback_data):null;
 const rows=callback?(await db.query("SELECT * FROM enrollment_notification_receipts WHERE event_key=:p1 AND channel='whatsapp' FOR UPDATE",[receiptKey(callback[1])])).rows:
  (await db.query("SELECT * FROM enrollment_notification_receipts WHERE channel='whatsapp' AND payload->>'$.environment'=:p1 AND payload->>'$.providerId'=:p2 FOR UPDATE",[waEnvironment(),status.id])).rows;
 const row=rows[0];if(!row||row.payload.environment!==waEnvironment()||!['sending','accepted','sent','delivered','read','unknown'].includes(row.state)||row.payload.providerId&&row.payload.providerId!==status.id)return;
 const next=advanceDelivery(row.state,status.status);
 await db.query("UPDATE enrollment_notification_receipts SET state=:p2,payload=JSON_SET(payload,'$.providerId',:p3,'$.receiptAt',:p4,'$.receiptStatus',:p5) WHERE event_key=:p1",[row.event_key,next,status.id,clock.toISOString(),status.status]);
 await db.query("UPDATE whatsapp_messages SET state=:p3,provider_id=COALESCE(provider_id,:p4) WHERE environment=:p1 AND id=:p2 AND actor='enrollment'",[waEnvironment(),noticeMessageId(row.payload.id),next,status.id]);
 return {handled:true,messageId:noticeMessageId(row.payload.id),conversationId:row.payload.conversationId as string|undefined};
}

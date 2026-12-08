import {createHash,randomUUID} from 'node:crypto';
import {readWhatsAppSettings,waEnvironment} from './whatsappSettings.ts';
import {canonicalIdentity,lockIdentityRegistry} from './identityConsolidation.ts';
import {invalid,normalizeContactPhone} from './trustWorkflow.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {enrollmentNoticePermissionText,parseEnrollmentNoticePermission,type EnrollmentNoticeLanguage} from '../../src/utils/enrollmentWhatsAppNotifications.ts';
type Db={query:(sql:string,args?:any[])=>Promise<{rows:any[]}>};
export const enrollmentNoticeHash=(v:string)=>createHash('sha256').update(v).digest('hex');
const browserKey=(v:string)=>enrollmentNoticeHash('enrollment-whatsapp-updates:'+v);
export const enrollmentNoticePhone=(v:unknown)=>typeof v==='string'?normalizeContactPhone(v)?.replace(/\D/g,'')??'':'';
export async function enrollmentNoticeOrder(db:Db,id:string,lock=false){
 return (await db.query(`SELECT o.*,e.data AS class_data,e.state AS class_state,a.attribution,r.lead_id,
  DATE_FORMAT(o.payment_due_at,'%Y-%m-%dT%H:%i:%sZ') AS deadline
  FROM enrollment_orders o JOIN enrollment_classes e ON e.id=o.class_id
  LEFT JOIN enrollment_record_attribution a ON a.kind='order' AND a.record_id=o.id
  LEFT JOIN enrollment_customer_records r ON r.kind='order' AND r.record_id=o.id WHERE o.id=:p1${lock?' FOR UPDATE':''}`,[id])).rows[0];
}
/** Scoped to one explicitly authorized order. This never grants email-wide or old-order access. */
export async function prepareEnrollmentWhatsAppPermission(db:Db,orderId:string,visitorId:string,input:any,clock=new Date()){
 if(typeof input?.nonce!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(input.nonce))invalid('whatsapp_enrollment_permission_invalid');
 const settings=await readWhatsAppSettings(db),number=enrollmentNoticePhone(settings.displayNumber);
 if(!settings.enrollmentNotices?.enabled||!settings.phoneNumberId||!/^\d{6,20}$/.test(number))invalid('whatsapp_enrollment_unavailable',409);
 const order=await enrollmentNoticeOrder(db,orderId,true),phone=enrollmentNoticePhone(order?.data?.phone);
 if(!order||!/^\d{6,20}$/.test(phone))invalid('whatsapp_enrollment_contact_invalid',409);
 const id=enrollmentNoticeHash(input.nonce),requestKey=browserKey(visitorId),env=waEnvironment();
 const old=(await db.query('SELECT * FROM whatsapp_entries WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,id])).rows[0];
 const phoneHash=enrollmentNoticeHash(phone),lang:EnrollmentNoticeLanguage=['zh','id'].includes(input.language)?input.language:'en';
 if(old&&(old.request_key!==requestKey||old.phone_number_id!==settings.phoneNumberId||old.source?.kind!=='enrollment_order_notices'||old.source.orderId!==orderId||old.source.phoneHash!==phoneHash||(crmInstant(old.expires_at)?.getTime()??0)<=clock.getTime()))invalid('whatsapp_enrollment_permission_invalid',409);
 if(!old){
  const recent=Number((await db.query('SELECT COUNT(*) AS n FROM whatsapp_entries WHERE environment=:p1 AND request_key=:p2 AND created_at>:p3',[env,requestKey,new Date(clock.getTime()-60000)])).rows[0]?.n??0);
  if(recent>=5)invalid('whatsapp_enrollment_permission_wait',429);
  await db.query('INSERT INTO whatsapp_entries(environment,id,phone_number_id,request_key,source,used_by,expires_at,created_at) VALUES(:p1,:p2,:p3,:p4,:p5,NULL,:p6,:p7)',[env,id,settings.phoneNumberId,requestKey,{kind:'enrollment_order_notices',orderId,phoneHash,language:lang,version:1},new Date(clock.getTime()+600000),clock]);
 }
 const url=new URL('https://wa.me/'+number);url.searchParams.set('text',enrollmentNoticePermissionText(input.nonce,lang));
 return {state:'pending',href:url.href};
}
export async function readEnrollmentWhatsAppPermission(db:Db,orderId:string){
 const settings=await readWhatsAppSettings(db),order=await enrollmentNoticeOrder(db,orderId),permission=order?.data?.whatsappUpdates;
 if(!order)invalid('enrollment_order_not_found',404);
 const recent=(await db.query("SELECT kind,state,recorded_at,NULLIF(payload->>'$.reason','null') AS reason FROM enrollment_notification_receipts WHERE channel='whatsapp' AND subject_id=:p1 AND payload->>'$.environment'=:p2 ORDER BY recorded_at DESC,event_key DESC LIMIT 5",[orderId,waEnvironment()])).rows;
 const {enrollmentNoticePermissionReason}=await import('./enrollmentWhatsAppNotices.ts');
 const reason=permission?.state==='active'?await enrollmentNoticePermissionReason(db,order,settings):undefined;
 const active=permission?.state==='active'&&permission.phoneHash===enrollmentNoticeHash(enrollmentNoticePhone(order.data.phone))&&(!reason||reason==='disabled');
 return {available:settings.enrollmentNotices?.enabled===true&&!!settings.phoneNumberId&&!!settings.displayNumber,state:active?'active':permission?.state==='revoked'||reason==='contact_stopped'?'revoked':'off',recent:recent.map(r=>({kind:r.kind,state:r.state,at:r.recorded_at,reason:r.reason??undefined}))};
}
export async function revokeEnrollmentWhatsAppPermission(db:Db,orderId:string,clock=new Date()){
 const order=await enrollmentNoticeOrder(db,orderId,true);if(!order)invalid('enrollment_order_not_found',404);
 const current=order.data?.whatsappUpdates;
 if(current?.state==='active'){
  await db.query("UPDATE enrollment_orders SET data=JSON_SET(data,'$.whatsappUpdates',CAST(:p2 AS JSON)) WHERE id=:p1",[orderId,JSON.stringify({...current,state:'revoked',revokedAt:clock.toISOString()})]);
  await db.query("UPDATE enrollment_notification_receipts SET state='cancelled',payload=JSON_SET(payload,'$.reason','permission_revoked') WHERE channel='whatsapp' AND subject_id=:p1 AND payload->>'$.environment'=:p2 AND state='queued'",[orderId,waEnvironment()]);
  await db.query("INSERT INTO portal_audit(actor,action,data) VALUES('visitor','enrollment.whatsapp.revoked',:p1)",[{environment:waEnvironment(),orderId,version:1}]);
 }
 return readEnrollmentWhatsAppPermission(db,orderId);
}
/** Runs only inside the signature-verified webhook transaction, after WABA/number checks. */
export async function confirmEnrollmentWhatsAppPermission(db:Db,message:any,sender:{key:string;bsuid?:string;waId?:string},phoneId:string,clock=new Date()){
 const nonce=parseEnrollmentNoticePermission(message?.text?.body);if(!nonce)return null;
 const env=waEnvironment(),id=enrollmentNoticeHash(nonce);
 const hint=(await db.query('SELECT * FROM whatsapp_entries WHERE environment=:p1 AND id=:p2',[env,id])).rows[0];
 if(hint?.source?.kind!=='enrollment_order_notices')return {handled:true};
 // Global identity lock precedes order/entry locks, matching enrollment and ordinary inbound processing.
 await lockIdentityRegistry(db);
 const order=await enrollmentNoticeOrder(db,hint.source.orderId,true);
 const entry=(await db.query('SELECT * FROM whatsapp_entries WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,id])).rows[0];
 const at=Number(message.timestamp)*1000,phone=enrollmentNoticePhone(order?.data?.phone),settings=await readWhatsAppSettings(db);
 if(!settings.enrollmentNotices?.enabled||settings.phoneNumberId!==phoneId||!order||!entry||entry.used_by||entry.phone_number_id!==phoneId||entry.source?.kind!=='enrollment_order_notices'||entry.source.orderId!==order.id||
  (crmInstant(entry.expires_at)?.getTime()??0)<=clock.getTime()||!Number.isFinite(at)||at<Math.floor((crmInstant(entry.created_at)?.getTime()??Infinity)/1000)*1000||at>clock.getTime()+300000||
  !/^\d{6,20}$/.test(sender.waId??'')||sender.waId!==phone||entry.source.phoneHash!==enrollmentNoticeHash(phone))return {handled:true};
 const existing=order.data?.whatsappUpdates;
 const root=order.lead_id?await canonicalIdentity(db,order.lead_id):null;
 if(!root)return {handled:true};
 const {enrollmentNoticePermissionReason}=await import('./enrollmentWhatsAppNotices.ts');
 const active=existing?.state==='active'&&existing.phoneHash===entry.source.phoneHash&&existing.phoneNumberId===phoneId&&!await enrollmentNoticePermissionReason(db,order,settings);
 const identities=(await db.query("SELECT * FROM whatsapp_identities WHERE environment=:p1 AND business_id=:p2 AND (external_id=:p3 OR external_id=:p4 OR data->>'$.waId'=:p4) FOR UPDATE",[env,settings.businessId,sender.key,sender.waId])).rows;
 let identity=identities.find(i=>i.external_id===sender.key)??identities.find(i=>i.external_id===sender.waId&&!i.data?.bsuid),conversation:any;
 if(!identity){
  const identityId=randomUUID();await db.query('INSERT INTO whatsapp_identities(environment,id,business_id,external_id,lead_id,data,created_at) VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7)',[env,identityId,settings.businessId,sender.key,root.id,{...sender,binding:'order_contact_confirmed'},clock]);identity={id:identityId,lead_id:root.id};
 }
 const identityRoot=await canonicalIdentity(db,identity.lead_id);
 if(identityRoot?.id===root.id){
  conversation=(await db.query('SELECT * FROM whatsapp_conversations WHERE environment=:p1 AND identity_id=:p2 FOR UPDATE',[env,identity.id])).rows[0];
  if(!conversation){conversation={id:randomUUID()};await db.query("INSERT INTO whatsapp_conversations(environment,id,identity_id,lead_id,control,owner_id,revision,last_inbound_at,updated_at,source) VALUES(:p1,:p2,:p3,:p4,'ai',NULL,0,:p5,:p6,:p7)",[env,conversation.id,identity.id,root.id,new Date(at),clock,{first:{kind:'order_update_permission'},last:{kind:'order_update_permission'}}]);}
 }
 const consent=active?existing:{version:1,state:'active',id:randomUUID(),confirmedAt:clock.toISOString(),phoneHash:entry.source.phoneHash,phoneNumberId:phoneId,wabaId:settings.wabaId,recipient:{waId:sender.waId,...(sender.bsuid?{bsuid:sender.bsuid}:{})},conversationId:conversation?.id??null,evidenceId:message.id,language:entry.source.language};
 await db.query('UPDATE whatsapp_entries SET used_by=:p3 WHERE environment=:p1 AND id=:p2',[env,id,sender.key]);
 if(!active){
  await db.query("UPDATE enrollment_orders SET data=JSON_SET(data,'$.whatsappUpdates',CAST(:p2 AS JSON)) WHERE id=:p1",[order.id,JSON.stringify(consent)]);
  await db.query("INSERT INTO portal_audit(actor,action,data) VALUES('visitor','enrollment.whatsapp.confirmed',:p1)",[{environment:env,orderId:order.id,version:1,consentId:consent.id,entryId:id}]);
 }
 let messageId:string|undefined;
 if(conversation){
  messageId=randomUUID();await db.query("INSERT INTO whatsapp_messages(environment,id,conversation_id,provider_id,request_id,direction,actor,kind,body,state,data,created_at) VALUES(:p1,:p2,:p3,:p4,NULL,'in','customer','text',:p5,'received',:p6,:p7)",[env,messageId,conversation.id,message.id,message.text.body,{purpose:'enrollment_notice_permission',orderId:order.id},new Date(at)]);
  await db.query('UPDATE whatsapp_conversations SET last_inbound_at=GREATEST(last_inbound_at,:p3) WHERE environment=:p1 AND id=:p2',[env,conversation.id,new Date(at)]);
 }
 if(!active){const {queueEnrollmentWhatsAppNotice}=await import('./enrollmentWhatsAppNotices.ts');await queueEnrollmentWhatsAppNotice(db,'subscription_confirmed',order.id,consent.id,{},clock);}
 return {handled:true,conversationId:conversation?.id,messageId};
}

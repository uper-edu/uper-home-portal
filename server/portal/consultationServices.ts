import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {consultationHash,isConsultationPreferenceOffer,readConsultationRecord,readConsultationSettings,scopedConsultationInvitation,type ConsultationDb,type ConsultationChannel,type ConsultationRecord} from './consultationRecords.ts';
import type {ConsultationDecision} from '../../src/utils/consultationRecord.ts';
import {waEnvironment} from './whatsappSettings.ts';
import {validContactEmail} from '../../src/utils/contactEmail.ts';
import {parseContactPhone} from '../../src/utils/contactPhone.ts';
import {emailLanguageChoice} from '../../src/utils/mailBrand.ts';
import {consultationEmailLink} from './consultationEmailLink.ts';
import {portalPublicOrigin} from './enrollmentEmail.ts';
import {readMailBrandSettings} from './mailBrandSettings.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {consultationMaterial} from './consultationEmail.ts';
import {whatsAppClassSummary} from '../../src/utils/classMessageSummary.ts';
import {enrollmentFixedLessonDuration} from '../../src/utils/enrollmentCatalog.ts';
const fail=(code:string,status=400):never=>{throw Object.assign(Error(code),{status});};
const tokenHash=(token:string)=>createHash('sha256').update(token).digest('hex');
const inChatMaterial=(row:any):string|undefined=>['summary','comparison'].includes(row.kind)&&row.state==='completed'&&row.delivery_channel==='current'&&typeof row.data?.material==='string'?row.data.material:undefined;
const publicOffer=(row:any)=>({id:row.id,kind:row.kind,state:row.state,reason:row.data?.proposal?.reason??'',channel:row.delivery_channel,requestedAt:row.requested_at,recipient:row.recipient,confirmation:row.data?.confirmationState??null,material:inChatMaterial(row)});
const supersededOffer=(record:ConsultationRecord,row:any)=>row.state==='superseded'||(
 record.channel==='web'&&isConsultationPreferenceOffer(row.kind)&&['offered','declined','stopped'].includes(row.state)&&
 ((row.data?.watchRevision??0)!==(record.data.watchRevision??0)||(row.data?.subjectRevision??0)!==(record.data.subjectRevision??0)));
/** Conversation ownership is checked by the caller; no contact or customer history lookup. */
export async function consultationServiceView(db:ConsultationDb,channel:ConsultationChannel,id:string){
 const record=await readConsultationRecord(db,channel,id);if(!record)return {offers:[],invitation:'none'};
 const rows=(await db.query('SELECT * FROM consultation_service_requests WHERE environment=:p1 AND record_id=:p2 ORDER BY created_at,id',[waEnvironment(),record.id])).rows;
 const {settings:brand}=await readMailBrandSettings(db);
 return {offers:rows.filter(row=>!supersededOffer(record,row)).map(publicOffer),invitation:record.data.invitation?.state??'none',emailLanguage:emailLanguageChoice({saved:record.data.communication?.explicit?record.data.communication.language:undefined,conversation:record.data.communication?.language,fallback:brand.defaultLanguage}).language};
}
/** Explicit purpose is required even if the platform already knows a phone number.
 * A submitted email is not verified identity or permission to access any CRM/order record.
 */
export async function actOnConsultationService(db:ConsultationDb,channel:ConsultationChannel,id:string,offerId:string,body:any,clock=new Date()){
 const env=waEnvironment(),record=await readConsultationRecord(db,channel,id,true);if(!record)fail('consultation_unavailable',404);
 const offer=(await db.query('SELECT * FROM consultation_service_requests WHERE environment=:p1 AND record_id=:p2 AND id=:p3 FOR UPDATE',[env,record.id,offerId])).rows[0];
 if(!offer)fail('consultation_offer_unavailable',404);
 if(!body||!['accept','decline','stop'].includes(body.action)||typeof body.requestId!=='string'||!/^[a-zA-Z0-9:_-]{12,100}$/.test(body.requestId))fail('consultation_request_invalid');
 if(supersededOffer(record,offer))fail('consultation_offer_superseded',409);
 const fingerprint=consultationHash([body.action,body.channel,body.recipient,body.purpose,body.language,body.emailLanguage]);
 if(offer.request_id===body.requestId){if(offer.data?.fingerprint!==fingerprint)fail('consultation_request_changed',409);return publicOffer(offer);}
 if(body.action==='decline'&&offer.state==='declined'||body.action==='stop'&&record.data.invitation?.state==='stopped')return publicOffer(offer);
 if(body.action==='decline'||body.action==='stop'){
  const state=body.action==='stop'?'stopped':'declined';
  // Withdrawal changes permission, never erases a known/unknown delivery outcome.
  const nextState=['offered','requested','queued','confirm_pending','failed','cancelled','declined','stopped'].includes(offer.state)?state:offer.state;
  await db.query('UPDATE consultation_service_requests SET state=:p3,request_id=:p4,data=:p5,updated_at=:p6 WHERE environment=:p1 AND id=:p2',[env,offer.id,nextState,body.requestId,{...offer.data,fingerprint,contactStopped:state==='stopped'},clock]);
  record.data.invitation={state,at:clock.toISOString(),offerId};
  await db.query('UPDATE consultation_records SET data=:p3,revision=revision+1,updated_at=:p4 WHERE environment=:p1 AND id=:p2',[env,record.id,record.data,clock]);
  // Stopping contact cancels all unsent services for this conversation. It does
  // not change another customer sharing the supplied email address.
  if(state==='stopped'){
   await db.query("UPDATE consultation_service_requests SET state='stopped',updated_at=:p3 WHERE environment=:p1 AND record_id=:p2 AND state IN ('offered','requested','queued','confirm_pending')",[env,record.id,clock]);
   await db.query("UPDATE consultation_subscriptions SET state='stopped',updated_at=:p3 WHERE environment=:p1 AND record_id=:p2",[env,record.id,clock]);
  }
  await db.query('INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)',['visitor','consultation.service.'+state,{environment:env,recordId:record.id,offerId:offer.id,kind:offer.kind}]);
  return {id:offer.id,kind:offer.kind,state};
 }
 if(['stopped','declined'].includes((await scopedConsultationInvitation(db,record)).state)&&body.reopen!==true)fail('consultation_contact_stopped',409);
 if(['requested','queued','confirm_pending','sending','accepted','simulated','unknown','completed','reply_saved','delivered'].includes(offer.state))return publicOffer(offer);
 if(offer.state==='stopped'&&body.reopen!==true)fail('consultation_contact_stopped',409);
 const settings=await readConsultationSettings(db);if(!settings.services.includes(offer.kind))fail('consultation_service_unavailable',409);
 if(body.purpose!==offer.kind||!['email','whatsapp','current'].includes(body.channel))fail('consultation_purpose_required');
 let recipient:string|null=null;
 if(body.channel==='email'){if(!validContactEmail(body.recipient))fail('consultation_email_invalid');recipient=body.recipient.trim().toLowerCase();}
 if(body.channel==='whatsapp'){
  if(channel==='whatsapp'){
   const identity=(await db.query('SELECT i.data,i.external_id FROM whatsapp_conversations c JOIN whatsapp_identities i ON i.environment=c.environment AND i.id=c.identity_id WHERE c.environment=:p1 AND c.id=:p2',[env,id])).rows[0];
   recipient=identity?.data?.waId??identity?.data?.bsuid??identity?.external_id;
   if(!recipient)fail('consultation_route_unavailable',409);
  }else{const phone=parseContactPhone(body.recipient);if(!phone)fail('consultation_phone_invalid');recipient=phone.number;}
 }
 if(offer.kind==='newsletter'&&body.channel!=='email')fail('consultation_email_required');
 if(body.emailLanguage!==undefined&&!['en','id','zh'].includes(body.emailLanguage))fail('consultation_language_invalid');
 const {settings:brand}=await readMailBrandSettings(db);
 const communication=record.data.communication;
 const sameRecipient=!!recipient&&typeof communication?.ownerEmail==='string'&&communication.ownerEmail.trim().toLowerCase()===recipient;
 const languageChoice=emailLanguageChoice({explicit:body.emailLanguage,saved:sameRecipient&&communication?.explicit?communication.language:undefined,
  conversation:sameRecipient&&!communication?.explicit?communication?.language:undefined,fallback:brand.defaultLanguage,allowChinese:true});
 const lang=languageChoice.language;
 const data:Record<string,any>={...offer.data,fingerprint,permission:{purpose:offer.kind,origin:'explicit_customer_action',at:clock.toISOString(),verified:false},language:lang,languageChoice,deliveryMode:settings.deliveryMode};
 let state=offer.kind==='class_watch'||offer.kind==='answer'?'requested':settings.deliveryMode==='simulation'?'simulated':'queued';
 if(body.channel==='current'||body.channel==='whatsapp')state='requested';
 if(channel==='web'&&body.channel==='current'&&['summary','comparison'].includes(offer.kind)){
  if((offer.data?.subjectRevision??0)!==(record.data.subjectRevision??0))fail('consultation_offer_unavailable',409);
  const displayLanguage=body.language==='zh'||body.language==='id'?body.language:'en';
  if(offer.kind==='summary')data.material=consultationMaterial(record,displayLanguage);
  else{
   const ids:string[]=offer.data?.proposal?.classIds??[];
   if(ids.length<2||new Set(ids).size!==ids.length)fail('consultation_offer_unavailable',409);
   const {readPublicEnrollmentClasses}=await import('./enrollmentCatalog.ts');
   const classes=await readPublicEnrollmentClasses(db,{classIds:ids,includeAvailability:false,summaryOnly:true});
   data.material=ids.map(classId=>{
    const row=classes.find(option=>option.id===classId)??fail('consultation_comparison_changed',409);
    return whatsAppClassSummary(row,displayLanguage)+'\n'+enrollmentFixedLessonDuration(row.sessions,row.minutes,displayLanguage);
   }).join('\n\n');
  }
  state='completed';
 }
 if(body.channel==='email'){
  const {enrollmentMailDelivery}=await import('./enrollmentMail.ts');data.mailDelivery=await enrollmentMailDelivery(db);
  if(settings.deliveryMode==='configured'&&data.mailDelivery.mode==='disabled')state='requested';
 }
 if(offer.kind==='newsletter'){
  const contactHash=consultationHash(['consultation-subscription-v3',env,recipient]);
  const confirmation=randomBytes(32).toString('hex'),unsubscribe=randomBytes(32).toString('hex');
  await db.query(`INSERT INTO consultation_subscriptions(environment,id,record_id,contact_hash,recipient,state,confirmation_digest,unsubscribe_digest,data,created_at,updated_at)
   VALUES(:p1,:p2,:p3,:p4,:p5,'pending',:p6,:p7,:p8,:p9,:p9) ON DUPLICATE KEY UPDATE id=id`,
   [env,randomUUID(),record.id,contactHash,recipient,tokenHash(confirmation),tokenHash(unsubscribe),{purpose:'course_updates',requestedAt:clock.toISOString(),language:lang},clock]);
  const previous=(await db.query('SELECT * FROM consultation_subscriptions WHERE environment=:p1 AND contact_hash=:p2 FOR UPDATE',[env,contactHash])).rows[0];
  // Someone typing another person's existing address may not read, overwrite or cancel it.
  if(previous.record_id!==record.id)fail('consultation_confirmation_required',409);
  const {sealMetaData}=await import('./metaConversions.ts');
  if(previous.state!=='confirmed')await db.query("UPDATE consultation_subscriptions SET state='pending',confirmation_digest=:p3,unsubscribe_digest=:p4,data=:p5,created_at=:p6,updated_at=:p6 WHERE environment=:p1 AND id=:p2",[env,previous.id,tokenHash(confirmation),tokenHash(unsubscribe),{purpose:'course_updates',requestedAt:clock.toISOString(),language:lang,languageChoice,managementPayload:sealMetaData(env,previous.id,{unsubscribe})},clock]);
  data.confirmationState=previous.state==='confirmed'?'confirmed':'pending';data.confirmationPayload=sealMetaData(env,offer.id,{confirmation,unsubscribe});state=previous.state==='confirmed'?'confirmed':'confirm_pending';
 }
 if(body.channel==='email'&&['summary','comparison'].includes(offer.kind)){const origin=portalPublicOrigin();if(origin)data.catalogueUrl=await consultationEmailLink(db,record,offer.id,lang,origin,offer.data?.proposal?.classIds??[]);}
 await db.query('UPDATE consultation_service_requests SET state=:p3,request_id=:p4,delivery_channel=:p5,recipient=:p6,data=:p7,requested_at=:p8,updated_at=:p8 WHERE environment=:p1 AND id=:p2',[env,offer.id,state,body.requestId,body.channel,recipient,data,clock]);
 record.data.invitation={state:'requested',at:clock.toISOString(),offerId};
 // A service recipient can be a parent or colleague. It is purpose-scoped,
 // never a new contact identity, profile update, order authority or permission.
 await db.query('UPDATE consultation_records SET data=:p3,revision=revision+1,updated_at=:p4 WHERE environment=:p1 AND id=:p2',[env,record.id,record.data,clock]);
 await db.query('INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)',['visitor','consultation.service.requested',{environment:env,recordId:record.id,offerId:offer.id,kind:offer.kind,channel:body.channel,deliveryMode:settings.deliveryMode}]);
 // No external message is sent in this transaction. Accepted/unknown deliveries
 // cannot be revived by another click or a new request ID.
 return {id:offer.id,kind:offer.kind,state,material:inChatMaterial({kind:offer.kind,state,delivery_channel:body.channel,data})};
}
/** A normal automatic WhatsApp turn may fulfil an explicit current customer
 * request through the same guarded path as a product button. Never called for
 * staff mode, a mere AI invitation, or contact/identity ambiguity.
 */
export async function applyWhatsAppConsultationService(db:ConsultationDb,record:ConsultationRecord,decision:ConsultationDecision,messageId:string,language:string,clock=new Date()){
 if(!decision.offer?.requested||!record.data.offer?.id||record.data.identityReview?.state==='pending'||decision.contactInvitation==='stopped')return;
 const offer=(await db.query('SELECT * FROM consultation_service_requests WHERE environment=:p1 AND record_id=:p2 AND id=:p3 FOR UPDATE',[waEnvironment(),record.id,record.data.offer.id])).rows[0];
 if(!offer||offer.kind!==decision.offer.kind||offer.data?.subjectRevision!==(record.data.subjectRevision??0))
  return {state:'not_applied',reason:'consultation_offer_reference_changed'};
 const kind=decision.offer.kind,email=decision.contact?.email??record.data.contact?.email;
 if((kind==='newsletter'||decision.offer.deliveryChannel==='email')&&!email)return;
 return actOnConsultationService(db,'whatsapp',record.conversation_id,record.data.offer.id,{action:'accept',requestId:'message:'+messageId,purpose:kind,channel:kind==='newsletter'||decision.offer.deliveryChannel==='email'?'email':'current',recipient:kind==='newsletter'||decision.offer.deliveryChannel==='email'?email:undefined,language,...(decision.communication?.explicit&&decision.communication.language?{emailLanguage:decision.communication.language}:{}),reopen:true},clock);
}
/** Possession of this single-use-purpose link confirms only the subscription.
 * It creates no portal session and grants no customer/order history authority.
 */
export async function confirmConsultationSubscription(db:ConsultationDb,token:unknown,action:'confirm'|'unsubscribe',clock=new Date()){
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))fail('consultation_confirmation_invalid',404);
 const column=action==='confirm'?'confirmation_digest':'unsubscribe_digest',digest=tokenHash(token as string);
 const row=(await db.query('SELECT * FROM consultation_subscriptions WHERE environment=:p1 AND '+column+'=:p2 FOR UPDATE',[waEnvironment(),digest])).rows[0];
 if(!row)fail('consultation_confirmation_invalid',404);
 const requestedAt=crmInstant(row.created_at);
 if(action==='confirm'&&row.state!=='confirmed'&&(row.state==='stopped'||!requestedAt||clock.getTime()-requestedAt.getTime()>86400000))fail('consultation_confirmation_expired',410);
 const state=action==='confirm'?'confirmed':'stopped';
 if(action==='unsubscribe')await db.query("UPDATE consultation_service_requests SET state='stopped',updated_at=:p3 WHERE environment=:p1 AND record_id=:p2 AND kind='course_update' AND state IN ('queued','requested')",[waEnvironment(),row.record_id,clock]);
 await db.query("UPDATE consultation_subscriptions SET state=:p3,confirmed_at=IF(:p3='confirmed',COALESCE(confirmed_at,:p4),confirmed_at),updated_at=:p4 WHERE environment=:p1 AND id=:p2",[waEnvironment(),row.id,state,clock]);
 await db.query("UPDATE consultation_service_requests SET data=JSON_SET(data,'$.confirmationState',:p3),updated_at=:p4 WHERE environment=:p1 AND record_id=:p2 AND kind='newsletter'",[waEnvironment(),row.record_id,state,clock]);
 return {state};
}
export async function consultationSubscriptionPreferences(db:ConsultationDb,token:unknown,language?:unknown,clock=new Date()){
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))fail('consultation_confirmation_invalid',404);
 const row=(await db.query('SELECT * FROM consultation_subscriptions WHERE environment=:p1 AND unsubscribe_digest=:p2'+(language===undefined?'':' FOR UPDATE'),[waEnvironment(),tokenHash(token as string)])).rows[0];
 if(!row||row.state!=='confirmed')fail('consultation_subscription_required',404);
 if(language!==undefined){
  if(language!=='en'&&language!=='id')fail('consultation_language_invalid');
  await db.query('UPDATE consultation_subscriptions SET data=:p3,updated_at=:p4 WHERE environment=:p1 AND id=:p2',[waEnvironment(),row.id,{...row.data,language,languageChoice:{language,source:'explicit',at:clock.toISOString()}},clock]);
  await db.query("INSERT INTO portal_audit(actor,action,data) VALUES('subscriber','consultation.subscription.preferences',:p1)",[{environment:waEnvironment(),subscriptionId:row.id,language}]);
 }
 return {language:language??(row.data?.language==='en'?'en':'id'),state:'confirmed'};
}

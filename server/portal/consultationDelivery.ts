import {reportFailure} from '../failures.ts';
import {contactStop} from '../../src/utils/contactPreferences.ts';
import {canonicalIdentity} from './identityConsolidation.ts';
import {receptionThread} from './reception.ts';
import {waEnvironment} from './whatsappSettings.ts';
import {readConsultationSettings,scopedConsultationInvitation,type ConsultationDb} from './consultationRecords.ts';
import {dispatchEnrollmentMail,enrollmentMailDelivery} from './enrollmentMail.ts';
import {portalPublicOrigin} from './enrollmentEmail.ts';
import {openMetaData} from './metaConversions.ts';
type Transaction=<T>(fn:(db:any)=>Promise<T>)=>Promise<T>;
export {consultationMaterial} from './consultationEmail.ts';
import {renderConsultationEmail} from './consultationEmail.ts';
import {readMailBrandSettings} from './mailBrandSettings.ts';
import {emailLanguageChoice} from '../../src/utils/mailBrand.ts';
import {courseUpdateEligibility,subscriptionControlLinks} from './courseUpdateMail.ts';
import {createHash} from 'node:crypto';
async function stoppedContact(db:any,record:any,request:any){
 if(!record)return true;
 const profile=record.lead_id?(await canonicalIdentity(db,record.lead_id))?.profile:{contactPreferences:(await receptionThread(db,record.channel,record.conversation_id))?.data.contactPreferences};
 const stop=contactStop(profile,'email',['newsletter','course_update'].includes(request.kind));
 if(!stop)return false;
 // A later, explicit one-off customer request is scoped to that service only.
 if(request.kind==='course_update'){
  const subscription=(await db.query("SELECT state,confirmed_at FROM consultation_subscriptions WHERE environment=:p1 AND id=:p2 AND record_id=:p3 FOR UPDATE",[waEnvironment(),request.data?.subscriptionId??'',record.id])).rows[0];
  return !(subscription?.state==='confirmed'&&new Date(subscription.confirmed_at).getTime()>Date.parse(stop.at));
 }
 return !(new Date(request.requested_at).getTime()>Date.parse(stop.at)&&request.data?.permission?.purpose===request.kind);
}
async function confirmationCurrent(db:ConsultationDb,row:any){
 const subscription=(await db.query('SELECT state,confirmation_digest FROM consultation_subscriptions WHERE environment=:p1 AND record_id=:p2 FOR UPDATE',[waEnvironment(),row.record_id])).rows[0];
 if(subscription?.state!=='pending')return false;
 try{const token=openMetaData(waEnvironment(),row.id,row.data.confirmationPayload).confirmation;return typeof token==='string'&&createHash('sha256').update(token).digest('hex')===subscription.confirmation_digest;}catch{return false;}
}
/** Only new explicit customer requests enter this queue. Unknown is terminal for
 * automatic delivery; neither a view nor a restart creates a send request.
 */
export async function dispatchConsultationServices({transaction,clock=new Date(),deliver=dispatchEnrollmentMail}:{transaction:Transaction;clock?:Date;deliver?:typeof dispatchEnrollmentMail}){
 const env=waEnvironment();
 await transaction(db=>db.query("UPDATE consultation_service_requests SET state='unknown',updated_at=:p2 WHERE environment=:p1 AND state='sending' AND attempted_at<:p3",[env,clock,new Date(clock.getTime()-120000)]));
 const claim:any=await transaction(async db=>{
  const candidate=(await db.query("SELECT id,record_id FROM consultation_service_requests WHERE environment=:p1 AND (state='queued' OR state='confirm_pending') AND delivery_channel='email' AND attempted_at IS NULL ORDER BY requested_at,id LIMIT 1",[env])).rows[0];if(!candidate)return;
  const record=(await db.query('SELECT * FROM consultation_records WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,candidate.record_id])).rows[0];
  const row=(await db.query('SELECT * FROM consultation_service_requests WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,candidate.id])).rows[0];
  if(!row||!['queued','confirm_pending'].includes(row.state)||row.attempted_at)return;
  const settings=await readConsultationSettings(db),mail=await enrollmentMailDelivery(db);
  let state:string|undefined;
  if(!record||await stoppedContact(db,record,row)||(await scopedConsultationInvitation(db,record)).state==='stopped'||row.data?.permission?.purpose!==row.kind)state='stopped';
  else if(row.kind==='class_watch'||row.kind==='answer')state='requested';
  else if(row.kind==='newsletter'&&!await confirmationCurrent(db,row))state='cancelled';
  else if(row.kind==='course_update'&&!await courseUpdateEligibility(db,row,record))state='cancelled';
  else if(settings.deliveryMode==='simulation'||row.data?.deliveryMode!=='configured')state='simulated';
  else if(!row.data.mailDelivery||JSON.stringify(row.data.mailDelivery)!==JSON.stringify(mail)||mail.mode==='disabled')state='cancelled';
  if(state){await db.query('UPDATE consultation_service_requests SET state=:p3,updated_at=:p4 WHERE environment=:p1 AND id=:p2',[env,row.id,state,clock]);return;}
  await db.query("UPDATE consultation_service_requests SET state='sending',attempted_at=:p3,updated_at=:p3 WHERE environment=:p1 AND id=:p2",[env,row.id,clock]);return {...row,record};
 });if(!claim)return;
 const origin=portalPublicOrigin();let state='failed',reason='public_origin_unavailable';
 if(origin){
  try {
  const {settings:brand}=await transaction(db=>readMailBrandSettings(db));
  const language=emailLanguageChoice({explicit:claim.data.language,allowChinese:claim.kind!=='course_update',fallback:brand.defaultLanguage}).language;
  let classes:any[]|undefined;
  if(claim.kind==='comparison'||claim.kind==='course_update'){
   const {readPublicEnrollmentClasses}=await import('./enrollmentCatalog.ts');
   const ids=claim.data?.proposal?.classIds??[];classes=await transaction(db=>readPublicEnrollmentClasses(db,{classIds:ids,summaryOnly:true}));
   if(!ids.length||ids.some((id:string)=>!classes!.some(row=>row.id===id))){
    await transaction(db=>db.query("UPDATE consultation_service_requests SET state='requested',data=JSON_SET(data,'$.deliveryReason','classes_changed'),updated_at=:p3 WHERE environment=:p1 AND id=:p2 AND state='sending'",[env,claim.id,clock]));return {id:claim.id,state:'requested'};
   }
  }
  let confirmUrl:string|undefined,unsubscribeUrl:string|undefined,preferencesUrl:string|undefined;
  if(claim.kind==='newsletter'){
   const sealed=openMetaData(env,claim.id,claim.data.confirmationPayload);
   confirmUrl=origin+'/consultation/subscription/confirm/'+sealed.confirmation+'?lang='+language;
   unsubscribeUrl=origin+'/consultation/subscription/unsubscribe/'+sealed.unsubscribe+'?lang='+language;
  }
  if(claim.kind==='course_update'){
   const links=await transaction(db=>subscriptionControlLinks(db,claim.data.subscriptionId,origin,language));
   unsubscribeUrl=links.unsubscribeUrl;preferencesUrl=links.preferencesUrl;
  }
  const message=renderConsultationEmail({kind:claim.kind,record:claim.record,language,brand,origin,classes,confirmUrl,unsubscribeUrl,preferencesUrl,catalogueUrl:claim.data.catalogueUrl});
  try{
   // Serialize the last permission check with withdrawal. The mail pool's own
   // generation/recipient/limit guards still run immediately before SMTP.
   const result:any=await transaction(async db=>{
    const record=(await db.query('SELECT * FROM consultation_records WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,claim.record_id])).rows[0];
    const current=(await db.query('SELECT * FROM consultation_service_requests WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,claim.id])).rows[0];
    const settings=await readConsultationSettings(db);
    if(current?.state!=='sending'||!record||await stoppedContact(db,record,current)||(await scopedConsultationInvitation(db,record)).state==='stopped'||settings.deliveryMode!=='configured')return {state:'cancelled',reason:'permission_changed'};
    if(claim.kind==='newsletter'&&!await confirmationCurrent(db,current))return {state:'cancelled',reason:'subscription_already_changed'};
    if(claim.kind==='course_update'&&!await courseUpdateEligibility(db,current,record))return {state:'cancelled',reason:'subscription_or_context_changed'};
    return deliver('consultation:'+env+':'+claim.id,claim.recipient,message,{deliveryId:'consultation:'+claim.id,expected:claim.data.mailDelivery});
   });state=result.state==='waiting'?'requested':result.state==='rejected'?'failed':result.state;reason=result.reason??'';
  }catch(error){reportFailure('consultation.delivery_unknown',error);state='unknown';reason='delivery_result_unknown';}
  } catch(error){reportFailure('consultation.preparation_failed',error);state='failed';reason='message_preparation_failed';}
 }
 await transaction(async db=>{const row=(await db.query('SELECT state FROM consultation_service_requests WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,claim.id])).rows[0];if(row?.state!=='sending')return;await db.query('UPDATE consultation_service_requests SET state=:p3,data=JSON_SET(data,\'$.deliveryReason\',:p4),updated_at=:p5 WHERE environment=:p1 AND id=:p2',[env,claim.id,state,reason,clock]);});
 return {id:claim.id,state};
}

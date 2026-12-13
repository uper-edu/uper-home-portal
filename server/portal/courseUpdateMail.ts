import {reportFailure} from '../failures.ts';
import {createHash,randomUUID} from 'node:crypto';
import {consultationHash,readConsultationSettings,scopedConsultationInvitation,type ConsultationDb} from './consultationRecords.ts';
import {waEnvironment} from './whatsappSettings.ts';
import {openMetaData} from './metaConversions.ts';
import {readPublicEnrollmentClasses} from './enrollmentCatalog.ts';
import {consultationEmailLink} from './consultationEmailLink.ts';
import {readMailBrandSettings} from './mailBrandSettings.ts';
import {emailLanguageChoice,type MailLanguage} from '../../src/utils/mailBrand.ts';
import {renderConsultationEmail} from './consultationEmail.ts';
import {portalPublicOrigin} from './enrollmentEmail.ts';
import {enrollmentMailDelivery} from './enrollmentMail.ts';
import {offlineMailPreview} from './mailBrandPreview.ts';
const fail=(message:string,status=409):never=>{throw Object.assign(Error(message),{status});};
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
export async function subscriptionControlLinks(db:ConsultationDb,id:string,origin:string,language:MailLanguage){
 const env=waEnvironment(),row=(await db.query('SELECT * FROM consultation_subscriptions WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,id])).rows[0];
 if(!row||row.state!=='confirmed')return fail('consultation_subscription_required');
 let token:string|undefined;
 if(row.data?.managementPayload)token=openMetaData(env,id,row.data.managementPayload).unsubscribe;
 else {
  const requests=(await db.query("SELECT id,data FROM consultation_service_requests WHERE environment=:p1 AND record_id=:p2 AND kind='newsletter' ORDER BY requested_at DESC,id",[env,row.record_id])).rows;
  for(const request of requests){try{const candidate=openMetaData(env,request.id,request.data.confirmationPayload).unsubscribe;if(typeof candidate==='string'&&digest(candidate)===row.unsubscribe_digest){token=candidate;break;}}catch(error){reportFailure('course.mail_payload_failed',error,'warn');/* A superseded token cannot manage the current subscription. */}}
 }
 if(!token||digest(token)!==row.unsubscribe_digest)return fail('consultation_subscription_link_unavailable');
 return {unsubscribeUrl:origin+'/consultation/subscription/unsubscribe/'+token+'?lang='+language,
  preferencesUrl:origin+'/consultation/subscription/preferences/'+token+'?lang='+language};
}
export async function courseUpdateEligibility(db:ConsultationDb,request:any,record:any){
 if(!request?.data?.subscriptionId||!record||request.data.latestMessageId!==record.latest_message_id)return false;
 const row=(await db.query('SELECT id,recipient,state,record_id,data FROM consultation_subscriptions WHERE environment=:p1 AND id=:p2 FOR UPDATE',[waEnvironment(),request.data.subscriptionId])).rows[0];
 if(!row||row.state!=='confirmed'||row.record_id!==record.id||row.recipient!==request.recipient||request.data.subscriptionLanguage!==row.data?.language)return false;
 const recent=record.channel==='web'?(await db.query("SELECT id FROM messages WHERE conversation_id=:p1 AND role='user' ORDER BY sequence DESC LIMIT 1",[record.conversation_id])).rows[0]:
  (await db.query("SELECT id FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND kind<>'reaction' ORDER BY created_at DESC,id DESC LIMIT 1",[waEnvironment(),record.conversation_id])).rows[0];
 if(recent&&recent.id!==record.latest_message_id)return false;
 const ids=request.data.proposal?.classIds??[];
 if(!ids.length)return false;
 const orders=(await db.query(`SELECT id FROM enrollment_orders WHERE LOWER(email)=:p1 AND class_id IN (SELECT id FROM JSON_TABLE(:p2,'$[*]' COLUMNS(id VARCHAR(191) PATH '$')) selected)
  AND state IN ('awaiting_payment','proof_review','partial','paid','recovered') LIMIT 1`,[row.recipient,JSON.stringify(ids)])).rows;
 return !orders.length;
}
/** Explicit staff action only. Uses the existing service ledger; never creates a
 * subscriber/customer or changes channel/SMTP modes. Preview has zero writes. */
export async function prepareCourseUpdate(db:ConsultationDb,record:any,actor:string,body:any,clock=new Date()){
 const env=waEnvironment();
 if(!body||!['preview','queue'].includes(body.action)||!Array.isArray(body.classIds)||!body.classIds.length||body.classIds.some((id:any)=>typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))||new Set(body.classIds).size!==body.classIds.length)return fail('consultation_course_selection_required',400);
 if(body.language!==undefined&&!['en','id'].includes(body.language))return fail('consultation_language_invalid',400);
 const subscription=(await db.query("SELECT * FROM consultation_subscriptions WHERE environment=:p1 AND record_id=:p2 AND state='confirmed' ORDER BY confirmed_at DESC,id LIMIT 1 FOR UPDATE",[env,record.id])).rows[0];
 if(!subscription)return fail('consultation_subscription_required');
 if((await scopedConsultationInvitation(db,record)).state==='stopped')return fail('consultation_contact_stopped');
 const classes=await readPublicEnrollmentClasses(db,{classIds:body.classIds,summaryOnly:true});
 if(classes.length!==body.classIds.length)return fail('consultation_classes_changed');
 const {settings:brand}=await readMailBrandSettings(db),origin=portalPublicOrigin();if(!origin)return fail('public_origin_unavailable');
 const languageChoice=emailLanguageChoice({saved:subscription.data?.language,context:body.language,fallback:brand.defaultLanguage});
 const language=languageChoice.language,links=await subscriptionControlLinks(db,subscription.id,origin,language);
 const message=renderConsultationEmail({kind:'course_update',record,classes,language,origin,brand,...links});
 const previewKey=consultationHash([subscription.id,message,record.latest_message_id]);
 if(body.action==='preview')return {preview:{...message,html:await offlineMailPreview(message.html)},previewKey,recipient:subscription.recipient,languageChoice};
 if(body.previewKey!==previewKey)return fail('consultation_preview_changed');
 if(typeof body.requestId!=='string'||!/^[a-f0-9-]{36}$/.test(body.requestId))return fail('consultation_request_invalid',400);
 const key=consultationHash(['course-update',env,record.id,subscription.id,previewKey]);
 const fingerprint=consultationHash([[...body.classIds].sort(),language,subscription.id]);
 const previous=(await db.query('SELECT id,state,data FROM consultation_service_requests WHERE environment=:p1 AND opportunity_key=:p2 FOR UPDATE',[env,key])).rows[0];
 if(previous){if(previous.data.fingerprint!==fingerprint)return fail('consultation_request_changed');const aliases=previous.data.requestAliases??[];if(!aliases.some((v:any)=>v.actor===actor&&v.requestId===body.requestId)){aliases.push({actor,requestId:body.requestId});await db.query('UPDATE consultation_service_requests SET data=:p3 WHERE environment=:p1 AND id=:p2',[env,previous.id,{...previous.data,requestAliases:aliases}]);}return {id:previous.id,state:previous.state,reused:true};}
 const settings=await readConsultationSettings(db),mailDelivery=await enrollmentMailDelivery(db),id=randomUUID();
 const state=settings.deliveryMode==='simulation'?'simulated':mailDelivery.mode==='disabled'?'requested':'queued';
 const catalogueUrl=await consultationEmailLink(db,record,id,language,origin,body.classIds);
 const data={catalogueUrl,version:'course-update-v1',actor,requestAliases:[{actor,requestId:body.requestId}],fingerprint,subscriptionId:subscription.id,latestMessageId:record.latest_message_id,
  language,languageChoice,subscriptionLanguage:subscription.data?.language,proposal:{classIds:body.classIds},permission:{purpose:'course_update',origin:'confirmed_subscription',subscriptionId:subscription.id},mailDelivery,deliveryMode:settings.deliveryMode};
 if(!await courseUpdateEligibility(db,{data,recipient:subscription.recipient},record))return fail('consultation_course_update_not_current');
 await db.query(`INSERT INTO consultation_service_requests(environment,id,record_id,opportunity_key,kind,state,request_id,delivery_channel,recipient,data,requested_at,created_at,updated_at)
  VALUES(:p1,:p2,:p3,:p4,'course_update',:p5,:p6,'email',:p7,:p8,:p9,:p9,:p9)`,[env,id,record.id,key,state,body.requestId,subscription.recipient,data,clock]);
 await db.query("INSERT INTO portal_audit(actor,action,data) VALUES(:p1,'consultation.course_update.requested',:p2)",[actor,{environment:env,recordId:record.id,id,subscriptionId:subscription.id,mode:settings.deliveryMode,language}]);
 return {id,state};
}

import {classRecruitmentOpen,classOpeningMidnight} from './enrollmentClassTimeSql.ts';
import {createHash,randomUUID} from 'node:crypto';
import type {Request} from 'express';
import {parseEnrollmentIntent,enrollmentIntentContactParts,enrollmentIntentFingerprintParts,type EnrollmentIntentInput} from '../../src/utils/enrollmentIntent.ts';
import {enrollmentClassTitle} from '../../src/utils/enrollmentCatalog.ts';
import {enrollmentMetaCourse} from '../../src/utils/metaCourseContext.ts';
import {metaSource,metaSourceFromHeader} from '../../src/utils/metaConversions.ts';
import {metaEnvironment} from './metaConversionSettings.ts';
import {recordMetaApplicationIntent} from './metaConversions.ts';
import {lockIdentityRegistry,canonicalIdentity} from './identityConsolidation.ts';
import {invalid,normalizeContactPhone} from './trustWorkflow.ts';
import {resolveEnrollmentIntentCustomer,type EnrollmentVisitorContext} from './enrollmentCrm.ts';
import {enrollmentLearnerNameKey} from '../../src/utils/enrollmentOrderStatus.ts';
import {queueEnrollmentNotification} from './enrollmentNotifications.ts';

export type IntentClient={query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
const hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const environment=()=>metaEnvironment();
const contactInput=(row:any):EnrollmentIntentInput=>row.data.input;
const intentRows=`SELECT i.*,p.name,p.email,p.phone,p.for_another,p.lead_id AS contact_lead_id,p.verified_at AS customer_verified_at
 FROM enrollment_application_intents i JOIN enrollment_intent_customers p
 ON p.environment=i.environment AND p.id=i.customer_id`;
export async function ownedEnrollmentIntent(c:IntentClient,id:unknown,visitorId:string,email?:string,lock=false,allowSuperseded=false){
 if(typeof id!=='string'||!uuid.test(id))invalid('enrollment_intent_invalid');
 const row=(await c.query(intentRows+' WHERE i.environment=:p1 AND i.id=:p2 AND i.visitor_id=:p3'+(lock?' FOR UPDATE':''),[environment(),id,visitorId])).rows[0];
 if(!row||!allowSuperseded&&row.state==='superseded'||email&&row.email!==email)invalid('enrollment_intent_unavailable',409);
 return row;
}

/** Only an explicit, complete enrollment form creates these CRM-visible provisional records. */
export async function createEnrollmentIntent(c:IntentClient,visitorId:string,body:unknown,request:Pick<Request,'get'>){
 const input=parseEnrollmentIntent(body);if(!input)invalid('enrollment_intent_invalid');
 await lockIdentityRegistry(c);
 const env=environment(),fingerprint=hash(enrollmentIntentFingerprintParts(input)),contactKey=hash(enrollmentIntentContactParts(input));
 const byRequest=(await c.query(intentRows+' WHERE i.environment=:p1 AND i.visitor_id=:p2 AND i.request_id=:p3 FOR UPDATE',[env,visitorId,input.requestId])).rows[0];
 if(byRequest){if(byRequest.fingerprint!==fingerprint||byRequest.state==='superseded')invalid('enrollment_intent_changed',409);return {intentId:byRequest.id,saved:true};}
 const duplicate=(await c.query(intentRows+` WHERE i.environment=:p1 AND i.visitor_id=:p2 AND i.fingerprint=:p3
  AND i.state<>'superseded' AND i.created_at>=TIMESTAMPADD(HOUR,-24,UTC_TIMESTAMP(6)) ORDER BY i.created_at DESC LIMIT 1 FOR UPDATE`,[env,visitorId,fingerprint])).rows[0];
 if(duplicate)return {intentId:duplicate.id,saved:true};
 const recent=(await c.query(`SELECT COUNT(*) AS count FROM enrollment_application_intents
  WHERE environment=:p1 AND visitor_id=:p2 AND created_at>=TIMESTAMPADD(HOUR,-1,UTC_TIMESTAMP(6))`,[env,visitorId])).rows[0];
 if(Number(recent.count)>=20)invalid('enrollment_intent_rate_limited',429);
 const cohort=(await c.query(`SELECT e.id,e.course_id,e.data FROM enrollment_classes e JOIN crm_courses course ON course.id=e.course_id
  WHERE e.id=:p1 AND e.state='published' AND JSON_EXTRACT(course.value,'$.active')=true AND ${classRecruitmentOpen('e.')}
  AND LEAST(e.enrollment_closes_at,${classOpeningMidnight('e.')})>UTC_TIMESTAMP(6)`,[input.classId])).rows[0];
 if(!cohort)invalid('enrollment_class_unavailable',409);
 const course=enrollmentMetaCourse({...cohort.data,id:cohort.id,courseId:cohort.course_id});
 const customer=(await c.query('SELECT id FROM enrollment_intent_customers WHERE environment=:p1 AND contact_key=:p2 FOR UPDATE',[env,contactKey])).rows[0];
 const customerId=customer?.id??randomUUID(),id=randomUUID();
 if(!customer)await c.query(`INSERT INTO enrollment_intent_customers(environment,id,contact_key,name,email,phone,for_another,lead_id,created_at,updated_at,verified_at)
  VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,NULL,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6),NULL)`,[env,customerId,contactKey,input.name,input.email,input.phone,Number(input.forAnother)]);
 if(!input.forAnother){
  const known=(await c.query('SELECT lead_id FROM visitor_sessions WHERE id=:p1 AND expires_at>UTC_TIMESTAMP(6)',[visitorId])).rows[0];
  const root=known?.lead_id?await canonicalIdentity(c,known.lead_id):null,profile=root?.profile;
  if(profile&&profile.identityLifecycle!=='pending'&&typeof profile.fullName==='string'&&enrollmentLearnerNameKey(profile.fullName)===enrollmentLearnerNameKey(input.name)&&
   typeof profile.email==='string'&&profile.email.trim().toLowerCase()===input.email&&normalizeContactPhone(profile.whatsapp)===normalizeContactPhone(input.phone))
   await c.query('UPDATE enrollment_intent_customers SET lead_id=COALESCE(lead_id,:p3) WHERE environment=:p1 AND id=:p2',[env,customerId,root.id]);
 }
 const declared=metaSource(typeof (body as any)?.source==='string'?(body as any).source:'','/enrollment'),captured=metaSourceFromHeader(request.get('X-Marketing-Source'));
 const source=Object.keys(declared.parameters).length||declared.conflicts.length?declared:captured;
 const data={input,course,classTitle:enrollmentClassTitle({...cohort.data,id:cohort.id},'zh'),mailHistory:[]};
 await c.query(`INSERT INTO enrollment_application_intents(environment,id,customer_id,visitor_id,request_id,class_id,fingerprint,state,data,source,
  mail_state,mail_attempts,last_challenge_id,created_at,updated_at,last_mail_at,verified_at,identity_ready_at,order_id,ordered_at)
  VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,'pending',:p8,:p9,'not_requested',0,NULL,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6),NULL,NULL,NULL,NULL,NULL)`,
 [env,id,customerId,visitorId,input.requestId,input.classId,fingerprint,data,source]);
 const previous=(body as any)?.previousIntentId;
 if(typeof previous==='string'&&uuid.test(previous)&&previous!==id)await c.query(`UPDATE enrollment_application_intents SET state='superseded',updated_at=UTC_TIMESTAMP(6)
  WHERE environment=:p1 AND id=:p2 AND visitor_id=:p3 AND verified_at IS NULL AND order_id IS NULL`,[env,previous,visitorId]);
 await recordMetaApplicationIntent(c,id,source,course);
 await c.query("INSERT INTO portal_audit(actor,action,data) VALUES('visitor','enrollment.intent.saved',:p1)",[{intentId:id,customerId,classId:input.classId,environment:env}]);
 return {intentId:id,saved:true};
}

/** An attempt is recorded before SMTP. A crash leaves an honest unknown result. */
export async function beginEnrollmentIntentMail(c:IntentClient,id:unknown,visitorId:string,email:string,challengeId:string){
 const row=await ownedEnrollmentIntent(c,id,visitorId,email,true);
 if(row.order_id)invalid('enrollment_intent_already_ordered',409);
 const at=new Date().toISOString(),history=[...(row.data.mailHistory??[]),{challengeId,state:'unknown',at}].slice(-30);
 await c.query(`UPDATE enrollment_application_intents SET mail_state='unknown',mail_attempts=mail_attempts+1,last_challenge_id=:p3,
  last_mail_at=UTC_TIMESTAMP(6),updated_at=UTC_TIMESTAMP(6),data=:p4 WHERE environment=:p1 AND id=:p2`,[environment(),row.id,challengeId,{...row.data,mailHistory:history}]);
}
export async function finishEnrollmentIntentMail(c:IntentClient,id:string,visitorId:string,challengeId:string,state:string){
 const row=await ownedEnrollmentIntent(c,id,visitorId,undefined,true,true);
 const prior=(row.data.mailHistory??[]).find((x:any)=>x.challengeId===challengeId);
 const accepted=prior&&!['accepted','simulated'].includes(prior.state)&&['accepted','simulated'].includes(state)?1:0;
 const history=(row.data.mailHistory??[]).map((x:any)=>x.challengeId===challengeId?{...x,state,completedAt:new Date().toISOString()}:x);
 await c.query(`UPDATE enrollment_application_intents SET data=:p3,mail_state=IF(last_challenge_id=:p4,:p5,mail_state),updated_at=UTC_TIMESTAMP(6)
  WHERE environment=:p1 AND id=:p2`,[environment(),row.id,{...row.data,mailHistory:history,mailAcceptedAttempts:Number(row.data.mailAcceptedAttempts??0)+accepted},challengeId,state]);
}

/** OTP proves the email only. Person/learner reconciliation remains in the existing identity flow. */
export async function verifyEnrollmentIntent(c:IntentClient,id:unknown,visitorId:string,email:string,visitor:EnrollmentVisitorContext,challengeId?:string){
 await lockIdentityRegistry(c);
 const row=await ownedEnrollmentIntent(c,id,visitorId,email,true);
 if(challengeId&&row.last_challenge_id!==challengeId)invalid('enrollment_intent_changed',409);
 if(row.verified_at)return {intentId:row.id,verified:true};
 const input=contactInput(row);
 const lead=await resolveEnrollmentIntentCustomer(c,{id:row.id,email:row.email,name:input.name,phone:input.phone,emailVerified:true,
  selfEnrollment:!input.forAnother,metaCourse:row.data.course,metaIntentId:row.id},input.forAnother?undefined:visitor);
 const pending=lead.profile.identityLifecycle==='pending';
 await c.query(`UPDATE enrollment_intent_customers SET lead_id=COALESCE(lead_id,:p3),verified_at=COALESCE(verified_at,UTC_TIMESTAMP(6)),updated_at=UTC_TIMESTAMP(6)
  WHERE environment=:p1 AND id=:p2`,[environment(),row.customer_id,lead.id]);
 await c.query(`UPDATE enrollment_application_intents SET state='verified',lead_id=:p4,verified_at=UTC_TIMESTAMP(6),identity_ready_at=IF(:p3,NULL,UTC_TIMESTAMP(6)),
  updated_at=UTC_TIMESTAMP(6) WHERE environment=:p1 AND id=:p2`,[environment(),row.id,Number(pending),lead.id]);
 // A fresh valid customer already produces one enriched lead.created card. Reused sessions are not new OTP verifications.
 if(challengeId&&!(lead.newCustomer===true&&!pending))
  await queueEnrollmentNotification(c,'enrollment.email_verified',row.id,{intentId:row.id});
 await c.query("INSERT INTO portal_audit(actor,action,data) VALUES('visitor','enrollment.intent.verified',:p1)",[{intentId:row.id,customerId:row.customer_id,leadId:lead.id,identityPending:pending}]);
 return {intentId:row.id,verified:true};
}

export async function linkEnrollmentIntentOrder(c:IntentClient,id:unknown,visitorId:string,email:string,orderId:string,application:{classId:string;name:string;phone:string;forAnother:boolean;priority:boolean}){
 const row=await ownedEnrollmentIntent(c,id,visitorId,email,true),input=contactInput(row);
 if(!row.verified_at||row.class_id!==application.classId||input.name!==application.name.trim()||normalizeContactPhone(input.phone)!==normalizeContactPhone(application.phone)||
  input.forAnother!==application.forAnother||input.priority!==application.priority||row.order_id&&row.order_id!==orderId)invalid('enrollment_intent_changed',409);
 const link=(await c.query("SELECT lead_id FROM enrollment_customer_records WHERE kind='order' AND record_id=:p1",[orderId])).rows[0];
 const [verifiedCustomer,orderCustomer]=await Promise.all([canonicalIdentity(c,row.lead_id),link?canonicalIdentity(c,link.lead_id):null]);
 if(!verifiedCustomer||verifiedCustomer.id!==orderCustomer?.id)invalid('enrollment_intent_changed',409);
 await c.query(`UPDATE enrollment_application_intents SET state='ordered',order_id=:p3,ordered_at=COALESCE(ordered_at,UTC_TIMESTAMP(6)),updated_at=UTC_TIMESTAMP(6)
  WHERE environment=:p1 AND id=:p2`,[environment(),row.id,orderId]);
}

export function enrollmentIntentEnvironment(){return environment();}

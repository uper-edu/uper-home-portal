import {canonicalIdentity} from './identityConsolidation.ts';
import {metaEnvironment} from './metaConversionSettings.ts';
import {readEnrollmentEmailSession} from './enrollmentVisitorSession.ts';
type Client={query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
/** A mailbox-control fact only. Call after OTP succeeds or an exact-email session is proven. */
export async function applyGuestEmailProof(c:Client,email:string,scope:{visitorId?:string;orderId?:string;intentId?:string;challengeId?:string;method:'otp'|'valid_session'}){
 if(!scope.visitorId&&!scope.orderId&&!scope.intentId)return;
 const rows=(await c.query(`SELECT i.id,i.lead_id,i.customer_id,i.data FROM enrollment_application_intents i JOIN enrollment_intent_customers p ON p.id=i.customer_id AND p.environment=i.environment
 WHERE i.environment=:p1 AND p.email=:p2 AND i.data->>'$.guestSubmission'='true'
 AND ((:p3 IS NOT NULL AND i.visitor_id=:p3) OR (:p4 IS NOT NULL AND i.order_id=:p4) OR (:p5 IS NOT NULL AND i.id=:p5)) FOR UPDATE`,[metaEnvironment(),email,scope.visitorId??null,scope.orderId??null,scope.intentId??null])).rows;
 const attempt=scope.challengeId?(await c.query("SELECT verified_at FROM enrollment_email_attempts WHERE environment=:p1 AND id=:p2 AND email=:p3 AND verification_state='verified'",[metaEnvironment(),scope.challengeId,email])).rows[0]:undefined;
 const now=new Date().toISOString(),actual=attempt?.verified_at instanceof Date?attempt.verified_at.toISOString():null;
 for(const row of rows){
  const lead=await canonicalIdentity(c,row.lead_id);
  if(lead?.profile.email?.trim().toLowerCase()!==email)continue;
  if(lead.profile.enrollmentEmailVerified!==true||lead.profile.enrollmentEmailPending===true)
   await c.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[lead.id,{...lead.profile,enrollmentEmailPending:false,enrollmentEmailVerified:true}]);
  if(!row.data.emailVerification)await c.query('UPDATE enrollment_application_intents SET verified_at=COALESCE(verified_at,UTC_TIMESTAMP(6)),data=:p3,updated_at=UTC_TIMESTAMP(6) WHERE environment=:p1 AND id=:p2',
   [metaEnvironment(),row.id,{...row.data,emailVerification:{method:scope.method,observedAt:now,verifiedAt:actual,challengeId:scope.challengeId??null}}]);
 }
}
export async function applyGuestEmailSession(c:Client,email:string,cookies:string|undefined,scope:{visitorId?:string;orderId?:string;intentId?:string}){
 if(await readEnrollmentEmailSession(c,cookies,email)===email)await applyGuestEmailProof(c,email,{...scope,method:'valid_session'});
}

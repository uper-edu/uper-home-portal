import type {Request} from 'express';
import {metaEnvironment} from './metaConversionSettings.ts';
import {portalVisitorToken} from './enrollmentVisitorSession.ts';
import {guestVisitorDigest} from './enrollmentGuestAccess.ts';
type Client={query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
/** Delivery and verification diagnostics only. Never store a code or its digest. */
export async function beginEmailAttempt(c:Client,id:string,email:string,q:Request){
 const visitor=portalVisitorToken(q.headers.cookie);
 await c.query(`INSERT INTO enrollment_email_attempts(environment,id,email,visitor_digest,intent_id,purpose,delivery_state,verification_state,attempts,requested_at)
 VALUES(:p1,:p2,:p3,:p4,:p5,:p6,'unknown','pending',0,UTC_TIMESTAMP(6))`,[metaEnvironment(),id,email,visitor?guestVisitorDigest(visitor):null,typeof q.body.intentId==='string'?q.body.intentId:null,q.body.purpose==='mine'?'mine':'apply']);
}
export async function emailAttemptDelivery(c:Client,id:string,email:string,state:string){
 await c.query(`UPDATE enrollment_email_attempts a LEFT JOIN enrollment_email_challenges ch ON ch.email=a.email
 SET a.delivery_state=:p4,a.expires_at=ch.expires_at,a.resend_at=ch.resend_at WHERE a.environment=:p1 AND a.id=:p2 AND a.email=:p3`,[metaEnvironment(),id,email,state]);
}
export async function emailAttemptVerification(c:Client,id:string,email:string,state:string){
 await c.query(`UPDATE enrollment_email_attempts SET verification_state=:p4,attempts=attempts+1,last_verification_at=UTC_TIMESTAMP(6),verified_at=IF(:p4='verified',COALESCE(verified_at,UTC_TIMESTAMP(6)),verified_at)
 WHERE environment=:p1 AND id=:p2 AND email=:p3`,[metaEnvironment(),id,email,state]);
}

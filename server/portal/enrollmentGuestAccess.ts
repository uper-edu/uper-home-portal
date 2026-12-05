import {createHash} from 'node:crypto';
import type {Request} from 'express';
import {portalVisitorToken,readEnrollmentEmailSession} from './enrollmentVisitorSession.ts';
import {metaEnvironment} from './metaConversionSettings.ts';
import {invalid} from './trustWorkflow.ts';
type Client={query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
export const guestVisitorDigest=(id:string)=>createHash('sha256').update('enrollment-order:'+id).digest('hex');
/** Reuses the existing random HttpOnly visitor cookie. Never grants an email-wide session. */
export async function grantGuestOrder(c:Client,visitorId:string,orderId:string,expiresBefore?:Date){
 const session=(await c.query('SELECT expires_at FROM visitor_sessions WHERE id=:p1 AND expires_at>UTC_TIMESTAMP(6) FOR SHARE',[visitorId])).rows[0];
 if(!session)invalid('enrollment_verification_required',401);
 const issuedExpiry=session.expires_at instanceof Date?session.expires_at:new Date(String(session.expires_at).replace(' ','T')+(String(session.expires_at).includes('T')?'':'Z'));
 const expires=expiresBefore?new Date(Math.min(issuedExpiry.getTime(),expiresBefore.getTime())):session.expires_at;
 await c.query(`INSERT INTO enrollment_guest_order_access(environment,order_id,visitor_digest,expires_at,created_at)
 VALUES(:p1,:p2,:p3,:p4,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE order_id=order_id`,[metaEnvironment(),orderId,guestVisitorDigest(visitorId),expires]);
}
export async function guestOrderEmail(c:Client,q:Pick<Request,'headers'|'get'|'params'>,expectedEmail?:string,protect=false):Promise<{email:string;verified:boolean}>{
 const visitor=portalVisitorToken(q.headers.cookie),orderId=String(q.params.id??'');
 if(visitor&&/^[a-f0-9-]{36}$/.test(orderId)){
  const row=(await c.query(`SELECT o.email FROM enrollment_guest_order_access g JOIN enrollment_orders o ON o.id=g.order_id
   WHERE g.environment=:p1 AND g.order_id=:p2 AND g.visitor_digest=:p3 AND g.expires_at>UTC_TIMESTAMP(6)
   AND EXISTS(SELECT 1 FROM visitor_sessions WHERE id=:p4 AND expires_at>UTC_TIMESTAMP(6))${protect?' FOR SHARE':''}`,[metaEnvironment(),orderId,guestVisitorDigest(visitor),visitor])).rows[0];
  if(row&&(!expectedEmail||expectedEmail===row.email)){
   const verified=await readEnrollmentEmailSession(c,q.headers.cookie,row.email);
   return {email:row.email,verified:verified===row.email};
  }
 }
 const verified=await readEnrollmentEmailSession(c,q.headers.cookie,expectedEmail??q.get('X-Enrollment-Email'));
 if(verified){
  // A session for another address never wins over the target order's authorization.
  const target=expectedEmail??(await c.query('SELECT email FROM enrollment_orders WHERE id=:p1',[orderId])).rows[0]?.email;
  if(target===verified)return {email:verified,verified:true};
  invalid('enrollment_order_not_found',404);
 }
 invalid('enrollment_verification_required',401);
}
export async function revokeGuestOrders(c:Client,cookies?:string){const visitor=portalVisitorToken(cookies);if(visitor)await c.query('DELETE FROM enrollment_guest_order_access WHERE environment=:p1 AND visitor_digest=:p2',[metaEnvironment(),guestVisitorDigest(visitor)]);}

/** A newly verified different email is an explicit identity switch, not an extra guest grant. */
export async function revokeOtherGuestOrders(c:Client,cookies:string|undefined,email:string){
 const visitor=portalVisitorToken(cookies);if(visitor)await c.query(`DELETE g FROM enrollment_guest_order_access g JOIN enrollment_orders o ON o.id=g.order_id
 WHERE g.environment=:p1 AND g.visitor_digest=:p2 AND o.email<>:p3`,[metaEnvironment(),guestVisitorDigest(visitor),email]);
}

/** Matching a submitted name/email is not proof of access to an earlier order. */
export async function requireExistingOrderAccess(c:Client,q:Pick<Request,'headers'|'get'|'params'>,orderId:string,email:string){
 try{await guestOrderEmail(c,{headers:q.headers,get:q.get.bind(q),params:{...q.params,id:orderId}},email);}
 catch(error){if((error as {status?:number}).status===401&&(error as Error).message==='enrollment_verification_required')invalid('enrollment_already_has_seat',409);throw error;}
}

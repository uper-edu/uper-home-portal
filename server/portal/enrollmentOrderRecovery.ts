import {readEnrollmentRules} from './enrollmentRules.ts';
import {createHash} from 'node:crypto';
import {readCredentialKeyring,sealCredential,openCredential} from './integrationCredentialCrypto.ts';
import {metaEnvironment} from './metaConversionSettings.ts';
import {grantGuestOrder} from './enrollmentGuestAccess.ts';
import {invalid} from './trustWorkflow.ts';
import {enrollmentLearnerPayment,readEnrollmentLearnerPaymentRows,withEnrollmentReceiptProofLinks} from './enrollmentLearnerPayments.ts';
import {classPaymentClock} from './enrollmentClassTimeSql.ts';
import {enrollmentRecoveryDestination} from '../../src/utils/enrollmentOrderRecovery.ts';
type Client={query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
const days=7,uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const digest=(email:string)=>createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
const scope=(environment:string,id:string)=>({environment,type:'enrollment-order-access',resource:id});
/** Authenticated encryption is purpose-, environment- and order-bound. No contact details in the URL. */
export function createOrderRecoveryToken(id:string,email:string,payment:boolean,view='',target='',at=Date.now(),hours=days*24){
 if(!uuid.test(id)||!Number.isInteger(hours)||hours<1||hours>days*24)return undefined;
 try{return sealCredential(readCredentialKeyring(),scope(metaEnvironment(),id),'v1','order-recovery',{
   recipient:digest(email),expires:String(at+hours*3600000),issued:String(at),payment:payment?'yes':'no',view,target,
 });}catch{return undefined;} // Missing encryption must not discard a submitted order; the normal verified-access link remains available.
}
function decodeOrderRecoveryToken(id:unknown,token:unknown,at:number,allowExpired=false){
 if(typeof id!=='string'||!uuid.test(id)||typeof token!=='string'||token.length>2000||!token.length)invalid('enrollment_access_link_invalid',410);
 try{const value=openCredential(readCredentialKeyring(),scope(metaEnvironment(),id),'v1','order-recovery',token);
   const expires=Number(value.expires),issued=Number(value.issued);
   if(!/^[a-f0-9]{64}$/.test(value.recipient)||!Number.isSafeInteger(expires)||!Number.isSafeInteger(issued)||issued>at+60000||!allowExpired&&expires<=at||(expires-issued<3600000||expires-issued>days*86400000))throw Error('expired');
   return value;
 }catch{invalid('enrollment_access_link_invalid',410);}
}
export function readOrderRecoveryToken(id:unknown,token:unknown,at=Date.now()){
 return decodeOrderRecoveryToken(id,token,at);
}
async function recoveryAudit(c:Client,visitorId:string,orderId:string,outcome:'arrived'|'expired'|'recovered'){
 const action=outcome==='recovered'?'enrollment.order_access.recovered':'enrollment.order_access.observed';
 const data={version:2,environment:metaEnvironment(),orderId,scope:'single_order',outcome,
  visitor:createHash('sha256').update('recovery-diagnostics:'+visitorId).digest('hex'),day:new Date(Date.now()+7*3600000).toISOString().slice(0,10)};
 // Called under the target order lock. Concurrent refreshes/retries cannot create duplicate daily diagnostics.
 await c.query(`INSERT INTO portal_audit(actor,action,data) SELECT 'visitor',:p1,:p2 WHERE NOT EXISTS(
  SELECT 1 FROM portal_audit a WHERE a.action=:p1 AND a.data->>'$.environment'=:p3 AND a.data->>'$.orderId'=:p4
   AND a.data->>'$.visitor'=:p5 AND a.data->>'$.day'=:p6 AND a.data->>'$.outcome'=:p7)`,[action,data,data.environment,orderId,data.visitor,data.day,outcome]);
}
/** Observing an authenticated mail-link landing never grants access. Unauthenticated/tampered links cannot name an order in reports. */
export async function observeEnrollmentOrderRecovery(c:Client,visitorId:string,input:any){
 const now=Date.now(),value=decodeOrderRecoveryToken(input?.orderId,input?.token,now,true);
 const row=(await c.query('SELECT id,email FROM enrollment_orders WHERE id=:p1 FOR UPDATE',[input.orderId])).rows[0];
 if(!row||digest(row.email)!==value.recipient)invalid('enrollment_access_link_invalid',410);
 const expired=Number(value.expires)<=now;
 await recoveryAudit(c,visitorId,row.id,expired?'expired':'arrived');
 return {expired};
}
export function orderRecoveryPath(orderId:string,language:string,token:string,details=false,options:{payment?:boolean;view?:string;target?:string}={}){
 return '/enrollment/recover?'+new URLSearchParams({order:orderId,lang:language,...(details?{details:'1'}:{}),...(options.payment===false?{next:'details'}:{}),...(options.view?{view:options.view}:{}),...(options.target?{target:options.target}:{})})+'#token='+encodeURIComponent(token);
}
/** Explicit POST only. Receiving a mail or scanning its GET link grants no access. */
export async function recoverEnrollmentOrder(c:Client,visitorId:string,input:any){
 const value=readOrderRecoveryToken(input?.orderId,input?.token);
 const row=(await c.query(`SELECT o.*,b.state AS class_state,b.data->>'$.recruitmentPausedAt' AS recruitment_paused_at,
   o.payment_due_at>=${classPaymentClock('b.')} AS before_due
   FROM enrollment_orders o JOIN enrollment_classes b ON b.id=o.class_id WHERE o.id=:p1 FOR UPDATE`,[input.orderId])).rows[0];
 if(!row||digest(row.email)!==value.recipient)invalid('enrollment_access_link_invalid',410);
 const paymentRows=withEnrollmentReceiptProofLinks((await readEnrollmentLearnerPaymentRows(c,[row.id])).get(row.id),row.data?.learnerReceiptProofLinks);
 const {payment}=enrollmentLearnerPayment(row,row.class_state,paymentRows);
 const rules=await readEnrollmentRules(c);
 await grantGuestOrder(c,visitorId,row.id,new Date(Math.min(Number(value.expires),Date.now()+rules.emailSessionHours*3600000)));
 const language=['en','id','zh'].includes(input.language)?input.language:'en';
 await recoveryAudit(c,visitorId,row.id,'recovered');
 return {destination:enrollmentRecoveryDestination(row.id,language,{status:row.state,payment},value.payment==='yes'&&input.details!==true,value.view,value.target)};
}

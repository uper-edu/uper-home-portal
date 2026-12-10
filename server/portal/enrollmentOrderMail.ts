import {orderNotice} from './enrollmentNotices.ts';
import {readEnrollmentRules} from './enrollmentRules.ts';
import {invalid} from './trustWorkflow.ts';
type Client={query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
export async function orderConfirmationMail(c:Client,order:any){
 const row=(await c.query(`SELECT event_key,state,DATE_FORMAT(recorded_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS requested_at,
 TIMESTAMPDIFF(SECOND,recorded_at,UTC_TIMESTAMP(6)) AS elapsed FROM enrollment_notification_receipts
 WHERE subject_id=:p1 AND channel='email' AND kind='seat_reserved' ORDER BY recorded_at DESC,event_key DESC LIMIT 1`,[order.id])).rows[0];
 const rules=await readEnrollmentRules(c);
 return {attemptId:row?.event_key??null,state:row?.state??'not_recorded',requestedAt:row?.requested_at??null,
 canResend:!!row&&['accepted','simulated','failed','cancelled'].includes(row.state)&&Number(row.elapsed)>=rules.emailResendSeconds&&['awaiting_payment','proof_review','partial'].includes(order.state)};
}
/** Caller holds the order lock. No replay for unknown delivery and no business/event mutations. */
export async function resendOrderConfirmation(c:Client,order:any,requestId:unknown,previousAttempt:unknown){
 if(typeof requestId!=='string'||!(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/).test(requestId))invalid('enrollment_invalid_application');
 const key='email:seat_reserved:'+order.id+':resend-'+requestId;
 if((await c.query('SELECT event_key FROM enrollment_notification_receipts WHERE event_key=:p1',[key])).rows.length)return orderConfirmationMail(c,order);
 const latest=await orderConfirmationMail(c,order);
 if(!latest.canResend||latest.attemptId!==previousAttempt)invalid('enrollment_order_mail_check_required',409);
 await orderNotice(c,'seat_reserved',order.id,'resend-'+requestId,{price:Math.max(0,Number(order.price)-Number(order.received)),explicitOrderResend:true});
 await c.query("INSERT INTO portal_audit(actor,action,data) VALUES('visitor','enrollment.order_mail.requested',:p1)",[{orderId:order.id,requestId}]);
 return orderConfirmationMail(c,order);
}

import {invalid} from './trustWorkflow.ts';
type Client={query:(sql:string,params?:unknown[])=>Promise<{rows:any[]}>};
/** Read after taking the same class/order locks as proof uploads and finance writes. */
export async function enrollmentCancellationCapability(c:Client,order:any,classState:string){
  if(order.state!=='awaiting_payment'||classState==='cancelled'||Number(order.received)!==0||Number(order.before_due)!==1||Number(order.upload_active))return {canCancel:false};
  const facts=(await c.query(`SELECT
    EXISTS(SELECT 1 FROM enrollment_proofs WHERE order_id=:p1) AS proof,
    EXISTS(SELECT 1 FROM enrollment_receipts WHERE order_id=:p1) AS receipt,
    EXISTS(SELECT 1 FROM enrollment_refund_cases WHERE order_id=:p1) AS refund`,[order.id])).rows[0];
  return {canCancel:order.state==='awaiting_payment'&&classState!=='cancelled'&&Number(order.received)===0&&
    Number(order.before_due)===1&&!Number(order.upload_active)&&!Number(facts.proof)&&!Number(facts.receipt)&&!Number(facts.refund)};
}
export async function requireEnrollmentCancellation(c:Client,order:any,classState:string){
  if(!(await enrollmentCancellationCapability(c,order,classState)).canCancel)invalid('enrollment_cancel_not_available',409);
}

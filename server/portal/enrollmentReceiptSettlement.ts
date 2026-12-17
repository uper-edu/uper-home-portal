import {takenSeats} from './enrollmentInterests.ts';
import {activeLearnerOrder} from './enrollmentLearners.ts';
import {applyEnrollmentPaymentCredits,updateEnrollmentPayment} from './enrollmentPaymentCredits.ts';

type Client={query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
type LockedOrder={order:any;cohort:any};

// The caller has serialized enrollment funds, locked the class and order, and
// expired unused reservations. A verified receipt never authorizes an override.
export async function enrollmentReceiptOutcome(c:Client,{order,cohort}:LockedOrder,received:number){
  if(order.state!=='expired'){
    const state=['ended','recovered'].includes(order.state)?order.state:received>=order.price?'paid':'partial';
    return {state};
  }
  // Additional receipts must not resolve a prior placement conflict.
  if(order.data.seatRecoveryConflict||received<order.price)return {state:'expired'};
  const {rows}=await c.query(`SELECT COALESCE(SUM(r.amount-(SELECT COALESCE(SUM(a.amount),0)
    FROM enrollment_payment_credits a WHERE a.receipt_reference=r.reference)),0) AS timely
    FROM enrollment_receipts r JOIN enrollment_orders o ON o.id=r.order_id
    WHERE r.order_id=:p1 AND r.settled_at<=o.payment_due_at`,[order.id]);
  if(!(Number(rows[0].timely)>=order.price))return {state:'expired'};
  if(cohort.state==='cancelled')return {state:'paid'};
  if(cohort.state!=='published')return {state:'expired'};

  if(await activeLearnerOrder(c,cohort.id,order.email,order.data.name))
    return {state:'expired',conflict:'duplicate'};
  if(await takenSeats(c,cohort.id)>=cohort.data.capacity){
    // Verify the original, confirmed sales invitation. Neither a public
    // request ID nor fields submitted by Finance grant a capacity exception.
    const assisted=(await c.query(`SELECT id FROM enrollment_assisted_applications
      WHERE id=:p1 AND order_id=:p2 AND class_id=:p3 AND confirmed_at IS NOT NULL`,
      [order.request_id,order.id,cohort.id])).rows[0];
    if(!assisted)return {state:'expired',conflict:'full'};
  }
  return {state:'recovered'};
}

export async function settleEnrollmentReceipt(c:Client,locked:LockedOrder,amount:number,
  receiptData:Record<string,unknown>,lockOrder:Parameters<typeof applyEnrollmentPaymentCredits>[2]){
  const {order,cohort}=locked;
  const received=Number(order.received)+amount;
  const {state,conflict}=await enrollmentReceiptOutcome(c,locked,received);
  const data=conflict?{...receiptData,seatRecoveryConflict:conflict}:receiptData;
  const summary=await updateEnrollmentPayment(c,locked,received,state,data);
  await applyEnrollmentPaymentCredits(c,{order:{...order,data,state,received},cohort},lockOrder);
  return summary;
}

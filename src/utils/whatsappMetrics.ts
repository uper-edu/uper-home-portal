import {crmInstant} from './crmOperatingTime';
export const currentOrderFullyPaid=(r:any)=>['paid','recovered'].includes(r.state)&&Number(r.price)>0&&Number(r.received)>=Number(r.price);
export function summarizeWhatsAppOrders(links:any[]){
 const orders=[...new Map(links.filter(r=>r.kind==='order').map(r=>[r.record_id,r])).values()];
 const active=(r:any)=>['awaiting_payment','proof_review','partial'].includes(r.state);
 return {orders:orders.length,opportunities:new Set(links.map(r=>r.opportunity_id).filter(Boolean)).size,
  awaitingPayment:orders.filter(r=>active(r)&&Number(r.price)>Number(r.received)&&!r.pending_proof).length,
  proofReview:orders.filter(r=>active(r)&&r.pending_proof&&Number(r.price)>Number(r.received)).length,
  fullyPaid:orders.filter(currentOrderFullyPaid).length};
}
/** Samples without a real business reply remain unanswered, never zero-second successes. */
export function summarizeFirstReplies(rows:any[]){
 const samples=rows.flatMap(r=>{const start=crmInstant(r.first_inbound)?.getTime(),end=crmInstant(r.first_reply)?.getTime();return start!==undefined&&end!==undefined&&end>=start?[(end-start)/1000]:[];}).sort((a,b)=>a-b);
 return {firstReplySeconds:samples.length?Math.round(samples.reduce((a,b)=>a+b,0)/samples.length):null,
  firstReplyP95Seconds:samples.length?Math.round(samples[Math.ceil(samples.length*.95)-1]):null,
  repliedConversations:samples.length,unansweredConversations:rows.filter(r=>!!r.first_inbound).length-samples.length};
}

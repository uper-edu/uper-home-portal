import {enrollmentProgressState,type EnrollmentProgressState} from '../../src/utils/crmEnrollmentProgress.ts';
import {readEnrollmentLearnerPaymentRows,enrollmentFinanceEvidence,enrollmentPaymentPaused,withEnrollmentReceiptProofLinks} from './enrollmentLearnerPayments.ts';
type Client={query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
/** Dashboard and sales report use the same evidence matcher as the order worklist. */
export async function readOrderProgress(c:Client,orders:{id:string;state:string;class_state:string;price:number|string;received:number|string;recruitment_paused_at?:unknown;order_data?:any}[]){
 const payments=new Map(),ids=orders.filter(r=>!['paid','recovered','refunding','refunded'].includes(r.state)).map(r=>r.id);
 for(let offset=0;offset<ids.length;offset+=200)for(const [id,rows]of await readEnrollmentLearnerPaymentRows(c,ids.slice(offset,offset+200)))payments.set(id,rows);
 return new Map<string,EnrollmentProgressState>(orders.map(r=>[r.id,enrollmentProgressState({id:r.id,kind:'order',state:r.state,classCancelled:r.class_state==='cancelled',paymentPaused:enrollmentPaymentPaused(r,r.class_state),
  pendingProof:enrollmentFinanceEvidence(withEnrollmentReceiptProofLinks(payments.get(r.id),r.order_data?.learnerReceiptProofLinks)).transfers.some(t=>t.verifiedAmount===undefined)})]));
}

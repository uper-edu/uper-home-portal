export const enrollmentPaymentPausedCopy = [
  '付款已暂停。席位和剩余付款时间保留。请暂勿转账，已转账的学员仍可提交凭证。',
  'Payment is paused. Your seat and remaining payment time are reserved. Please wait to transfer funds. You can still submit proof of a transfer you already made.',
  'Pembayaran dijeda. Kursi dan sisa waktu pembayaran Anda tetap disimpan. Tunda transfer. Jika sudah transfer, Anda tetap dapat mengirim buktinya.',
] as const;

export const enrollmentExistingTransferCopy = [
  '提交已转账凭证', 'Submit proof of an existing transfer', 'Kirim bukti transfer yang sudah dilakukan',
] as const;

export type EnrollmentLearnerPayment = {
  balance: number | null;
  estimated: boolean;
  awaitingVerification: boolean;
  action: 'transfer' | 'top_up' | 'wait' | 'support' | 'none';
};

export type EnrollmentLearnerTransfer = {
  id: string;
  submittedAt: string;
  amount?: number;
  reference?: string;
  verifiedAmount?: number;
  proofCount: number;
};

export type EnrollmentFinanceTransfer = EnrollmentLearnerTransfer & {proofIds:string[];reviewDueAt?:string};

export type EnrollmentFinanceProgress = {
  reported: number;
  verified: number;
  pending: number;
  reportedTotal: number;
  missingAmounts: number;
  nextTransferId?: string;
};

export type EnrollmentProofDraft = {amount:string;reference:string;transferId?:string};
export type EnrollmentProofSubmission = {reportedAmount?:number;bankReference?:string;transferId?:string;acknowledgeReceiptCheck?:boolean};

export type EnrollmentRecordPaymentSummary = {
  kind:'paid'|'balance'|'estimatedBalance'|'amountDue'|'orderTotal';
  amount:number|undefined;
  deadline?:string;
};

/** Remaining balances use the same payment cutoff as the original order. */
export function enrollmentRecordPaymentSummary(order:{
  status:string;price:number;received:number;restored?:boolean;deadline?:string;
  payment?:EnrollmentLearnerPayment;paymentPaused?:boolean;classCancelled?:boolean;
}):EnrollmentRecordPaymentSummary {
  if(order.restored||order.status==='paid'||order.status==='paid_cancelled') {
    // Paid describes settled tuition, rather than cash receipts that may include an overpayment.
    return {kind:'paid',amount:order.price};
  }
  if(!['awaiting_payment','proof_review','partial'].includes(order.status))return {kind:'orderTotal',amount:order.price};
  const amount=order.payment?order.payment.balance??undefined:Math.max(0,order.price-order.received);
  const balance=order.status==='partial'||order.received>0||order.payment?.action==='top_up';
  const kind=order.payment?.estimated?'estimatedBalance':balance?'balance':'amountDue';
  const active=!order.paymentPaused&&!order.classCancelled;
  const deadline=active&&
    (order.status==='partial'||(order.payment?['transfer','top_up'].includes(order.payment.action):order.status==='awaiting_payment'))&&
    order.deadline&&Number.isFinite(Date.parse(order.deadline))?order.deadline:undefined;
  return {kind,amount,...(deadline?{deadline}:{})};
}

export function matchEnrollmentFinanceOrder<T extends {id:string;paymentRemark?:string}>(orders:T[], orderId:string, bankLookup:boolean) {
  return orders.find(row => row.id===orderId || (bankLookup && row.paymentRemark===orderId));
}

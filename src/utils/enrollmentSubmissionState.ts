type Submission={state?:string;orderId?:string|null;paidKnown?:boolean;orderIssue?:string;orderOutcomeState?:string;attempts?:number;mailState?:string;verifiedAt?:string|null};
export const existingEnrollmentIssue=(issue?:string)=>issue==='enrollment_already_has_seat'||issue==='enrollment_interest_existing';
/** Unfinished valid submissions, not an assertion of payment failure or an email bottleneck. */
export function submittedWithoutOrder(r:Submission){return r.state!=='superseded'&&!r.orderId&&!r.paidKnown&&!existingEnrollmentIssue(r.orderIssue);}
export function emailCodePending(r:Submission){return r.state!=='superseded'&&!r.verifiedAt&&(r.attempts??0)>0;}
export function applicationProgressLabel(r:Submission,language:string){
 const words=r.orderOutcomeState==='unknown'?['报名结果待核对','Booking outcome needs checking','Hasil pendaftaran perlu diperiksa']:
  r.orderIssue?['报名需协助','Booking needs assistance','Pendaftaran perlu bantuan']:['资料已保存，尚未建单','Details saved, no order yet','Data tersimpan, belum ada pesanan'];
 return words[language==='zh'?0:language==='id'?2:1];
}

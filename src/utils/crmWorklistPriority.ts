import {priorityAgreements} from './crmAgreementPresentation';
import {contactPaused} from './crmContact';
import {emailVerificationPending} from './crmEmailVerification';
import {submittedWithoutOrder} from './enrollmentSubmissionState';
const instant=(value:unknown)=>typeof value==='string'&&Number.isFinite(Date.parse(value))?Date.parse(value):Infinity;
export function worklistPriority(lead:any,timezone:string,now:number){
 const done={rank:6,at:Infinity,reason:'routine' as string};
 if(contactPaused(lead,now))return {...done,rank:8,reason:'contact_restricted'};
 if(lead.identityReview?.pending||lead.identityLifecycle==='pending')return {...done,rank:7,reason:'identity_review'};
 const agreements=priorityAgreements(lead,timezone,now).filter(a=>!['invalid','undated'].includes(a.status));
 const tasks=(lead.attention?.tasks??[]).filter((t:any)=>['open','overdue'].includes(t.status));
 const requests=(lead.attention?.customerRequests??[]).filter((r:any)=>!r.state||['pending','open'].includes(r.state));
 const deadlines=[...tasks.map((t:any)=>Math.min(instant(t.dueAt),instant(t.requestDueAt))),...requests.map((r:any)=>instant(r.dueAt))];
 const overdue=agreements.find(a=>a.status==='overdue');
 const due=Math.min(...deadlines);
 if(overdue||due<now)return {rank:0,at:Math.min(overdue?.sortAt??Infinity,due),reason:overdue?'agreement_overdue':'contact_overdue'};
 const date=(t:number)=>new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(t);
 const upcoming=agreements.find(a=>a.status==='soon'||a.status==='today');
 if(upcoming||Number.isFinite(due)&&date(due)===date(now))return {rank:1,at:Math.min(upcoming?.sortAt??Infinity,due),reason:upcoming?'agreement_due':'contact_today'};
 if(requests.length||tasks.some((t:any)=>['handoff','booking','enrollment'].includes(t.kind)))return {rank:2,at:Math.min(...requests.map((r:any)=>instant(r.at??r.createdAt)),instant(lead.submittedAt)),reason:'customer_request'};
 if(lead.enrollmentApplication&&submittedWithoutOrder({orderId:lead.enrollmentApplication.orderId,orderIssue:lead.enrollmentApplication.issue}))return {rank:2,at:instant(lead.enrollmentApplication.at),reason:'booking_assistance'};
 const mail=lead.enrollmentEmailVerification;
 if(emailVerificationPending(lead)&&mail&&(mail.state==='rejected'||mail.state==='unknown'||mail.acceptedAttempts>=2))
  return {rank:2,at:instant(mail.lastMailAt??lead.submittedAt),reason:mail.state==='rejected'?'code_rejected':mail.state==='unknown'?'code_unknown':'code_repeated'};
 if(tasks.length||emailVerificationPending(lead)&&!lead.enrollmentOpportunitySummary?.hasEnrollment&&!(lead.followUpLogs??[]).length)return {rank:3,at:Math.min(due,instant(lead.submittedAt)),reason:'first_contact'};
 if(lead.enrollmentOpportunitySummary?.count>0)return {rank:4,at:due,reason:'active_opportunity'};
 if(lead.followUpDisposition?.kind==='none')return {...done,reason:'no_active_followup'};
 return {...done,rank:5,at:instant(lead.attention?.latest?.at??lead.submittedAt)};
}
const labels={
 booking_assistance:['报名已提交，需协助建单','Submitted booking needs assistance','Pendaftaran diajukan, perlu bantuan membuat pesanan'],
 agreement_overdue:['客户约定已逾期','Customer commitment overdue','Janji pelanggan lewat waktu'],
 contact_overdue:['联系要求已逾期','Contact requirement overdue','Batas kontak lewat waktu'],
 agreement_due:['客户约定临近／今天到期','Customer commitment due soon / today','Janji pelanggan segera / hari ini'],
 contact_today:['首次联系今天到期','Contact due today','Batas kontak hari ini'],
 customer_request:['客户已请求协助','Customer requested help','Pelanggan meminta bantuan'],
 code_rejected:['验证码发送失败，需协助','Code delivery failed; help needed','Kode gagal dikirim; perlu bantuan'],
 code_unknown:['验证码发送结果待确认','Code delivery needs confirmation','Hasil kirim kode perlu dipastikan'],
 code_repeated:['已重发验证码，尚未验证','Code requested again; email unverified','Kode diminta lagi; email belum diverifikasi'],
 first_contact:['首次联系待处理','First contact pending','Kontak pertama belum ditangani'],
 active_opportunity:['继续跟进进行中商机','Follow up on an active opportunity','Tindak lanjuti peluang aktif'],
 identity_review:['先核对客户身份','Review customer identity first','Periksa identitas pelanggan dahulu'],
 contact_restricted:['遵守现有联系安排','Follow current contact restrictions','Ikuti pengaturan kontak'],
 routine:['按原计划跟进','Follow the existing plan','Ikuti rencana tindak lanjut'],
 no_active_followup:['暂无进行中跟进','No active follow-up','Belum ada tindak lanjut aktif'],
} as const;
export function worklistPriorityLabel(lead:any,lang:string,timezone:string,now:number){const reason=worklistPriority(lead,timezone,now).reason;return labels[reason as keyof typeof labels]?.[lang==='zh'?0:lang==='id'?2:1]??'';}

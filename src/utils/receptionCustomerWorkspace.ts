import {enrollmentWorklistState,worklistPriority} from './crmEnrollmentProgress';
import {receptionOpenIssues} from './receptionWork';
import {contactPreferences,contactStop} from './contactPreferences';
import type {CrmLanguage} from './crmLanguage';

/** Presentation only: never infer qualification from saved customer identity or legacy WA flags. */
export function receptionQualification(value:any,lang:CrmLanguage){
 const index=lang==='zh'?0:lang==='id'?2:1;
 const labels:Record<string,[string,string,string]>={qualified:['有效课程咨询','Valid course enquiry','Konsultasi kursus valid'],not_qualified:['尚无明确课程需求','No clear course need yet','Belum ada kebutuhan kursus yang jelas'],withdrawn:['本次需求已撤回','Enquiry withdrawn','Kebutuhan ditarik'],uncertain:['课程需求待确认','Course need unconfirmed','Kebutuhan kursus belum pasti']};
 return {state:value?.qualification??'uncertain',label:(labels[value?.qualification]??labels.uncertain)[index],tone:value?.qualification==='qualified'?'success' as const:'neutral' as const};
}
const historical=new Set(['paid','expired','ended','refunded','request_closed']);
export function receptionRegistrationGroups(records:any[]=[]){
 const unique=[...new Map(records.map(r=>[r.kind+':'+r.id,r])).values()];
 return {current:unique.filter(r=>!historical.has(enrollmentWorklistState(r))).sort((a,b)=>worklistPriority.indexOf(enrollmentWorklistState(a))-worklistPriority.indexOf(enrollmentWorklistState(b))),history:unique.filter(r=>historical.has(enrollmentWorklistState(r)))};
}
export function receptionWorkspaceAttention(detail:any){
 const thread=detail?.thread??{},value=detail?.consultation,records=detail?.customerProgress?.records??[];
 const help=receptionOpenIssues(thread.help).length;
 const identity=value?.identityReview?.state==='pending'||thread.profile?.identityLifecycle==='pending';
 const recognition=(value?.recognitionIssues??value?.issues??[]).length,services=(value?.serviceIssues??[]).length;
 const preference=!!contactStop(thread.profile??{},thread.channel,true)||!!thread.contactReviewRequired;
 const payments=records.filter((r:any)=>['proof_review','partial_review','closed_review','closed_balance','paid_cancelled','refunding','unknown'].includes(enrollmentWorklistState(r))).length;
 const conversions=Object.entries(detail?.conversions?.counts??{}).reduce((n,[state,count])=>n+(['failed','rejected','unknown'].includes(state)?Number(count)||0:0),0);
 return {overview:help+Number(identity)+recognition+services,enrollment:payments,followup:0,history:Number(preference)+conversions,help,identity,recognition,services,preference,conversions};
}
/** Only canonical internal destinations are created here, never customer-provided URLs. */
export function receptionRecordDestination(kind:'customer'|'opportunity',id:unknown,customerId?:string){
 if(typeof id!=='string'||!id.trim()||id.length>191)return;
 const params=new URLSearchParams(kind==='customer'?{tab:'leads',lead:id}:{tab:'opportunities',opportunity:id,...(customerId?{customerId:customerId}:{})});
 return '/crm?'+params;
}
export function receptionCountdown(ms:number){
 const seconds=Math.max(0,Math.ceil(ms/1000));
 return `${String(Math.floor(seconds/3600)).padStart(2,'0')}:${String(Math.floor(seconds/60)%60).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
}

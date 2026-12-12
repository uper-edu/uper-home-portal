import type {ReceptionIssue} from './receptionWork';

const fallback={
 knowledge_gap:['核实课程信息','Check course information','Periksa informasi kelas'],
 human_requested:['客户请求人工接手','Customer requested staff','Pelanggan meminta staf'],
 business_action:['核实客户请求','Review customer request','Periksa permintaan pelanggan'],
 customer_message:['回复客户来信','Reply to the customer','Balas pesan pelanggan'],
 ai_failure:['检查自动回复','Check automated reply','Periksa balasan otomatis'],
 delivery_failure:['核对送达状态','Check delivery','Periksa pengiriman'],
};
export type IssueFocus={thread:string;id:string};
export type ReplyWindow='open'|'template'|'unavailable';
// Presentation only. Never infer a new question or attach a reply by matching its text.
export function issueCopy(issue:ReceptionIssue,lang:string){
 const locale=lang==='zh'||lang==='id'?lang:'en';
 const names=fallback[issue.category]??fallback.business_action;
 const title=issue.title?.[locale]||names[locale==='zh'?0:locale==='id'?2:1];
 return {title,step:issue.nextStep?.[locale]||issue.reason};
}
export function issueSources(issue:ReceptionIssue){
 return issue.evidenceIds?.length?issue.evidenceIds:issue.evidenceId?[issue.evidenceId]:[];
}

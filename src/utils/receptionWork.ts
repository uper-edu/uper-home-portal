import {crmInstant} from './crmOperatingTime';
import {receptionReplyDelivered} from './receptionService';
import type {ReceptionHelp,ReceptionGuidance} from './reception';
import type {ReceptionHelpCategory} from './receptionService';
export type ReceptionIssue=ReceptionGuidance&{id:string;code?:string;evidenceId?:string;evidenceIds?:string[];reason:string;category:ReceptionHelpCategory|'customer_message';createdAt:string;status:'open'|'verified'|'responded';blocking?:boolean;resolution?:{text:string;actor:string;at:string;messageId?:string}};
export function receptionIssues(help?:ReceptionHelp):ReceptionIssue[]{
 if(!help)return [];
 if(Array.isArray(help.issues))return help.issues;
 return [{id:help.id+':legacy',evidenceId:help.evidenceId,reason:help.reason,category:help.category??'knowledge_gap',createdAt:help.createdAt,status:help.state==='resolved'||help.response&&receptionReplyDelivered(help.response.state)||help.firstReplyAt?'responded':'open'}];
}
export const receptionOpenIssues=(help?:ReceptionHelp)=>receptionIssues(help).filter(i=>i.status==='open');
/** Highlight only the customer's recorded source messages for still-open issues. */
export function receptionMessageIssues(help:ReceptionHelp|undefined,message:{id:string;direction:string}):ReceptionIssue[]{
 if(message.direction!=='in')return [];
 return receptionOpenIssues(help).filter(i=>i.evidenceId===message.id||i.evidenceIds?.includes(message.id));
}
export function receptionAttentionTone(state:ReceptionWorkState,issues:ReceptionIssue[]):'danger'|'warning'|'info'{
 if(['waiting_human','paused'].includes(state)||issues.some(i=>i.blocking))return 'danger';
 return ['mine_waiting','mine_replied','colleague'].includes(state)?'info':'warning';
}
export type ReceptionWorkState='automatic'|'assistance'|'assistance_blocked'|'waiting_human'|'mine_waiting'|'mine_replied'|'colleague'|'paused'|'unknown'|'stopped'|'closed';
export type ReceptionWork={needsHuman:boolean;state:ReceptionWorkState;rank:number;tone:'muted'|'ai'|'warning'|'danger'|'info'|'success';since:string|null;dueAt:string|null;expired:boolean;issueCount:number;reason:string;pendingCount:number;canClaim:boolean;canVerify:boolean};
const instant=(v:unknown)=>(v instanceof Date?v:typeof v==='string'?crmInstant(v):null)?.getTime()??null;
export function receptionWork(row:any,actorId:string,now=Date.now()):ReceptionWork{
 const help:ReceptionHelp|undefined=row.help,issues=receptionOpenIssues(help),service=row.service??{},pause=row.automation?.paused;
 const count=Number(row.pendingCount??0),transportPending=count>0||!!help?.response&&!receptionReplyDelivered(help.response.state),pending=transportPending||!!row.ownerId&&issues.length>0,owner=row.ownerId;
 let state:ReceptionWorkState='automatic',rank=4,tone:ReceptionWork['tone']='muted';
 if(pause?.kind==='contact_stopped'||service.code==='contact_stopped'){state='stopped';rank=6;}
 else if(row.control==='closed'&&!transportPending){state='closed';rank=6;}
 else if(pause?.kind==='delivery_unknown'||['transport_result_unknown','interrupted_delivery'].includes(service.code)){state='unknown';rank=1;tone='warning';}
 else if(owner){state=owner===actorId?pending?'mine_waiting':'mine_replied':'colleague';rank=owner===actorId?pending?1:3:5;tone='info';}
 else if(service.state==='waiting_human'){state='waiting_human';rank=1;tone='danger';}
 else if(service.state==='paused'){state='paused';rank=1;tone='danger';}
 else if(issues.length||service.state==='automatic_help'){
  state=issues.some(i=>i.blocking)?'assistance_blocked':'assistance';rank=state==='assistance_blocked'?1:2;tone=rank===1?'danger':'warning';
 }
 const issueStart=issues.map(i=>instant(i.createdAt)).filter((n):n is number=>n!==null).sort((a,b)=>a-b)[0];
 const start=pending?instant(row.pendingSince)??instant(help?.createdAt):issueStart??instant(help?.createdAt);
 const since=start===null||start===undefined?null:new Date(start).toISOString();
 const timed=rank===1||rank===2||state==='colleague'&&pending;
 const seconds=owner?help?.replySeconds:help?.claimSeconds;
 const due=timed&&since&&typeof seconds==='number'&&seconds>0?Date.parse(since)+seconds*1000:null;
 const expired=due!==null&&now>=due;
 if(state==='colleague'&&pending)rank=expired?1:2;
 const reason=issues.find(i=>i.blocking)?.reason??issues[0]?.reason??(help?.state!=='resolved'?help?.reason:'')??'';
 return {needsHuman:state==='waiting_human'||state==='mine_waiting'||(state==='colleague'&&pending),state,rank,tone,since,dueAt:due===null?null:new Date(due).toISOString(),expired,issueCount:issues.length,reason,pendingCount:count,canClaim:!!row.canReply&&!owner&&['waiting_human','automatic','assistance','assistance_blocked'].includes(state),canVerify:!!row.canReply&&(!owner||owner===actorId)&&issues.some(i=>['knowledge_gap','business_action'].includes(i.category))};
}
/** Queue counts and drill-downs share the same scope; ownership is separate from reply urgency. */
export function receptionMatchesQueue(row:any,actorId:string,queue:string,now=Date.now(),work=receptionWork(row,actorId,now)):boolean{
 switch(queue){
  case 'pending':return work.needsHuman;
  case 'urgent':return work.state==='waiting_human';
  case 'mine':return !!actorId&&row.ownerId===actorId&&row.control!=='closed'&&work.state!=='stopped';
  case 'mine_waiting':return work.state==='mine_waiting';
  case 'assistance':return work.state==='assistance'||work.state==='assistance_blocked';
  default:return queue==='all';
 }
}
export function compareReceptionWork(a:any,b:any,actorId:string,mode='priority',now=Date.now(),work=(row:any)=>receptionWork(row,actorId,now)){
 const recent=(r:any)=>instant(r.lastActivityAt??r.updatedAt)??0;
 if(mode==='recent')return recent(b)-recent(a)||String(a.channel+'/'+a.id).localeCompare(String(b.channel+'/'+b.id));
 const x=work(a),y=work(b);
 const tier=(value:ReceptionWork)=>value.rank<=2?value.rank:value.rank===6?4:3;
 if(tier(x)!==tier(y))return tier(x)-tier(y);
 if(x.rank<=2){
  if(x.expired!==y.expired)return Number(y.expired)-Number(x.expired);
  const due=(x.dueAt?Date.parse(x.dueAt):Infinity)-(y.dueAt?Date.parse(y.dueAt):Infinity);if(Number.isFinite(due)&&due)return due;
  if(!!x.dueAt!==!!y.dueAt)return x.dueAt?-1:1;
  const waiting=(x.since?Date.parse(x.since):Infinity)-(y.since?Date.parse(y.since):Infinity);if(Number.isFinite(waiting)&&waiting)return waiting;
 }
 return recent(b)-recent(a)||String(a.channel+'/'+a.id).localeCompare(String(b.channel+'/'+b.id));
}
export function receptionWorkLabel(state:ReceptionWorkState,lang='zh'){
 const labels:Record<ReceptionWorkState,[string,string,string]>={automatic:['自动接待','Automatic','Otomatis'],assistance:['自动·待协助','Automatic · assistance','Otomatis · perlu bantuan'],assistance_blocked:['自动·事项受阻','Automatic · blocked issue','Otomatis · masalah terhambat'],waiting_human:['待人工接手','Waiting for staff','Menunggu staf'],mine_waiting:['我待回复','Reply needed from me','Perlu balasan saya'],mine_replied:['我正在接待','Handling by me','Saya tangani'],colleague:['同事接待·只读','Colleague · view only','Rekan · lihat saja'],paused:['自动回复暂停','Replies paused','Balasan dijeda'],unknown:['发送结果待确认','Delivery unconfirmed','Pengiriman belum pasti'],stopped:['停止联系','Contact stopped','Kontak dihentikan'],closed:['接待已结束','Service ended','Layanan selesai']};return labels[state][lang==='en'?1:lang==='id'?2:0];
}
export const receptionAttachmentKinds=new Set(['image','document','audio','video','sticker']);
export const isReceptionAttachment=(m:{kind?:string;data?:any})=>receptionAttachmentKinds.has(m.kind??'')||!!m.data?.media;
export function attachmentUnsupportedNotice(language:string,hasText=false){
 const texts=language==='zh'?['目前这里暂不支持读取附件内容，麻烦用文字说明需要咨询的问题。','附件内容目前暂不能读取；下面先回答您写下的问题。']:language==='en'?['Attachments cannot be read here yet. Please describe what you need help with in a text message.','Attachment contents cannot be read here yet; I will answer the question you wrote.']:['Isi lampiran belum dapat dibaca di sini. Mohon tuliskan pertanyaan Anda melalui pesan teks.','Isi lampiran belum dapat dibaca di sini; saya akan menjawab pertanyaan yang Anda tulis.'];return texts[hasText?1:0];
}

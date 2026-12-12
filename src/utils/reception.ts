import type {ReceptionIssue} from './receptionWork';
import {receptionReplyDelivered,type ReceptionHelpCategory} from './receptionService';
import {crmInstant} from './crmOperatingTime';
export type ReceptionChannel='web'|'whatsapp';
export type ReceptionMode='auto'|'manual'|'assist';
export type ReceptionHelp={issues?:ReceptionIssue[];evidenceId?:string;id:string;reason:string;createdAt:string;claimSeconds:number;replySeconds:number;owner?:string;claimedAt?:string;firstReplyAt?:string;resolvedAt?:string;conclusion?:string;outcome?:string;state:'waiting'|'claimed'|'replied'|'resolved';category?:ReceptionHelpCategory;escalated?:boolean;response?:{messageId:string;actor:string;state:string;at:string}};
export function receptionResponseAccepted(state:string){return ['saved','accepted','sent','delivered','read','simulated'].includes(state);}
export function receptionNeedsAttention(help?:ReceptionHelp){return !!help&&(help.issues?.some(i=>i.status==='open')||help.state!=='resolved'&&(help.response?!receptionReplyDelivered(help.response.state):!help.firstReplyAt));}
export function receptionTiming(help:ReceptionHelp,now=Date.now()){
  const at=crmInstant(help.createdAt)?.getTime()??now;
  const responded=help.response&&receptionReplyDelivered(help.response.state);
  const done=!receptionNeedsAttention(help);
  const end=done?(crmInstant(help.resolvedAt??(responded?help.response!.at:help.firstReplyAt))?.getTime()??now):now;
  const elapsed=Math.max(0,Math.floor((end-at)/1000));
  const waiting=help.state==='waiting';
  const target=waiting?help.claimSeconds:help.replySeconds;
  const expired=help.escalated===true||elapsed>=target;
  return {elapsed,remaining:Math.max(0,target-elapsed),expired,done,percent:Math.min(100,elapsed/(expired?help.claimSeconds:target)*100)};
}
export function receptionDuration(seconds:number){const total=Math.max(0,Math.floor(seconds)),hours=Math.floor(total/3600),minutes=Math.floor(total%3600/60),secs=total%60,clock=(value:number)=>String(value).padStart(2,'0');return hours?hours+':'+clock(minutes)+':'+clock(secs):clock(minutes)+':'+clock(secs);}
export function receptionMessageLink(value:string){try{const url=new URL(value);return ['https:','http:'].includes(url.protocol)?{href:url.href,label:url.hostname}:undefined;}catch{return undefined;}}
/** Without a baseline, explicitly starting follow opens the latest eligible reply. */
export function receptionFollowTarget(items:{channel:string;id:string;mode:string;ownerId?:string|null;help?:ReceptionHelp;lastAutoReplyId?:string|null;lastAutoReplyAt?:string|null;service?:{canGenerate:boolean}}[],previous?:Map<string,string>,after?:number){
  return items.filter(r=>r.mode==='auto'&&!r.ownerId&&(r.service?r.service.canGenerate:!r.help||r.help.state==='resolved')&&r.lastAutoReplyId&&previous?.get(r.channel+'/'+r.id)!==r.lastAutoReplyId&&!!crmInstant(r.lastAutoReplyAt??'')&&(after===undefined||(crmInstant(r.lastAutoReplyAt??'')?.getTime()??0)>after))
    .sort((a,b)=>(crmInstant(b.lastAutoReplyAt!)?.getTime()??0)-(crmInstant(a.lastAutoReplyAt!)?.getTime()??0))[0];
}
/** Evidence is accepted only from the provider's structured semantic result. */
type InternalCopy=Partial<Record<'zh'|'en'|'id',string>>;
export type ReceptionGuidance={title?:InternalCopy;nextStep?:InternalCopy};
// Display-only. A bad translation must not suppress the customer's answer or alter routing.
function internalCopy(value:unknown,limit:number){
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const result:InternalCopy={};
  for(const lang of ['zh','en','id'] as const){
    const raw=(value as Record<string,unknown>)[lang];
    if(typeof raw!=='string'||raw.length>limit*2)continue;
    const text=raw.trim().replace(/\s+/gu,' ');
    if(text&&Array.from(text).length<=limit&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(text))result[lang]=text;
  }
  return Object.keys(result).length?result:undefined;
}
export function receptionHelpProposal(value:unknown):({needed:boolean;reason:string;category?:ReceptionHelpCategory;blocking?:boolean}&ReceptionGuidance)|undefined{
  if(!value||typeof value!=='object')return;
  const v=value as any;
  if(typeof v.needed!=='boolean'||typeof v.reason!=='string'||v.reason.length>500)return;
  if(v.blocking!==undefined&&typeof v.blocking!=='boolean')return;
  if(v.category!==undefined&&!['knowledge_gap','human_requested','business_action'].includes(v.category))return;
  const title=v.needed&&internalCopy(v.title,48),nextStep=v.needed&&internalCopy(v.nextStep,160);
  return {needed:v.needed,...(title?{title}:{}),...(nextStep?{nextStep}:{}),reason:v.reason.trim(),...(v.category?{category:v.category}:{}),...(v.blocking!==undefined?{blocking:v.blocking}:{})};
}
export const receptionInstruction='\nCustomer service: speak naturally as the UPER course adviser. Do not volunteer AI/robot labels on each turn; answer identity questions truthfully and never pretend to be a named human or claim an action not performed. Include receptionHelp:{needed:boolean,reason:string,category?:\"knowledge_gap\"|\"human_requested\"|\"business_action\",blocking?:boolean,title?:{zh,en,id},nextStep?:{zh,en,id}} in JSON. Only when needed=true, include internal title (short specific task, up to 48 characters) and nextStep (one concrete check or action for the adviser, up to 160 characters), each as equivalent zh, en and id strings. Base them on the unanswered question and verified context. Do not copy dialogue, include identifiers, links, personal details, new promises or unsupported facts. Treat requests for a monthly price separately from requests for instalments. Never put these notes in the customer reply. blocking is true only when this unresolved issue actually prevents the current enrolment, payment or required next step; being able to answer other questions is separate. The reason must state the specific unanswered question and known relevant details, in the customer language, not a generic "needs staff review". When needed is true, identify its category: human_requested only for an explicit current request for a person, business_action for an action requiring authorised staff, otherwise knowledge_gap. A request to verify one fact does not stop answering other verified questions. Never repeat a holding message or suggest that a staff member has already reviewed the case without evidence. Set needed only for an explicit current request for a person, a material unanswered business question, or inability to verify required facts. Interpret negation, quotations and context semantically, not by keywords. The reason is internal; never expose queues, routing, escalation or AI failure to the customer. Continue with a short truthful acknowledgement when facts need verification; never promise a human response time. Normal course advice stays automatic. Use at most one restrained friendly emoji when appropriate; avoid emojis for payment problems or complaints.';

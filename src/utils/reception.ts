import {crmInstant} from './crmOperatingTime';
export type ReceptionChannel='web'|'whatsapp';
export type ReceptionMode='auto'|'manual'|'assist';
export type ReceptionHelp={id:string;reason:string;createdAt:string;claimSeconds:number;replySeconds:number;owner?:string;claimedAt?:string;firstReplyAt?:string;resolvedAt?:string;conclusion?:string;outcome?:string;state:'waiting'|'claimed'|'replied'|'resolved';escalated?:boolean;response?:{messageId:string;actor:string;state:string;at:string}};
export function receptionResponseAccepted(state:string){return ['saved','accepted','sent','delivered','read','simulated'].includes(state);}
export function receptionNeedsAttention(help?:ReceptionHelp){return !!help&&help.state!=='resolved'&&(help.response?!receptionResponseAccepted(help.response.state):!help.firstReplyAt);}
export function receptionTiming(help:ReceptionHelp,now=Date.now()){
  const at=crmInstant(help.createdAt)?.getTime()??now;
  const responded=help.response&&receptionResponseAccepted(help.response.state);
  const done=!receptionNeedsAttention(help);
  const end=crmInstant(help.resolvedAt??(responded?help.response!.at:done?help.firstReplyAt:undefined))?.getTime()??now;
  const elapsed=Math.max(0,Math.floor((end-at)/1000));
  const waiting=help.state==='waiting';
  const target=waiting?help.claimSeconds:help.replySeconds;
  const expired=help.escalated===true||elapsed>=target;
  return {elapsed,remaining:Math.max(0,target-elapsed),expired,done,percent:Math.min(100,elapsed/(expired?help.claimSeconds:target)*100)};
}
export function receptionDuration(seconds:number){const s=Math.max(0,Math.floor(seconds));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');}
export function receptionMessageLink(value:string){try{const url=new URL(value);return ['https:','http:'].includes(url.protocol)?{href:url.href,label:url.hostname}:undefined;}catch{return undefined;}}
/** Without a baseline, explicitly starting follow opens the latest eligible reply. */
export function receptionFollowTarget(items:{channel:string;id:string;mode:string;ownerId?:string|null;help?:ReceptionHelp;lastAutoReplyId?:string|null;lastAutoReplyAt?:string|null}[],previous?:Map<string,string>){
  return items.filter(r=>r.mode==='auto'&&!r.ownerId&&(!r.help||r.help.state==='resolved')&&r.lastAutoReplyId&&previous?.get(r.channel+'/'+r.id)!==r.lastAutoReplyId&&!!crmInstant(r.lastAutoReplyAt??''))
    .sort((a,b)=>(crmInstant(b.lastAutoReplyAt!)?.getTime()??0)-(crmInstant(a.lastAutoReplyAt!)?.getTime()??0))[0];
}
/** Evidence is accepted only from the provider's structured semantic result. */
export function receptionHelpProposal(value:unknown):{needed:boolean;reason:string}|undefined{
  if(!value||typeof value!=='object')return;
  const v=value as any;
  if(typeof v.needed!=='boolean'||typeof v.reason!=='string'||v.reason.length>500)return;
  return {needed:v.needed,reason:v.reason.trim()};
}
export const receptionInstruction='\nCustomer service: speak naturally as the UPER course adviser. Do not volunteer AI/robot labels on each turn; answer identity questions truthfully and never pretend to be a named human or claim an action not performed. Include receptionHelp:{needed:boolean,reason:string} in JSON. Set needed only for an explicit current request for a person, a material unanswered business question, or inability to verify required facts. Interpret negation, quotations and context semantically, not by keywords. The reason is internal; never expose queues, routing, escalation or AI failure to the customer. Continue with a short truthful acknowledgement when facts need verification; never promise a human response time. Normal course advice stays automatic. Use at most one restrained friendly emoji when appropriate; avoid emojis for payment problems or complaints.';

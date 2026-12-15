import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {contactStop} from '../../src/utils/contactPreferences.ts';
import {receptionOpenIssues} from '../../src/utils/receptionWork.ts';
import {receptionServicePolicy} from '../../src/utils/receptionService.ts';
import type {ReceptionThread} from './reception.ts';

// The caller holds the conversation and reception locks in the same transaction.
export function recoveryCandidate(thread:ReceptionThread,conversation:any){
 const pause=thread.data.automation?.paused;
 if(!pause||!['delivery_unknown','delivery_failure','ai_failure'].includes(pause.kind)||
    thread.mode!=='auto'||thread.owner_id||conversation?.control!=='waiting'||conversation.owner_id||
    !conversation.lead_id||conversation.id!==thread.conversation_id||contactStop(thread.data,'whatsapp',true))return false;
 return !receptionOpenIssues(thread.data.help).some(issue=>issue.blocking||
    ['human_requested','business_action','customer_message'].includes(issue.category)||
    issue.category==='delivery_failure'&&!!pause.messageId&&issue.evidenceId!==pause.messageId);
}

export async function safeToRecover(db:any,thread:ReceptionThread,conversation:any){
 if(!recoveryCandidate(thread,conversation))return false;
 const {currentContact,contactReviewPending}=await import('./contactPreferences.ts');
 const customer=await currentContact(db,conversation.lead_id);
 return !!customer?.profile&&!contactStop(customer.profile,'whatsapp',true)&&!await contactReviewPending(db,conversation.id);
}

export function freshReviewedTurn(messages:any[],jobs:any[],pauseAt:string,now:Date){
 const barrier=crmInstant(pauseAt)?.getTime()??Infinity;
 const time=(at:any)=>crmInstant(at)?.getTime()??0;
 return jobs.length>0&&messages.length===jobs.length&&messages.every(m=>{
  const job=jobs.find(j=>j.message_id===m.id);
  return job&&time(job.created_at)>barrier&&time(m.created_at)>barrier&&time(m.created_at)<=now.getTime()&&
   m.kind==='text'&&m.direction==='in'&&m.body?.trim()&&!m.data?.purpose&&m.data?.contactReview?.state==='reviewed'&&
   m.data?.handling?.version===receptionServicePolicy&&m.data.handling.state==='pending'&&!m.data.handling.replyMessageId;
 });
}

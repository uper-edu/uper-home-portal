import {readConsultationRecord} from './consultationRecords.ts';
import {createHash} from 'node:crypto';
import {contactPreferences,contactStop,contactScopes,contactScopeAffects,contactServiceReplyAllowed,withThreadContactStops,type ContactDecision,type ContactScope,type ContactEvidence,type ContactPurpose} from '../../src/utils/contactPreferences.ts';
import {canonicalIdentity} from './identityConsolidation.ts';
import {waEnvironment} from './whatsappSettings.ts';
import {receptionThread,saveReception,receptionActivity} from './reception.ts';
import {receptionServicePolicy} from '../../src/utils/receptionService.ts';
import {fact,invalid} from './trustWorkflow.ts';
export async function currentContact(db:any,leadId:string){
 const root=await canonicalIdentity(db,leadId);if(!root)return;
 const row=(await db.query('SELECT id,profile FROM portal_leads WHERE id=:p1 FOR UPDATE',[root.id])).rows[0];return row;
}
/** Only this transaction's canonical customer changes; no contact lookup or identity merge. */
export async function applyContactDecision(db:any,input:{channel:'web'|'whatsapp';id:string;leadId?:string|null;decision:ContactDecision;actor:string;at:Date;source?:string;manualQuote?:string;reviewer?:string}){
 if(!['none',...contactScopes].includes(input.decision.stop))invalid('contact_scope_invalid');
 const {channel,id,decision,actor,at}=input,thread=await receptionThread(db,channel,id,true,true);
 if(!thread)return;
 const linkedId=input.leadId??(await readConsultationRecord(db,channel,id))?.lead_id;
 const customer=linkedId?await currentContact(db,linkedId):undefined;
 const profile=withThreadContactStops(customer?.profile??{},thread.data.contactPreferences),policy=profile.contactPreferences;
 let instructionAt=at;
 if(decision.evidence.length&&(actor==='ai'||!input.manualQuote)){
  const rows=channel==='whatsapp'?(await db.query("SELECT id,created_at,data FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND JSON_CONTAINS(:p3,JSON_QUOTE(id))",[waEnvironment(),id,JSON.stringify(decision.evidence.map(e=>e.messageId))])).rows:
   (await db.query("SELECT id,created_at FROM messages WHERE conversation_id=:p1 AND role='user' AND JSON_CONTAINS(:p2,JSON_QUOTE(id))",[id,JSON.stringify(decision.evidence.map(e=>e.messageId))])).rows;
  const times=rows.map((row:any)=>new Date(row.data?.handling?.receivedAt??row.created_at).getTime()).filter((v:number)=>Number.isFinite(v)&&v<=at.getTime()+60000);
  if(times.length)instructionAt=new Date(Math.max(...times));else if(decision.service)return {profile,thread};
 }
 const e=decision.evidence.at(-1),evidence:ContactEvidence={channel:input.source??channel,conversationId:id,...(e&&!input.manualQuote?{messageId:e.messageId}:{}),quote:input.manualQuote??e?.quote??'',actor,at:instructionAt.toISOString()};
 // Staff can confirm resuming service. This action cannot grant a subscription.
 if(customer&&input.reviewer&&decision.service&&decision.followup==='none'&&decision.stop==='none'){
  await fact(db,customer.id,'contact.service_confirmed',actor,{channel,conversationId:id,reviewer:input.reviewer,evidence});
 }
 if(decision.stop==='none'&&decision.followup==='none'&&(!decision.service||!contactStop({...profile,contactPreferences:policy},channel)))return {profile,thread};
 if(decision.stop!=='none'&&policy.stops[decision.stop]&&Date.parse(policy.stops[decision.stop]!.at)>instructionAt.getTime())return {profile,thread};
 if(decision.stop!=='none'){
  if(!policy.stops[decision.stop]||Date.parse(policy.stops[decision.stop]!.at)<=instructionAt.getTime())policy.stops[decision.stop]=evidence;
  for(const purpose of Object.keys(policy.requests) as ContactPurpose[]){
   const request=policy.requests[purpose];
   if(request&&!(Date.parse(request.at)>instructionAt.getTime())&&contactScopeAffects(decision.stop,request.channel,purpose!=='answer'))delete policy.requests[purpose];
  }
  if(contactScopeAffects(decision.stop,channel)){
   thread.data.automation={version:receptionServicePolicy,paused:{kind:'contact_stopped',code:'contact_stopped',at:instructionAt.toISOString(),recoverOnInbound:false}};
   delete thread.data.contactServiceReturn;
   if(channel==='whatsapp'){
    await db.query("UPDATE whatsapp_jobs SET state='done',claimed_at=NULL WHERE environment=:p1 AND conversation_id=:p2 AND state IN ('pending','processing','deferred')",[waEnvironment(),id]);
    await db.query("UPDATE whatsapp_messages SET data=JSON_SET(data,'$.handling.state','contact_stopped','$.handling.code','contact_stopped') WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND data->>'$.handling.state' IN ('pending','deferred','queued')",[waEnvironment(),id]);
   }
  }
 }
 if((decision.stop==='none'||!contactScopeAffects(decision.stop,channel,decision.followup!=='answer'))&&decision.followup!=='none'&&e){
  const purpose=decision.followup,requestId=createHash('sha256').update(JSON.stringify([channel,id,e.messageId,purpose])).digest('hex');
  const prior=policy.requests[purpose];
  // Replay and late decisions must not replace a newer request or a consumed one.
  if(prior?.id!==requestId&&(!prior||!(Date.parse(prior.at)>instructionAt.getTime())))policy.requests[purpose]={...evidence,id:requestId,purpose,
   ...(channel==='whatsapp'&&purpose==='marketing'&&decision.advice?{advice:decision.advice}:{})};
 }
 const stop=contactStop({...profile,contactPreferences:policy},channel);
 if((decision.service||decision.followup!=='none')&&stop&&instructionAt.getTime()>Date.parse(stop.at)){
  thread.data.contactServiceReturn={messageIds:decision.evidence.map(e=>e.messageId),at:instructionAt.toISOString(),stopAt:stop.at};
  if(thread.data.automation?.paused?.kind==='contact_stopped'){
   thread.data.automation={version:receptionServicePolicy,resumedAt:at.toISOString(),resumedBy:'customer-return'};
   if(channel==='whatsapp'&&!thread.owner_id)await db.query("UPDATE whatsapp_conversations SET control='ai',revision=revision+1 WHERE environment=:p1 AND id=:p2 AND owner_id IS NULL",[waEnvironment(),id]);
  }
 }
 thread.data.contactPreferences=policy;await saveReception(db,thread);
 if(customer){
  const legacyStop=decision.stop==='whatsapp'||decision.stop==='all';
  await db.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[customer.id,{...customer.profile,contactPreferences:policy,...(legacyStop?{whatsappFollowupAllowed:false,whatsappContactStoppedAt:instructionAt.toISOString()}: {})}]);
  if(decision.stop!=='none'||decision.followup!=='none')await fact(db,customer.id,'contact.preference',actor,{channel,conversationId:id,reviewer:input.reviewer,stop:decision.stop,followup:decision.followup,evidence:{...evidence,...(decision.followup==='marketing'&&decision.advice?{advice:decision.advice}:{})}});
 }
 await receptionActivity(db,thread,actor,'contact.reviewed','contact:'+actor+':'+(e?.messageId??at.toISOString()),{stop:decision.stop,followup:decision.followup,evidenceIds:decision.evidence.map(e=>e.messageId)},linkedId);
 return {profile:{...profile,contactPreferences:policy},thread};
}
/** The caller holds the conversation lock when used for a write/send decision. */
export async function readThreadContact(db:any,channel:'web'|'whatsapp',id:string,leadId?:string|null){
 const thread=await receptionThread(db,channel,id);
 const linkedId=leadId??(await readConsultationRecord(db,channel,id))?.lead_id;
 const customer=linkedId?await currentContact(db,linkedId):undefined;
 return withThreadContactStops(customer?.profile??{},thread?.data.contactPreferences);
}
export async function contactReviewSource(db:any,id:string){
 return (await db.query("SELECT incoming.id,incoming.conversation_id,incoming.data->>'$.contactReview.state' AS review_state FROM whatsapp_messages incoming JOIN whatsapp_conversations sibling ON sibling.environment=incoming.environment AND sibling.id=incoming.conversation_id JOIN portal_leads linked ON linked.id=sibling.lead_id JOIN whatsapp_conversations current ON current.environment=incoming.environment AND current.id=:p2 JOIN portal_leads customer ON customer.id=current.lead_id WHERE incoming.environment=:p1 AND incoming.direction='in' AND incoming.data->>'$.contactReview.state' IN ('pending','needs_review') AND (sibling.id=current.id OR COALESCE(linked.profile->>'$.identityMergedInto',linked.id)=COALESCE(customer.profile->>'$.identityMergedInto',customer.id)) LIMIT 1",[waEnvironment(),id])).rows[0];
}
export async function contactReviewPending(db:any,id:string){return !!await contactReviewSource(db,id);}
export async function assertContactReply(db:any,id:string,leadId:string,replyIds:string[]){
 const customer=await currentContact(db,leadId),thread=await receptionThread(db,'whatsapp',id);
 if(!customer)invalid('whatsapp_conversation_unavailable',404);
 if(await contactReviewPending(db,id))invalid('contact_review_required',409);
 if(!contactServiceReplyAllowed(customer?.profile,replyIds,thread?.data.contactServiceReturn))invalid('reception_contact_stopped',409);
 return {customer,thread};
}
export async function claimContactRequest(db:any,customer:any,purpose:ContactPurpose,basisId:string,messageId:string,finish?:'fulfilled'|'released'){
 if(basisId==='legacy-service'||basisId==='current-service-window'||basisId==='manual-marketing')return;
 const policy=contactPreferences(customer.profile),request=policy.requests[purpose];
 if(!request||request.id!==basisId||request.fulfilledBy||request.claimedBy&&request.claimedBy!==messageId)invalid('customer_request_unavailable',409);
 if(finish==='fulfilled'&&purpose==='marketing')delete request.claimedBy;else if(finish==='fulfilled')request.fulfilledBy=messageId;else if(finish==='released')delete request.claimedBy;else request.claimedBy=messageId;
 await db.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[customer.id,{...customer.profile,contactPreferences:policy}]);
}

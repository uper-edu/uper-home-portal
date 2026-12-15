import {safeToRecover} from './whatsappRecovery.ts';
import {contactServiceReplyAllowed} from '../../src/utils/contactPreferences.ts';
import {applyContactDecision,readThreadContact} from './contactPreferences.ts';
import {receptionReplyIssueIds,markReceptionIssueReplies} from '../../src/utils/receptionIssueReply.ts';
import {projectReceptionHelp,receptionLegacyEvidence} from './receptionWork.ts';
import {receptionIssues,receptionOpenIssues,type ReceptionIssue} from '../../src/utils/receptionWork.ts';
import {receptionServicePolicy,receptionServiceState,receptionReplyDelivered,type ReceptionAutomation,type ReceptionPauseKind,type ReceptionHelpCategory} from '../../src/utils/receptionService.ts';
import {continueReceptionMessages,pendingReceptionMessages,validateReceptionReplyIds,markReceptionMessageCoverage,releaseReceptionReplyCoverage,continueWebReception,webReceptionReplyIds,markWebReceptionCoverage} from './receptionPending.ts';
import {publishReceptionChange} from './receptionEvents.ts';
import {randomUUID,createHash} from 'node:crypto';
import {allowed,salesInboxReader,type Employee} from './identity.ts';
import {canClaimRecord} from '../../src/utils/accessControl.ts';
import {invalid,operation} from './trustWorkflow.ts';
import {waEnvironment} from './whatsappSettings.ts';
import {waConversationAccess,canWhatsAppReply,whatsappReply} from './whatsappConversations.ts';
import {canonicalIdentity} from './identityConsolidation.ts';
import {readConsultationRecord} from './consultationRecords.ts';
import {acknowledgeWebConsultationReply,bindWebConsultationReply} from './consultationFollowup.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {whatsAppWindowState,type WhatsAppFreeEntryWindow} from '../../src/utils/whatsappWindow.ts';
import type {ReceptionChannel,ReceptionHelp,ReceptionMode} from '../../src/utils/reception.ts';
import {receptionResponseAccepted} from '../../src/utils/reception.ts';
export type ReceptionThread={environment:string;channel:ReceptionChannel;conversation_id:string;mode:ReceptionMode;owner_id:string|null;revision:number;data:{whatsappWindowV1?:WhatsAppFreeEntryWindow;automation?:ReceptionAutomation;help?:ReceptionHelp;draft?:string;draftFor?:string;contactPreferences?:import('../../src/utils/contactPreferences.ts').ContactPreferences;contactReviewVersion?:1;contactServiceReturn?:{messageIds:string[];stopAt:string;at:string};lastSeenAt?:string;reads?:Record<string,string>;readIds?:Record<string,string>;verifiedNotes?:{issueId:string;text:string;actor:string;at:string}[]};created_at:Date;updated_at:Date};
export async function receptionThread(db:any,channel:ReceptionChannel,id:string,create=false,lock=false):Promise<ReceptionThread|undefined>{
  if(create)await db.query("INSERT INTO reception_threads(environment,channel,conversation_id,mode,owner_id,revision,data,created_at,updated_at) VALUES(:p1,:p2,:p3,'auto',NULL,0,:p4,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE conversation_id=conversation_id",[waEnvironment(),channel,id,{}]);
  return (await db.query('SELECT * FROM reception_threads WHERE environment=:p1 AND channel=:p2 AND conversation_id=:p3'+(lock?' FOR UPDATE':''),[waEnvironment(),channel,id])).rows[0];
}
export async function saveReception(db:any,row:ReceptionThread){
  await db.query('UPDATE reception_threads SET mode=:p4,owner_id=:p5,revision=revision+1,data=:p6,updated_at=UTC_TIMESTAMP(6) WHERE environment=:p1 AND channel=:p2 AND conversation_id=:p3',[waEnvironment(),row.channel,row.conversation_id,row.mode,row.owner_id,row.data]);row.revision++;
}
export async function receptionActivity(db:any,row:Pick<ReceptionThread,'channel'|'conversation_id'>,actor:string,kind:string,key:string,data:any={},leadId?:string|null){
  await db.query('INSERT INTO reception_activities(environment,id,event_key,channel,conversation_id,lead_id,actor,kind,data,created_at) VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,:p8,:p9,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE id=id',[waEnvironment(),randomUUID(),key,row.channel,row.conversation_id,leadId??null,actor,kind,data]);
}
export async function pauseReceptionAutomation(db:any,channel:ReceptionChannel,id:string,kind:ReceptionPauseKind,code:string,recoverOnInbound:boolean,now=new Date()){
 const row=(await receptionThread(db,channel,id,true,true))!;
 row.data.automation={version:receptionServicePolicy,paused:{kind,code,at:now.toISOString(),recoverOnInbound}};
 await saveReception(db,row);return row;
}
export async function raiseReceptionHelp(db:any,channel:ReceptionChannel,id:string,reason:string,evidenceId:string,leadId?:string|null,now=new Date(),options:{guidance?:Pick<ReceptionIssue,'title'|'nextStep'>;category?:ReceptionHelpCategory;pause?:ReceptionPauseKind;code?:string;recoverOnInbound?:boolean;blocking?:boolean;evidenceIds?:string[]}={}){
 const row=(await receptionThread(db,channel,id,true,true))!;
 row.data.automation??={version:receptionServicePolicy};
 const previous=row.data.automation.paused;
 const delivery=options.pause==='delivery_unknown'||options.pause==='delivery_failure';
 // A technical fault cannot replace a customer stop, staff handoff or another outstanding uncertainty.
 if(options.pause&&(!delivery||(!row.owner_id&&row.mode==='auto'&&(!previous||
    previous.kind==='delivery_failure'&&previous.messageId===evidenceId))))row.data.automation={version:receptionServicePolicy,paused:{kind:options.pause,...(delivery?{messageId:evidenceId}:{}),code:options.code??options.pause,at:now.toISOString(),recoverOnInbound:options.recoverOnInbound===true}};
 const issue:ReceptionIssue={
  ...(options.guidance?.title?{title:options.guidance.title}:{}),
  ...(options.guidance?.nextStep?{nextStep:options.guidance.nextStep}:{}),
  id:evidenceId+':'+(options.category??'knowledge_gap'),...(options.code?{code:options.code}:{}),evidenceId,evidenceIds:options.evidenceIds??[evidenceId],reason:reason.slice(0,500),category:options.category??'knowledge_gap',createdAt:now.toISOString(),status:'open',blocking:options.blocking===true};
 if(row.data.help&&row.data.help.state!=='resolved'){
  row.data.help=projectReceptionHelp(row.data.help,await receptionLegacyEvidence(db,Array.isArray(row.data.help.issues)?[]:[row.data.help.id]))!;
  if(!row.data.help.issues!.some(i=>i.evidenceId===evidenceId&&i.category===issue.category))row.data.help.issues!.push(issue);
  await saveReception(db,row);
  await receptionActivity(db,row,'system','help.evidence','help-evidence:'+row.data.help.id+':'+evidenceId,{helpId:row.data.help.id,evidenceId,reason,category:options.category??'knowledge_gap'},leadId);
  return row;
 }
 const cfg=(await db.query('SELECT value FROM portal_settings WHERE id=:p1',['reception_v1:'+waEnvironment()])).rows[0]?.value??{};
 const seconds=(v:any,f:number)=>Number.isSafeInteger(v)&&v>0&&v<=86400?v:f;
 row.data.help={issues:[issue],evidenceId,id:randomUUID(),reason:reason.slice(0,500),category:options.category??'knowledge_gap',createdAt:now.toISOString(),claimSeconds:seconds(cfg.claimSeconds,60),replySeconds:seconds(channel==='web'?cfg.webReplySeconds:cfg.whatsappReplySeconds,channel==='web'?120:180),state:row.owner_id?'claimed':'waiting',...(row.owner_id?{owner:row.owner_id,claimedAt:now.toISOString()}:{})};
 await saveReception(db,row);
 await receptionActivity(db,row,'system','help.identified','help:'+row.data.help.id,{helpId:row.data.help.id,evidenceId,reason,category:row.data.help.category,identifiedAt:now.toISOString()},leadId);
 return row;
}
export async function receptionAccess(db:any,e:Employee,channel:ReceptionChannel,id:string,lock=false,inboxRead=false){
  if(!['web','whatsapp'].includes(channel))invalid('reception_not_found',404);
  let source:any;
  const shared=inboxRead&&salesInboxReader(e);
  if(channel==='whatsapp')source=await waConversationAccess(db,e,id,lock,inboxRead);
  else{
    source=(await db.query('SELECT c.*,l.profile FROM conversations c LEFT JOIN portal_leads l ON l.id=c.lead_id WHERE c.id=:p1'+(lock?' FOR UPDATE':''),[id])).rows[0];
    // A confirmed association must NARROW the former anonymous staff scope.
    // Enforce the associated customer's existing ACL before returning any data;
    // no raw conversation ownership or visitor/order authorisation is changed.
    if(source&&!source.lead_id){
      const association=await readConsultationRecord(db,'web',id);
      if(association?.lead_id){
        const customer=await canonicalIdentity(db,association.lead_id);
        if(!customer||!(shared||allowed(e,customer.profile)))invalid('reception_not_found',404);
        source={...source,lead_id:customer.id,profile:customer.profile};
      }
    }
    if(source?.lead_id&&source.profile?.identityMergedInto)source.profile=(await canonicalIdentity(db,source.lead_id))?.profile;
    if(!source||!(shared||allowed(e,source.profile??{owner:null,team:'sales'})))invalid('reception_not_found',404);
  }
  const profile=source.profile??{owner:null,team:'sales'};
  const canReply=canWhatsAppReply(e,profile)||canClaimRecord(e,profile);
  const transcriptOnly=shared&&!allowed(e,profile);
  const row=await receptionThread(db,channel,id,false,lock);
  const shiftSales=salesInboxReader(e)&&(e.grants?e.permissions.includes('crm.followup')&&!!e.grants['crm.followup']?.length:e.permissions.includes('crm.write')||e.permissions.includes('crm.followup'));
  const shiftReply=shiftSales&&row?.owner_id===e.id&&row.mode==='manual';
  const canTakeOver=!!(shiftSales&&row?.owner_id&&row.owner_id!==e.id&&row.mode!=='auto'&&source.control!=='closed'&&
    !['contact_stopped','delivery_unknown'].includes(row.data.automation?.paused?.kind??'')&&
    (channel!=='whatsapp'||source.control==='human'&&source.owner_id===row.owner_id));
  return {source,profile,transcriptOnly,canTakeOver,shiftReply,canReply:!transcriptOnly&&canReply,row};
}
export async function receptionAction(db:any,e:Employee,channel:ReceptionChannel,id:string,body:any){
  const takeover=body.action==='takeover';
  const shared=takeover||body.action==='release';
  const access=await receptionAccess(db,e,channel,id,true,shared);
  if(takeover&&!access.canTakeOver&&access.row?.owner_id!==e.id)invalid('reception_changed',409);
  const row=access.row??(await receptionThread(db,channel,id,true,true))!;
  return operation(db,e.id,body,{leadId:access.source.lead_id??'visitor:'+id,kind:'reception.action:'+channel+':'+id,authorize:async()=>{await receptionAccess(db,e,channel,id,false,shared);}},async()=>{
    if(takeover){
      if(!access.canTakeOver||body.previousOwner!==row.owner_id||body.confirmed!==true)invalid('reception_changed',409);
    }else if(!access.canReply&&!(body.action==='release'&&access.shiftReply))invalid('reception_forbidden',403);
    if(body.revision!==row.revision)invalid('reception_changed',409);
    if(body.action==='contact_stop'||body.action==='contact_review'){
      if(!canWhatsAppReply(e,access.profile))invalid('reception_forbidden',403);
      const scopes=['web','whatsapp','web_marketing','whatsapp_marketing','marketing','all'];
      if(body.action==='contact_stop'&&(!scopes.includes(body.scope)||typeof body.reason!=='string'||!body.reason.trim()||body.reason.length>2000||!['whatsapp','web','email','phone','other'].includes(body.source)))invalid('contact_evidence_required');
      const pending=channel==='whatsapp'?(await db.query("SELECT id,body FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND data->>'$.contactReview.state' IN ('pending','needs_review') ORDER BY created_at,id LIMIT 100",[waEnvironment(),id])).rows:[];
      if(body.action==='contact_review'&&!pending.length)invalid('contact_review_unavailable',409);
      const decision={stop:body.action==='contact_stop'?body.scope:'none',service:body.action==='contact_review',followup:'none',evidence:pending.filter((m:any)=>m.body?.trim()).map((m:any)=>({messageId:m.id,quote:m.body.slice(0,2000)}))} as const;
      const applied=await applyContactDecision(db,{channel,id,leadId:access.source.lead_id,decision:decision as any,actor:e.id,at:new Date(),source:body.action==='contact_stop'?body.source:channel,manualQuote:body.action==='contact_stop'?body.reason:undefined,reviewer:e.displayName??e.id});
      if(channel==='whatsapp'&&pending.length)await db.query("UPDATE whatsapp_messages SET data=JSON_SET(data,'$.contactReview.state','reviewed','$.contactReview.actor',:p4) WHERE environment=:p1 AND conversation_id=:p2 AND JSON_CONTAINS(:p3,JSON_QUOTE(id))",[waEnvironment(),id,JSON.stringify(pending.map((m:any)=>m.id)),e.id]);
      if(body.action==='contact_review'&&applied?.thread.data.automation?.paused?.code==='contact_review_required'){
        const reviewed=applied.thread;
        reviewed.data.automation={version:receptionServicePolicy,resumedAt:new Date().toISOString(),resumedBy:e.id};
        // The employee confirmed these current messages, never the older deferred queue.
        if(reviewed.data.help?.issues)for(const issue of reviewed.data.help.issues)if(issue.code==='contact_review_required'&&issue.status==='open'){issue.status='verified';issue.resolution={actor:e.id,at:new Date().toISOString(),text:'Current contact instruction reviewed'};}
        if(reviewed.data.help&&!receptionOpenIssues(reviewed.data.help).length){reviewed.data.help.state='resolved';reviewed.data.help.resolvedAt=new Date().toISOString();}
        await saveReception(db,reviewed);
        if(channel==='whatsapp'){
          if(!reviewed.owner_id&&reviewed.mode==='auto')await db.query("UPDATE whatsapp_conversations SET control='ai',revision=revision+1 WHERE environment=:p1 AND id=:p2 AND owner_id IS NULL",[waEnvironment(),id]);
          await db.query("UPDATE whatsapp_jobs SET state='pending',claimed_at=NULL WHERE environment=:p1 AND conversation_id=:p2 AND state='deferred' AND JSON_CONTAINS(:p3,JSON_QUOTE(message_id))",[waEnvironment(),id,JSON.stringify(pending.map((m:any)=>m.id))]);
        }
      }
      return {revision:applied?.thread.revision??row.revision};
    }
    if(row.data.help)row.data.help=projectReceptionHelp(row.data.help,await receptionLegacyEvidence(db,Array.isArray(row.data.help.issues)?[]:[row.data.help.id]));
    const help=row.data.help,active=help&&help.state!=='resolved';
    if(body.action==='verify'){
      if(row.owner_id&&row.owner_id!==e.id)invalid('reception_already_taken',409);
      const issue=help?.issues?.find(i=>i.id===body.issueId&&i.status==='open');
      if(!issue||!['knowledge_gap','business_action'].includes(issue.category))invalid('reception_issue_unavailable',409);
      if(typeof body.text!=='string'||!body.text.trim()||body.text.length>1000)invalid('reception_verification_required');
      const at=new Date().toISOString();issue.status='verified';issue.resolution={text:body.text.trim(),actor:e.id,at};
      row.data.verifiedNotes=[...(row.data.verifiedNotes??[]),{issueId:issue.id,text:body.text.trim(),actor:e.id,at}];
      if(!receptionOpenIssues(help).length){help!.state='resolved';help!.resolvedAt=at;help!.outcome='verified';}
      await saveReception(db,row);await receptionActivity(db,row,e.id,'assistance.verified','verify:'+e.id+':'+body.requestId,{helpId:help?.id,issueId:issue.id,evidenceId:issue.evidenceId,text:body.text.trim()},access.source.lead_id);
      return {revision:row.revision};
    }
    const originalPause=row.data.automation?.paused;
    const technicalResume=channel==='whatsapp'&&body.action==='resume'&&originalPause&&['delivery_unknown','delivery_failure','ai_failure'].includes(originalPause.kind);
    if(technicalResume&&(body.confirmed!==true||body.continuePending!==false||!await safeToRecover(db,row,access.source)))invalid('reception_changed',409);
    const returning=body.action==='resume'||body.action==='finish'||body.action==='resolve'||body.action==='mode'&&body.mode==='auto';
    if(returning&&(row.data.automation?.paused?.kind==='contact_stopped'||!contactServiceReplyAllowed(await readThreadContact(db,channel,id,access.source.lead_id),row.data.contactServiceReturn?.messageIds??[],row.data.contactServiceReturn,channel)))invalid('reception_contact_stopped',409);
    if(body.action==='claim'&&row.owner_id===e.id&&row.mode===(body.mode==='manual'?'manual':'assist'))return {revision:row.revision};
    if(body.action==='claim'||takeover){
      if(!takeover&&row.owner_id&&row.owner_id!==e.id)invalid('reception_already_taken',409);
      if(takeover){delete row.data.draft;delete row.data.draftFor;}
      row.owner_id=e.id;row.mode=takeover||body.mode==='manual'?'manual':'assist';
      if(active){await receptionEscalate(db,row);help.owner=e.id;help.claimedAt??=new Date().toISOString();help.state=help.firstReplyAt?'replied':'claimed';}
    }else if(body.action==='mode'){
      if(row.owner_id!==e.id)invalid('reception_claim_required',409);
      if(!['auto','manual','assist'].includes(body.mode))invalid('reception_mode_invalid');
      if(body.mode==='auto'&&active)invalid('reception_finish_required',409);
      row.mode=body.mode;
      if(body.mode==='auto'){
        row.owner_id=null;
        if(channel==='web'&&row.data.automation?.paused?.kind==='colleague_queue')row.data.automation={version:receptionServicePolicy,resumedAt:new Date().toISOString(),resumedBy:e.id};
      }
    }else if(body.action==='release'){
      if(row.owner_id!==e.id)invalid('reception_claim_required',409);
      row.owner_id=null;row.mode='auto';if(active){help.state='waiting';delete help.owner;}
      row.data.automation={version:receptionServicePolicy,paused:{kind:'colleague_queue',code:'colleague_queue',at:new Date().toISOString(),recoverOnInbound:false}};
    }else if(body.action==='resolve'){
      if(row.owner_id!==e.id||!active)invalid('reception_claim_required',409);
      if(typeof body.conclusion!=='string'||!body.conclusion.trim()||body.conclusion.length>1000||!['resolved','unreachable','followup'].includes(body.outcome))invalid('reception_conclusion_required');
      if(body.outcome==='resolved'&&!help.firstReplyAt)invalid('reception_reply_required',409);
      for(const issue of receptionOpenIssues(help)){issue.status='verified';issue.resolution={text:body.conclusion.trim(),actor:e.id,at:new Date().toISOString()};}
      Object.assign(help,{state:'resolved',resolvedAt:new Date().toISOString(),conclusion:body.conclusion.trim(),outcome:body.outcome});row.owner_id=null;row.mode='auto';
    }else if(body.action==='resume'){
      if(row.owner_id)invalid('reception_already_taken',409);
      if(row.data.automation?.paused?.kind==='contact_stopped')invalid('reception_contact_stopped',409);
      row.owner_id=null;row.mode='auto';
      row.data.automation={version:receptionServicePolicy,resumedAt:new Date().toISOString(),resumedBy:e.id};
    }else if(body.action==='finish'){
      if(row.owner_id!==e.id)invalid('reception_claim_required',409);
      if(active){
        // A completed staff handoff is not a claim that the customer's issue was resolved.
        const response=help.response;
        const evidence=channel==='web'?
          (await db.query("SELECT m.id FROM messages m JOIN reception_activities a ON a.environment=:p1 AND a.channel='web' AND a.conversation_id=m.conversation_id AND a.kind='message.submitted' AND a.data->>'$.messageId'=m.id AND a.data->>'$.helpId'=:p3 WHERE m.conversation_id=:p2 AND (:p4 IS NULL OR m.id=:p4) AND m.status='completed' AND m.metadata->>'$.humanService'='true' ORDER BY m.created_at DESC LIMIT 1",[waEnvironment(),id,help.id,response?.messageId??null])).rows[0]:
          (await db.query("SELECT m.id,m.state FROM whatsapp_messages m JOIN reception_activities a ON a.environment=m.environment AND a.channel='whatsapp' AND a.conversation_id=m.conversation_id AND a.kind='message.submitted' AND a.data->>'$.messageId'=m.id AND a.data->>'$.helpId'=:p3 WHERE m.environment=:p1 AND m.conversation_id=:p2 AND (:p4 IS NULL OR m.id=:p4) AND m.direction='out' AND m.actor NOT IN ('ai','service','system') ORDER BY m.created_at DESC,m.id DESC LIMIT 1",[waEnvironment(),id,help.id,response?.messageId??null])).rows[0];
        const delivered=!!evidence&&(response?receptionReplyDelivered(response.state):!!help.firstReplyAt)&&(channel!=='whatsapp'||receptionReplyDelivered(evidence.state));
        if(!delivered&&body.acknowledgePending!==true)invalid('reception_reply_pending',409);
        if(delivered&&!receptionOpenIssues(help).length)Object.assign(help,{state:'resolved',resolvedAt:new Date().toISOString(),outcome:'handled'});
        else if(delivered){help.state='waiting';delete help.owner;}
        else {help.state='waiting';delete help.owner;}
      }
      row.owner_id=null;row.mode='auto';
      row.data.automation={version:receptionServicePolicy,resumedAt:new Date().toISOString(),resumedBy:e.id};
    }else invalid('reception_action_invalid');
    // Keep transport control and claim atomic. A manager cannot silently steal another employee's request.
    if(channel==='whatsapp'){
      if(!row.owner_id&&['mode','resolve'].includes(body.action))row.data.automation={version:receptionServicePolicy,resumedAt:new Date().toISOString(),resumedBy:e.id};
      const control=row.owner_id?'human':row.data.automation?.paused?'waiting':'ai';
      await db.query('UPDATE whatsapp_conversations SET control=:p3,owner_id=:p4,revision=revision+1 WHERE environment=:p1 AND id=:p2',[waEnvironment(),id,control,row.owner_id]);
      const cancelling=(await db.query("SELECT id,data FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND actor='ai' AND state='pending' FOR UPDATE",[waEnvironment(),id])).rows;
      await db.query("UPDATE whatsapp_messages SET state='cancelled' WHERE environment=:p1 AND conversation_id=:p2 AND actor='ai' AND state='pending'",[waEnvironment(),id]);
      for(const message of cancelling)await releaseReceptionReplyCoverage(db,id,message.id,message.data?.receptionReplyTo??[],control==='ai'&&!technicalResume);
    }
    if(channel==='whatsapp'&&['resume','finish','mode','resolve'].includes(body.action)&&row.mode==='auto'&&!row.owner_id&&!row.data.automation?.paused&&body.continuePending===true)await continueReceptionMessages(db,id);
    if(channel==='web'&&['resume','finish','mode','resolve'].includes(body.action)&&row.mode==='auto'&&!row.owner_id&&!row.data.automation?.paused&&body.continuePending===true)await continueWebReception(db,id);
    await saveReception(db,row);
    await receptionActivity(db,row,e.id,'help.'+body.action,'op:'+e.id+':'+body.requestId,{helpId:help?.id,mode:row.mode,...(technicalResume?{code:originalPause.code,messageId:originalPause.messageId,futureOnly:true}:{}),...(takeover?{previousOwner:body.previousOwner,newOwner:e.id}:{}),outcome:body.action==='finish'?'handled':body.outcome,conclusion:body.conclusion,...(body.action==='finish'&&help?.response?{messageId:help.response.messageId,responseState:help.response.state,simulation:help.response.state==='simulated'}:{})},access.source.lead_id);
    return {revision:row.revision};
  });
}
export async function markReceptionDelivery(db:any,channel:ReceptionChannel,id:string,messageId:string,actor:string,state:string,now=new Date()){
  if(actor==='ai'&&receptionReplyDelivered(state)){
    const row=await receptionThread(db,channel,id,false,true);
    if(!row||row.owner_id||!row.data.help)return;
    const pause=row.data.automation?.paused;
    const exact=channel==='whatsapp'&&pause?.messageId===messageId&&
      ['delivery_unknown','delivery_failure'].includes(pause.kind)&&['delivered','read'].includes(state);
    if(pause&&!exact)return;
    row.data.help=projectReceptionHelp(row.data.help,await receptionLegacyEvidence(db,Array.isArray(row.data.help.issues)?[]:[row.data.help.id]));
    const recovered=receptionOpenIssues(row.data.help).filter(i=>
      i.category==='delivery_failure'&&i.evidenceId===messageId||!pause&&i.category==='ai_failure');
    if(!recovered.length)return;
    if(exact){
      const source=(await db.query('SELECT * FROM whatsapp_conversations WHERE environment=:p1 AND id=:p2 FOR UPDATE',[waEnvironment(),id])).rows[0];
      if(!await safeToRecover(db,row,source))return;
      const changed=await db.query("UPDATE whatsapp_conversations SET control='ai',revision=revision+1 WHERE environment=:p1 AND id=:p2 AND control='waiting' AND owner_id IS NULL",[waEnvironment(),id]);
      if(changed.rowCount!==1)return;
      row.data.automation={version:receptionServicePolicy,resumedAt:now.toISOString(),resumedBy:'delivery-receipt'};
    }
    for(const issue of recovered)issue.status='responded';
    if(!receptionOpenIssues(row.data.help).length)Object.assign(row.data.help,{state:'resolved',resolvedAt:now.toISOString(),outcome:'technical_recovered'});
    await saveReception(db,row);
    await receptionActivity(db,row,'system','automation.reply_recovered','recovered:'+messageId,{messageId,state,futureOnly:exact,issueIds:recovered.map(i=>i.id)});
    return;
  }
  if(['ai','service','system','enrollment'].includes(actor))return;
  const row=await receptionThread(db,channel,id,false,true);if(!row)return;
  if(channel==='web'){
    const outbound=(await db.query("SELECT metadata FROM messages WHERE conversation_id=:p1 AND id=:p2 AND role='assistant'",[id,messageId])).rows[0];
    await markWebReceptionCoverage(db,id,outbound?.metadata?.receptionReplyTo??[],messageId,state);
    const followupId=outbound?.metadata?.consultationFollowupId;
    if(state==='delivered'&&outbound?.metadata?.humanService===true&&typeof followupId==='string')await acknowledgeWebConsultationReply(db,id,followupId,messageId,now);
  }
  if(channel==='whatsapp'){const outbound=(await db.query("SELECT data FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND id=:p3 AND direction='out'",[waEnvironment(),id,messageId])).rows[0];await markReceptionMessageCoverage(db,id,messageId,outbound?.data?.receptionReplyTo??[],state);}
  let appliesToHelp=false;
  if(row.data.help&&receptionReplyDelivered(state)){
    row.data.help=projectReceptionHelp(row.data.help,await receptionLegacyEvidence(db,Array.isArray(row.data.help.issues)?[]:[row.data.help.id]));
    const deliveredMessage=channel==='whatsapp'?(await db.query("SELECT body,data FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND id=:p3",[waEnvironment(),id,messageId])).rows[0]:(await db.query("SELECT content,metadata FROM messages WHERE conversation_id=:p1 AND id=:p2",[id,messageId])).rows[0];
    const deliveryData=deliveredMessage?.data??deliveredMessage?.metadata??{},ids=deliveryData.receptionReplyTo??[];
    markReceptionIssueReplies(row.data.help,deliveryData.receptionIssueIds??[],state,{helpId:deliveryData.receptionHelpId,messageId,actor,at:now.toISOString(),text:deliveredMessage?.body??deliveredMessage?.content??''});
    for(const issue of receptionOpenIssues(row.data.help))if(['human_requested','customer_message'].includes(issue.category)&&issue.evidenceId&&(issue.evidenceIds??[issue.evidenceId]).every(id=>ids.includes(id)))issue.status='responded';
  }
  if(row.data.help&&row.data.help.state!=='resolved'){
    const origin=(await db.query("SELECT data FROM reception_activities WHERE environment=:p1 AND channel=:p2 AND conversation_id=:p3 AND kind='message.submitted' AND data->>'$.messageId'=:p4 LIMIT 1",[waEnvironment(),channel,id,messageId])).rows[0];
    const legacy=origin?undefined:channel==='web'?
      (await db.query("SELECT created_at FROM messages WHERE conversation_id=:p1 AND id=:p2 AND metadata->>'$.humanService'='true'",[id,messageId])).rows[0]:
      (await db.query("SELECT created_at FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND id=:p3 AND direction='out' AND actor=:p4",[waEnvironment(),id,messageId,actor])).rows[0];
    appliesToHelp=origin?.data.helpId===row.data.help.id||!!legacy&&(crmInstant(legacy.created_at)?.getTime()??0)>=(crmInstant(row.data.help.createdAt)?.getTime()??Infinity);
    if(appliesToHelp&&(!row.data.help.response||row.data.help.response.messageId===messageId)){
      const prior=row.data.help.response;
      row.data.help.response={messageId,actor,state,at:prior&&receptionResponseAccepted(prior.state)&&receptionResponseAccepted(state)?prior.at:now.toISOString()};
      row.data.help.state=receptionReplyDelivered(state)?'replied':row.owner_id?'claimed':'waiting';
      await saveReception(db,row);
    }
  }
  await receptionActivity(db,row,actor,'message.'+state,'message:'+messageId+':'+state,{messageId,helpId:appliesToHelp?row.data.help?.id:undefined,simulation:state==='simulated'});
  // Simulation can settle its own fixture, but never creates a real delivery timestamp.
  if(!appliesToHelp||!receptionReplyDelivered(state)||!row.data.help||row.data.help.state==='resolved'||row.data.help.response?.messageId!==messageId)return;
  if(['delivered','read'].includes(state)&&!row.data.help.firstReplyAt){Object.assign(row.data.help,{firstReplyAt:now.toISOString(),firstReplyActor:actor,state:'replied'});await saveReception(db,row);}

  const pending=channel==='whatsapp'?await pendingReceptionMessages(db,id):(await db.query("SELECT id,created_at FROM messages WHERE conversation_id=:p1 AND role='user' AND metadata->>'$.handling.version'=:p2 AND metadata->>'$.handling.state' IN ('pending','deferred','resume_requested') ORDER BY sequence LIMIT 1",[id,receptionServicePolicy])).rows;
  const next=pending.find((m:any)=>!['queued'].includes(m.handling_state));
  if(next)await receptionInbound(db,channel,id,next.id,undefined,crmInstant(next.created_at)??now);
}
export async function receptionReply(db:any,e:Employee,channel:ReceptionChannel,id:string,body:any){
  const plain=body.kind==='text'&&!body.template&&!body.learnerPath&&!body.consultationFollowupId;
  const a=await receptionAccess(db,e,channel,id,true,plain);
  if(!a.canReply&&!(plain&&a.shiftReply))invalid('reception_forbidden',403);
  const row=a.row??(await receptionThread(db,channel,id,true,true))!;
  if(row.data.help)row.data.help=projectReceptionHelp(row.data.help,await receptionLegacyEvidence(db,Array.isArray(row.data.help.issues)?[]:[row.data.help.id]));
  if(channel==='whatsapp')return operation(db,e.id,body,{leadId:a.source.lead_id,kind:'reception.reply:'+channel+':'+id,authorize:async()=>{await receptionAccess(db,e,channel,id,false,plain);}},async()=>{
    if(body.consultationFollowupId!==undefined)invalid('consultation_followup_unavailable',409);
    if(body.revision!==row.revision)invalid('reception_changed',409);
    if(body.kind!=='note'&&(row.owner_id!==e.id||row.mode==='auto'))invalid('reception_claim_required',409);
    if(body.kind!=='note'&&!body.template&&row.data.automation?.paused?.kind==='contact_stopped')invalid('reception_contact_stopped',409);
    const issueIds=body.kind==='note'?[]:receptionReplyIssueIds(row.data.help,body.issueIds);
    const replyTo=body.kind==='note'?[]:await validateReceptionReplyIds(db,id,body.inReplyTo);
    const freeEntry=whatsAppWindowState(a.source.last_inbound_at,row.data.whatsappWindowV1).freeEntry;
    const result=await whatsappReply(db,e,id,{...body,freeEntryUntil:freeEntry.state==='open'?freeEntry.expiresAt:null,requestId:'reception:'+createHash('sha256').update(String(body.requestId)+':'+id).digest('hex'),revision:a.source.revision},new Date(),a);
    if(body.kind!=='note'){await db.query("UPDATE whatsapp_messages SET data=JSON_SET(data,'$.receptionReplyTo',CAST(:p4 AS JSON),'$.receptionIssueIds',CAST(:p5 AS JSON),'$.receptionHelpId',:p6) WHERE environment=:p1 AND conversation_id=:p2 AND id=:p3",[waEnvironment(),id,result.messageId,JSON.stringify(replyTo),JSON.stringify(issueIds),row.data.help?.id??null]);await markReceptionMessageCoverage(db,id,result.messageId,replyTo,'pending',true);}
    await receptionActivity(db,row,e.id,body.kind==='note'?'note.saved':'message.submitted','submit:'+result.messageId,{messageId:result.messageId,helpId:row.data.help?.id,employeeName:e.displayName??e.id,replyMode:row.mode,aiDraftAvailable:!!row.data.draft},a.source.lead_id);
    if(body.kind!=='note'){row.data.draft='';delete row.data.draftFor;if(row.data.help&&row.data.help.state!=='resolved')row.data.help.response={messageId:result.messageId,actor:e.id,state:'pending',at:new Date().toISOString()};await saveReception(db,row);}
    return result;
  });
  return operation(db,e.id,body,{leadId:a.source.lead_id??'visitor:'+id,kind:'reception.reply:'+channel+':'+id,authorize:async()=>{await receptionAccess(db,e,channel,id,false,plain);}},async()=>{
    if(body.revision!==row.revision)invalid('reception_changed',409);
    if(body.kind!=='note'&&(row.owner_id!==e.id||row.mode==='auto'))invalid('reception_claim_required',409);
    if(typeof body.text!=='string'||!body.text.trim()||body.text.length>4000)invalid('reception_text_required');
    const issueIds=body.kind==='note'?[]:receptionReplyIssueIds(row.data.help,body.issueIds);
    const mid=randomUUID(),replyTo=body.kind==='note'?[]:await webReceptionReplyIds(db,id,body.inReplyTo);
    const serviceReturn=row.data.contactServiceReturn,returned=new Set(serviceReturn?.messageIds??[]);
    const authorizedReply=[...new Set([...replyTo,...(body.kind==='note'?[]:receptionOpenIssues(row.data.help).filter(issue=>issueIds.includes(issue.id)).flatMap(issue=>issue.evidenceIds??(issue.evidenceId?[issue.evidenceId]:[])).filter(evidence=>returned.has(evidence)))])];
    if(body.kind!=='note'&&!contactServiceReplyAllowed(await readThreadContact(db,'web',id,a.source.lead_id),authorizedReply,serviceReturn,'web'))invalid('reception_contact_stopped',409);
    if(body.consultationFollowupId!==undefined){
      if(body.kind!=='text')invalid('consultation_followup_unavailable',409);
      await bindWebConsultationReply(db,id,body.consultationFollowupId,mid);
    }
    if(body.kind!=='note'){
      await db.query("INSERT INTO messages(id,conversation_id,request_id,role,content,status,metadata) VALUES(:p1,:p2,:p3,'assistant',:p4,'completed',:p5)",[mid,id,'human:'+body.requestId,body.text.trim(),{humanService:true,receptionReplyTo:authorizedReply,receptionIssueIds:issueIds,receptionHelpId:row.data.help?.id,consultationFollowupId:body.consultationFollowupId}]);
      await markWebReceptionCoverage(db,id,authorizedReply,mid,'saved',true);
      await db.query('UPDATE conversations SET updated_at=UTC_TIMESTAMP(6) WHERE id=:p1',[id]);
    }
    await receptionActivity(db,row,e.id,body.kind==='note'?'note.saved':'message.submitted','submit:'+mid,{messageId:mid,helpId:row.data.help?.id,employeeName:e.displayName??e.id,replyMode:row.mode,aiDraftAvailable:!!row.data.draft,...(body.kind==='note'?{text:body.text.trim()}:{})},a.source.lead_id);
    if(body.kind!=='note'){row.data.draft='';delete row.data.draftFor;if(row.data.help&&row.data.help.state!=='resolved'){row.data.help.response={messageId:mid,actor:e.id,state:'saved',at:new Date().toISOString()};row.data.help.state=row.owner_id?'claimed':'waiting';}await saveReception(db,row);}
    return {messageId:mid};
  });
}
export async function receptionVisitorSeen(db:any,id:string,receivedRequests:string[]=[]){
  const shown=receivedRequests.length?await db.query(
    `UPDATE messages SET metadata=JSON_SET(metadata,'$.monitorDisplayedAt',:p3)
      WHERE conversation_id=:p1 AND role='assistant' AND status='completed' AND model IS NOT NULL
      AND NULLIF(metadata->>'$.monitorCompletedAt','null') IS NOT NULL AND metadata->>'$.monitorDisplayedAt' IS NULL
      AND request_id IN (SELECT request_id FROM JSON_TABLE(:p2,'$[*]' COLUMNS(request_id VARCHAR(191) PATH '$')) j)`,
    [id,JSON.stringify(receivedRequests),new Date().toISOString()]):undefined;
  const row=await receptionThread(db,'web',id,false,true);if(!row)return Number(shown?.rowCount??0);
  row.data.lastSeenAt=new Date().toISOString();
  await db.query('UPDATE reception_threads SET data=:p4 WHERE environment=:p1 AND channel=:p2 AND conversation_id=:p3',[waEnvironment(),'web',id,row.data]);
  const pending=(await db.query("SELECT a.actor,a.data FROM reception_activities a WHERE a.environment=:p1 AND a.channel='web' AND a.conversation_id=:p2 AND a.kind='message.submitted' AND EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=:p2 AND m.id=a.data->>'$.messageId' AND JSON_CONTAINS(:p3,JSON_QUOTE(m.request_id))) AND NOT EXISTS(SELECT 1 FROM reception_activities d WHERE d.environment=a.environment AND d.event_key=CONCAT('message:',a.data->>'$.messageId',':delivered'))",[waEnvironment(),id,JSON.stringify(receivedRequests)])).rows;
  for(const m of pending)await markReceptionDelivery(db,'web',id,m.data.messageId,m.actor,'delivered');
  return pending.length+Number(shown?.rowCount??0);
}
export async function storeReceptionDraft(db:any,channel:ReceptionChannel,id:string,text:string,evidence:string){
  const row=await receptionThread(db,channel,id,true,true);
  if(!row||row.mode==='auto'||!row.owner_id)return false;
  row.data.draft=text;row.data.draftFor=evidence;await saveReception(db,row);
  const hash=createHash('sha256').update(text).digest('hex').slice(0,24);await receptionActivity(db,row,'ai','reply.drafted','draft:'+createHash('sha256').update(channel+':'+id+':'+evidence+':'+hash).digest('hex'),{text,evidenceId:evidence,mode:row.mode});return true;
}
export async function receptionEscalate(db:any,row:ReceptionThread,now=new Date()){
  const h=row.data.help;if(!h||h.state!=='waiting'||h.escalated||now.getTime()-(crmInstant(h.createdAt)?.getTime()??now.getTime())<h.claimSeconds*1000)return;
  h.escalated=true;await saveReception(db,row);await receptionActivity(db,row,'system','help.overdue','overdue:'+h.id,{helpId:h.id});
}

export async function maintainReceptionHelp(transaction:<T>(work:(db:any)=>Promise<T>)=>Promise<T>){
  const changes=await transaction(async db=>{const rows=(await db.query("SELECT * FROM reception_threads WHERE environment=:p1 AND data->>'$.help.state'='waiting' AND COALESCE(data->>'$.help.escalated','false')<>'true' ORDER BY channel,conversation_id FOR UPDATE",[waEnvironment()])).rows,changed:any[]=[];for(const row of rows){const before=row.revision;await receptionEscalate(db,row);if(row.revision!==before)changed.push(row);}return changed;});
  for(const row of changes)publishReceptionChange(row.channel,row.conversation_id);
}

/** An unanswered incoming message in staff service remains visible without resetting the wait. */
export async function receptionInbound(db:any,channel:ReceptionChannel,id:string,evidenceId:string,leadId?:string|null,now=new Date()){
 const row=await receptionThread(db,channel,id,false,true);if(!row)return;
 const waiting=['human_requested','colleague_queue'].includes(row.data.automation?.paused?.kind??'');
 if(!row.owner_id&&!waiting)return;
 const message=channel==='whatsapp'?(await db.query("SELECT body FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND id=:p3",[waEnvironment(),id,evidenceId])).rows[0]:(await db.query("SELECT content AS body FROM messages WHERE conversation_id=:p1 AND id=:p2 AND role='user'",[id,evidenceId])).rows[0];
 const reason=String(message?.body??'').slice(0,500),old=row.data.help,priorId=old?.id;
 const issue:ReceptionIssue={id:evidenceId+':customer_message',evidenceId,reason,category:'customer_message',createdAt:now.toISOString(),status:'open'};
 if(!old||old.state==='resolved'||old.response&&receptionReplyDelivered(old.response.state)&&!receptionOpenIssues(old).length){
  const cfg=(await db.query('SELECT value FROM portal_settings WHERE id=:p1',['reception_v1:'+waEnvironment()])).rows[0]?.value??{};
  const seconds=(n:any,f:number)=>Number.isSafeInteger(n)&&n>0?n:f;
  row.data.help={id:randomUUID(),reason,evidenceId,createdAt:now.toISOString(),state:row.owner_id?'claimed':'waiting',claimSeconds:old?.claimSeconds??seconds(cfg.claimSeconds,60),replySeconds:old?.replySeconds??seconds(channel==='web'?cfg.webReplySeconds:cfg.whatsappReplySeconds,channel==='web'?120:180),issues:[...receptionOpenIssues(old).filter(i=>!['human_requested','customer_message'].includes(i.category)),issue],...(row.owner_id?{owner:row.owner_id,claimedAt:now.toISOString()}:{})};
 }else{
  row.data.help=projectReceptionHelp(old,await receptionLegacyEvidence(db,Array.isArray(old.issues)?[]:[old.id]))!;
  if(!row.data.help.issues!.some(i=>i.evidenceId===evidenceId))row.data.help.issues!.push(issue);
 }
 await saveReception(db,row);await receptionActivity(db,row,'system','help.followup','followup:'+evidenceId,{priorHelpId:priorId,helpId:row.data.help!.id,evidenceId,reason,category:'customer_message'},leadId);
}

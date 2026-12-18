import {freshReviewedTurn,safeToRecover} from './whatsappRecovery.ts';
import {defaultWorkerConcurrency} from '../../src/utils/whatsapp.ts';
import {observeWait,observeQueue} from '../observability/aiCapacity.ts';
import {reportFailure} from '../failures.ts';
import {recordMonitorCalls} from './consultationMonitorTelemetry.ts';
import {assessContact,canCombineReview,type Review} from './whatsappContactReview.ts';
import {contactServiceReplyAllowed,contactStop} from '../../src/utils/contactPreferences.ts';
import {currentContact} from './contactPreferences.ts';
import {reviewContactInstructions} from './contactUnderstanding.ts';
import {applyContactDecision} from './contactPreferences.ts';
import {receptionVerifiedContext} from './receptionWork.ts';
import {isReceptionAttachment,attachmentUnsupportedNotice} from '../../src/utils/receptionWork.ts';
import {receptionServicePolicy,receptionServiceState,receptionFailureCode,receptionReplyDelivered} from '../../src/utils/receptionService.ts';
import {deferReceptionMessages,markReceptionMessageCoverage} from './receptionPending.ts';
import {saveReception,receptionActivity} from './reception.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {whatsAppLanguage} from '../../src/utils/whatsappInteractive.ts';
import {dispatchEnrollmentWhatsAppNotices} from './enrollmentWhatsAppNotices.ts';
import {statedWhatsAppContact} from '../../src/utils/whatsappPrefill.ts';
import {publishReceptionChange} from './receptionEvents.ts';
import {receptionThread,raiseReceptionHelp,maintainReceptionHelp} from './reception.ts';
import {maintainWhatsAppEvidence} from './whatsappPrivacy.ts';
import {randomUUID} from 'node:crypto';
import {whatsappConsultation} from './whatsappConsultation.ts';
import {readWhatsAppSettings,whatsAppCredential,waEnvironment} from './whatsappSettings.ts';
import {dispatchWhatsApp} from './whatsappDelivery.ts';
import {prepareWhatsAppClassMessage,resolveWhatsAppClassSelection} from './whatsappClassMessages.ts';
import {fact} from './trustWorkflow.ts';
import {assertIdentitySalesAllowed,canonicalIdentity,lockIdentityRegistry} from './identityConsolidation.ts';
import {discoverIdentity} from './identityReview.ts';
import {dispatchWhatsAppConversions} from './whatsappConversions.ts';
import {recordConsultationAcquisition} from './consultationAcquisition.ts';
import {applyWhatsAppConsultationService} from './consultationServices.ts';
import {consultationModelContext,readConsultationRecord,recordConsultationDecision,type ConsultationRecord} from './consultationRecords.ts';
import type {ConsultationDecision} from '../../src/utils/consultationRecord.ts';
type Transaction=<T>(work:(db:any)=>Promise<T>)=>Promise<T>;
export function lateWhatsAppBatch(messages:{id:string;direction:string;created_at:string;actor?:string}[],pendingIds:string[]){
  const pending=new Set(pendingIds);
  const current=messages.filter(message=>message.direction==='in'&&pending.has(message.id));
  if(!current.length||current.length!==pending.size)return false;
  const latest=Math.max(...current.map(message=>crmInstant(message.created_at)?.getTime()??Infinity));
  return messages.some(message=>message.direction==='out'&&message.actor!=='enrollment'&&message.actor!=='service'&&
    (crmInstant(message.created_at)?.getTime()??0)>latest+1000);
}
export async function processWhatsApp({transaction,consult=whatsappConsultation,contactReview=reviewContactInstructions,clock=new Date(),conversationId}:{transaction:Transaction;consult?:typeof whatsappConsultation;contactReview?:typeof reviewContactInstructions;clock?:Date;conversationId?:string}){
  const env=waEnvironment();
  const job:any=await transaction(async db=>{
    // AI generation is safe to retry, but a previously queued reply is not regenerated.
    const pending=(await db.query("SELECT j.id,j.conversation_id FROM whatsapp_jobs j WHERE j.environment=:p1 AND (j.state='pending' OR (j.state='processing' AND j.claimed_at<:p2)) AND (:p3 IS NULL OR j.conversation_id=:p3) AND NOT EXISTS (SELECT 1 FROM whatsapp_jobs busy WHERE busy.environment=j.environment AND busy.conversation_id=j.conversation_id AND busy.state='processing' AND busy.claimed_at>=:p2) ORDER BY j.created_at,j.id LIMIT 1",[env,new Date(clock.getTime()-180000),conversationId??null])).rows[0];
    if(!pending)return;
    const row=(await db.query('SELECT * FROM whatsapp_conversations WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,pending.conversation_id])).rows[0];
    if(!row)return;
    await db.query("UPDATE whatsapp_jobs SET state='pending' WHERE environment=:p1 AND conversation_id=:p2 AND state='processing' AND claimed_at<:p3",[env,row.id,new Date(clock.getTime()-180000)]);
    if((await db.query("SELECT id FROM whatsapp_jobs WHERE environment=:p1 AND conversation_id=:p2 AND state='processing' LIMIT 1 FOR UPDATE",[env,row.id])).rows.length)return;
    const jobs=(await db.query("SELECT id,message_id,created_at FROM whatsapp_jobs WHERE environment=:p1 AND conversation_id=:p2 AND state='pending' FOR UPDATE",[env,row.id])).rows;
    if(!jobs.length)return;
    const reception=await receptionThread(db,'whatsapp',row.id,false,true);
    const settings=await readWhatsAppSettings(db),pause=reception?.data.automation?.paused;
    const serviceInput={channel:'whatsapp',control:row.control,mode:reception?.mode,ownerId:row.owner_id||reception?.owner_id,help:reception?.data.help,automation:reception?.data.automation};
    let service=receptionServiceState(serviceInput);
    let combinedReview=false;
    if(reception?.data.contactReviewVersion===1){
      const current=(await db.query("SELECT id,direction,body,kind,data,created_at FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND JSON_CONTAINS(:p3,JSON_QUOTE(id)) ORDER BY created_at,id",[env,row.id,JSON.stringify(jobs.map((j:any)=>j.message_id))])).rows;
      const unreviewed=current.filter((m:any)=>m.data?.contactReview?.state==='pending');
      if(unreviewed.length&&service.canGenerate&&jobs.length===1){
        const customer=await currentContact(db,row.lead_id);
        combinedReview=canCombineReview(serviceInput,customer?.profile,unreviewed,jobs.length)&&!contactStop(reception.data,'whatsapp',true);
      }
      if(unreviewed.length&&!combinedReview){
        for(const j of jobs)await db.query("UPDATE whatsapp_jobs SET state='processing',claimed_at=:p3 WHERE environment=:p1 AND id=:p2",[env,j.id,clock]);
        const history=(await db.query("SELECT id,direction,body,kind,data,created_at FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction IN ('in','out') AND kind<>'reaction' AND state NOT IN ('failed','cancelled','pending','sending','unknown') ORDER BY created_at DESC,id DESC LIMIT 30",[env,row.id])).rows.reverse();
        return {contactReviewOnly:true,monitorMode:settings.mode,conversation:row,jobs:jobs.map((j:any)=>j.id),pendingMessageIds:unreviewed.map((m:any)=>m.id),allMessageIds:jobs.map((j:any)=>j.message_id),messages:[...history,...unreviewed.filter((m:any)=>!history.some((h:any)=>h.id===m.id))]};
      }
    }
    if(!combinedReview&&reception?.data.contactReviewVersion===1){const contact=await currentContact(db,row.lead_id);if(!contactServiceReplyAllowed(contact?.profile,jobs.map((j:any)=>j.message_id),reception.data.contactServiceReturn)){await deferReceptionMessages(db,row.id,jobs.map((j:any)=>j.message_id),'contact_stopped');return;}}
    // A new request is considered only after contact review. An uncertain delivery
    // never authorizes live auto-recovery or replay of previously deferred jobs.
    const trial=!!pause?.messageId&&pause.kind==='delivery_unknown'&&settings.mode==='simulation';
    if(reception&&pause&&(trial||pause.kind!=='delivery_unknown'&&pause.recoverOnInbound)&&
       row.control==='waiting'&&reception.mode==='auto'&&!reception.owner_id&&!row.owner_id){
      const current=(await db.query("SELECT id,direction,body,kind,data,created_at FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND JSON_CONTAINS(:p3,JSON_QUOTE(id)) ORDER BY created_at,id",[env,row.id,JSON.stringify(jobs.map((j:any)=>j.message_id))])).rows;
      // An inbound webhook can arrive after a later reply. Do not lift the pause for an old turn.
      if(freshReviewedTurn(current,jobs,pause.at,clock)&&await safeToRecover(db,reception,row)&&
         !(await db.query("SELECT id FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='out' AND actor NOT IN ('enrollment','service') AND state IN ('sending','accepted','sent','delivered','read','simulated') AND created_at>=:p3 LIMIT 1",[env,row.id,crmInstant(pause.at)])).rows.length){
        const identity=(await db.query('SELECT data FROM whatsapp_identities WHERE environment=:p1 AND id=:p2',[env,row.identity_id])).rows[0]?.data;
        const allowed=settings.mode!=='test'||settings.testRecipients.includes(identity?.bsuid)||settings.testRecipients.includes(identity?.waId);
        const credential=allowed&&settings.mode!=='simulation'?await whatsAppCredential(db,settings):undefined;
        if(allowed&&(settings.mode==='simulation'||credential?.accessToken)){
          reception.data.automation={version:receptionServicePolicy,resumedAt:clock.toISOString(),resumedBy:'new-inbound'};
          await saveReception(db,reception);
          await receptionActivity(db,reception,'system','automation.recovered','recover:'+jobs[0].id,{code:pause.code,messageId:pause.messageId,evidenceMessageIds:jobs.map((j:any)=>j.message_id)},row.lead_id);
          await db.query("UPDATE whatsapp_conversations SET control='ai',revision=revision+1 WHERE environment=:p1 AND id=:p2",[env,row.id]);row.control='ai';row.revision++;
          service=receptionServiceState({...serviceInput,control:row.control,automation:reception.data.automation});
        }
      }
    }
    if(!service.canGenerate){await deferReceptionMessages(db,row.id,jobs.map((j:any)=>j.message_id),service.code??'manual');return;}
    for(const j of jobs)await db.query("UPDATE whatsapp_jobs SET state='processing',claimed_at=:p3 WHERE environment=:p1 AND id=:p2",[env,j.id,clock]);
    const messages=(await db.query("SELECT id,direction,body,kind,data,created_at,actor FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction IN ('in','out') AND kind<>'reaction' AND state NOT IN ('failed','cancelled','pending','sending','unknown') ORDER BY created_at DESC,id DESC LIMIT 30",[env,row.id])).rows.reverse().filter((m:any)=>!['enrollment_prefill','enrollment_notice_permission'].includes(m.data?.purpose));
    // The history window must never drop current batched attachments or captions.
    const missing=jobs.map((j:any)=>j.message_id).filter((id:string)=>!messages.some((m:any)=>m.id===id));
    if(missing.length){const extra=(await db.query("SELECT id,direction,body,kind,data,created_at FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND JSON_CONTAINS(:p3,JSON_QUOTE(id)) ORDER BY created_at,id",[env,row.id,JSON.stringify(missing)])).rows;messages.push(...extra);messages.sort((a:any,b:any)=>(crmInstant(a.created_at)?.getTime()??0)-(crmInstant(b.created_at)?.getTime()??0)||a.id.localeCompare(b.id));}
    const batchIds=jobs.map((entry:any)=>entry.message_id);
    if(lateWhatsAppBatch(messages,batchIds)){
      // A late turn skips generation. Review contact instructions independently
      // before deferring it, otherwise a pending opt-out could remain unchecked.
      if(combinedReview)return {contactReviewOnly:true,monitorMode:settings.mode,conversation:row,
        jobs:jobs.map((j:any)=>j.id),pendingMessageIds:batchIds,allMessageIds:batchIds,messages};
      await deferReceptionMessages(db,row.id,batchIds,'late_inbound');
      await raiseReceptionHelp(db,'whatsapp',row.id,'A delayed message arrived after a reply. Check for unanswered questions before replying.',batchIds[0],row.lead_id,clock,{code:'late_inbound',evidenceIds:batchIds});
      return {late:true,conversation:row};
    }
    const latest=messages.filter((m:any)=>m.direction==='in').at(-1);
    const selection=latest&&jobs.some((j:any)=>j.message_id===latest.id)?await resolveWhatsAppClassSelection(db,row,latest):null;
    const monitorSettings=await readWhatsAppSettings(db);
    const selectionSubject=selection?.courseEnquiry?(await readConsultationRecord(db,'whatsapp',row.id))?.data?.subject??'contact':undefined;
    return {combinedReview,queuedAt:Math.min(...jobs.map((item:any)=>crmInstant(item.created_at)?.getTime()??Infinity)),conversation:row,jobs:jobs.map((j:any)=>j.id),pendingMessageIds:jobs.map((j:any)=>j.message_id),messages,selection,selectionSubject,verifiedContext:receptionVerifiedContext(reception),settingsRevision:monitorSettings.revision,monitorMode:monitorSettings.mode,contactPolicyReviewed:reception?.data.contactReviewVersion===1};
  });
  if(!job)return;
  if(Number.isFinite(job.queuedAt))observeWait((clock.getTime()-job.queuedAt)/1000);
  if(job.late){publishReceptionChange('whatsapp',job.conversation.id);return {state:'late_inbound'};}
  const reviewTurn=(combined?:Parameters<typeof assessContact>[3])=>assessContact(job.messages,job.pendingMessageIds,
    ()=>transaction(db=>contactReview(db,job.messages,job.pendingMessageIds)).catch(error=>{
      reportFailure('whatsapp.contact_review_failed',error);throw error;
    }),combined);
  // A delayed worker must not release a later worker's claim on the same job.
  async function releaseClaim(db:any){
    for(const id of job.jobs)await db.query("UPDATE whatsapp_jobs SET state='pending',claimed_at=NULL WHERE environment=:p1 AND id=:p2 AND state='processing' AND claimed_at=:p3",[env,id,clock]);
  }
  async function saveReview(db:any,row:any,review:Review){
    const {decision,usage,failures,source}=review;
    const audit={usage,failures,source,at:clock.toISOString()};
    await db.query("UPDATE whatsapp_messages SET data=JSON_SET(data,'$.contactReview.diagnostics',CAST(:p4 AS JSON)) WHERE environment=:p1 AND conversation_id=:p2 AND JSON_CONTAINS(:p3,JSON_QUOTE(id))",[env,row.id,JSON.stringify(job.pendingMessageIds),audit]);
    if(!decision){
      await db.query("UPDATE whatsapp_messages SET data=JSON_SET(data,'$.contactReview.state','needs_review') WHERE environment=:p1 AND conversation_id=:p2 AND JSON_CONTAINS(:p3,JSON_QUOTE(id))",[env,row.id,JSON.stringify(job.pendingMessageIds)]);
      await raiseReceptionHelp(db,'whatsapp',row.id,'Please review whether the customer wants to stop contact or continue this enquiry.',job.pendingMessageIds.at(-1),row.lead_id,clock,{category:'business_action',pause:'ai_failure',code:'contact_review_required',recoverOnInbound:false,blocking:true,evidenceIds:job.pendingMessageIds});
      await deferReceptionMessages(db,row.id,job.allMessageIds??job.pendingMessageIds,'contact_review_required');return {state:'contact_review_required'};
    }
    await applyContactDecision(db,{channel:'whatsapp',id:row.id,leadId:row.lead_id,decision,actor:'ai',at:clock});
    await db.query("UPDATE whatsapp_messages SET data=JSON_SET(data,'$.contactReview.state','reviewed') WHERE environment=:p1 AND conversation_id=:p2 AND JSON_CONTAINS(:p3,JSON_QUOTE(id))",[env,row.id,JSON.stringify(job.pendingMessageIds)]);
    if(decision.stop==='whatsapp'||decision.stop==='all')return {state:'contact_reviewed'};
  }
  if(job.contactReviewOnly){
    const review=await reviewTurn();
    const outcome=await transaction(async db=>{
      const row=(await db.query('SELECT * FROM whatsapp_conversations WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,job.conversation.id])).rows[0];
      if(!row)return {state:'superseded'};
      if(row.revision!==job.conversation.revision){await releaseClaim(db);return {state:'superseded'};}
      const claimed=await db.query("SELECT id FROM whatsapp_jobs WHERE environment=:p1 AND conversation_id=:p2 AND state='processing' AND claimed_at=:p3 AND JSON_CONTAINS(:p4,JSON_QUOTE(id)) FOR UPDATE",[env,row.id,clock,JSON.stringify(job.jobs)]);
      if(claimed.rows.length!==job.jobs.length)return {state:'superseded'};
      const stopped=await saveReview(db,row,review);
      if(stopped)return stopped;
      await releaseClaim(db);
      return {state:'contact_reviewed'};
    });
    if(review.usage.length)await transaction(db=>recordMonitorCalls(db,'whatsapp',job.conversation.id,job.pendingMessageIds[0],review.usage,job.monitorMode,review.decision?'completed':'failed')).catch(error=>reportFailure('whatsapp.monitor_failed',error));
    publishReceptionChange('whatsapp',job.conversation.id);return outcome;
  }
  let result:Awaited<ReturnType<typeof whatsappConsultation>>|undefined;
  let failures:{provider?:string;model?:string;code:string}[]=[];
  let failureUsage:NonNullable<Awaited<ReturnType<typeof whatsappConsultation>>['usage']>=[];
  const current=job.messages.filter((m:any)=>job.pendingMessageIds.includes(m.id));
  const attachments=current.filter(isReceptionAttachment),written=current.filter((m:any)=>!!m.body?.trim());
  const coveredIds=current.filter((m:any)=>!isReceptionAttachment(m)||!!m.body?.trim()).map((m:any)=>m.id);
  const startedAt=new Date().toISOString();
  try{
    if(job.selection)result=job.selection;
    else if(attachments.length&&!written.length){
      const language=whatsAppLanguage([...job.messages].reverse().find((m:any)=>m.direction==='out'&&m.data?.language)?.data.language);
      result={reply:attachmentUnsupportedNotice(language),language,humanRequested:false,courseEnquiry:false,stopContact:false,classIds:[],evidenceMessageIds:attachments.map((m:any)=>m.id)};
    }else result=await transaction(async db=>consult(db,job.messages,undefined,{combinedReview:job.combinedReview,currentMessageIds:job.pendingMessageIds,verifiedContext:job.verifiedContext,
      consultationContext:await consultationModelContext(db,'whatsapp',job.conversation.id)}));
    if(result&&attachments.length&&written.length)result.reply=attachmentUnsupportedNotice(result.language??'id',true)+'\n\n'+result.reply;
  }catch(error){reportFailure('whatsapp.ai_failed',error);failureUsage=(error as any).usage??[];failures=(error as any).failures??[{code:receptionFailureCode(error)}];/* Keep a visible human queue state; never guess intent. */}
  const generation=!job.selection&&(!attachments.length||written.length)
    ?{startedAt,generatedAt:new Date().toISOString()}:undefined;
  const combined=job.combinedReview?await reviewTurn({result}):undefined;
  if(result){failures=result.failures??[];if(job.contactPolicyReviewed)result.stopContact=false;}
  // A verified menu action is an explicit product choice, not free-text inference.
  // Preserve the learner already discussed; do not derive demographics or a new contact.
  const selectedMessage=job.selection?.courseEnquiry?current.filter((m:any)=>m.direction==='in'&&m.body?.trim()).at(-1):undefined;
  if(result&&selectedMessage)result.consultation={version:'consultation-v3',qualification:'qualified',subject:job.selectionSubject,subjectChanged:false,
    summary:selectedMessage.body.slice(0,600),evidence:[{messageId:selectedMessage.id,quote:selectedMessage.body.slice(0,2000)}],facts:[],nextAction:'compare',contactInvitation:'none'};
  let serviceInput:{record:ConsultationRecord;decision:ConsultationDecision;messageId:string;language:string}|undefined;
  const outcome=await transaction(async db=>{
    if(result?.consultation?.qualification==='qualified')await lockIdentityRegistry(db);
    const row=(await db.query('SELECT * FROM whatsapp_conversations WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,job.conversation.id])).rows[0];
    const reception=await receptionThread(db,'whatsapp',job.conversation.id,false,true);
    if(!row)return {state:'superseded'};
    if(row.revision!==job.conversation.revision){
      await releaseClaim(db);
      return {state:'superseded'};
    }
    if(combined){
      // The review and queue write share this transaction. Never apply a late
      // model response after a staff decision, another claim or a new message.
      const pending=await db.query("SELECT j.id FROM whatsapp_jobs j JOIN whatsapp_messages m ON m.environment=j.environment AND m.conversation_id=j.conversation_id AND m.id=j.message_id WHERE j.environment=:p1 AND j.conversation_id=:p2 AND j.id=:p3 AND j.state='processing' AND j.claimed_at=:p4 AND m.data->>'$.contactReview.state'='pending' FOR UPDATE",[env,row.id,job.jobs[0],clock]);
      if(!pending.rows.length)return {state:'superseded'};
      const customer=await currentContact(db,row.lead_id);
      if(!customer||row.lead_id!==job.conversation.lead_id||contactStop(customer.profile,'whatsapp',true)||contactStop(reception?.data,'whatsapp',true)){
        // A concurrent restriction or identity change needs a fresh, independent
        // review against the new state. The inbound evidence stays pending.
        await releaseClaim(db);
        return {state:'superseded'};
      }
      const stopped=await saveReview(db,row,combined);
      if(stopped)return stopped;
      // The customer is locked above. A current full stop has already returned.
    }
    const state=receptionServiceState({channel:'whatsapp',control:row.control,mode:reception?.mode,ownerId:row.owner_id||reception?.owner_id,help:reception?.data.help,automation:reception?.data.automation});
    if(row.control!=='ai'||!state.canGenerate){
      await deferReceptionMessages(db,row.id,job.pendingMessageIds,state.code??'manual');return {state:'deferred'};
    }
    if((await readWhatsAppSettings(db)).revision!==job.settingsRevision){
      await deferReceptionMessages(db,row.id,job.pendingMessageIds,'settings_changed');
      await raiseReceptionHelp(db,'whatsapp',row.id,'Sending configuration changed during reply preparation',job.pendingMessageIds.at(-1),row.lead_id,clock,{category:'delivery_failure',pause:'delivery_failure',code:'settings_changed',recoverOnInbound:true});
      await db.query("UPDATE whatsapp_conversations SET control='waiting',revision=revision+1 WHERE environment=:p1 AND id=:p2",[env,row.id]);
      return {state:'configuration_changed'};
    }
    const consultationResult=result&&coveredIds.length?await recordConsultationDecision(db,{channel:'whatsapp',conversationId:row.id,currentMessageIds:coveredIds,value:result.consultation,
      model:result.usage?.filter(u=>u.status==='received').at(-1)?.model},clock):undefined;
    const lead=await canonicalIdentity(db,row.lead_id);
    const decision=consultationResult?.decision;
    if(lead&&result&&decision?.qualification==='qualified'&&decision.subject!=='uncertain'&&!consultationResult.duplicate){
      const evidenceMessageIds=[...new Set(decision.evidence.map(e=>e.messageId))];
      try{
        const current=(await db.query('SELECT profile FROM portal_leads WHERE id=:p1 FOR UPDATE',[lead.id])).rows[0]?.profile;
        if(current)lead.profile=current;
        if(result.contact?.email&&!lead.profile.email){
          lead.profile={...lead.profile,email:result.contact.email.toLowerCase()};
          await db.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[lead.id,lead.profile]);
          if(await discoverIdentity(db,row.identity_id,lead.id,lead.profile)){
            lead.profile={...lead.profile,identityLifecycle:'pending'};
            await db.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[lead.id,lead.profile]);
          }
        }
        lead.profile={...lead.profile,whatsappEnquiryEvidence:{conversationId:row.id,messageIds:evidenceMessageIds,at:clock.toISOString()},
          ...(lead.profile.identityLifecycle==='pending'?{whatsappQualification:'pending_identity'}:{})};
        await db.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[lead.id,lead.profile]);
        await assertIdentitySalesAllowed(db,lead.id);
        const profile={...lead.profile,whatsappQualification:'qualified',whatsappQualifiedAt:lead.profile.whatsappQualifiedAt??clock.toISOString()};
        // Model extraction is an attributed proposal; it never overwrites a human-entered contact field.
        await db.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[lead.id,profile]);
        await fact(db,lead.id,'whatsapp.course_enquiry','ai',{conversationId:row.id,evidenceMessageIds,proposedContact:result.contact});
        await recordConsultationAcquisition(db,consultationResult.record,row,clock);
      }catch(e){if((e as any).status!==409)throw e;}
    }

    const paused=!result||result.humanRequested||result.stopContact||result.receptionHelp?.needed&&result.receptionHelp.category==='human_requested';
    if(!paused&&consultationResult?.decision?.offer?.requested&&!consultationResult.duplicate)
      serviceInput={record:consultationResult.record,decision:consultationResult.decision,messageId:coveredIds.at(-1)!,language:result!.language??'id'};
    if(result&&coveredIds.length&&!result.consultation)await raiseReceptionHelp(db,'whatsapp',row.id,
      {zh:'本条咨询需求整理未完成，请核对用户的具体问题。',en:'The enquiry record is incomplete. Review this customer question.',id:'Catatan konsultasi belum lengkap. Periksa pertanyaan pelanggan ini.'}[result.language??'id'],coveredIds.at(-1),row.lead_id,clock,{category:'knowledge_gap',blocking:false,evidenceIds:coveredIds});
    if(!result||result.humanRequested||result.receptionHelp?.needed||result.stopContact){
      const category=!result?'ai_failure':result.stopContact?'human_requested':result.humanRequested?'human_requested':result.receptionHelp?.category??'knowledge_gap';
      const pauseKind=!result?'ai_failure':result.stopContact?'contact_stopped':'human_requested';
      if(!result?.stopContact)await raiseReceptionHelp(db,'whatsapp',row.id,result?.receptionHelp?.reason||(!result?'AI response needs recovery':'Customer needs staff assistance'),(result?.evidenceMessageIds?.find((id:string)=>coveredIds.includes(id))??coveredIds.at(-1)??job.pendingMessageIds.at(-1)),row.lead_id,clock,{evidenceIds:result?.evidenceMessageIds?.filter((id:string)=>coveredIds.includes(id))??coveredIds,category,blocking:result?.receptionHelp?.blocking,guidance:result?.receptionHelp?.needed?result.receptionHelp:undefined,...(paused?{pause:pauseKind,code:!result?'ai_response_failed':pauseKind,recoverOnInbound:!result}:{})});
      if(result?.stopContact){
        const {pauseReceptionAutomation}=await import('./reception.ts');await pauseReceptionAutomation(db,'whatsapp',row.id,'contact_stopped','contact_stopped',false,clock);
        const contact=await canonicalIdentity(db,row.lead_id);if(contact)await db.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[contact.id,{...contact.profile,whatsappFollowupAllowed:false,whatsappContactStoppedAt:clock.toISOString()}]);
      }
      if(paused){
        await db.query("UPDATE whatsapp_conversations SET control='waiting',revision=revision+1,updated_at=:p3 WHERE environment=:p1 AND id=:p2",[env,row.id,clock]);
        await fact(db,row.lead_id,'whatsapp.handoff','ai',{conversationId:row.id,reason:!result?'ai_failed':result.stopContact?'stop_contact':'human_requested',evidenceMessageIds:job.pendingMessageIds,failures});
        await deferReceptionMessages(db,row.id,job.pendingMessageIds,!result?'ai_response_failed':pauseKind);
        if(!result?.stopContact&&(!combined||result)){
          const settings=await readWhatsAppSettings(db),language=whatsAppLanguage(result?.language??[...job.messages].reverse().find((m:any)=>m.direction==='out'&&m.data?.language)?.data.language);
          const reply=result?.reply??({zh:'消息已收到，这个问题我会继续帮您核实。',en:'Your message is saved. I will help check the details.',id:'Pesan Anda sudah diterima. Saya akan membantu memeriksa rinciannya.'}[language]);
          await db.query("INSERT INTO whatsapp_messages(environment,id,conversation_id,provider_id,request_id,direction,actor,kind,body,state,data,created_at) VALUES(:p1,:p2,:p3,NULL,:p4,'out','service','text',:p5,'pending',:p6,:p7)",[env,randomUUID(),row.id,'handoff:'+job.jobs[0]+':'+row.revision,reply,{revision:row.revision+1,mode:settings.mode,settingsRevision:settings.revision,reason:!result?'ai_failed':'human_requested',handoffKind:!result?'ai_failure':'human_requested',handoffFor:job.pendingMessageIds,language,usage:result?.usage??failureUsage,failures},clock]);
        }
        return {state:'waiting'};
      }
    }
    if(!result)return {state:'waiting'};
    for(const id of job.jobs)await db.query("UPDATE whatsapp_jobs SET state='done' WHERE environment=:p1 AND id=:p2 AND state='processing'",[env,id]);
    const messageId=randomUUID();
    const prepared=await prepareWhatsAppClassMessage(db,row,result,messageId,clock,{history:job.messages,currentText:job.messages.filter((m:any)=>job.pendingMessageIds.includes(m.id)).map((m:any)=>m.body).join('\n'),explicitSelection:!!job.selection});
    const contactObservation=statedWhatsAppContact(result.contact,result.evidenceMessageIds,job.messages.filter((m:any)=>job.pendingMessageIds.includes(m.id)));
    const settings=await readWhatsAppSettings(db);
    await db.query("INSERT INTO whatsapp_messages(environment,id,conversation_id,provider_id,request_id,direction,actor,kind,body,state,data,created_at) VALUES(:p1,:p2,:p3,NULL,:p4,'out','ai',:p5,:p6,'pending',:p7,:p8)",
      [env,messageId,row.id,'ai:'+job.jobs[0]+':'+row.revision,prepared.kind,prepared.body,{...prepared.data,...(generation?{replyTiming:{...generation,queuedAt:new Date().toISOString()}}:{}),...(combined?.source==='combined'&&result.permissionHint?{permissionHint:result.permissionHint}:{}),...(contactObservation?{contactObservation}:{}),revision:row.revision,mode:settings.mode,settingsRevision:settings.revision,receptionReplyTo:coveredIds,attachmentAcknowledges:attachments.map((m:any)=>m.id),evidenceMessageIds:result.evidenceMessageIds,usage:result.usage??[],failures},clock]);
    await markReceptionMessageCoverage(db,row.id,messageId,coveredIds,'pending',true);
    const acknowledged=attachments.filter((m:any)=>!m.body?.trim()).map((m:any)=>m.id);
    if(acknowledged.length)await db.query("UPDATE whatsapp_messages SET data=JSON_SET(data,'$.handling.state','acknowledged','$.handling.code','attachment_unsupported','$.handling.replyMessageId',:p4) WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND JSON_CONTAINS(:p3,JSON_QUOTE(id))",[env,row.id,JSON.stringify(acknowledged),messageId]);
    return {state:'queued'};
  });
  // A service request is optional work after the durable reply/coverage commit.
  // A failed service cannot roll that reply back or leave its generation job
  // processing. Re-check ownership and the current turn before any permission
  // write; do not retry a saved service or replay an old reply on failure.
  if(outcome?.state==='queued'&&serviceInput){
    const input=serviceInput;
    try{await transaction(async db=>{
      const row=(await db.query('SELECT * FROM whatsapp_conversations WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,job.conversation.id])).rows[0];
      const reception=await receptionThread(db,'whatsapp',job.conversation.id,false,true);
      if(!row||row.revision!==job.conversation.revision||row.control!=='ai'||row.owner_id||reception?.mode==='manual')return;
      const record=await readConsultationRecord(db,'whatsapp',row.id,true);
      if(!record||record.revision!==input.record.revision||record.latest_message_id!==input.record.latest_message_id)return;
      const applied=await applyWhatsAppConsultationService(db,record,input.decision,input.messageId,input.language,clock);
      if(applied&&'reason' in applied)throw Object.assign(Error(applied.reason),{status:409});
    });}catch(error){reportFailure('whatsapp.service_failed',error);
      await transaction(async db=>{
        const row=(await db.query('SELECT * FROM whatsapp_conversations WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,job.conversation.id])).rows[0];
        const record=await readConsultationRecord(db,'whatsapp',job.conversation.id,true);
        if(!row||!record||record.revision!==input.record.revision||record.latest_message_id!==input.record.latest_message_id)return;
        const code=typeof (error as any)?.status==='number'&&/^consultation_[a-z_]+$/.test((error as Error).message)?(error as Error).message:'consultation_service_unavailable';
        await db.query('UPDATE consultation_records SET data=:p3 WHERE environment=:p1 AND id=:p2',[env,record.id,{...record.data,lastServiceIssues:[code],lastServiceFailedAt:clock.toISOString()}]);
        await raiseReceptionHelp(db,'whatsapp',row.id,
          {zh:'用户申请的咨询资料服务未完成，请核对本条请求；正常咨询仍可继续。',en:'The requested enquiry service did not complete. Review this request; automatic replies continue.',id:'Layanan konsultasi yang diminta belum selesai. Periksa permintaan ini; balasan otomatis tetap berjalan.'}[input.language==='zh'?'zh':input.language==='en'?'en':'id'],input.messageId,row.lead_id,clock,{category:'knowledge_gap',blocking:false,evidenceIds:[input.messageId]});
      });
    }
  }
  const calls=[...(result?.usage??failureUsage),...(combined?.usage??[])];
  if(calls.length)await transaction(db=>recordMonitorCalls(db,'whatsapp',job.conversation.id,job.pendingMessageIds[0],calls,job.monitorMode,!result?'failed':outcome?.state==='queued'?'completed':'deferred')).catch(error=>reportFailure('whatsapp.monitor_failed',error,'warn'));
  publishReceptionChange('whatsapp',job.conversation.id);return outcome;
}
let lastPrivacyCheck=0;
let limit:number=defaultWorkerConcurrency,nextSample=0;
async function refreshCapacity(transaction:Transaction){
  if(Date.now()<nextSample)return;
  nextSample=Date.now()+15000;
  const sample=await transaction(async db=>{
    const settings=await readWhatsAppSettings(db);
    const queue=await db.query("SELECT COUNT(*) AS pending,COALESCE(TIMESTAMPDIFF(SECOND,MIN(created_at),UTC_TIMESTAMP(6)),0) AS oldest FROM whatsapp_jobs WHERE environment=:p1 AND state='pending'",[waEnvironment()]);
    return {limit:settings.workerConcurrency,...queue.rows[0]};
  });
  limit=sample.limit;
  observeQueue(Number(sample.pending),Math.max(0,Number(sample.oldest)),limit);
}
export async function tickWhatsApp(transaction:Transaction,onError:(error:unknown)=>void=()=>{}){
  // An older database can serve the previous release; this worker is inactive until manual SQL exists.
  const ready=await transaction(async db=>(await db.query("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='whatsapp_conversations'")).rows[0]?.n);
  if(!Number(ready))return;
  if(Date.now()-lastPrivacyCheck>3600000){await transaction(db=>maintainWhatsAppEvidence(db));lastPrivacyCheck=Date.now();}
  await maintainReceptionHelp(transaction);
  await refreshCapacity(transaction).catch(error=>reportFailure('whatsapp.capacity_sample_failed',error));
  scheduleGeneration(transaction,onError);
  await dispatchWhatsApp({transaction});
  await dispatchWhatsAppConversions({transaction});
  await dispatchEnrollmentWhatsAppNotices({transaction});
}
const generations=new Set<Promise<unknown>>();
function scheduleGeneration(transaction:Transaction,onError:(error:unknown)=>void=()=>{}){
  // Resource concurrency, not a per-customer send or test quota. Database locks still own each job.
  while(generations.size<limit){
    const work=processWhatsApp({transaction}).catch(onError).finally(()=>generations.delete(work));
    generations.add(work);
  }
}
let activeTick:Promise<void>|undefined;
/** One in-flight iteration per process; provider latency must not stall the existing CRM worker. */
export function scheduleWhatsApp(transaction:Transaction,onError:(error:unknown)=>void){
  if(!activeTick)activeTick=tickWhatsApp(transaction,onError).catch(onError).finally(()=>{activeTick=undefined;});
}

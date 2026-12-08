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
import {queueWhatsAppLead,dispatchWhatsAppConversions} from './whatsappConversions.ts';
type Transaction=<T>(work:(db:any)=>Promise<T>)=>Promise<T>;
export async function processWhatsApp({transaction,consult=whatsappConsultation,clock=new Date(),conversationId}:{transaction:Transaction;consult?:typeof whatsappConsultation;clock?:Date;conversationId?:string}){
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
    if(row.control==='waiting'&&reception?.mode==='auto'&&!reception.owner_id&&!row.owner_id&&pause?.recoverOnInbound&&jobs.some((j:any)=>(crmInstant(j.created_at)?.getTime()??0)>(crmInstant(pause.at)?.getTime()??Infinity))){
      const identity=(await db.query('SELECT data FROM whatsapp_identities WHERE environment=:p1 AND id=:p2',[env,row.identity_id])).rows[0]?.data;
      const allowed=settings.mode!=='test'||settings.testRecipients.includes(identity?.bsuid)||settings.testRecipients.includes(identity?.waId);
      const credential=allowed&&settings.mode!=='simulation'?await whatsAppCredential(db,settings):undefined;
      if(allowed&&(settings.mode==='simulation'||credential?.accessToken)){
        reception.data.automation={version:receptionServicePolicy,resumedAt:clock.toISOString(),resumedBy:'new-inbound'};
        await saveReception(db,reception);await receptionActivity(db,reception,'system','automation.recovered','recover:'+jobs[0].id,{code:pause.code,evidenceMessageIds:jobs.map((j:any)=>j.message_id)},row.lead_id);
        await db.query("UPDATE whatsapp_conversations SET control='ai',revision=revision+1 WHERE environment=:p1 AND id=:p2",[env,row.id]);row.control='ai';row.revision++;
      }
    }
    const service=receptionServiceState({channel:'whatsapp',control:row.control,mode:reception?.mode,ownerId:row.owner_id??reception?.owner_id,help:reception?.data.help,automation:reception?.data.automation});
    if(!service.canGenerate){await deferReceptionMessages(db,row.id,jobs.map((j:any)=>j.message_id),service.code??'manual');return;}
    for(const j of jobs)await db.query("UPDATE whatsapp_jobs SET state='processing',claimed_at=:p3 WHERE environment=:p1 AND id=:p2",[env,j.id,clock]);
    const messages=(await db.query("SELECT id,direction,body,kind,data,created_at FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction IN ('in','out') AND kind<>'reaction' AND state NOT IN ('failed','cancelled','pending','sending','unknown') ORDER BY created_at DESC,id DESC LIMIT 30",[env,row.id])).rows.reverse().filter((m:any)=>!['enrollment_prefill','enrollment_notice_permission'].includes(m.data?.purpose));
    // The history window must never drop current batched attachments or captions.
    const missing=jobs.map((j:any)=>j.message_id).filter((id:string)=>!messages.some((m:any)=>m.id===id));
    if(missing.length){const extra=(await db.query("SELECT id,direction,body,kind,data,created_at FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND JSON_CONTAINS(:p3,JSON_QUOTE(id)) ORDER BY created_at,id",[env,row.id,JSON.stringify(missing)])).rows;messages.push(...extra);messages.sort((a:any,b:any)=>(crmInstant(a.created_at)?.getTime()??0)-(crmInstant(b.created_at)?.getTime()??0)||a.id.localeCompare(b.id));}
    const latest=messages.filter((m:any)=>m.direction==='in').at(-1);
    const selection=latest&&jobs.some((j:any)=>j.message_id===latest.id)?await resolveWhatsAppClassSelection(db,row,latest):null;
    return {conversation:row,jobs:jobs.map((j:any)=>j.id),pendingMessageIds:jobs.map((j:any)=>j.message_id),messages,selection,verifiedContext:receptionVerifiedContext(reception),settingsRevision:(await readWhatsAppSettings(db)).revision};
  });
  if(!job)return;
  let result:Awaited<ReturnType<typeof whatsappConsultation>>|undefined;
  let failures:{provider?:string;model?:string;code:string}[]=[];
  let failureUsage:NonNullable<Awaited<ReturnType<typeof whatsappConsultation>>['usage']>=[];
  const current=job.messages.filter((m:any)=>job.pendingMessageIds.includes(m.id));
  const attachments=current.filter(isReceptionAttachment),written=current.filter((m:any)=>!!m.body?.trim());
  const coveredIds=current.filter((m:any)=>!isReceptionAttachment(m)||!!m.body?.trim()).map((m:any)=>m.id);
  try{
    if(job.selection)result=job.selection;
    else if(attachments.length&&!written.length){
      const language=whatsAppLanguage([...job.messages].reverse().find((m:any)=>m.direction==='out'&&m.data?.language)?.data.language);
      result={reply:attachmentUnsupportedNotice(language),language,humanRequested:false,courseEnquiry:false,stopContact:false,classIds:[],evidenceMessageIds:attachments.map((m:any)=>m.id)};
    }else result=await transaction(db=>consult(db,job.messages,undefined,{currentMessageIds:job.pendingMessageIds,verifiedContext:job.verifiedContext}));
    if(result&&attachments.length&&written.length)result.reply=attachmentUnsupportedNotice(result.language??'id',true)+'\n\n'+result.reply;
  }catch(error){failureUsage=(error as any).usage??[];failures=(error as any).failures??[{code:receptionFailureCode(error)}];/* Keep a visible human queue state; never guess intent. */}
  if(result)failures=result.failures??[];
  const outcome=await transaction(async db=>{
    if(result?.courseEnquiry)await lockIdentityRegistry(db);
    const row=(await db.query('SELECT * FROM whatsapp_conversations WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,job.conversation.id])).rows[0];
    const reception=await receptionThread(db,'whatsapp',job.conversation.id,false,true);
    if(!row)return {state:'superseded'};
    if(row.control!=='ai'||reception&&reception.mode!=='auto'){
      await deferReceptionMessages(db,row.id,job.pendingMessageIds,'manual');return {state:'deferred'};
    }
    if(row.revision!==job.conversation.revision){
      for(const id of job.jobs)await db.query("UPDATE whatsapp_jobs SET state='pending',claimed_at=NULL WHERE environment=:p1 AND id=:p2 AND state='processing'",[env,id]);
      return {state:'superseded'};
    }
    if((await readWhatsAppSettings(db)).revision!==job.settingsRevision){
      await deferReceptionMessages(db,row.id,job.pendingMessageIds,'settings_changed');
      await raiseReceptionHelp(db,'whatsapp',row.id,'Sending configuration changed during reply preparation',job.pendingMessageIds.at(-1),row.lead_id,clock,{category:'delivery_failure',pause:'delivery_failure',code:'settings_changed',recoverOnInbound:true});
      await db.query("UPDATE whatsapp_conversations SET control='waiting',revision=revision+1 WHERE environment=:p1 AND id=:p2",[env,row.id]);
      return {state:'configuration_changed'};
    }
    const paused=!result||result.humanRequested||result.stopContact||result.receptionHelp?.needed&&result.receptionHelp.category==='human_requested';
    if(!result||result.humanRequested||result.receptionHelp?.needed||result.stopContact){
      const category=!result?'ai_failure':result.stopContact?'human_requested':result.humanRequested?'human_requested':result.receptionHelp?.category??'knowledge_gap';
      const pauseKind=!result?'ai_failure':result.stopContact?'contact_stopped':'human_requested';
      if(!result?.stopContact)await raiseReceptionHelp(db,'whatsapp',row.id,result?.receptionHelp?.reason||(!result?'AI response needs recovery':'Customer needs staff assistance'),(result?.evidenceMessageIds?.find((id:string)=>coveredIds.includes(id))??coveredIds.at(-1)??job.pendingMessageIds.at(-1)),row.lead_id,clock,{evidenceIds:result?.evidenceMessageIds?.filter((id:string)=>coveredIds.includes(id))??coveredIds,category,blocking:result?.receptionHelp?.blocking,...(paused?{pause:pauseKind,code:!result?'ai_response_failed':pauseKind,recoverOnInbound:!result}:{})});
      if(result?.stopContact){
        const {pauseReceptionAutomation}=await import('./reception.ts');await pauseReceptionAutomation(db,'whatsapp',row.id,'contact_stopped','contact_stopped',false,clock);
        const contact=await canonicalIdentity(db,row.lead_id);if(contact)await db.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[contact.id,{...contact.profile,whatsappFollowupAllowed:false,whatsappContactStoppedAt:clock.toISOString()}]);
      }
      if(paused){
        await db.query("UPDATE whatsapp_conversations SET control='waiting',revision=revision+1,updated_at=:p3 WHERE environment=:p1 AND id=:p2",[env,row.id,clock]);
        await fact(db,row.lead_id,'whatsapp.handoff','ai',{conversationId:row.id,reason:!result?'ai_failed':result.stopContact?'stop_contact':'human_requested',evidenceMessageIds:job.pendingMessageIds,failures});
        await deferReceptionMessages(db,row.id,job.pendingMessageIds,!result?'ai_response_failed':pauseKind);
        if(!result?.stopContact){
          const settings=await readWhatsAppSettings(db),language=whatsAppLanguage(result?.language??[...job.messages].reverse().find((m:any)=>m.direction==='out'&&m.data?.language)?.data.language);
          const reply=result?.reply??({zh:'消息已收到，这个问题我会继续帮您核实。',en:'Your message is saved. I will help check the details.',id:'Pesan Anda sudah diterima. Saya akan membantu memeriksa rinciannya.'}[language]);
          await db.query("INSERT INTO whatsapp_messages(environment,id,conversation_id,provider_id,request_id,direction,actor,kind,body,state,data,created_at) VALUES(:p1,:p2,:p3,NULL,:p4,'out','service','text',:p5,'pending',:p6,:p7)",[env,randomUUID(),row.id,'handoff:'+job.jobs[0]+':'+row.revision,reply,{revision:row.revision+1,mode:settings.mode,settingsRevision:settings.revision,reason:!result?'ai_failed':'human_requested',handoffKind:!result?'ai_failure':'human_requested',handoffFor:job.pendingMessageIds,language,usage:result?.usage??failureUsage,failures},clock]);
        }
        return {state:'waiting'};
      }
    }
    if(!result)return {state:'waiting'};
    for(const id of job.jobs)await db.query("UPDATE whatsapp_jobs SET state='done' WHERE environment=:p1 AND id=:p2 AND state='processing'",[env,id]);
    const lead=await canonicalIdentity(db,row.lead_id);
    if(lead&&result.courseEnquiry){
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
        lead.profile={...lead.profile,whatsappEnquiryEvidence:{conversationId:row.id,messageIds:result.evidenceMessageIds,at:clock.toISOString()},
          ...(lead.profile.identityLifecycle==='pending'?{whatsappQualification:'pending_identity'}:{})};
        await db.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[lead.id,lead.profile]);
        await assertIdentitySalesAllowed(db,lead.id);
        const profile={...lead.profile,whatsappQualification:'qualified',whatsappQualifiedAt:lead.profile.whatsappQualifiedAt??clock.toISOString()};
        // Model extraction is an attributed proposal; it never overwrites a human-entered contact field.
        await db.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[lead.id,profile]);
        await fact(db,lead.id,'whatsapp.course_enquiry','ai',{conversationId:row.id,evidenceMessageIds:result.evidenceMessageIds,proposedContact:result.contact});
        if(lead.profile.whatsappQualification!=='qualified')await queueWhatsAppLead(db,lead.id,row,clock);
      }catch(e){if((e as any).status!==409)throw e;}
    }
    const messageId=randomUUID();
    const prepared=await prepareWhatsAppClassMessage(db,row,result,messageId,clock,{history:job.messages,currentText:job.messages.filter((m:any)=>job.pendingMessageIds.includes(m.id)).map((m:any)=>m.body).join('\n'),explicitSelection:!!job.selection});
    const contactObservation=statedWhatsAppContact(result.contact,result.evidenceMessageIds,job.messages.filter((m:any)=>job.pendingMessageIds.includes(m.id)));
    const settings=await readWhatsAppSettings(db);
    await db.query("INSERT INTO whatsapp_messages(environment,id,conversation_id,provider_id,request_id,direction,actor,kind,body,state,data,created_at) VALUES(:p1,:p2,:p3,NULL,:p4,'out','ai',:p5,:p6,'pending',:p7,:p8)",
      [env,messageId,row.id,'ai:'+job.jobs[0]+':'+row.revision,prepared.kind,prepared.body,{...prepared.data,...(contactObservation?{contactObservation}:{}),revision:row.revision,mode:settings.mode,settingsRevision:settings.revision,receptionReplyTo:coveredIds,attachmentAcknowledges:attachments.map((m:any)=>m.id),evidenceMessageIds:result.evidenceMessageIds,usage:result.usage??[],failures},clock]);
    await markReceptionMessageCoverage(db,row.id,messageId,coveredIds,'pending',true);
    const acknowledged=attachments.filter((m:any)=>!m.body?.trim()).map((m:any)=>m.id);
    if(acknowledged.length)await db.query("UPDATE whatsapp_messages SET data=JSON_SET(data,'$.handling.state','acknowledged','$.handling.code','attachment_unsupported','$.handling.replyMessageId',:p4) WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND JSON_CONTAINS(:p3,JSON_QUOTE(id))",[env,row.id,JSON.stringify(acknowledged),messageId]);
    return {state:'queued'};
  });
  publishReceptionChange('whatsapp',job.conversation.id);return outcome;
}
let lastPrivacyCheck=0;
export async function tickWhatsApp(transaction:Transaction,onError:(error:unknown)=>void=()=>{}){
  // An older database can serve the previous release; this worker is inactive until manual SQL exists.
  const ready=await transaction(async db=>(await db.query("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='whatsapp_conversations'")).rows[0]?.n);
  if(!Number(ready))return;
  if(Date.now()-lastPrivacyCheck>3600000){await transaction(db=>maintainWhatsAppEvidence(db));lastPrivacyCheck=Date.now();}
  await maintainReceptionHelp(transaction);
  scheduleGeneration(transaction,onError);
  await dispatchWhatsApp({transaction});
  await dispatchWhatsAppConversions({transaction});
  await dispatchEnrollmentWhatsAppNotices({transaction});
}
const generations=new Set<Promise<unknown>>();
function scheduleGeneration(transaction:Transaction,onError:(error:unknown)=>void=()=>{}){
  // Resource concurrency, not a per-customer send or test quota. Database locks still own each job.
  while(generations.size<3){
    const work=processWhatsApp({transaction}).catch(onError).finally(()=>generations.delete(work));
    generations.add(work);
  }
}
let activeTick:Promise<void>|undefined;
/** One in-flight iteration per process; provider latency must not stall the existing CRM worker. */
export function scheduleWhatsApp(transaction:Transaction,onError:(error:unknown)=>void){
  if(!activeTick)activeTick=tickWhatsApp(transaction,onError).catch(onError).finally(()=>{activeTick=undefined;});
}

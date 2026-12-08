import {statedWhatsAppContact} from '../../src/utils/whatsappPrefill.ts';
import {publishReceptionChange} from './receptionEvents.ts';
import {receptionThread,raiseReceptionHelp,maintainReceptionHelp} from './reception.ts';
import {maintainWhatsAppEvidence} from './whatsappPrivacy.ts';
import {readWhatsAppMedia} from './whatsappMedia.ts';
import {randomUUID} from 'node:crypto';
import {whatsappConsultation} from './whatsappConsultation.ts';
import {readWhatsAppSettings,waEnvironment} from './whatsappSettings.ts';
import {dispatchWhatsApp} from './whatsappDelivery.ts';
import {createWhatsAppEnrollmentContext} from './whatsappEnrollment.ts';
import {fact} from './trustWorkflow.ts';
import {assertIdentitySalesAllowed,canonicalIdentity,lockIdentityRegistry} from './identityConsolidation.ts';
import {discoverIdentity} from './identityReview.ts';
import {queueWhatsAppLead,dispatchWhatsAppConversions} from './whatsappConversions.ts';
type Transaction=<T>(work:(db:any)=>Promise<T>)=>Promise<T>;
export async function processWhatsApp({transaction,consult=whatsappConsultation,clock=new Date(),conversationId}:{transaction:Transaction;consult?:typeof whatsappConsultation;clock?:Date;conversationId?:string}){
  const env=waEnvironment();
  const job:any=await transaction(async db=>{
    // AI generation is safe to retry, but a previously queued reply is not regenerated.
    const pending=(await db.query("SELECT j.id,j.conversation_id FROM whatsapp_jobs j WHERE j.environment=:p1 AND (j.state='pending' OR (j.state='processing' AND j.claimed_at<:p2)) AND (:p3 IS NULL OR j.conversation_id=:p3) ORDER BY j.created_at,j.id LIMIT 1",[env,new Date(clock.getTime()-180000),conversationId??null])).rows[0];
    if(!pending)return;
    const row=(await db.query('SELECT * FROM whatsapp_conversations WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,pending.conversation_id])).rows[0];
    if(!row)return;
    await db.query("UPDATE whatsapp_jobs SET state='pending' WHERE environment=:p1 AND conversation_id=:p2 AND state='processing' AND claimed_at<:p3",[env,row.id,new Date(clock.getTime()-180000)]);
    if((await db.query("SELECT id FROM whatsapp_jobs WHERE environment=:p1 AND conversation_id=:p2 AND state='processing' LIMIT 1",[env,row.id])).rows.length)return;
    const jobs=(await db.query("SELECT id,message_id FROM whatsapp_jobs WHERE environment=:p1 AND conversation_id=:p2 AND state='pending' FOR UPDATE",[env,row.id])).rows;
    const reception=await receptionThread(db,'whatsapp',row.id,false);
    if(row.control!=='ai'||reception&&reception.mode!=='auto'){
      for(const j of jobs)await db.query("UPDATE whatsapp_jobs SET state='done' WHERE environment=:p1 AND id=:p2",[env,j.id]);
      return;
    }
    for(const j of jobs)await db.query("UPDATE whatsapp_jobs SET state='processing',claimed_at=:p3 WHERE environment=:p1 AND id=:p2",[env,j.id,clock]);
    const messages=(await db.query("SELECT id,direction,body,kind,data FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction IN ('in','out') AND state NOT IN ('failed','cancelled','pending','sending','unknown') ORDER BY created_at DESC,id DESC LIMIT 30",[env,row.id])).rows.reverse().filter((m:any)=>m.data?.purpose!=='enrollment_prefill');
    return {conversation:row,jobs:jobs.map((j:any)=>j.id),pendingMessageIds:jobs.map((j:any)=>j.message_id),messages,settingsRevision:(await readWhatsAppSettings(db)).revision};
  });
  if(!job)return;
  let result:Awaited<ReturnType<typeof whatsappConsultation>>|undefined;
  let failureUsage:NonNullable<Awaited<ReturnType<typeof whatsappConsultation>>['usage']>=[];
  const attachment=job.messages.find((m:any)=>job.pendingMessageIds.includes(m.id)&&['image','document','audio','video','sticker'].includes(m.kind));
  try{
    if(attachment&&['image','document','audio','video','sticker'].includes(attachment.kind)){
      if(['image','document'].includes(attachment.kind))await transaction(db=>readWhatsAppMedia(db,attachment.id));
      // The current shared text engine has no verified attachment extraction; hand off instead of inventing a reading.
      result={reply:'Lampiran Anda tersimpan untuk ditinjau tim UPER. Your attachment is saved for the UPER team. 附件已留存，将由UPER团队处理。',humanRequested:true,courseEnquiry:false,stopContact:false,classIds:[],evidenceMessageIds:[attachment.id]};
    }else result=await transaction(db=>consult(db,job.messages));
  }catch(error){failureUsage=(error as any).usage??[];/* Keep a visible human queue state; never guess intent. */}
  const outcome=await transaction(async db=>{
    if(result?.courseEnquiry)await lockIdentityRegistry(db);
    const row=(await db.query('SELECT * FROM whatsapp_conversations WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,job.conversation.id])).rows[0];
    for(const id of job.jobs)await db.query("UPDATE whatsapp_jobs SET state='done' WHERE environment=:p1 AND id=:p2",[env,id]);
    const reception=await receptionThread(db,'whatsapp',job.conversation.id,false,true);
    if(!row||(row.control!=='ai'||reception&&reception.mode!=='auto')||row.revision!==job.conversation.revision)return {state:'superseded'};
    if((await readWhatsAppSettings(db)).revision!==job.settingsRevision){
      await db.query("UPDATE whatsapp_conversations SET control='waiting',revision=revision+1 WHERE environment=:p1 AND id=:p2",[env,row.id]);
      return {state:'configuration_changed'};
    }
    if(!result||result.humanRequested||result.receptionHelp?.needed||result.stopContact){
      if(!result?.stopContact)await raiseReceptionHelp(db,'whatsapp',row.id,result?.receptionHelp?.reason||(!result?'AI service unavailable':'Customer needs staff assistance'),job.pendingMessageIds.at(-1),row.lead_id,clock);
      await db.query("UPDATE whatsapp_conversations SET control='waiting',revision=revision+1,updated_at=:p3 WHERE environment=:p1 AND id=:p2",[env,row.id,clock]);
      await fact(db,row.lead_id,'whatsapp.handoff','ai',{conversationId:row.id,reason:!result?(attachment?'attachment_unavailable':'ai_failed'):result.stopContact?'stop_contact':'customer_requested',evidenceMessageIds:result?.evidenceMessageIds??[]});
      if(result?.stopContact){
        const lead=await canonicalIdentity(db,row.lead_id);
        if(lead)await db.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[lead.id,{...lead.profile,whatsappFollowupAllowed:false,whatsappContactStoppedAt:clock.toISOString()}]);
      }
      if(!result?.stopContact){
        const settings=await readWhatsAppSettings(db);
        const reply=result?.reply??'Pesan Anda tersimpan. Tim UPER akan membantu Anda. Your message is saved for the UPER team. 您的消息已留存，UPER团队将协助您。';
        await db.query("INSERT INTO whatsapp_messages(environment,id,conversation_id,provider_id,request_id,direction,actor,kind,body,state,data,created_at) VALUES(:p1,:p2,:p3,NULL,:p4,'out','service','text',:p5,'pending',:p6,:p7)",
          [env,randomUUID(),row.id,'handoff:'+job.jobs[0],reply,{revision:row.revision+1,mode:settings.mode,settingsRevision:settings.revision,reason:!result?(attachment?'attachment_unavailable':'ai_failed'):'customer_requested',usage:result?.usage??failureUsage},clock]);
      }
      return {state:'waiting'};
    }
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
    let reply=result.reply;
    for(const classId of result.classIds){
      const link=await createWhatsAppEnrollmentContext(db,row,classId,clock);
      reply+='\n'+link;
    }
    const contactObservation=statedWhatsAppContact(result.contact,result.evidenceMessageIds,job.messages.filter((m:any)=>job.pendingMessageIds.includes(m.id)));
    const settings=await readWhatsAppSettings(db);
    await db.query("INSERT INTO whatsapp_messages(environment,id,conversation_id,provider_id,request_id,direction,actor,kind,body,state,data,created_at) VALUES(:p1,:p2,:p3,NULL,:p4,'out','ai','text',:p5,'pending',:p6,:p7)",
      [env,randomUUID(),row.id,'ai:'+job.jobs[0],reply,{...(contactObservation?{contactObservation}:{}),revision:row.revision,mode:settings.mode,settingsRevision:settings.revision,evidenceMessageIds:result.evidenceMessageIds,usage:result.usage??[]},clock]);
    return {state:'queued'};
  });
  publishReceptionChange('whatsapp',job.conversation.id);return outcome;
}
let lastPrivacyCheck=0;
export async function tickWhatsApp(transaction:Transaction){
  // An older database can serve the previous release; this worker is inactive until manual SQL exists.
  const ready=await transaction(async db=>(await db.query("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='whatsapp_conversations'")).rows[0]?.n);
  if(!Number(ready))return;
  if(Date.now()-lastPrivacyCheck>3600000){await transaction(db=>maintainWhatsAppEvidence(db));lastPrivacyCheck=Date.now();}
  await maintainReceptionHelp(transaction);
  await processWhatsApp({transaction});
  await dispatchWhatsApp({transaction});
  await dispatchWhatsAppConversions({transaction});
}
let activeTick:Promise<void>|undefined;
/** One in-flight iteration per process; provider latency must not stall the existing CRM worker. */
export function scheduleWhatsApp(transaction:Transaction,onError:(error:unknown)=>void){
  if(!activeTick)activeTick=tickWhatsApp(transaction).catch(onError).finally(()=>{activeTick=undefined;});
}

import {reportFailure} from '../failures.ts';
import {conversionDeliveryIdentity} from './conversionDeliveryIdentity.ts';
import {validCtwaClick} from '../../src/utils/metaWhatsApp.ts';
import {metaRetentionMs} from '../../src/utils/metaConversions.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {claimedMetaLead} from './metaLeadDelivery.ts';
import {randomUUID} from 'node:crypto';
import {metaContact,metaContactId,metaEventId,sealMetaData,openMetaData} from './metaConversions.ts';
import {readWhatsAppSettings,whatsAppCredential,waEnvironment} from './whatsappSettings.ts';
import {assertIdentitySalesAllowed,canonicalIdentity} from './identityConsolidation.ts';
import {metaResponseOutcome} from './metaConversionDispatch.ts';
/** Only a captured enquiry may qualify after identity resolution. Never backfill ordinary CRM contacts. */
export async function releaseWhatsAppLead(db:any,id:string,clock=new Date()){
  const lead=await canonicalIdentity(db,id);if(!lead)return;
  await assertIdentitySalesAllowed(db,lead.id);
  const conversation=(await db.query(`SELECT c.* FROM whatsapp_conversations c JOIN portal_leads l ON l.id=c.lead_id
    WHERE c.environment=:p1 AND (l.id=:p2 OR l.profile->>'$.identityMergedInto'=:p2)
    AND l.profile->>'$.whatsappQualification'='pending_identity' AND l.profile->>'$.whatsappEnquiryEvidence.conversationId'=c.id
    ORDER BY c.updated_at LIMIT 1`,[waEnvironment(),lead.id])).rows[0];
  if(!conversation)return;
  const {readConsultationRecord}=await import('./consultationRecords.ts');
  const record=await readConsultationRecord(db,'whatsapp',conversation.id,true);
  if(record?.qualification!=='qualified')return;
  const {recordConsultationAcquisition}=await import('./consultationAcquisition.ts');
  const occurred=record.first_qualified_at instanceof Date?record.first_qualified_at:crmInstant(String(record.first_qualified_at));
  if(!occurred||occurred>clock)return;
  await recordConsultationAcquisition(db,record,conversation,occurred);
  await db.query("UPDATE portal_leads SET profile=JSON_SET(profile,'$.whatsappQualification','qualified','$.whatsappQualifiedAt',:p2) WHERE id=:p1",[lead.id,lead.profile.whatsappQualifiedAt??occurred.toISOString()]);
}
/** The locked customer is the shared qualification key, independent of Meta event spelling. */
export async function queueWhatsAppLead(db:any,leadId:string,conversation:any,clock=new Date(),acquisitionId?:string){
  const env=waEnvironment(),settings=await readWhatsAppSettings(db);
  const lead=(await db.query('SELECT profile FROM portal_leads WHERE id=:p1 FOR UPDATE',[leadId])).rows[0];
  if(!lead||lead.profile.identityLifecycle==='pending')return;
  if(await claimedMetaLead(db,env,leadId,acquisitionId))return;
  const {eventId,reason,sealed}=await prepareWhatsAppLead(db,leadId,lead.profile,conversation,settings,clock,new Date(clock.getTime()+60000));
  await db.query(`INSERT INTO meta_conversion_events(environment,id,event_name,business_key,touch_id,consent_id,generation,dataset_id,mode,occurred_at,state,reason,payload,created_at,next_at)
    VALUES(:p1,:p2,'LeadSubmitted',:p3,NULL,NULL,:p4,:p5,:p6,:p7,:p8,:p9,:p10,:p7,:p7) ON DUPLICATE KEY UPDATE id=id`,
    [env,eventId,'lead:'+leadId,'wa:'+settings.revision,settings.messagingDatasetId,settings.mode==='simulation'?'simulation':settings.mode==='test'?'test_events':'live',clock,
      reason?'suppressed':'pending',reason,sealed]);
}

export const whatsappEventWindowMs=7*86400000;

/** Shared with the manual history review. Building a payload never queues or sends it. */
export async function prepareWhatsAppLead(db:any,leadId:string,profile:any,conversation:any,settings:Awaited<ReturnType<typeof readWhatsAppSettings>>,clock:Date,clickCutoff=clock){
  const env=waEnvironment();
  const contact=metaContact({email:profile.email,phone:profile.whatsapp,age:profile.age}),external=metaContactId(env,contact);
  let click:string|undefined,clickObservedAt:string|undefined;
  for(const referral of [conversation.source?.last,conversation.source]){
    const at=crmInstant(referral?.observedAt)?.getTime();
    if(referral?.source_type==='ad'&&validCtwaClick(referral.ctwa_clid)&&at!==undefined&&at<=clickCutoff.getTime()&&clock.getTime()-at<metaRetentionMs){click=referral.ctwa_clid;clickObservedAt=new Date(at).toISOString();break;}
  }
  if(!click){
    const previous=(await db.query("SELECT data->>'$.referral.ctwa_clid' AS click,created_at FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND JSON_TYPE(data->'$.referral.ctwa_clid')='STRING' AND data->>'$.referral.source_type'='ad' AND created_at>:p3 AND created_at<=:p4 ORDER BY created_at DESC,id DESC LIMIT 1",[env,conversation.id,new Date(clock.getTime()-metaRetentionMs),clickCutoff])).rows[0];
    const at=crmInstant(previous?.created_at)?.getTime();
    if(validCtwaClick(previous?.click)&&at!==undefined&&at<=clickCutoff.getTime()&&clock.getTime()-at<metaRetentionMs){click=previous.click;clickObservedAt=new Date(at).toISOString();}
  }
  const payload={event_name:'LeadSubmitted',event_id:metaEventId(env,'LeadSubmitted','lead:'+leadId),event_time:Math.floor(clock.getTime()/1000),
    action_source:'business_messaging',messaging_channel:'whatsapp',
    user_data:{whatsapp_business_account_id:settings.wabaId,...(!click&&settings.pageId?{page_id:settings.pageId}:{}),...(typeof click==='string'&&click.length<=2000?{ctwa_clid:click}:{}),...contact,...(external?{external_id:external}:{})}};
  const reason=typeof profile.age==='number'&&profile.age<18?'known_child':!settings.messagingDatasetId?'whatsapp_dataset_missing':settings.mode==='test'&&!settings.messagingTestCode?'test_code_missing':!click&&!settings.pageId?'whatsapp_page_id_missing':!click&&!contact.em&&!contact.ph?'matching_information_missing':null;
  let sealed:string|null=null;
  if(!reason)try{sealed=sealMetaData(env,payload.event_id,{event:JSON.stringify(payload),...(clickObservedAt?{ctwaObservedAt:clickObservedAt}:{})});}catch(error){reportFailure('whatsapp.conversion_seal_failed',error);/* The diagnostic stays local; never silently send plaintext. */}
  return {eventId:payload.event_id,reason:reason??(!sealed?'matching_unavailable':null),sealed};
}
export async function dispatchWhatsAppConversions({transaction,request=fetch,clock=new Date()}:{transaction:<T>(fn:(db:any)=>Promise<T>)=>Promise<T>;request?:typeof fetch;clock?:Date}){
  const env=waEnvironment();
  const claim:any=await transaction(async db=>{
    const cutoff = new Date(clock.getTime() - 60_000);
    const candidates = await db.query(`SELECT id FROM meta_conversion_events
      WHERE environment=:p1 AND event_name='LeadSubmitted' AND state='sending' AND claimed_at<:p2
      ORDER BY claimed_at,id LIMIT 50`, [env, cutoff]);
    for (const candidate of candidates.rows) {
      const [interrupted] = (await db.query(`SELECT attempt_id FROM meta_conversion_events FORCE INDEX (PRIMARY)
        WHERE environment=:p1 AND id=:p2 AND event_name='LeadSubmitted' AND state='sending' AND claimed_at<:p3
        FOR UPDATE SKIP LOCKED`, [env, candidate.id, cutoff])).rows;
      if (!interrupted) continue;
      await db.query(`UPDATE meta_conversion_events SET state='unknown',reason='interrupted_delivery',payload=NULL
        WHERE environment=:p1 AND id=:p2`, [env, candidate.id]);
      if (interrupted.attempt_id) {
        await db.query(`UPDATE meta_conversion_attempts SET outcome='unknown',reason='interrupted_delivery',finished_at=:p3
          WHERE environment=:p1 AND id=:p2 AND outcome='sending'`, [env, interrupted.attempt_id, clock]);
      }
    }
    const row=(await db.query("SELECT * FROM meta_conversion_events WHERE environment=:p1 AND event_name='LeadSubmitted' AND state='pending' AND next_at<=:p2 ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED",[env,clock])).rows[0];
    if(!row)return;
    const identity=await conversionDeliveryIdentity(db,env,row);
    if(identity){await db.query('UPDATE meta_conversion_events SET reason=:p3,next_at=:p4 WHERE environment=:p1 AND id=:p2',[env,row.id,identity,new Date(clock.getTime()+60000)]);return;}
    const attempt=randomUUID();
    await db.query("UPDATE meta_conversion_events SET state='sending',claimed_at=:p3,attempt_id=:p4,attempts=attempts+1 WHERE environment=:p1 AND id=:p2",[env,row.id,clock,attempt]);
    await db.query("INSERT INTO meta_conversion_attempts(environment,id,event_id,started_at,outcome) VALUES(:p1,:p2,:p3,:p4,'sending')",[env,attempt,row.id,clock]);
    return {...row,attempt};
  });
  if(!claim)return;
  return transaction(async db=>{
    const row=(await db.query('SELECT * FROM meta_conversion_events WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,claim.id])).rows[0];
    if(row?.state!=='sending'||row.attempt_id!==claim.attempt)return;
    const settings=await readWhatsAppSettings(db,true),credential=await whatsAppCredential(db,settings);
    let state='cancelled',reason:string|null='configuration_changed',status:number|null=null,receipt:unknown=null,retryPayload:string|null=row.payload;
    const occurred=row.occurred_at instanceof Date?row.occurred_at.getTime():Date.parse(String(row.occurred_at).replace(' ','T').replace(/Z?$/,'Z'));
    const identity=await conversionDeliveryIdentity(db,env,row);
    if(identity){state='pending';reason=identity;}
    else if(env!=='prod'&&settings.mode==='live'){state='cancelled';reason='live_requires_production';}
    else if(clock.getTime()-occurred>whatsappEventWindowMs){state='expired';reason='event_too_old';}
    else if(row.generation==='wa:'+settings.revision&&row.dataset_id===settings.messagingDatasetId&&row.payload){
      if(settings.mode==='simulation'){state='simulated';reason=null;}
      else if(!credential?.accessToken){state='failed';reason='credential_unavailable';}
      else if(settings.mode==='test'&&!settings.messagingTestCode){state='failed';reason='test_code_missing';}
      else{
        // A committed sending claim survives crashes, matching the website outbox semantics.
        let event:any,omitted=false;
        try{
          const sealed=openMetaData(env,row.id,row.payload);event=JSON.parse(sealed.event);
          if(!event||typeof event!=='object'||!event.user_data||typeof event.user_data!=='object')throw Error('payload_unavailable');
          if(event.user_data.ctwa_clid){
            const at=Date.parse(sealed.ctwaObservedAt??'');
            if(!validCtwaClick(event.user_data.ctwa_clid)||!Number.isFinite(at)||at>clock.getTime()+60000||clock.getTime()-at>=metaRetentionMs){
              // Never use qualification time as a missing click observation or extend retention
              // during retries. Only the originally captured contact may provide a fallback.
              omitted=true;delete event.user_data.ctwa_clid;delete sealed.ctwaObservedAt;
              const contact=['em','ph'].some(key=>typeof event.user_data[key]==='string'&&/^[a-f0-9]{64}$/.test(event.user_data[key]));
              if(settings.pageId&&contact){
                event.user_data.page_id=settings.pageId;sealed.event=JSON.stringify(event);
                retryPayload=sealMetaData(env,row.id,sealed);
              }else{event=undefined;state='expired';reason=Number.isFinite(at)&&clock.getTime()-at>=metaRetentionMs?'ctwa_click_expired':'ctwa_click_unavailable';}
            }
          }
        }catch(error){reportFailure('whatsapp.conversion_payload_failed',error);event=undefined;state='failed';reason='payload_unavailable';}
        if(omitted)await db.query('INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)',['system','meta.ctwa.matching',{environment:env,eventId:row.id,eventName:'LeadSubmitted',status:'omitted_before_delivery'}]);
        if(event)try{
          const response=await request('https://graph.facebook.com/'+settings.apiVersion+'/'+settings.messagingDatasetId+'/events',{
            method:'POST',redirect:'error',headers:{Authorization:'Bearer '+credential.accessToken,'Content-Type':'application/json'},
            body:JSON.stringify({data:[event],...(settings.mode==='test'?{test_event_code:settings.messagingTestCode}:{})}),signal:AbortSignal.timeout(15000)});
          status=response.status;const body=await response.json() as any;
          receipt={events_received:body.events_received,fbtrace_id:body.fbtrace_id,errorCode:body.error?.code,errorSubcode:body.error?.error_subcode};
          const outcome=metaResponseOutcome(response.status,body,Number(claim.attempts)+1);
          state=outcome.state;reason=outcome.reason;receipt=outcome.providerReceipt??receipt;
        }catch(error){reportFailure('whatsapp.conversion_unknown',error);state='unknown';reason='transport_result_unknown';}
      }
    }
    const next=new Date(clock.getTime()+Math.min(3600000,60000*2**Number(claim.attempts)));
    await db.query('UPDATE meta_conversion_events SET state=:p3,reason=:p4,payload=:p5,next_at=:p6 WHERE environment=:p1 AND id=:p2',[env,row.id,state,reason,state==='pending'?retryPayload:null,next]);
    await db.query('UPDATE meta_conversion_attempts SET finished_at=:p3,outcome=:p4,http_status=:p5,reason=:p6 WHERE environment=:p1 AND id=:p2',[env,claim.attempt,clock,state,status,reason]);
    if(receipt)await db.query('INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)',['system','meta.conversion.receipt',{environment:env,eventId:row.id,eventName:'LeadSubmitted',httpStatus:status,outcome:state,receipt}]);
    return {eventId:row.id,state,reason};
  });
}

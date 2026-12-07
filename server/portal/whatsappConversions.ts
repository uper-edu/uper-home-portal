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
    AND l.profile->>'$.whatsappQualification'='pending_identity' AND l.profile->'$.whatsappEnquiryEvidence' IS NOT NULL
    ORDER BY c.updated_at LIMIT 1`,[waEnvironment(),lead.id])).rows[0];
  if(!conversation)return;
  await db.query("UPDATE portal_leads SET profile=JSON_SET(profile,'$.whatsappQualification','qualified','$.whatsappQualifiedAt',:p2) WHERE id=:p1",[lead.id,clock.toISOString()]);
  await queueWhatsAppLead(db,lead.id,conversation,clock);
}
/** The locked customer is the shared qualification key, independent of Meta event spelling. */
export async function queueWhatsAppLead(db:any,leadId:string,conversation:any,clock=new Date()){
  const env=waEnvironment(),settings=await readWhatsAppSettings(db);
  const lead=(await db.query('SELECT profile FROM portal_leads WHERE id=:p1 FOR UPDATE',[leadId])).rows[0];
  if(!lead||lead.profile.identityLifecycle==='pending')return;
  const prior=(await db.query("SELECT e.id FROM meta_conversion_events e JOIN portal_leads l ON e.business_key=CONCAT('lead:',l.id) WHERE e.environment=:p1 AND e.event_name IN ('Lead','LeadSubmitted') AND (l.id=:p2 OR l.profile->>'$.identityMergedInto'=:p2) LIMIT 1",[env,leadId])).rows;
  if(prior.length)return;
  const contact=metaContact({email:lead.profile.email,phone:lead.profile.whatsapp,age:lead.profile.age}),external=metaContactId(env,contact);
  const currentClick=conversation.source?.last?.ctwa_clid??conversation.source?.ctwa_clid;
  let click=typeof currentClick==='string'&&currentClick.length>0&&currentClick.length<=2000?currentClick:undefined;
  if(!click){
    const previous=(await db.query("SELECT data->>'$.referral.ctwa_clid' AS click FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND JSON_TYPE(data->'$.referral.ctwa_clid')='STRING' AND created_at>:p3 ORDER BY created_at DESC,id DESC LIMIT 1",[env,conversation.id,new Date(clock.getTime()-180*86400000)])).rows[0]?.click;
    if(typeof previous==='string'&&previous.length>0&&previous.length<=2000)click=previous;
  }
  const payload={event_name:'LeadSubmitted',event_id:metaEventId(env,'LeadSubmitted','lead:'+leadId),event_time:Math.floor(clock.getTime()/1000),
    action_source:'business_messaging',messaging_channel:'whatsapp',
    user_data:{whatsapp_business_account_id:settings.wabaId,...(!click&&settings.pageId?{page_id:settings.pageId}:{}),...(typeof click==='string'&&click.length<=2000?{ctwa_clid:click}:{}),...contact,...(external?{external_id:external}:{})}};
  const reason=typeof lead.profile.age==='number'&&lead.profile.age<18?'known_child':!settings.messagingDatasetId?'whatsapp_dataset_missing':!click&&!settings.pageId?'whatsapp_page_id_missing':!click&&!contact.em&&!contact.ph?'matching_information_missing':null;
  let sealed:string|null=null;
  if(!reason)try{sealed=sealMetaData(env,payload.event_id,{event:JSON.stringify(payload)});}catch{/* The diagnostic stays local; never silently send plaintext. */}
  await db.query(`INSERT INTO meta_conversion_events(environment,id,event_name,business_key,touch_id,consent_id,generation,dataset_id,mode,occurred_at,state,reason,payload,created_at,next_at)
    VALUES(:p1,:p2,'LeadSubmitted',:p3,NULL,NULL,:p4,:p5,:p6,:p7,:p8,:p9,:p10,:p7,:p7)`,
    [env,payload.event_id,'lead:'+leadId,'wa:'+settings.revision,settings.messagingDatasetId,settings.mode==='simulation'?'simulation':settings.mode==='test'?'test_events':'live',clock,
      reason||!sealed?'suppressed':'pending',reason??(!sealed?'matching_unavailable':null),sealed]);
}
export async function dispatchWhatsAppConversions({transaction,request=fetch,clock=new Date()}:{transaction:<T>(fn:(db:any)=>Promise<T>)=>Promise<T>;request?:typeof fetch;clock?:Date}){
  const env=waEnvironment();
  const claim:any=await transaction(async db=>{
    await db.query("UPDATE meta_conversion_events SET state='unknown',reason='interrupted_delivery',payload=NULL WHERE environment=:p1 AND event_name='LeadSubmitted' AND state='sending' AND claimed_at<:p2",[env,new Date(clock.getTime()-60000)]);
    const row=(await db.query("SELECT * FROM meta_conversion_events WHERE environment=:p1 AND event_name='LeadSubmitted' AND state='pending' AND next_at<=:p2 ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED",[env,clock])).rows[0];
    if(!row)return;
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
    let state='cancelled',reason:string|null='configuration_changed',status:number|null=null,receipt:unknown=null;
    const occurred=row.occurred_at instanceof Date?row.occurred_at.getTime():Date.parse(String(row.occurred_at).replace(' ','T').replace(/Z?$/,'Z'));
    if(env!=='prod'&&settings.mode==='live'){state='cancelled';reason='live_requires_production';}
    else if(clock.getTime()-occurred>7*86400000){state='expired';reason='event_too_old';}
    else if(row.generation==='wa:'+settings.revision&&row.dataset_id===settings.messagingDatasetId&&row.payload){
      if(settings.mode==='simulation'){state='simulated';reason=null;}
      else if(!credential?.accessToken){state='failed';reason='credential_unavailable';}
      else if(settings.mode==='test'&&!settings.messagingTestCode){state='failed';reason='test_code_missing';}
      else{
        // A committed sending claim survives crashes, matching the website outbox semantics.
        const event=JSON.parse(openMetaData(env,row.id,row.payload).event);
        try{
          const response=await request('https://graph.facebook.com/'+settings.apiVersion+'/'+settings.messagingDatasetId+'/events',{
            method:'POST',headers:{Authorization:'Bearer '+credential.accessToken,'Content-Type':'application/json'},
            body:JSON.stringify({data:[event],...(settings.mode==='test'?{test_event_code:settings.messagingTestCode}:{})}),signal:AbortSignal.timeout(15000)});
          status=response.status;const body=await response.json() as any;
          receipt={events_received:body.events_received,fbtrace_id:body.fbtrace_id,errorCode:body.error?.code,errorSubcode:body.error?.error_subcode};
          const outcome=metaResponseOutcome(response.status,body,Number(claim.attempts)+1);
          state=outcome.state;reason=outcome.reason;receipt=outcome.providerReceipt??receipt;
        }catch{state='unknown';reason='transport_result_unknown';}
      }
    }
    const next=new Date(clock.getTime()+Math.min(3600000,60000*2**Number(claim.attempts)));
    await db.query('UPDATE meta_conversion_events SET state=:p3,reason=:p4,payload=:p5,next_at=:p6 WHERE environment=:p1 AND id=:p2',[env,row.id,state,reason,state==='pending'?row.payload:null,next]);
    await db.query('UPDATE meta_conversion_attempts SET finished_at=:p3,outcome=:p4,http_status=:p5,reason=:p6 WHERE environment=:p1 AND id=:p2',[env,claim.attempt,clock,state,status,reason]);
    if(receipt)await db.query('INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)',['system','meta.conversion.receipt',{environment:env,eventId:row.id,eventName:'LeadSubmitted',httpStatus:status,outcome:state,receipt}]);
    return {eventId:row.id,state,reason};
  });
}

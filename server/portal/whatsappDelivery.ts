import {randomUUID} from 'node:crypto';
import {log} from '../logger.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {whatsAppBusinessPhoneLast4} from '../../src/utils/whatsapp.ts';
import {reportFailure} from '../failures.ts';
import {recordBillingSend} from './whatsappBilling.ts';
import {withTemplateAdviceVersion} from './whatsappTemplateAdvice.ts';
import {withThreadContactStops,contactRequest,contactServiceReplyAllowed,templateContactBasis,contactStop} from '../../src/utils/contactPreferences.ts';
import {renderWhatsAppTemplate} from '../../src/utils/whatsappTemplate.ts';
import {currentContact,contactReviewPending,claimContactRequest} from './contactPreferences.ts';
import {receptionThread} from './reception.ts';
import {markReceptionMessageCoverage,releaseReceptionReplyCoverage} from './receptionPending.ts';
import {enrollmentNoticeTransport} from '../../src/utils/enrollmentWhatsAppNotifications.ts';
import {readWhatsAppEnrollmentBrowse} from '../../src/utils/whatsappInteractive.ts';
import {chatWorkspaceFromQuery} from '../../src/utils/chatWorkspaceAction.ts';
import {waContextHash} from './whatsappEnrollment.ts';
import {publishReceptionChange} from './receptionEvents.ts';
import {markReceptionDelivery,raiseReceptionHelp} from './reception.ts';
import {aiTemplateSendingAllowed,customerWindow,waRecipient,whatsAppTemplateText} from '../../src/utils/whatsapp.ts';
import {readWhatsAppSettings,whatsAppCredential,waEnvironment} from './whatsappSettings.ts';
import {canonicalIdentity} from './identityConsolidation.ts';
import {readWhatsAppInteractive,parseWhatsAppBrowseToken} from '../../src/utils/whatsappInteractive.ts';
type Transaction=<T>(work:(db:any)=>Promise<T>)=>Promise<T>;
export type WaDeliveryOutcome={state:'accepted'|'failed'|'unknown'|'cancelled';providerId?:string;reason?:string;retryable?:boolean};
export function whatsAppNativeContent(settings:any,message:any){
  if(message.kind!=='interactive'&&message.data?.interactive===undefined)return;
  const interactive=readWhatsAppInteractive(message.data?.interactive);
  if(!interactive||message.kind!=='interactive'||message.data?.template||interactive.body.text!==message.body)throw Error('whatsapp_interactive_invalid');
  if(interactive.type==='cta_url'){
    const url=new URL(interactive.action.parameters.url);
    const token=url.searchParams.get('wa_context'),browse=parseWhatsAppBrowseToken(token);
    if(url.origin!==settings.enrollmentOrigin||url.searchParams.get('enrollment_via')!=='whatsapp')throw Error('whatsapp_interactive_invalid');
    if(message.data.learnerPath){
      const context=message.data.enrollmentBrowseContext;
      if(!browse||browse.messageId!==message.id||context?.tokenHash!==waContextHash(browse.token)||context.destinationHash!==waContextHash(url.href)||
        !url.searchParams.get('consult_ref')||!url.searchParams.get('sales_ref'))throw Error('whatsapp_interactive_invalid');
    }else if(url.pathname==='/chat/session'){
      const entry=chatWorkspaceFromQuery(url.search,message.data?.language);
      if(!browse||browse.messageId!==message.id||!entry||entry.action==='learning_profile'||entry.action!==message.data?.workspaceEntry?.action||message.data.enrollmentBrowseContext?.destinationHash!==waContextHash(url.href))throw Error('whatsapp_interactive_invalid');
    }else if(url.pathname==='/enrollment'){
      if(!browse||browse.messageId!==message.id||!message.data.enrollmentBrowseContext||
        !readWhatsAppEnrollmentBrowse({...(url.searchParams.has('level')?{levels:url.searchParams.get('level')!.split(',')}:{}),...(url.searchParams.has('format')?{format:url.searchParams.get('format')}:{}),...(url.searchParams.has('period')?{period:url.searchParams.get('period')}:{})}))throw Error('whatsapp_interactive_invalid');
    }else if(url.pathname==='/enrollment/interest'){
      if(!browse||browse.messageId!==message.id||message.data.enrollmentPreference!==true||message.data.enrollmentBrowseContext?.destinationHash!==waContextHash(url.href))throw Error('whatsapp_interactive_invalid');
    }else if(!/^\/enrollment\/[0-9a-f-]{36}$/.test(url.pathname)||!/^[A-Za-z0-9_-]{43}$/.test(token??''))throw Error('whatsapp_interactive_invalid');
  }
  return interactive;
}
// Do not log the hostname, payload or the provider's raw response.
const instance=randomUUID();
type WireEvidence={startedAt?:string;httpStatus?:number;providerCode?:number;subcode?:number;trace?:string;requestMs?:number};
export async function sendWhatsApp(settings:any,credential:any,identity:any,message:any,request:typeof fetch=fetch,evidence:WireEvidence={}):Promise<WaDeliveryOutcome>{
  if(!aiTemplateSendingAllowed(settings,message))return {state:'cancelled',reason:'ai_template_sending_disabled'};
  // Meta's test-recipient list is registered by phone. Prefer an observed,
  // explicitly allowlisted phone only in test mode; preserve BSUID elsewhere.
  const allowedTestPhone=settings.mode==='test'&&/^\d{6,20}$/.test(identity.waId??'')&&
    Array.isArray(settings.testRecipients)&&settings.testRecipients.includes(identity.waId);
  const recipient=allowedTestPhone?{to:identity.waId}:waRecipient(identity),template=message.data?.template;
  let interactive;try{interactive=whatsAppNativeContent(settings,message);}catch(error){reportFailure('whatsapp.payload_invalid',error);return {state:'failed',reason:'interactive_payload_invalid'};}
  const enrollment=message.data?.enrollmentNotice?enrollmentNoticeTransport(settings.enrollmentOrigin,message):undefined;
  if(message.data?.enrollmentNotice&&!enrollment)return {state:'failed',reason:'enrollment_notice_payload_invalid'};
  const payload={messaging_product:'whatsapp',recipient_type:'individual',...recipient,
    biz_opaque_callback_data:message.id,...(enrollment??(template?{type:'template',template:{name:template.name,language:{code:template.language},
      ...(message.data?.templateComponents?.length?{components:message.data.templateComponents}:template.parameters.length?{components:[{type:'body',parameters:template.parameters.map((text:string)=>({type:'text',text}))}]}:{})}}:
    interactive?{type:'interactive',interactive}:{type:'text',text:{body:message.body,preview_url:false}}))};
  evidence.startedAt=new Date().toISOString();
  const start=performance.now();
  try{
  let response:Response;
  try{response=await request('https://graph.facebook.com/'+settings.apiVersion+'/'+settings.phoneNumberId+'/messages',{
    method:'POST',headers:{Authorization:'Bearer '+credential.accessToken,'Content-Type':'application/json'},
    body:JSON.stringify(payload),signal:AbortSignal.timeout(15000),
  });}catch(error){reportFailure('whatsapp.transport_unknown',error);return {state:'unknown',reason:'transport_result_unknown'};}
  evidence.httpStatus=response.status;
  let data:any;try{data=await response.json();}catch(error){reportFailure('whatsapp.response_unreadable',error);return {state:'unknown',reason:'response_unreadable'};}
  const error=data?.error;
  if(Number.isSafeInteger(error?.code))evidence.providerCode=error.code;
  if(Number.isSafeInteger(error?.error_subcode))evidence.subcode=error.error_subcode;
  if(typeof error?.fbtrace_id==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(error.fbtrace_id))evidence.trace=error.fbtrace_id;
  if(response.ok&&typeof data?.messages?.[0]?.id==='string'&&data.messages[0].id.trim())return {state:'accepted',providerId:data.messages[0].id};
  reportFailure('whatsapp.provider_failed',new Error(),'error',{status:response.status,providerCode:Number.isSafeInteger(data?.error?.code)?data.error.code:undefined});
  if(response.status>=400&&response.status<500&&data?.error)return {state:'failed',reason:'provider_'+String(data.error.code??response.status),retryable:response.status===429};
  return {state:'unknown',reason:'provider_result_unknown'};
  }finally{evidence.requestMs=Math.round(performance.now()-start)}
}
/** Conversation lock serializes final dispatch with human takeover. Never hold it during AI generation. */
export async function dispatchWhatsApp({transaction,request=fetch,clock=new Date(),conversationId}:{transaction:Transaction;request?:typeof fetch;clock?:Date;conversationId?:string}){
  const env=waEnvironment();
  const claim=await transaction(async db=>{
    const stale=(await db.query("SELECT id,conversation_id,actor,data FROM whatsapp_messages WHERE environment=:p1 AND state='sending' AND claimed_at<:p2",[env,new Date(clock.getTime()-60000)])).rows;
    for(const item of stale){
      await db.query('SELECT id FROM whatsapp_conversations WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,item.conversation_id]);
      const changed=await db.query("UPDATE whatsapp_messages SET state='unknown',data=JSON_SET(data,'$.reason','interrupted_delivery') WHERE environment=:p1 AND id=:p2 AND state='sending' AND claimed_at<:p3",[env,item.id,new Date(clock.getTime()-60000)]);
      // Another worker or a late receipt may already have resolved this attempt.
      if(changed.rowCount!==1)continue;
      if(item.actor==='ai'){
        await markReceptionMessageCoverage(db,item.conversation_id,item.id,item.data?.receptionReplyTo??[],'unknown');
        await raiseReceptionHelp(db,'whatsapp',item.conversation_id,'Delivery interrupted; acceptance is unknown',item.id,undefined,clock,{category:'delivery_failure',pause:'delivery_unknown',code:'interrupted_delivery',recoverOnInbound:false});
        await db.query("UPDATE whatsapp_conversations SET control='waiting',revision=revision+1 WHERE environment=:p1 AND id=:p2 AND control='ai'",[env,item.conversation_id]);
      }else await markReceptionDelivery(db,'whatsapp',item.conversation_id,item.id,item.actor,'unknown',clock);
    }
    const candidate=(await db.query("SELECT id,conversation_id FROM whatsapp_messages WHERE environment=:p1 AND direction='out' AND state='pending' AND (data->>'$.retryAt' IS NULL OR data->>'$.retryAt'<=:p2) AND (:p3 IS NULL OR conversation_id=:p3) AND NOT EXISTS (SELECT 1 FROM whatsapp_messages incoming JOIN whatsapp_conversations sibling ON sibling.environment=incoming.environment AND sibling.id=incoming.conversation_id JOIN portal_leads linked ON linked.id=sibling.lead_id JOIN whatsapp_conversations current ON current.environment=incoming.environment AND current.id=whatsapp_messages.conversation_id JOIN portal_leads customer ON customer.id=current.lead_id WHERE incoming.environment=whatsapp_messages.environment AND incoming.direction='in' AND incoming.data->>'$.contactReview.state' IN ('pending','needs_review') AND (sibling.id=current.id OR COALESCE(linked.profile->>'$.identityMergedInto',linked.id)=COALESCE(customer.profile->>'$.identityMergedInto',customer.id))) ORDER BY created_at,id LIMIT 1",[env,clock.toISOString(),conversationId??null])).rows[0];
    if(!candidate)return;
    await db.query('SELECT id FROM whatsapp_conversations WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,candidate.conversation_id]);
    if(await contactReviewPending(db,candidate.conversation_id))return;
    const current=(await db.query('SELECT state FROM whatsapp_messages WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,candidate.id])).rows[0];
    if(current?.state!=='pending')return;
    await db.query("UPDATE whatsapp_messages SET state='sending',claimed_at=:p3,data=JSON_SET(data,'$.attempts',COALESCE(data->'$.attempts',0)+1) WHERE environment=:p1 AND id=:p2",[env,candidate.id,clock]);
    return candidate;
  });
  if(!claim)return;
  const outcome=await transaction(async db=>{
    // Same order as settings changes and signed webhook processing: configuration before conversation.
    const settings=await readWhatsAppSettings(db,true);
    const conversation=(await db.query('SELECT * FROM whatsapp_conversations WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,claim.conversation_id])).rows[0];
    const message=(await db.query('SELECT * FROM whatsapp_messages WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,claim.id])).rows[0];
    if(message?.state!=='sending'||!conversation)return;
    const identity=(await db.query('SELECT data FROM whatsapp_identities WHERE environment=:p1 AND id=:p2',[env,conversation.identity_id])).rows[0]?.data;
    const contact=await currentContact(db,conversation.lead_id);
    const contactThread=await receptionThread(db,'whatsapp',conversation.id,false,!!message.data?.template);
    const pendingContact=await contactReviewPending(db,conversation.id);
    const template=message.data?.template?(await db.query("SELECT name,language,status,data,category FROM whatsapp_templates WHERE environment=:p1 AND name=:p2 AND language=:p3 AND status='APPROVED' AND category IN ('UTILITY','MARKETING')",[env,message.data.template.name,message.data.template.language])).rows[0]:null;
    const rendered=template&&renderWhatsAppTemplate(template.data,message.data.template);
    const windowReply=message.data?.template?.basisId==='current-service-window';
    const profile=withThreadContactStops(contact?.profile??{},contactThread?.data.contactPreferences);
    const basis=template?templateContactBasis(profile,template.category,message.data.template.purpose,message.id,
      windowReply&&!!contact&&!!message.data.contactReplyTo?.length&&customerWindow(conversation.last_inbound_at,clock.getTime()),
      !!contact&&message.data.template.basisId==='manual-marketing'&&!['ai','service'].includes(message.actor),conversation.id,withTemplateAdviceVersion(template)):undefined;
    if(rendered)message.data.templateComponents=rendered.components;
    let nativeValid=true;try{whatsAppNativeContent(settings,message);}catch(error){reportFailure('whatsapp.native_invalid',error);nativeValid=false;}
    let diagnostics:Record<string,unknown>={};
    let state:string='cancelled',reason:string|undefined,providerId:string|undefined,retryAt:string|null=null;
    if(pendingContact){state='pending';reason='contact_review_required';}
    else if(message.data?.freeEntryUntil&&!(Date.parse(message.data.freeEntryUntil)>clock.getTime()))reason='whatsapp_charge_confirmation_required';
    else if(!aiTemplateSendingAllowed(settings,message))reason='ai_template_sending_disabled';
    else if(message.data?.permissionPrompt&&contactStop(contact?.profile,'whatsapp',true))reason='contact_stopped';
    else if(!message.data?.template&&!contactServiceReplyAllowed(contact?.profile,message.data?.contactReplyTo??message.data?.receptionReplyTo??[],contactThread?.data.contactServiceReturn))reason='contact_stopped';
    else if(message.data?.settingsRevision!==settings.revision||message.data?.mode!==settings.mode)reason='settings_changed';
    else if(!nativeValid){state='failed';reason='interactive_payload_invalid';}
    else if(message.data?.template&&(!rendered||rendered.text.trim()!==message.body||!basis?.allowed||basis.basisId!==message.data.template.basisId))reason='template_or_contact_permission_changed';
    else if(message.actor==='ai'&&(conversation.control!=='ai'||conversation.revision!==message.data.revision))reason='control_changed';
    else if(message.actor==='service'&&(conversation.control!=='waiting'||conversation.revision!==message.data.revision))reason='control_changed';
    else if(!['ai','service'].includes(message.actor)&&(conversation.control!=='human'||conversation.owner_id!==message.actor))reason='control_changed';
    else if(!message.data?.template&&!customerWindow(conversation.last_inbound_at,clock.getTime())){state='failed';reason='customer_window_closed';}
    else if(settings.mode==='simulation')state='simulated';
    else if(settings.mode==='test'&&!settings.testRecipients.includes(identity?.bsuid)&&!settings.testRecipients.includes(identity?.waId)){state='failed';reason='test_recipient_not_allowed';}
    else if(env!=='prod'&&settings.mode==='live'){state='failed';reason='live_requires_production';}
    else{
      const credential=await whatsAppCredential(db,settings);
      if(!credential?.accessToken){state='failed';reason='credential_unavailable';}
      else{
        const wire:WireEvidence={};
        const outcome=await sendWhatsApp(settings,credential,identity,message,request,wire);
        const created=crmInstant(message.data?.replyTiming?.queuedAt??message.created_at)?.getTime();
        const queueMs=created===undefined?undefined:Math.max(0,clock.getTime()-created);
        const attempt={...wire,instance,number:Number(message.data?.attempts),claimedAt:clock.toISOString(),
          queueMs,finishedAt:new Date().toISOString(),result:outcome.state,reason:outcome.reason};
        const phone=whatsAppBusinessPhoneLast4(settings.displayNumber);
        log.info('whatsapp.attempt',{...attempt,messageId:message.id,phone,environment:env});
        diagnostics={dispatchHistory:[...(Array.isArray(message.data?.dispatchHistory)?message.data.dispatchHistory.slice(-2):[]),attempt],businessPhoneLast4:phone};
        ({state,reason,providerId}=outcome);
        if(outcome.retryable&&Number(message.data?.attempts)<3){state='pending';retryAt=new Date(clock.getTime()+60000*2**Number(message.data.attempts)).toISOString();}
      }
    }
    await recordBillingSend(db,settings,message,conversation,identity,state,providerId,clock,template?.category?.toLowerCase()??'service');
    // A changed topic or template may invalidate this send without replacing the request.
    // Release only our own claim so another allowed topic is not stranded.
    const queued=message.data?.template;
    if(contact&&queued&&['accepted','simulated','failed','cancelled'].includes(state)){
      const permission=contactRequest(contact.profile,queued.purpose);
      const stillClaimed=permission&&permission.id===queued.basisId&&permission.claimedBy===message.id&&!permission.fulfilledBy;
      if((basis?.allowed&&basis.basisId===queued.basisId)||(state==='cancelled'&&stillClaimed))
        await claimContactRequest(db,contact,queued.purpose,queued.basisId,message.id,['accepted','simulated'].includes(state)?'fulfilled':'released');
    }
    if(contact&&!message.data?.template&&['accepted','simulated'].includes(state)){
      const answer=(await import('../../src/utils/contactPreferences.ts')).contactPreferences(contact.profile).requests.answer;
      if(answer&&!answer.fulfilledBy&&(message.data?.contactReplyTo??message.data?.receptionReplyTo??[]).includes(answer.messageId))await claimContactRequest(db,contact,'answer',answer.id,message.id,'fulfilled');
    }
    await db.query('UPDATE whatsapp_messages SET state=:p3,provider_id=:p4,data=JSON_SET(JSON_MERGE_PATCH(data,CAST(:p7 AS JSON)),\'$.reason\',:p5,\'$.retryAt\',:p6) WHERE environment=:p1 AND id=:p2',[env,message.id,state,providerId??null,reason??null,retryAt,JSON.stringify(diagnostics)]);
    if(message.actor==='ai'&&reason!=='contact_stopped'){await markReceptionMessageCoverage(db,conversation.id,message.id,message.data?.receptionReplyTo??[],state);if(state==='cancelled'||state==='failed')await releaseReceptionReplyCoverage(db,conversation.id,message.id,message.data?.receptionReplyTo??[],state==='cancelled'&&reason==='control_changed'&&conversation.control==='ai');}
    if(['failed','unknown'].includes(state)&&['ai','service'].includes(message.actor))await db.query("UPDATE whatsapp_conversations SET control='waiting',revision=revision+1 WHERE environment=:p1 AND id=:p2 AND control='ai'",[env,conversation.id]);
    await markReceptionDelivery(db,'whatsapp',conversation.id,message.id,message.actor,state,clock);
    if(['failed','unknown'].includes(state))await raiseReceptionHelp(db,'whatsapp',conversation.id,'Message delivery needs verification',message.id,conversation.lead_id,clock,{category:'delivery_failure',...(message.actor==='ai'?{pause:state==='unknown'?'delivery_unknown' as const:'delivery_failure' as const,code:reason??'delivery_failed',recoverOnInbound:state!=='unknown'}:{})});
    return {messageId:message.id,state,reason};
  });
  publishReceptionChange('whatsapp',claim.conversation_id);return outcome;
}

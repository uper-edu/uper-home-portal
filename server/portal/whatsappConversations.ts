import {selectedInquiry} from '../../src/utils/contactInquiry.ts';
import {withTemplateAdviceVersion} from './whatsappTemplateAdvice.ts';
import {withThreadContactStops,contactStop,contactServiceReplyAllowed,templateContactBasis,contactPurposes} from '../../src/utils/contactPreferences.ts';
import {billingQuota} from './whatsappBilling.ts';
import {billingPreview,sendCharge} from '../../src/utils/whatsappBilling.ts';
import {learnerButton,prepareLearnerLinks} from './learnerActions.ts';
import {renderWhatsAppTemplate} from '../../src/utils/whatsappTemplate.ts';
import {assertContactReply,currentContact,claimContactRequest,applyContactDecision,contactReviewPending} from './contactPreferences.ts';
import {receptionServicePolicy} from '../../src/utils/receptionService.ts';
import {releaseReceptionReplyCoverage} from './receptionPending.ts';
import {randomUUID} from 'node:crypto';
import {allowed,salesInboxReader,type Employee} from './identity.ts';
import {canClaimRecord,permittedRecord} from '../../src/utils/accessControl.ts';
import {invalid,operation,fact} from './trustWorkflow.ts';
import {customerWindow,whatsAppTemplateText} from '../../src/utils/whatsapp.ts';
import {waEnvironment,readWhatsAppSettings} from './whatsappSettings.ts';
import {canonicalIdentity} from './identityConsolidation.ts';
export async function waConversationAccess(db:any,employee:Employee,id:string,lock=false,inboxRead=false){
  const row=(await db.query('SELECT c.*,l.profile FROM whatsapp_conversations c JOIN portal_leads l ON l.id=c.lead_id WHERE c.environment=:p1 AND c.id=:p2'+(lock?' FOR UPDATE':''),[waEnvironment(),id])).rows[0];
  if(row?.profile.identityMergedInto){
    const root=await canonicalIdentity(db,row.lead_id);
    if(!root)invalid('whatsapp_conversation_unavailable',404);
    row.profile=root.profile;
  }
  if(!row||!(allowed(employee,row.profile)||inboxRead&&salesInboxReader(employee)))invalid('whatsapp_conversation_unavailable',404);
  return row;
}
export function canWhatsAppReply(employee:Employee,profile:any){
  return employee.active!==false&&(permittedRecord(employee,profile,'crm.followup')||!employee.grants&&allowed(employee,profile,'write'));
}
export async function whatsappAction(db:any,employee:Employee,id:string,body:any){
  const row=await waConversationAccess(db,employee,id,true);
  return operation(db,employee.id,body,{leadId:row.lead_id,kind:'whatsapp.action:'+id,authorize:async()=>{await waConversationAccess(db,employee,id);}},async()=>{
    if(body.revision!==row.revision)invalid('whatsapp_revision_conflict',409);
    const manager=permittedRecord(employee,row.profile,'crm.assign');
    if(!manager&&!canWhatsAppReply(employee,row.profile)&&!canClaimRecord(employee,row.profile))invalid('whatsapp_control_forbidden',403);
    if(body.action==='followup_permission'){
      if(!canWhatsAppReply(employee,row.profile)||row.owner_id!==employee.id&&!manager)invalid('whatsapp_control_forbidden',403);
      if(typeof body.allowed!=='boolean'||typeof body.evidenceId!=='string')invalid('whatsapp_permission_evidence_required');
      const evidence=(await db.query("SELECT id FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND id=:p3 AND direction='in'",[waEnvironment(),id,body.evidenceId])).rows[0];
      if(!evidence)invalid('whatsapp_permission_evidence_required');
      const lead=await canonicalIdentity(db,row.lead_id);
      if(!lead)invalid('whatsapp_conversation_unavailable',404);
      if(body.allowed===false){
        const quote=(await db.query("SELECT body FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND id=:p3",[waEnvironment(),id,body.evidenceId])).rows[0]?.body??'';
        await applyContactDecision(db,{channel:'whatsapp',id,leadId:lead.id,actor:employee.id,at:new Date(),decision:{stop:'whatsapp',service:false,followup:'none',evidence:[{messageId:body.evidenceId,quote}]}});
      }else if((await import('../../src/utils/contactPreferences.ts')).contactStop(lead.profile))invalid('reception_contact_stopped',409);
      await db.query("UPDATE portal_leads SET profile=JSON_SET(profile,'$.whatsappFollowupAllowed',CAST(:p2 AS JSON)) WHERE id=:p1",[lead.id,JSON.stringify(body.allowed)]);
      await db.query('UPDATE whatsapp_conversations SET revision=revision+1 WHERE environment=:p1 AND id=:p2',[waEnvironment(),id]);
      await fact(db,lead.id,'whatsapp.followup_permission',employee.id,{conversationId:id,allowed:body.allowed,evidenceMessageId:body.evidenceId});
      return {conversationId:id,revision:row.revision+1};
    }
    const {receptionThread,saveReception}=await import('./reception.ts');
    const reception=await receptionThread(db,'whatsapp',id,false,true);
    if(reception?.data.help&&reception.data.help.state!=='resolved'&&['resume_ai','close'].includes(body.action))invalid('reception_resolve_first',409);
    if(body.action==='claim'){
      if(row.owner_id&&row.owner_id!==employee.id)invalid('whatsapp_owned_by_another',409);
      if(!canWhatsAppReply(employee,row.profile)&&!canClaimRecord(employee,row.profile))invalid('whatsapp_reply_forbidden',403);
      row.control='human';row.owner_id=employee.id;
    }else{
      if(row.owner_id!==employee.id&&!manager)invalid('whatsapp_control_forbidden',403);
      if(body.action==='resume_ai'){if(reception?.data.automation?.paused?.kind==='contact_stopped'||!contactServiceReplyAllowed(row.profile,reception?.data.contactServiceReturn?.messageIds??[],reception?.data.contactServiceReturn))invalid('reception_contact_stopped',409);row.control='ai';row.owner_id=null;if(reception)reception.data.automation={version:receptionServicePolicy,resumedAt:new Date().toISOString(),resumedBy:employee.id};}
      else if(body.action==='close')row.control='closed';
      else if(body.action==='assign'){
        if(!manager||typeof body.ownerId!=='string')invalid('whatsapp_assignment_forbidden',403);
        const {assignmentDirectory}=await import('./autoAssignment.ts');
        const target=(await assignmentDirectory(db)).find((e:any)=>e.id===body.ownerId);
        if(!target||!allowed(target,row.profile)||!canWhatsAppReply(target,row.profile)&&!canClaimRecord(target,row.profile))invalid('whatsapp_assignment_forbidden',403);
        row.control='human';row.owner_id=target.id;
      }else invalid('whatsapp_action_invalid');
    }
    await db.query('UPDATE whatsapp_conversations SET control=:p3,owner_id=:p4,revision=revision+1,updated_at=UTC_TIMESTAMP(6) WHERE environment=:p1 AND id=:p2',[waEnvironment(),id,row.control,row.owner_id]);
    const cancelling=(await db.query("SELECT id,data FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='out' AND actor='ai' AND state='pending' FOR UPDATE",[waEnvironment(),id])).rows;
    await db.query("UPDATE whatsapp_messages SET state='cancelled' WHERE environment=:p1 AND conversation_id=:p2 AND direction='out' AND actor='ai' AND state='pending'",[waEnvironment(),id]);
    for(const m of cancelling)await releaseReceptionReplyCoverage(db,id,m.id,m.data?.receptionReplyTo??[],row.control==='ai');
    if(reception){reception.owner_id=row.owner_id;reception.mode=row.control==='human'?'manual':'auto';if(reception.data.help&&reception.data.help.state!=='resolved'){reception.data.help.owner=row.owner_id;reception.data.help.state='claimed';reception.data.help.claimedAt??=new Date().toISOString();}await saveReception(db,reception);}
    await fact(db,row.lead_id,'whatsapp.control',employee.id,{conversationId:id,action:body.action,ownerId:row.owner_id});
    return {conversationId:id,revision:row.revision+1,control:row.control,ownerId:row.owner_id};
  });
}
export async function whatsappReply(db:any,employee:Employee,id:string,body:any,now=new Date(),reception?:Awaited<ReturnType<typeof import('./reception.ts').receptionAccess>>){
  const shiftReply=!!reception?.shiftReply&&reception.row?.conversation_id===id&&reception.row.owner_id===employee.id&&body.kind==='text'&&!body.template&&body.learnerPath===undefined;
  const row=await waConversationAccess(db,employee,id,true,shiftReply);
  return operation(db,employee.id,body,{leadId:row.lead_id,kind:'whatsapp.reply:'+id,authorize:async()=>{await waConversationAccess(db,employee,id,false,shiftReply);}},async()=>{
    if(!shiftReply&&!canWhatsAppReply(employee,row.profile)&&!canClaimRecord(employee,row.profile))invalid('whatsapp_reply_forbidden',403);
    if(body.revision!==row.revision)invalid('whatsapp_revision_conflict',409);
    if(body.kind!=='note'&&(row.control!=='human'||row.owner_id!==employee.id))invalid('whatsapp_claim_required',409);
    if(typeof body.text!=='string'||!body.text.trim()||body.text.length>4000)invalid('whatsapp_message_invalid');
    const template=body.kind==='note'?undefined:body.template;
    const mid=randomUUID();
    const incoming=body.kind==='note'?[]:(await db.query("SELECT id FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND kind<>'reaction' ORDER BY created_at DESC,id DESC LIMIT 1",[waEnvironment(),id])).rows;
    const replyIds=incoming.map((m:any)=>m.id);
    const contact=body.kind==='note'?undefined:(template?{customer:await currentContact(db,row.lead_id)}:await assertContactReply(db,id,row.lead_id,replyIds));
    if(body.kind!=='note'&&!template&&!customerWindow(row.last_inbound_at,now.getTime()))invalid('whatsapp_template_required',409);
    const permissionPrompt=!template&&body.kind==='text'?selectedInquiry(body.permissionPrompt,body.text):undefined;
    if(permissionPrompt&&contactStop(contact?.customer?.profile,'whatsapp',true))invalid('reception_contact_stopped',409);
    let approved;
    if(template){
      approved=(await db.query("SELECT * FROM whatsapp_templates WHERE environment=:p1 AND name=:p2 AND language=:p3 AND status='APPROVED'",[waEnvironment(),template.name,template.language])).rows[0];
      if(!approved||template.name==='hello_world'||!['UTILITY','MARKETING'].includes(approved.category)||!contactPurposes.includes(template.purpose)||!Array.isArray(template.parameters)||template.parameters.some((p:any)=>typeof p!=='string'||!p.trim()||p.length>500))invalid('whatsapp_template_unavailable');
      const rendered=renderWhatsAppTemplate(approved.data,template);
      if(rendered===null)invalid('whatsapp_template_parameters_invalid');
      if(approved.category==='MARKETING'&&await contactReviewPending(db,id))invalid('contact_review_required',409);
      const {receptionThread}=await import('./reception.ts');
      const thread=await receptionThread(db,'whatsapp',id,false,true);
      const profile=withThreadContactStops(contact?.customer?.profile??{},thread?.data.contactPreferences);
      const basis=templateContactBasis(profile,approved.category,template.purpose,undefined,
        !!contact?.customer&&replyIds.length>0&&customerWindow(row.last_inbound_at,now.getTime()),
        !!reception&&!!contact?.customer&&body.manualMarketing===true,id,withTemplateAdviceVersion(approved));
      if(basis.basisId==='current-service-window')await assertContactReply(db,id,row.lead_id,replyIds);
      if(!basis.allowed)invalid(basis.reason??'customer_request_required',409);
      template.basisId=basis.basisId;
      // An operator acknowledgement is audit metadata, never customer consent.
      const acknowledged=approved.category==='MARKETING'&&template.adviceAcknowledged===true;
      delete template.adviceAcknowledged;
      if(acknowledged)template.adviceAcknowledged={by:employee.id,at:now.toISOString()};
      await claimContactRequest(db,contact!.customer,template.purpose,basis.basisId!,mid);
      if(body.text!==rendered.text)invalid('whatsapp_template_changed',409);
      if(rendered.text.length>4000)invalid('whatsapp_message_invalid');
    }
    const settings=await readWhatsAppSettings(db);
    if(reception&&body.kind!=='note'&&settings.mode!=='simulation'&&body.chargeConfirmed!==true&&!(Date.parse(body.freeEntryUntil)>now.getTime())){
      const category=approved?approved.category.toLowerCase():'service';
      const quota=category==='service'?await billingQuota(db,settings,now):{};
      const preview=billingPreview({...quota,category,mode:settings.mode,lastInboundAt:row.last_inbound_at,now:now.getTime()});
      if(sendCharge({previews:[{category,...preview}]},category,now.getTime()))invalid('whatsapp_charge_confirmation_required',409);
    }
    let button;
    if(body.learnerPath!==undefined){
      if(!reception||reception.transcriptOnly||(!salesInboxReader(employee)&&!employee.permissions.includes('crm.assign')))invalid('reception_forbidden',403);
      if(body.kind!=='interactive'||template)invalid('whatsapp_message_invalid');
      const links=await prepareLearnerLinks(db,'whatsapp',reception,employee);
      button=learnerButton(links,body.learnerPath,body.text,row,mid,settings.enrollmentOrigin,now);
    }else if(body.kind==='interactive')invalid('whatsapp_message_invalid');
    await db.query("INSERT INTO whatsapp_messages(environment,id,conversation_id,provider_id,request_id,direction,actor,kind,body,state,data,created_at) VALUES(:p1,:p2,:p3,NULL,:p4,:p5,:p6,:p7,:p8,:p9,:p10,:p11)",
      [waEnvironment(),mid,id,body.requestId,body.kind==='note'?'note':'out',employee.id,button?'interactive':template?'template':'text',body.text.trim(),body.kind==='note'?'received':'pending',{...button,revision:row.revision,mode:settings.mode,settingsRevision:settings.revision,...(permissionPrompt?{permissionPrompt}:{}),...(template?{template}:{}),...(reception&&body.kind!=='note'?{chargeConfirmed:body.chargeConfirmed===true,freeEntryUntil:body.chargeConfirmed===true||settings.mode==='simulation'?null:body.freeEntryUntil}:{}),contactReplyTo:replyIds,employeeName:employee.displayName??employee.id},now]);
    await db.query('UPDATE whatsapp_conversations SET updated_at=:p3 WHERE environment=:p1 AND id=:p2',[waEnvironment(),id,now]);
    await fact(db,row.lead_id,body.kind==='note'?'whatsapp.note':'whatsapp.reply.queued',employee.id,{messageId:mid,conversationId:id});
    return {messageId:mid,conversationId:id};
  });
}

import {createHash,randomUUID} from 'node:crypto';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {consultationOfferKinds,emptyConsultationFacts,mergeConsultationFacts,readConsultationDecision,type ConsultationDecision,type ConsultationFacts,type ConsultationOfferKind} from '../../src/utils/consultationRecord.ts';
import {consultationEntryCue} from '../../src/utils/consultationEntry.ts';
import {waEnvironment} from './whatsappSettings.ts';
import {publishReceptionChange} from './receptionEvents.ts';
import {isDeepStrictEqual} from 'node:util';
export type ConsultationDb={query:(sql:string,args?:any[])=>Promise<{rows:any[]}>};
export type ConsultationChannel='web'|'whatsapp';
export type ConsultationSource={id:string;lead_id:string|null;visitor_id?:string;identity_id?:string;source?:unknown;attribution?:unknown};
export type ConsultationRecord={environment:string;id:string;channel:ConsultationChannel;conversation_id:string;visitor_scope:string|null;lead_id:string|null;qualification:string;first_qualified_at:unknown;latest_message_id:string|null;revision:number;data:Record<string,any>;created_at:unknown;updated_at:unknown};
export const consultationHash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const invalid=(code:string,status=400):never=>{throw Object.assign(Error(code),{status});};
export type ConsultationSettings={deliveryMode:'simulation'|'configured';services:ConsultationOfferKind[]};
export const isConsultationPreferenceOffer=(kind:unknown)=>kind==='summary'||kind==='comparison'||kind==='class_watch';
export async function readConsultationSettings(db:ConsultationDb):Promise<ConsultationSettings>{
 const value=(await db.query('SELECT value FROM portal_settings WHERE id=:p1',['consultation_v3:'+waEnvironment()])).rows[0]?.value;
 return {deliveryMode:value?.deliveryMode==='configured'?'configured':'simulation',services:consultationOfferKinds.filter(kind=>value?.services?.[kind]!==false)};
}
/** The caller supplies a conversation already authorized by its normal channel route. */
export async function consultationSource(db:ConsultationDb,channel:ConsultationChannel,id:string):Promise<ConsultationSource>{
 if(!['web','whatsapp'].includes(channel)||!id||id.length>191)invalid('consultation_unavailable',404);
 const row=channel==='web'?(await db.query('SELECT id,visitor_id,lead_id,source,attribution FROM conversations WHERE id=:p1',[id])).rows[0]:
  (await db.query('SELECT id,identity_id,lead_id,source FROM whatsapp_conversations WHERE environment=:p1 AND id=:p2',[waEnvironment(),id])).rows[0];
 if(!row)invalid('consultation_unavailable',404);return row;
}
export async function readConsultationRecord(db:ConsultationDb,channel:ConsultationChannel,id:string,lock=false):Promise<ConsultationRecord|undefined>{
 return (await db.query('SELECT * FROM consultation_records WHERE environment=:p1 AND channel=:p2 AND conversation_id=:p3'+(lock?' FOR UPDATE':''),[waEnvironment(),channel,id])).rows[0];
}
/** Unique upsert before locking avoids an absent-key gap-lock deadlock between tabs. */
export async function ensureConsultationRecord(db:ConsultationDb,channel:ConsultationChannel,source:ConsultationSource,clock=new Date()):Promise<ConsultationRecord>{
 const env=waEnvironment(),id=randomUUID(),scope=source.visitor_id?consultationHash(['consultation-visitor-v3',env,source.visitor_id]):null;
 await db.query(`INSERT INTO consultation_records(environment,id,channel,conversation_id,visitor_scope,lead_id,qualification,first_qualified_at,latest_message_id,revision,data,created_at,updated_at)
  VALUES(:p1,:p2,:p3,:p4,:p5,:p6,'uncertain',NULL,NULL,0,:p7,:p8,:p8) ON DUPLICATE KEY UPDATE id=id`,
  [env,id,channel,source.id,scope,source.lead_id??null,{version:'consultation-v3',facts:emptyConsultationFacts(),invitation:{state:'none'},subjectRevision:0},clock]);
 const record=await readConsultationRecord(db,channel,source.id,true);if(!record)invalid('consultation_unavailable',404);return record;
}
export async function consultationModelContext(db:ConsultationDb,channel:ConsultationChannel,id:string){
 const record=await readConsultationRecord(db,channel,id),settings=await readConsultationSettings(db);
 const offers=record?(await db.query("SELECT id,kind,state,data FROM consultation_service_requests WHERE environment=:p1 AND record_id=:p2 ORDER BY created_at DESC,id LIMIT 12",[waEnvironment(),record.id])).rows:[];
 const source=await consultationSource(db,channel,id);
 const invitation=await scopedConsultationInvitation(db,record??{id:'',channel,lead_id:source?.lead_id??null,visitor_scope:source?.visitor_id?consultationHash(['consultation-visitor-v3',waEnvironment(),source.visitor_id]):null} as ConsultationRecord);
 return {availableServices:settings.services,channel,knownChannelRoute:channel==='whatsapp',
  entryCue:consultationEntryCue(channel,source.source,source.attribution),
  currentFacts:record?.data?.facts?.current??{},recommendations:record?.data?.facts?.recommendations??{},
  contactInvitation:invitation,
  existingOffers:offers.map(o=>({id:o.id,kind:o.kind,state:o.state,subjectRevision:o.data?.subjectRevision??0})),
  deliveryClaimsAllowed:false};
}
/** Invitation preferences cross this browser's tabs only within the same channel.
 * Global contact stops are checked separately, never inferred from an invitation.
 */
export async function scopedConsultationInvitation(db:ConsultationDb,record:Pick<ConsultationRecord,'id'|'lead_id'|'visitor_scope'|'channel'>){
 const row=(await db.query(`SELECT data->'$.invitation' AS invitation FROM consultation_records WHERE environment=:p1 AND channel=:p5
  AND (id=:p2 OR (:p3 IS NOT NULL AND visitor_scope=:p3) OR (:p4 IS NOT NULL AND lead_id=:p4))
  AND data->>'$.invitation.state' IN ('declined','stopped','requested') ORDER BY data->>'$.invitation.at' DESC,id LIMIT 1`,[waEnvironment(),record.id,record.visitor_scope,record.lead_id,record.channel])).rows[0];
 return row?.invitation??{state:'none'};
}
async function currentMessages(db:ConsultationDb,channel:ConsultationChannel,id:string,ids:string[]){
 if(!ids.length||ids.length>32||ids.some(v=>typeof v!=='string'||!v||v.length>191))invalid('consultation_evidence_invalid');
 const unique=[...new Set(ids)],selected=JSON.stringify(unique);
 const rows=channel==='web'?(await db.query(`SELECT id,content AS text,created_at FROM messages WHERE conversation_id=:p1 AND role='user'
  AND id IN (SELECT id FROM JSON_TABLE(:p2,'$[*]' COLUMNS(id VARCHAR(191) PATH '$')) evidence) ORDER BY sequence`,[id,selected])).rows:
  (await db.query(`SELECT id,body AS text,created_at FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND kind<>'reaction'
  AND id IN (SELECT id FROM JSON_TABLE(:p3,'$[*]' COLUMNS(id VARCHAR(191) PATH '$')) evidence) ORDER BY created_at,id`,[waEnvironment(),id,selected])).rows;
 if(rows.length!==unique.length)invalid('consultation_evidence_unavailable',404);return rows;
}
async function prepareOffer(db:ConsultationDb,record:ConsultationRecord,decision:ConsultationDecision,settings:ConsultationSettings,clock:Date){
 const proposal=decision.offer;if(!proposal||!settings.services.includes(proposal.kind))return;
 const invitation=(await scopedConsultationInvitation(db,record)).state;
 if(['declined','stopped'].includes(invitation)&&!proposal.requested)return;
 if(decision.contactInvitation==='declined'||decision.contactInvitation==='stopped')return;
 if(proposal.kind==='comparison'){
  if(!proposal.classIds.length)return;
  const {readPublicEnrollmentClasses}=await import('./enrollmentCatalog.ts');
  const visible=await readPublicEnrollmentClasses(db,{classIds:proposal.classIds,summaryOnly:true});
  if(proposal.classIds.some(id=>!visible.some(c=>c.id===id)))return;
 }
 const env=waEnvironment(),revision=record.data.subjectRevision??0;
 const watchRevision=record.channel==='web'&&isConsultationPreferenceOffer(proposal.kind)?record.data.watchRevision??0:0;
 if(proposal.existingOfferId){
  const prior=(await db.query('SELECT * FROM consultation_service_requests WHERE environment=:p1 AND id=:p2 AND record_id=:p3 FOR UPDATE',[env,proposal.existingOfferId,record.id])).rows[0];
  if(prior&&prior.kind===proposal.kind&&prior.data?.subjectRevision===revision&&(prior.data?.watchRevision??0)===watchRevision&&prior.state!=='superseded')return prior;
  // An explicit new purpose may refer to this learner's earlier, different
  // service. Create its own opportunity below; never act on that earlier ID.
  // A foreign/missing reference or a different learner remains rejected.
  if(!prior||prior.data?.subjectRevision!==revision||!proposal.requested)return;
 }
 const key=consultationHash(['consultation-offer-v3',env,record.id,revision,proposal.kind,...(watchRevision?[watchRevision]:[])]);
 const data={version:'consultation-v3',subjectRevision:revision,proposal,deliveryMode:settings.deliveryMode,...(watchRevision?{watchRevision}:{})};
 await db.query(`INSERT INTO consultation_service_requests(environment,id,record_id,opportunity_key,kind,state,data,created_at,updated_at)
  VALUES(:p1,:p2,:p3,:p4,:p5,'offered',:p6,:p7,:p7) ON DUPLICATE KEY UPDATE id=id`,[env,randomUUID(),record.id,key,proposal.kind,data,clock]);
 return (await db.query('SELECT * FROM consultation_service_requests WHERE environment=:p1 AND opportunity_key=:p2 FOR UPDATE',[env,key])).rows[0];
}
/** Must run in the caller's transaction. This does not create customers or send anything. */
export async function recordConsultationDecision(db:ConsultationDb,input:{channel:ConsultationChannel;conversationId:string;currentMessageIds:string[];value:unknown;model?:string},clock=new Date()){
 const source=await consultationSource(db,input.channel,input.conversationId),messages=await currentMessages(db,input.channel,input.conversationId,input.currentMessageIds);
 const record=await ensureConsultationRecord(db,input.channel,source,clock),env=waEnvironment();
 // A batched WhatsApp turn covers every source message, not only the last item.
 const already=(await db.query("SELECT source_message_id FROM consultation_decisions WHERE environment=:p1 AND record_id=:p2 AND source_message_id IN (SELECT id FROM JSON_TABLE(:p3,'$[*]' COLUMNS(id VARCHAR(191) PATH '$')) evidence) FOR UPDATE",[env,record.id,JSON.stringify(input.currentMessageIds)])).rows;
 if(already.length){if(already.length===messages.length)return {record,duplicate:true,issues:[] as string[]};invalid('consultation_turn_changed',409);}
 const parsed=readConsultationDecision(input.value,messages,input.currentMessageIds),at=crmInstant(messages.at(-1)?.created_at)??clock;
 const decision=parsed.decision;
 if(input.channel==='web'&&decision?.contactControl)await (await import('./contactPreferences.ts')).applyContactDecision(db,{channel:'web',id:input.conversationId,leadId:source.lead_id,decision:decision.contactControl,actor:'ai',at:clock});
 for(const message of messages)await db.query(`INSERT INTO consultation_decisions(environment,id,record_id,source_message_id,state,data,created_at)
  VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7)`,[env,consultationHash(['consultation-decision-v3',env,record.id,message.id]),record.id,message.id,decision?'applied':'invalid',
    {version:'consultation-v3',...(decision?{decision}:{issues:parsed.issues}),...(input.model?{model:input.model}:{})},clock]);
 if(decision){
  const latestAt=crmInstant(record.data.lastDecisionAt)?.getTime()??0;
  if(at.getTime()>=latestAt){
   const data=structuredClone(record.data);
   data.facts=mergeConsultationFacts(data.facts as ConsultationFacts|undefined,decision,at.toISOString());
   if(input.channel==='web'&&(decision.subjectChanged||decision.qualification==='withdrawn'||['level','format','schedule','budget','start'].some(field=>
    !isDeepStrictEqual(record.data.facts?.current?.[field]?.fact.value,data.facts.current[field]?.fact.value)))){
    data.watchRevision=(Number(data.watchRevision)||0)+1;
    await db.query("UPDATE consultation_service_requests SET state='superseded',updated_at=:p3 WHERE environment=:p1 AND record_id=:p2 AND kind IN ('summary','comparison','class_watch') AND state='offered'",[env,record.id,clock]);
    if(isConsultationPreferenceOffer(data.offer?.kind)&&data.offer?.state==='offered')delete data.offer;
   }
   if(decision.subjectChanged)data.subjectRevision=(Number(data.subjectRevision)||0)+1;
   Object.assign(data,{summary:decision.summary,subject:decision.subject,nextAction:decision.nextAction,lastDecisionAt:at.toISOString(),lastDecisionIssues:[],lastServiceIssues:[]});
   if(decision.contactInvitation!=='none')data.invitation={...data.invitation,state:decision.contactInvitation,at:clock.toISOString(),evidence:decision.evidence};
   if(decision.contact){
    data.contact={...(decision.contact.replace?{}:data.contact),...decision.contact,origin:'customer_statement',verified:false};
    const email=decision.contact.email?.trim().toLowerCase(),phone=decision.contact.whatsapp?(await import('../../src/utils/contactPhone.ts')).parseContactPhone(decision.contact.whatsapp)?.number:undefined;
    const matches=(await db.query("SELECT id FROM portal_leads WHERE id<>COALESCE(:p1,'') AND (:p1 IS NULL OR COALESCE(profile->>'$.identityMergedInto','')<>:p1) AND ((:p2 IS NOT NULL AND LOWER(profile->>'$.email')=:p2) OR (:p3 IS NOT NULL AND profile->>'$.whatsapp'=:p3)) LIMIT 1",[record.lead_id,email??null,phone??null])).rows;
    if(matches.length)data.identityReview={state:'pending',reason:'unverified_contact_matches_existing',at:clock.toISOString()};
   }
   if(decision.contact?.replace)delete data.communication;
   if(data.communication&&decision.contact&&Object.hasOwn(decision.contact,'email'))data.communication={...data.communication,ownerEmail:data.contact?.email??null};
   if(decision.communication&&(decision.communication.explicit||!data.communication?.explicit||data.communication?.language===null))data.communication={...decision.communication,at:at.toISOString(),ownerEmail:data.contact?.email??null};
   record.qualification=decision.qualification==='qualified'?'qualified':decision.qualification==='withdrawn'?'withdrawn':!record.first_qualified_at?decision.qualification:record.qualification;
   if(decision.qualification==='qualified'&&!record.first_qualified_at)record.first_qualified_at=at;
   record.data=data;record.latest_message_id=messages.at(-1).id;
   if(decision.offer)delete record.data.offer;
   const settings=await readConsultationSettings(db),offer=await prepareOffer(db,record,decision,settings,clock);
   if(offer)record.data.offer={id:offer.id,kind:offer.kind,state:offer.state};
   else if(decision.offer?.existingOfferId)record.data.lastServiceIssues=['consultation_offer_reference_changed'];
  }
 }else record.data={...record.data,lastDecisionIssues:parsed.issues,lastDecisionFailedAt:clock.toISOString()};
 record.revision=Number(record.revision)+1;
 await db.query('UPDATE consultation_records SET qualification=:p3,first_qualified_at=:p4,latest_message_id=:p5,revision=:p6,data=:p7,updated_at=:p8 WHERE environment=:p1 AND id=:p2',
  [env,record.id,record.qualification,record.first_qualified_at??null,record.latest_message_id,record.revision,record.data,clock]);
 return {record,decision,issues:parsed.issues,duplicate:false};
}
/** Links only this browser's consultation records after the normal registration/identity flow.
 * It grants no customer data access, never changes raw message ownership and emits no Lead.
 */
export async function linkConsultationCustomer(db:ConsultationDb,visitorId:string,leadId:string){
 const env=waEnvironment(),scope=consultationHash(['consultation-visitor-v3',env,visitorId]);
 const {canonicalIdentity}=await import('./identityConsolidation.ts');const customer=await canonicalIdentity(db,leadId);
 if(!customer||customer.profile.identityLifecycle==='pending')return;
 const aliases=(await db.query("SELECT profile FROM portal_leads WHERE id=:p1 OR profile->>'$.identityMergedInto'=:p1",[customer.id])).rows.map(r=>r.profile);
 const records=(await db.query('SELECT * FROM consultation_records WHERE environment=:p1 AND visitor_scope=:p2 FOR UPDATE',[env,scope])).rows;
 for(const record of records){
  if(record.lead_id){const prior=await canonicalIdentity(db,record.lead_id);if(!prior||prior.id!==customer.id)continue;}
  // A separately supplied different contact is evidence of ambiguity, not a merge invitation.
  const contact=record.data?.contact;
  if(contact?.email&&!aliases.some(p=>typeof p.email==='string'&&contact.email.toLowerCase()===p.email.trim().toLowerCase()))continue;
  if(contact?.whatsapp){const {parseContactPhone}=await import('../../src/utils/contactPhone.ts');const current=parseContactPhone(contact.whatsapp);if(!current||!aliases.some(p=>parseContactPhone(p.whatsapp)?.number===current.number))continue;}
  const data={...record.data};
  if(!record.lead_id)data.identityLinkedAt=new Date().toISOString();
  if(data.identityReview?.reason==='unverified_contact_matches_existing')data.identityReview={...data.identityReview,state:'resolved',resolvedBy:'normal_identity_flow'};
  await db.query('UPDATE consultation_records SET lead_id=:p3,data=:p4 WHERE environment=:p1 AND id=:p2',[env,record.id,customer.id,data]);
  await db.query('UPDATE consultation_acquisitions SET lead_id=:p3 WHERE environment=:p1 AND record_id=:p2 AND lead_id IS NULL',[env,record.id,customer.id]);
 }
}
/** Reconcile only explicit existing customer/session associations after the
 * normal identity decision. Matching an email never selects these sessions.
 */
export async function reconcileConsultationCustomer(db:ConsultationDb,leadId:string){
 const {canonicalIdentity}=await import('./identityConsolidation.ts'),customer=await canonicalIdentity(db,leadId);
 if(!customer||customer.profile.identityLifecycle==='pending')return;
 const sessions=(await db.query("SELECT DISTINCT v.id FROM visitor_sessions v JOIN portal_leads l ON l.id=v.lead_id WHERE l.id=:p1 OR l.profile->>'$.identityMergedInto'=:p1",[customer.id])).rows;
 for(const session of sessions)await linkConsultationCustomer(db,session.id,customer.id);
 await db.query("UPDATE consultation_acquisitions a JOIN portal_leads l ON l.id=a.lead_id SET a.lead_id=:p2 WHERE a.environment=:p1 AND l.profile->>'$.identityMergedInto'=:p2",[waEnvironment(),customer.id]);
 await db.query("UPDATE consultation_records r JOIN portal_leads l ON l.id=r.lead_id SET r.lead_id=:p2 WHERE r.environment=:p1 AND l.profile->>'$.identityMergedInto'=:p2",[waEnvironment(),customer.id]);
}
export function publishConsultationChange(channel:ConsultationChannel,id:string){publishReceptionChange(channel,id);}

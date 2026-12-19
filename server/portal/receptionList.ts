import {journeyText} from '../../src/utils/customerJourney.ts';
import {firstQualifiedByReview} from '../../src/utils/historicalConsultation.ts';
import {allowed,salesInboxReader,type Employee} from './identity.ts';
import {canonicalIdentity} from './identityConsolidation.ts';
import {waEnvironment} from './whatsappSettings.ts';
import {canWhatsAppReply} from './whatsappConversations.ts';
import {canClaimRecord} from '../../src/utils/accessControl.ts';
import {receptionServiceState} from '../../src/utils/receptionService.ts';
import {compareReceptionWork,receptionMatchesQueue,receptionWork} from '../../src/utils/receptionWork.ts';
import {receptionFollowTarget} from '../../src/utils/reception.ts';
import {projectReceptionHelp,receptionLegacyEvidence,receptionQueueFacts} from './receptionWork.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {consultationFilter} from './consultationRead.ts';
type Db={query:(sql:string,args?:any[])=>Promise<{rows:any[]}>};
/** Read a compact index in bounded DB batches; hydrate no transcripts or attribution payloads.
 * Exact permission and work projections stay shared with detail/mutation code. Full-cohort
 * counts and ranking must not be inferred from the current page. No process cache of ACLs.
 */
export async function* receptionIndex(db:Db,e:Employee,customerId?:string,search?:string,inboxRead=false){
 const env=waEnvironment();
 const shared=inboxRead&&salesInboxReader(e);
 for(const channel of ['web','whatsapp'] as const){
  let after='';
  for(;;){
   const wa=channel==='whatsapp',table=wa?'whatsapp_conversations':'conversations';
   const source=wa?'whatsapp_messages':'messages',scope=wa?'m.environment=c.environment AND ':'';
   const body=wa?'body':'content',incoming=wa?"direction='in'":"role='user'",auto=wa?"actor='ai' AND direction='out' AND state IN ('accepted','sent','delivered','read','simulated')":"role='assistant' AND model IS NOT NULL AND status='completed'";
   const searchable=wa?"m.direction IN ('in','out') AND m.kind<>'reaction'":"m.role IN ('user','assistant') AND (m.role='user' AND m.status='saved' OR m.role='assistant' AND m.status='completed')";
   const manual=wa?"m.direction='out' AND m.actor NOT IN ('service','ai','enrollment','system')":"m.role='assistant' AND m.metadata->>'$.humanService'='true'";
   const rows=(await db.query(`SELECT c.id,c.lead_id,c.updated_at,${wa?'c.control':'NULL AS control'},${wa?'NULL AS source':'c.source'},
    ${wa?`(SELECT IF(m.data->>'$.referral.source_type'='ad',LEFT(m.data->>'$.referral.headline',70),NULL) FROM whatsapp_messages m WHERE m.environment=c.environment
      AND m.conversation_id=c.id AND m.direction='in' AND m.kind<>'reaction' ORDER BY m.created_at DESC,m.id DESC LIMIT 1)`:'NULL'} AS entry_headline,
    EXISTS(SELECT 1 FROM ${source} m WHERE ${scope}m.conversation_id=c.id AND ${manual}) AS manual_contact,
    JSON_OBJECT('owner',l.profile->'$.owner','fullName',l.profile->'$.fullName','email',l.profile->'$.email','whatsapp',l.profile->'$.whatsapp','identityLifecycle',l.profile->'$.identityLifecycle','identityMergedInto',l.profile->'$.identityMergedInto') AS profile,
    (SELECT SUBSTRING(m.${body},1,240) FROM ${source} m WHERE ${scope}m.conversation_id=c.id ${wa?"AND m.direction<>'note' AND m.kind<>'reaction'":''} ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS preview,
    ${search?`EXISTS(SELECT 1 FROM ${source} m WHERE ${scope}m.conversation_id=c.id AND ${searchable} AND LOCATE(:p4,LOWER(m.${body}) COLLATE utf8mb4_0900_bin)>0)`:'0'} AS history_match,
    (SELECT MAX(m.created_at) FROM ${source} m WHERE ${scope}m.conversation_id=c.id AND m.${incoming}) AS last_inbound_at,
    (SELECT m.id FROM ${source} m WHERE ${scope}m.conversation_id=c.id AND m.${incoming} AND ${wa?"m.kind<>'reaction'":"m.status<>'generating'"} ORDER BY m.created_at DESC,${wa?'':'m.sequence DESC,'}m.id DESC LIMIT 1) AS visible_inbound_id,
    (SELECT JSON_OBJECT('id',m.id,'at',DATE_FORMAT(m.created_at,'%Y-%m-%dT%H:%i:%s.%fZ')) FROM ${source} m WHERE ${scope}m.conversation_id=c.id AND m.${auto} ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS latest_auto
    FROM ${table} c LEFT JOIN portal_leads l ON l.id=c.lead_id
    WHERE ${wa?'c.environment=:p1 AND ':''}c.id>:p2
     AND (:p3 IS NULL OR c.lead_id=:p3 OR l.profile->>'$.identityMergedInto'=:p3 OR EXISTS(SELECT 1 FROM consultation_records cr WHERE cr.environment=:p1 AND cr.channel='${channel}' AND cr.conversation_id=c.id AND cr.lead_id=:p3))
     ${wa?'':"AND EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=c.id)"}
    ORDER BY c.id LIMIT 200`,[env,after,customerId??null,...(search?[search]:[])])).rows;
   if(!rows.length)break;after=rows.at(-1).id;
   const ids=rows.map(r=>r.id),states=(await db.query("SELECT * FROM reception_threads WHERE environment=:p1 AND channel=:p2 AND conversation_id IN (SELECT id FROM JSON_TABLE(:p3,'$[*]' COLUMNS(id VARCHAR(191) PATH '$')) picked)",[env,channel,JSON.stringify(ids)])).rows;
   const map=new Map(states.map(s=>[s.conversation_id,s]));
   const consultations=(await db.query("SELECT id,conversation_id,lead_id,qualification,first_qualified_at,data FROM consultation_records WHERE environment=:p1 AND channel=:p2 AND conversation_id IN (SELECT id FROM JSON_TABLE(:p3,'$[*]' COLUMNS(id VARCHAR(191) PATH '$')) picked)",[env,channel,JSON.stringify(ids)])).rows;
   const consultationMap=new Map(consultations.map(r=>[r.conversation_id,r]));
   const followups=!consultations.length?[]:(await db.query("SELECT DISTINCT record_id FROM consultation_service_requests WHERE environment=:p1 AND kind IN ('answer','class_watch') AND state='requested' AND record_id IN (SELECT id FROM JSON_TABLE(:p2,'$[*]' COLUMNS(id VARCHAR(36) PATH '$')) picked)",[env,JSON.stringify(consultations.map(r=>r.id))])).rows;
   const followupRecords=new Set(followups.map(r=>r.record_id));
   const evidence=await receptionLegacyEvidence(db,states.filter(s=>s.data?.help&&!Array.isArray(s.data.help.issues)).map(s=>s.data.help.id));
   const facts=await receptionQueueFacts(db,channel,ids);
   for(const item of rows){
    const consultation=consultationMap.get(item.id);
    if(!item.lead_id&&consultation?.lead_id){const root=await canonicalIdentity(db,consultation.lead_id);if(!root||!(shared||allowed(e,root.profile)))continue;item.lead_id=root.id;item.profile=root.profile;}
    if(item.profile?.identityMergedInto){const root=await canonicalIdentity(db,item.lead_id);if(!root)continue;item.profile=root.profile;item.lead_id=root.id;}
    const p=item.profile??{owner:null,team:'sales'};if(!(shared||allowed(e,p)))continue;
    const state:any=map.get(item.id),help=projectReceptionHelp(state?.data?.help,evidence),queue:any=facts.get(item.id)??{};
    const contact=consultation?.data?.contact;
    const auto=typeof item.latest_auto==='string'?JSON.parse(item.latest_auto):item.latest_auto;
    const lastRead=state?.data?.reads?.[e.id],readId=state?.data?.readIds?.[e.id];
    yield {...queue,consultation:consultation?{id:consultation.id,qualification:consultation.qualification,qualifiedAt:consultation.first_qualified_at,firstQualifiedByReview:firstQualifiedByReview(consultation.data?.historicalReview),decisionAt:consultation.data?.lastDecisionAt,identityLinkedAt:consultation.data?.identityLinkedAt,summary:consultation.data?.summary??'',facts:consultation.data?.facts?.current??{},reachable:channel==='whatsapp'||!!p.email||!!p.whatsapp||!!contact?.email||!!contact?.whatsapp,followup:followupRecords.has(consultation.id)&&consultation.data?.invitation?.state!=='stopped',invitation:consultation.data?.invitation?.state??'none',declined:consultation.data?.invitation?.state==='declined',stopped:consultation.data?.invitation?.state==='stopped'}:null,identityPending:p.identityLifecycle==='pending'||consultation?.data?.identityReview?.state==='pending',automation:state?.data?.automation,control:item.control,channel,id:item.id,leadId:item.lead_id,customerKey:item.lead_id??'visitor:'+item.id,
     entryHeadline:allowed(e,p)?journeyText(item.entry_headline,70):undefined,
     source:channel==='web'?item.source:'whatsapp',name:p.fullName??'Anonymous visitor',email:p.email,phone:p.whatsapp,preview:String(item.preview??''),historyMatch:Number(item.history_match)===1,updatedAt:queue.lastActivityAt??item.updated_at,lastInboundAt:item.last_inbound_at,
     manualContact:Number(item.manual_contact)===1,mode:state?.mode??'auto',ownerId:state?.owner_id??null,help,revision:state?.revision??0,
     service:receptionServiceState({channel,mode:state?.mode,ownerId:state?.owner_id,control:item.control,help,automation:state?.data?.automation}),
     canReply:canWhatsAppReply(e,p)||canClaimRecord(e,p),lastSeenAt:state?.data?.lastSeenAt,lastAutoReplyId:auto?.id??item.auto_reply_id??null,lastAutoReplyAt:auto?.at??item.auto_reply_at??null,
     inboundId:item.visible_inbound_id,unread:item.visible_inbound_id===null?false:readId&&item.visible_inbound_id?readId!==item.visible_inbound_id:
      !!item.last_inbound_at&&(!lastRead||(crmInstant(item.last_inbound_at)?.getTime()??0)>(crmInstant(lastRead)?.getTime()??0))};
   }
   if(rows.length<200)break;
  }
 }
}
export async function listReception(db:Db,e:Employee,query:any={}){
 const date=(value:unknown)=>{if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const at=Date.parse(value+'T00:00:00Z');return Number.isFinite(at)&&new Date(at).toISOString().slice(0,10)===value;};
 for(const key of ['from','to'])if(query[key]&&!date(query[key]))throw Object.assign(Error('reception_filter_invalid'),{status:400});
 if(query.from&&query.to&&query.from>query.to)throw Object.assign(Error('reception_filter_invalid'),{status:400});
 const now=Date.now(),sort=query.sort==='recent'?'recent':'priority',pageSize=30;
 const pageRequested=Math.max(1,Math.min(100000,Math.floor(Number(query.page)||1))),groups=new Map<string,any>(),counts={pending:0,waiting:0,mine:0,assistance:0};
 // Request-local only. Compute work/ACL projections once per channel thread, including
 // when it represents a cross-channel group during sorting.
 const facts=new Map<string,ReturnType<typeof receptionWork>>();
 const workFor=(row:any)=>{
   const key=row.channel+'/'+row.id;
   let work=facts.get(key);
   if(!work){work=receptionWork(row,e.id,now);facts.set(key,work)}
   return work;
 };
 const allGroups=new Set<string>();
 const queueGroups={pending:new Set<string>(),waiting:new Set<string>(),mine:new Set<string>(),assistance:new Set<string>()};
 const consultationGroups={anonymous:new Set<string>(),customers:new Set<string>(),noRoute:new Set<string>(),followup:new Set<string>(),declined:new Set<string>(),stopped:new Set<string>()};
 const search=String(query.search??'').toLowerCase().trim().slice(0,191),filter=String(query.filter??'all');
 let followTarget:any;
 for await(const item of receptionIndex(db,e,undefined,search,true)){
  const work=workFor(item);
  const hasTask=work.needsHuman||work.pendingCount>0||work.issueCount>0||['paused','unknown','assistance','assistance_blocked'].includes(work.state)||item.identityPending||item.consultation?.followup;
  if(item.inboundId===null&&!item.manualContact&&!item.ownerId&&!hasTask&&item.consultation?.qualification!=='qualified')continue;
  const target=receptionFollowTarget([item]);if(target&&(!followTarget||(crmInstant(target.lastAutoReplyAt)?.getTime()??0)>(crmInstant(followTarget.lastAutoReplyAt)?.getTime()??0)))followTarget=target;
  if(query.channel&&query.channel!==item.channel)continue;
  if(search&&!item.historyMatch&&![item.name,item.email,item.phone,item.entryHeadline,...(item.help?.issues??[]).map((i:any)=>i.reason)].some(v=>String(v??'').toLowerCase().includes(search)))continue;
  if(query.level&&!item.consultation?.facts?.level?.fact?.value?.includes(query.level))continue;
  if(query.format&&!item.consultation?.facts?.format?.fact?.value?.includes(query.format))continue;
  if(query.period&&!item.consultation?.facts?.schedule?.fact?.value?.periods?.includes(query.period))continue;
  if(query.budgetUnit&&item.consultation?.facts?.budget?.fact?.value?.unit!==query.budgetUnit)continue;
  if(query.from||query.to){const at=item.consultation?.qualifiedAt instanceof Date?item.consultation.qualifiedAt:crmInstant(item.consultation?.qualifiedAt??'');const day=at?new Date(at.getTime()+7*3600000).toISOString().slice(0,10):'';if(!day||query.from&&day<query.from||query.to&&day>query.to)continue;}
  allGroups.add(item.customerKey);
  const consultation=item.consultation;
  if(consultation?.qualification==='qualified'){
   consultationGroups[item.leadId?'customers':'anonymous'].add(item.leadId??consultation.id);
   if(!consultation.reachable)consultationGroups.noRoute.add(consultation.id);
   if(consultation.followup)consultationGroups.followup.add(consultation.id);
   if(consultation.declined)consultationGroups.declined.add(consultation.id);
   if(consultation.stopped)consultationGroups.stopped.add(consultation.id);
  }
  for(const [key,queue]of [['pending','pending'],['waiting','urgent'],['mine','mine'],['assistance','assistance']] as const)if(receptionMatchesQueue(item,e.id,queue,now,workFor(item)))queueGroups[key].add(item.customerKey);
  const consultationFilters=['qualified','qualified_anonymous','qualified_linked','no_route','requested_followup','identity_pending'];
  if(consultationFilters.includes(filter)?!consultationFilter(item,filter):!receptionMatchesQueue(item,e.id,filter,now,workFor(item)))continue;
  const previous=groups.get(item.customerKey);
  if(previous){previous.threads.push(item);if(compareReceptionWork(item,previous,e.id,sort,now,workFor)<0)groups.set(item.customerKey,{...item,threads:previous.threads});}
  else groups.set(item.customerKey,{...item,threads:[item]});
 }
 for(const key of ['pending','waiting','mine','assistance'] as const)counts[key]=queueGroups[key].size;
 const total=groups.size,page=Math.min(pageRequested,Math.max(1,Math.ceil(total/pageSize)));
 const safe=(r:any)=>{const {email,phone,historyMatch,threads,...row}=r;return row;};
 const items=[...groups.values()].sort((a,b)=>compareReceptionWork(a,b,e.id,sort,now,workFor)).slice((page-1)*pageSize,page*pageSize).map(r=>({...safe(r),threads:r.threads.map(safe)}));
 return {items,total,page,pageSize,totalPages:Math.max(1,Math.ceil(total/pageSize)),counts:{...counts,all:allGroups.size},consultationCounts:Object.fromEntries(Object.entries(consultationGroups).map(([key,set])=>[key,set.size])),followTarget:followTarget?safe(followTarget):null,serverTime:new Date(now).toISOString()};
}
export async function receptionPeers(db:Db,e:Employee,customerId:string|null,channel:string,id:string,inboxRead=false){
 if(!customerId)return [];
 const rows=[];for await(const item of receptionIndex(db,e,customerId,undefined,inboxRead))rows.push(item);
 return rows.sort((a,b)=>compareReceptionWork(a,b,e.id));
}

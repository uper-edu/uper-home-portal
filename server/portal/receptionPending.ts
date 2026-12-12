import {waEnvironment} from './whatsappSettings.ts';
import {receptionServicePolicy,receptionReplyDelivered} from '../../src/utils/receptionService.ts';
import {invalid} from './trustWorkflow.ts';
type Db={query:(sql:string,args?:any[])=>Promise<{rows:any[]}>};
/** New policy only. Existing done jobs are never repaired or replayed implicitly. */
export async function deferReceptionMessages(db:Db,conversationId:string,ids:string[],code:string){
 if(!ids.length)return;
 await db.query("UPDATE whatsapp_jobs SET state='deferred',claimed_at=NULL WHERE environment=:p1 AND conversation_id=:p2 AND state IN ('pending','processing') AND JSON_CONTAINS(:p3,JSON_QUOTE(message_id))",[waEnvironment(),conversationId,JSON.stringify(ids)]);
 await db.query("UPDATE whatsapp_messages SET data=JSON_SET(data,'$.handling',CAST(:p4 AS JSON)) WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND JSON_CONTAINS(:p3,JSON_QUOTE(id)) AND data->>'$.handling.version'=:p5",[waEnvironment(),conversationId,JSON.stringify(ids),{version:receptionServicePolicy,state:'deferred',code},receptionServicePolicy]);
}
export async function pendingReceptionMessages(db:Db,conversationId:string){
 return (await db.query("SELECT m.id,m.created_at,m.data->>'$.handling.state' AS handling_state,j.state AS job_state FROM whatsapp_messages m LEFT JOIN whatsapp_jobs j ON j.environment=m.environment AND j.message_id=m.id AND j.conversation_id=m.conversation_id WHERE m.environment=:p1 AND m.conversation_id=:p2 AND m.direction='in' AND m.kind<>'reaction' AND m.data->>'$.handling.version'=:p3 AND m.data->>'$.handling.state' IN ('pending','deferred','queued','delivery_unknown','delivery_failed') ORDER BY m.created_at,m.id LIMIT 100",[waEnvironment(),conversationId,receptionServicePolicy])).rows;
}
export async function continueReceptionMessages(db:Db,conversationId:string){
 const pending=(await db.query("SELECT j.message_id,m.data FROM whatsapp_jobs j JOIN whatsapp_messages m ON m.environment=j.environment AND m.id=j.message_id AND m.conversation_id=j.conversation_id WHERE j.environment=:p1 AND j.conversation_id=:p2 AND j.state='deferred' AND m.data->>'$.handling.version'=:p3 AND m.data->>'$.handling.state'='deferred' ORDER BY j.created_at,j.id FOR UPDATE",[waEnvironment(),conversationId,receptionServicePolicy])).rows;
 if(!pending.length)return [] as string[];
 // Finish only the acknowledged transfer's AI job. Its question/help stays available to staff.
 const acknowledgments=(await db.query("SELECT request_id,data FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='out' AND actor='service' AND request_id LIKE 'handoff:%'",[waEnvironment(),conversationId])).rows;
 const transferred=new Set<string>();
 for(const message of acknowledgments){
  if(message.data?.handoffKind&&message.data.handoffKind!=='human_requested')continue;
  const ids=Array.isArray(message.data?.handoffFor)?message.data.handoffFor:[String(message.request_id).split(':')[1]];
  for(const id of ids)if(typeof id==='string'&&pending.some(row=>row.message_id===id&&row.data?.handling?.code==='human_requested'))transferred.add(id);
 }
 if(transferred.size)await db.query("UPDATE whatsapp_jobs SET state='done',claimed_at=NULL WHERE environment=:p1 AND conversation_id=:p2 AND state='deferred' AND JSON_CONTAINS(:p3,JSON_QUOTE(message_id))",[waEnvironment(),conversationId,JSON.stringify([...transferred])]);
 const ids=pending.filter(row=>!transferred.has(row.message_id)).map(row=>row.message_id);
 if(ids.length){
  await db.query("UPDATE whatsapp_jobs SET state='pending',claimed_at=NULL WHERE environment=:p1 AND conversation_id=:p2 AND state='deferred' AND JSON_CONTAINS(:p3,JSON_QUOTE(message_id))",[waEnvironment(),conversationId,JSON.stringify(ids)]);
  await db.query("UPDATE whatsapp_messages SET data=JSON_SET(data,'$.handling.state','pending') WHERE environment=:p1 AND conversation_id=:p2 AND JSON_CONTAINS(:p3,JSON_QUOTE(id)) AND data->>'$.handling.version'=:p4",[waEnvironment(),conversationId,JSON.stringify(ids),receptionServicePolicy]);
 }
 return ids;
}
export async function validateReceptionReplyIds(db:Db,conversationId:string,value:unknown){
 if(value===undefined)return [] as string[];
 if(!Array.isArray(value)||value.length>100||value.some(v=>typeof v!=='string'||!v||v.length>191)||new Set(value).size!==value.length)invalid('reception_reply_evidence_invalid');
 if(!value.length)return [] as string[];
 const ids=(await db.query("SELECT id FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND kind<>'reaction' AND JSON_CONTAINS(:p3,JSON_QUOTE(id)) AND data->>'$.handling.version'=:p4",[waEnvironment(),conversationId,JSON.stringify(value),receptionServicePolicy])).rows.map(x=>x.id);
 if(ids.length!==value.length)invalid('reception_reply_evidence_invalid');
 return ids;
}
/** Delivery settles only the inbound IDs captured by this reply; later arrivals remain pending. */
export async function markReceptionMessageCoverage(db:Db,conversationId:string,outboundId:string,ids:string[],state:string,bind=false){
 if(!ids.length)return;
 const handling=receptionReplyDelivered(state)?'answered':state==='unknown'?'delivery_unknown':['failed','cancelled'].includes(state)?'delivery_failed':'queued';
 await db.query("UPDATE whatsapp_messages SET data=JSON_SET(data,'$.handling.state',:p4,'$.handling.replyMessageId',:p5) WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND JSON_CONTAINS(:p3,JSON_QUOTE(id)) AND data->>'$.handling.version'=:p6 AND (:p7=TRUE OR data->>'$.handling.replyMessageId' IS NULL OR data->>'$.handling.replyMessageId'=:p5)",[waEnvironment(),conversationId,JSON.stringify(ids),handling,outboundId,receptionServicePolicy,bind]);
 if(receptionReplyDelivered(state))await db.query("UPDATE whatsapp_jobs j JOIN whatsapp_messages m ON m.environment=j.environment AND m.id=j.message_id AND m.conversation_id=j.conversation_id SET j.state='done' WHERE j.environment=:p1 AND j.conversation_id=:p2 AND j.state IN ('pending','processing','deferred') AND JSON_CONTAINS(:p3,JSON_QUOTE(j.message_id)) AND m.data->>'$.handling.replyMessageId'=:p4",[waEnvironment(),conversationId,JSON.stringify(ids),outboundId]);
}

/** Only a new-policy reply proven not accepted by the provider can release its input for a new generation. */
export async function releaseReceptionReplyCoverage(db:Db,conversationId:string,outboundId:string,ids:string[],pending:boolean){
 if(!ids.length)return;
 const rejected=(await db.query("SELECT id FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND id=:p3 AND direction='out' AND provider_id IS NULL AND state IN ('failed','cancelled')",[waEnvironment(),conversationId,outboundId])).rows[0];
 if(!rejected)return;
 const state=pending?'pending':'deferred';
 await db.query("UPDATE whatsapp_jobs j JOIN whatsapp_messages m ON m.environment=j.environment AND m.id=j.message_id AND m.conversation_id=j.conversation_id SET j.state=:p4,j.claimed_at=NULL WHERE j.environment=:p1 AND j.conversation_id=:p2 AND j.state IN ('done','deferred','pending') AND JSON_CONTAINS(:p3,JSON_QUOTE(j.message_id)) AND m.data->>'$.handling.version'=:p5 AND m.data->>'$.handling.replyMessageId'=:p6",[waEnvironment(),conversationId,JSON.stringify(ids),state,receptionServicePolicy,outboundId]);
 await db.query("UPDATE whatsapp_messages SET data=JSON_REMOVE(JSON_SET(data,'$.handling.state',:p4),'$.handling.replyMessageId') WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND JSON_CONTAINS(:p3,JSON_QUOTE(id)) AND data->>'$.handling.version'=:p5 AND data->>'$.handling.replyMessageId'=:p6",[waEnvironment(),conversationId,JSON.stringify(ids),state,receptionServicePolicy,outboundId]);
}

/** Website continuation is visitor-owned and explicitly requested by the current staff action. */
export async function deferWebReception(db:Db,conversationId:string,requestId:string,code:string){
 await db.query("UPDATE messages SET metadata=JSON_SET(metadata,'$.handling',CAST(:p3 AS JSON)) WHERE conversation_id=:p1 AND request_id=:p2",[conversationId,requestId,{version:receptionServicePolicy,state:'deferred',code}]);
}
export async function continueWebReception(db:Db,conversationId:string){
 const latest=(await db.query("SELECT request_id FROM messages WHERE conversation_id=:p1 AND role='user' AND metadata->>'$.handling.version'=:p2 AND metadata->>'$.handling.state'='deferred' ORDER BY sequence DESC LIMIT 1 FOR UPDATE",[conversationId,receptionServicePolicy])).rows[0];
 if(latest)await db.query("UPDATE messages SET metadata=JSON_SET(metadata,'$.handling.state','resume_requested') WHERE conversation_id=:p1 AND request_id=:p2 AND metadata->>'$.handling.version'=:p3",[conversationId,latest.request_id,receptionServicePolicy]);
 return latest?.request_id;
}
export async function webReceptionContinuation(db:Db,conversationId:string){
 return (await db.query("SELECT request_id,content,metadata->>'$.handling.language' AS language FROM messages WHERE conversation_id=:p1 AND role='user' AND metadata->>'$.handling.version'=:p2 AND metadata->>'$.handling.state'='resume_requested' ORDER BY sequence DESC LIMIT 1",[conversationId,receptionServicePolicy])).rows[0];
}
export async function webReceptionReplyIds(db:Db,conversationId:string,value:unknown){
 if(value===undefined)return [] as string[];
 if(!Array.isArray(value)||value.length>100||value.some(v=>typeof v!=='string'||!v||v.length>191)||new Set(value).size!==value.length)invalid('reception_reply_evidence_invalid');
 if(!value.length)return [] as string[];
 const rows=(await db.query("SELECT id FROM messages WHERE conversation_id=:p1 AND role='user' AND JSON_CONTAINS(:p2,JSON_QUOTE(id)) AND metadata->>'$.handling.version'=:p3",[conversationId,JSON.stringify(value),receptionServicePolicy])).rows;
 if(rows.length!==value.length)invalid('reception_reply_evidence_invalid');return rows.map(x=>x.id);
}
export async function markWebReceptionCoverage(db:Db,conversationId:string,ids:string[],replyId:string,state:string,bind=false){
 if(!ids.length)return;
 await db.query("UPDATE messages SET metadata=JSON_SET(metadata,'$.handling.state',:p4,'$.handling.replyMessageId',:p5) WHERE conversation_id=:p1 AND role='user' AND JSON_CONTAINS(:p2,JSON_QUOTE(id)) AND metadata->>'$.handling.version'=:p3 AND (:p6=TRUE OR metadata->>'$.handling.replyMessageId' IS NULL OR metadata->>'$.handling.replyMessageId'=:p5)",[conversationId,JSON.stringify(ids),receptionServicePolicy,receptionReplyDelivered(state)?'answered':'queued',replyId,bind]);
}

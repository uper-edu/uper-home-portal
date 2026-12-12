import {waEnvironment} from './whatsappSettings.ts';
import {receptionServicePolicy} from '../../src/utils/receptionService.ts';
type Db={query:(sql:string,args?:any[])=>Promise<{rows:any[]}>};
/** Only called after receptionAccess. Never decrypt matching payloads or initiate delivery. */
export async function readReceptionConversions(db:Db,customerId:string|null,conversation?:{channel:'web'|'whatsapp';id:string},focusedEvent?:string,countsOnly=false){
 if(!customerId&&!conversation)return {events:[],counts:{},total:0,processing:'unverified',attribution:'unverified'};
 const scope=`e.environment=:p1 AND ((:p2 IS NOT NULL AND (e.business_key IN (SELECT CONCAT('lead:',l.id) FROM portal_leads l WHERE l.id=:p2 OR l.profile->>'$.identityMergedInto'=:p2)
  OR e.touch_id IN (SELECT t.id FROM meta_conversion_touches t JOIN portal_leads l ON l.id=t.lead_id WHERE t.environment=:p1 AND (l.id=:p2 OR l.profile->>'$.identityMergedInto'=:p2))
  OR e.business_key IN (SELECT CONCAT('order:',r.record_id) FROM enrollment_customer_records r JOIN portal_leads l ON l.id=r.lead_id WHERE r.kind='order' AND (l.id=:p2 OR l.profile->>'$.identityMergedInto'=:p2)))) OR e.id IN (SELECT a.event_id FROM consultation_acquisitions a JOIN consultation_records c ON c.environment=a.environment AND c.id=a.record_id WHERE a.environment=:p1 AND c.channel=:p3 AND c.conversation_id=:p4))`;
 const [{rows},count]=await Promise.all([countsOnly?Promise.resolve({rows:[]}):db.query(`SELECT e.id,e.event_name,e.business_key,e.dataset_id,e.mode,e.state,e.reason,e.attempts,e.occurred_at,
  a.http_status,a.finished_at,(SELECT JSON_OBJECT('code',p.data->'$.receipt.errorCode','subcode',p.data->'$.receipt.errorSubcode','trace',p.data->'$.receipt.fbtrace_id') FROM portal_audit p WHERE p.action='meta.conversion.receipt' AND p.data->>'$.environment'=e.environment AND p.data->>'$.eventId'=e.id ORDER BY p.id DESC LIMIT 1) AS receipt FROM meta_conversion_events e LEFT JOIN meta_conversion_attempts a ON a.environment=e.environment AND a.id=e.attempt_id
  WHERE ${scope} AND (:p5 IS NULL OR e.id=:p5) ORDER BY e.occurred_at DESC,e.id DESC LIMIT 20`,[waEnvironment(),customerId,conversation?.channel??null,conversation?.id??null,focusedEvent??null]),focusedEvent?Promise.resolve({rows:[]}):db.query(`SELECT e.state,COUNT(*) AS n FROM meta_conversion_events e WHERE ${scope} GROUP BY e.state`,[waEnvironment(),customerId,conversation?.channel??null,conversation?.id??null])]);
 return {events:rows,counts:Object.fromEntries(count.rows.map(r=>[r.state,Number(r.n)])),total:count.rows.reduce((n,r)=>n+Number(r.n),0),processing:'unverified',attribution:'unverified'};
}
export async function readReceptionDiagnostics(db:Db,channel:'web'|'whatsapp',id:string){
 if(channel==='whatsapp'){
  const incoming=(await db.query("SELECT id,created_at,data->'$.handling' AS handling FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND kind<>'reaction' ORDER BY created_at DESC,id DESC LIMIT 1",[waEnvironment(),id])).rows[0]??null;
  const coverage=(await db.query("SELECT COUNT(*) AS n,MIN(created_at) AS oldest FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND kind<>'reaction' AND data->>'$.handling.version'=:p3 AND data->>'$.handling.state' IN ('pending','deferred','queued','delivery_unknown','delivery_failed')",[waEnvironment(),id,receptionServicePolicy])).rows[0];
  const jobs=(await db.query("SELECT state,COUNT(*) AS n,MIN(created_at) AS oldest,MIN(claimed_at) AS claimedAt FROM whatsapp_jobs WHERE environment=:p1 AND conversation_id=:p2 AND state IN ('pending','processing','deferred') GROUP BY state",[waEnvironment(),id])).rows;
  const replyId=incoming?.handling?.replyMessageId;
  const reply=replyId?(await db.query("SELECT id,state,actor,created_at,claimed_at,NULLIF(data->>'$.reason','null') AS reason,data->'$.failures' AS failures FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND id=:p3 AND direction='out'",[waEnvironment(),id,replyId])).rows[0]??null:null;
  return {incoming,pendingCount:Number(coverage?.n??0),oldestPendingAt:coverage?.oldest??null,jobs,reply};
 }
 const [latest]=(await db.query("SELECT id,request_id,created_at,metadata->'$.handling' AS handling FROM messages WHERE conversation_id=:p1 AND role='user' ORDER BY sequence DESC LIMIT 1",[id])).rows;
 const {request_id:requestId,...incoming}=latest??{};
 const coverage=(await db.query("SELECT COUNT(*) AS n,MIN(created_at) AS oldest FROM messages WHERE conversation_id=:p1 AND role='user' AND metadata->>'$.handling.version'=:p2 AND metadata->>'$.handling.state' IN ('pending','deferred','resume_requested','queued')",[id,receptionServicePolicy])).rows[0];
 const replyId=incoming.handling?.replyMessageId;
 let reply=null;
 if(replyId){
  reply=(await db.query("SELECT id,status AS state,created_at FROM messages WHERE conversation_id=:p1 AND id=:p2 AND role='assistant'",[id,replyId])).rows[0]??null;
 }else if(requestId&&incoming.handling?.state==='answered'){
  reply=(await db.query("SELECT id,status AS state,created_at FROM messages WHERE conversation_id=:p1 AND request_id=:p2 AND role='assistant' AND status='completed' AND model IS NOT NULL AND error IS NULL",[id,requestId])).rows[0]??null;
 }
 return {incoming:latest?incoming:null,pendingCount:Number(coverage?.n??0),oldestPendingAt:coverage?.oldest??null,jobs:[],reply};
}

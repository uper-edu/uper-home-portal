import {inboundSource} from './journeyMedia.ts';
import {billingStoredMessageProjection} from '../../src/utils/whatsappBilling.ts';
import {billingMessageProjection} from './whatsappBilling.ts';
import {waEnvironment} from './whatsappSettings.ts';
import {whatsAppMessageProjection} from './whatsappAttribution.ts';
import {invalid} from './trustWorkflow.ts';
type Db={query:(sql:string,args?:any[])=>Promise<{rows:any[]}>};
const limit=50;
export function restrictJourneyEvidence(messages:any[]){
  for(const m of messages)if(m.data){
    delete m.data.journey;
    delete m.data.journeyEntry;
    delete m.data.referral;
    delete m.data.enrollmentBrowseContext;
  }
}
export function receptionHistoryCursor(channel:string,id:string,value:unknown){
 if(value===undefined||value==='')return null;
 if(typeof value!=='string'||value.length>1500||!/^[A-Za-z0-9_-]+$/.test(value))invalid('reception_history_cursor_invalid');
 try{const v=JSON.parse(Buffer.from(value as string,'base64url').toString());
  if(v.channel!==channel||v.thread!==id||typeof v.at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(v.at)||!Number.isFinite(Date.parse(v.at))||typeof v.key!=='string'||v.key.length>200)throw Error();
  return v as {channel:string;thread:string;at:string;key:string};
 }catch{invalid('reception_history_cursor_invalid');}
}
/** Authorised thread only; stable keyset includes private notes without leaking them to public chat. */
export async function readReceptionHistory(db:Db,channel:'web'|'whatsapp',id:string,before?:unknown,around?:unknown){
 const cursor=receptionHistoryCursor(channel,id,before);
 // Older open pages may still hold a UUID-only web cursor. Resolve it within
 // this authorised conversation before comparing with sequence-based keys.
 if(channel==='web'&&cursor&&/^m:[a-f0-9-]{36}$/.test(cursor.key)){
  const prior=(await db.query("SELECT CONCAT('m:',LPAD(CAST(sequence AS CHAR),20,'0'),':',id) AS sort_key FROM messages WHERE conversation_id=:p1 AND id=:p2",[id,cursor.key.slice(2)])).rows[0];
  if(!prior)invalid('reception_history_cursor_invalid');cursor.key=prior.sort_key;
 }
 const source=channel==='whatsapp'?`SELECT id,provider_id,request_id,NULL AS role,NULL AS error,direction,actor,kind,body,state,data,created_at,CONCAT('m:',id) AS sort_key FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2`:
 `SELECT id,NULL AS provider_id,request_id,role,error,IF(role='user','in','out') AS direction,IF(role='user','user',IF(role='system','system','ai')) AS actor,'text' AS kind,content AS body,status AS state,metadata AS data,created_at,CONCAT('m:',LPAD(CAST(sequence AS CHAR),20,'0'),':',id) AS sort_key FROM messages WHERE conversation_id=:p2 AND status<>'generating'
 UNION ALL SELECT COALESCE(data->>'$.messageId',id),NULL,NULL,NULL,NULL,'note',actor,'text',data->>'$.text','saved',JSON_OBJECT('employeeName',COALESCE(data->>'$.employeeName',actor)),created_at,CONCAT('n:',id) FROM reception_activities WHERE environment=:p1 AND channel='web' AND conversation_id=:p2 AND kind='note.saved' AND JSON_TYPE(data->'$.text')='STRING'`;
 const projection=`SELECT h.*,DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS cursor_at FROM (${source}) h`;
 const timestamp="STR_TO_DATE(:p3,'%Y-%m-%dT%H:%i:%s.%fZ')";
 const env=waEnvironment();
 let rows;
 if(around!==undefined){
  if(cursor||typeof around!=='string'||!/^[a-zA-Z0-9_-]{1,191}$/.test(around))invalid('reception_history_focus_invalid',400);
  const target=(await db.query(`${projection} WHERE h.id=:p3 AND h.direction IN ('in','out') AND h.kind<>'reaction' LIMIT 1`,[env,id,around])).rows[0];
  if(!target)invalid('reception_evidence_unavailable',404);
  const args=[env,id,target.cursor_at,target.sort_key];
  const [newer,older]=await Promise.all([
   db.query(`${projection} WHERE created_at>${timestamp} OR (created_at=${timestamp} AND sort_key>:p4)
    ORDER BY created_at,sort_key LIMIT 24`,args),
   db.query(`${projection} WHERE created_at<${timestamp} OR (created_at=${timestamp} AND sort_key<=:p4)
    ORDER BY created_at DESC,sort_key DESC LIMIT 26`,args),
  ]);
  rows=[...newer.rows.reverse(),...older.rows];
 }else{
  rows=(await db.query(`${projection}
   WHERE (:p3 IS NULL OR created_at<${timestamp} OR (created_at=${timestamp} AND sort_key<:p4))
   ORDER BY created_at DESC,sort_key DESC LIMIT ${limit+1}`,[env,id,cursor?.at??null,cursor?.key??null])).rows;
 }
 const hasOlder=around===undefined&&rows.length>limit;if(hasOlder)rows.pop();
 if(channel==='web'&&rows.length){
  const origins=(await db.query("SELECT actor,kind,data FROM reception_activities WHERE environment=:p1 AND channel='web' AND conversation_id=:p2 AND kind IN ('message.submitted','message.delivered') AND JSON_CONTAINS(:p3,JSON_QUOTE(data->>'$.messageId'))",[waEnvironment(),id,JSON.stringify(rows.map(m=>m.id))])).rows;
  const submitted=new Map<string,any>(),delivered=new Set<string>();
  for(const entry of origins){
   if(entry.kind==='message.submitted'&&!submitted.has(entry.data.messageId))submitted.set(entry.data.messageId,entry);
   if(entry.kind==='message.delivered')delivered.add(entry.data.messageId);
  }
  for(const m of rows){if(m.direction!=='out')continue;const origin=submitted.get(m.id);if(origin){m.actor=origin.actor;m.data={...m.data,employeeName:origin.data.employeeName??origin.actor,replyMode:origin.data.replyMode};if(delivered.has(m.id))m.state='delivered';}}
 }
 if(channel==='whatsapp'&&rows.length){const fees=(await db.query('SELECT * FROM whatsapp_billing_messages WHERE environment=:p1 AND conversation_id=:p2 AND JSON_CONTAINS(:p3,JSON_QUOTE(message_id))',[waEnvironment(),id,JSON.stringify(rows.map(m=>m.id))])).rows;const byMessage=new Map(fees.map(f=>[f.message_id,f] as const));for(const m of rows){const fee=byMessage.get(m.id);if(fee)m.billing=billingMessageProjection(fee);else{const stored=billingStoredMessageProjection(m);if(stored)m.billing=stored;}}}
 const oldest=rows.at(-1);
 const nextBefore=hasOlder&&oldest?Buffer.from(JSON.stringify({channel,thread:id,at:oldest.cursor_at,key:oldest.sort_key})).toString('base64url'):null;
 return {messages:rows.reverse().map(({sort_key,cursor_at,...m})=>{const row={...m,historyKey:sort_key,historyAt:cursor_at};if(channel!=='whatsapp'){
      if(m.data?.journey){const {journey,...data}=m.data;return {...row,data};}
      return row;
    }
    const entry=m.data?.referral??m.data?.journeyEntry;
    const projected=whatsAppMessageProjection(row);
    if(projected.data){delete projected.data.journey;delete projected.data.journeyEntry;delete projected.data.journeyNew;}
    if(entry&&m.direction==='in')projected.data.journey=inboundSource(entry,id,m.id);
    return projected;}),hasOlder,nextBefore};
}

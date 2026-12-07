import {allowed,type Employee} from './identity.ts';
import {canonicalIdentity} from './identityConsolidation.ts';
import {waEnvironment} from './whatsappSettings.ts';
/** A forwarded attribution link never conveys permission to read another customer's order. */
export async function whatsAppEnrollmentLinks(db:any,employee:Employee,conversationIds:string[]){
  if(!conversationIds.length)return [];
  const rows=(await db.query(`SELECT w.*,r.opportunity_id,l.profile,o.state,o.price,o.received,
    EXISTS(SELECT 1 FROM enrollment_proofs p WHERE p.order_id=o.id) AS has_proof
    FROM whatsapp_enrollment_links w
    JOIN JSON_TABLE(:p2,'$[*]' COLUMNS(id VARCHAR(36) PATH '$')) cohort ON cohort.id=w.conversation_id
    JOIN enrollment_customer_records r ON r.kind=w.kind AND r.record_id=w.record_id
    JOIN portal_leads l ON l.id=r.lead_id LEFT JOIN enrollment_orders o ON w.kind='order' AND o.id=w.record_id
    WHERE w.environment=:p1 ORDER BY w.created_at DESC`,[waEnvironment(),JSON.stringify(conversationIds)])).rows;
  const visible=[];
  for(const row of rows){
    if(row.profile.identityMergedInto)row.profile=(await canonicalIdentity(db,row.lead_id))?.profile;
    if(row.profile&&allowed(employee,row.profile)){const {profile,source,...safe}=row;visible.push(safe);}
  }
  return visible;
}
export async function whatsAppProgress(db:any,employee:Employee,ids:string[]){
  const links=await whatsAppEnrollmentLinks(db,employee,ids),orders=[...new Map(links.filter((r:any)=>r.kind==='order').map((r:any)=>[r.record_id,r])).values()];
  const rows=ids.length?(await db.query(`SELECT m.conversation_id,
    SUM(m.direction='out' AND m.state='failed') AS failed,SUM(m.direction='out' AND m.state='unknown') AS unknown_count,
    SUM(m.direction='out' AND m.state='simulated') AS simulated,
    SUM(m.data->>'$.receipt.pricing.billable'='true') AS billable,
    SUM(COALESCE((SELECT SUM(COALESCE(u.input_tokens,0)+COALESCE(u.output_tokens,0)) FROM JSON_TABLE(COALESCE(m.data->'$.usage',JSON_ARRAY()),'$[*]' COLUMNS(input_tokens INT PATH '$.input',output_tokens INT PATH '$.output')) u),0)) AS tokens,
    MIN(IF(m.direction='in',m.created_at,NULL)) AS first_inbound,
    MIN(IF(m.direction='out' AND m.state IN ('accepted','sent','delivered','read'),COALESCE(m.claimed_at,m.created_at),NULL)) AS first_reply
    FROM whatsapp_messages m JOIN JSON_TABLE(:p2,'$[*]' COLUMNS(id VARCHAR(36) PATH '$')) cohort ON cohort.id=m.conversation_id
    WHERE m.environment=:p1 GROUP BY m.conversation_id`,[waEnvironment(),JSON.stringify(ids)])).rows:[];
  const sum=(key:string)=>rows.reduce((n:number,r:any)=>n+Number(r[key]??0),0);
  const seconds=rows.filter((r:any)=>r.first_inbound&&r.first_reply).map((r:any)=>Math.max(0,(new Date(r.first_reply).getTime()-new Date(r.first_inbound).getTime())/1000));
  return {orders:orders.length,opportunities:new Set(links.map((r:any)=>r.opportunity_id).filter(Boolean)).size,
    awaitingPayment:orders.filter((r:any)=>r.state==='awaiting_payment'&&Number(r.received)===0&&!r.has_proof).length,
    proofReview:orders.filter((r:any)=>!!r.has_proof&&Number(r.received)<Number(r.price)).length,
    fullyPaid:orders.filter((r:any)=>Number(r.received)>=Number(r.price)).length,
    failures:sum('failed'),unknown:sum('unknown_count'),simulated:sum('simulated'),billableMessages:sum('billable'),aiTokens:sum('tokens'),
    firstReplySeconds:seconds.length?Math.round(seconds.reduce((a:number,b:number)=>a+b,0)/seconds.length):null};
}

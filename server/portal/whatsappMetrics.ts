import {allowed,type Employee} from './identity.ts';
import {canonicalIdentity} from './identityConsolidation.ts';
import {waEnvironment} from './whatsappSettings.ts';
import {summarizeWhatsAppOrders,summarizeFirstReplies} from '../../src/utils/whatsappMetrics.ts';
import {readEnrollmentLearnerPaymentRows,enrollmentFinanceEvidence,withEnrollmentReceiptProofLinks} from './enrollmentLearnerPayments.ts';
/** A forwarded attribution link never conveys permission to read another customer's order. */
export async function whatsAppEnrollmentLinks(db:any,employee:Employee,conversationIds:string[]){
  if(!conversationIds.length)return [];
  const rows=(await db.query(`SELECT w.*,r.opportunity_id,l.profile,o.state,o.price,o.received,o.data AS order_data,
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
  const orderIds=[...new Set<string>(visible.filter(r=>r.kind==='order'&&['awaiting_payment','proof_review','partial'].includes(r.state)).map(r=>r.record_id))];
  const payments=new Map();
  for(let start=0;start<orderIds.length;start+=100)for(const [id,value] of await readEnrollmentLearnerPaymentRows(db,orderIds.slice(start,start+100)))payments.set(id,value);
  return visible.map(r=>{const {order_data,...safe}=r;return {...safe,pending_proof:r.state==='proof_review'||enrollmentFinanceEvidence(withEnrollmentReceiptProofLinks(payments.get(r.record_id),order_data?.learnerReceiptProofLinks)).transfers.some(t=>t.verifiedAmount===undefined)};});
}
export async function whatsAppProgress(db:any,employee:Employee,ids:string[]){
  const links=await whatsAppEnrollmentLinks(db,employee,ids);
  const rows=ids.length?(await db.query(`SELECT m.conversation_id,
    SUM(m.direction='out' AND m.state='failed') AS failed,SUM(m.direction='out' AND m.state='unknown') AS unknown_count,
    SUM(m.direction='out' AND m.state='simulated') AS simulated,
    SUM((SELECT COUNT(*) FROM whatsapp_billing_messages b WHERE b.environment=m.environment AND b.message_id=m.id AND b.delivered_at IS NOT NULL AND b.data->>'$.pricing.type'='regular')) AS billable,
    SUM(COALESCE((SELECT SUM(COALESCE(u.input_tokens,0)+COALESCE(u.output_tokens,0)) FROM JSON_TABLE(COALESCE(m.data->'$.usage',JSON_ARRAY()),'$[*]' COLUMNS(input_tokens INT PATH '$.input',output_tokens INT PATH '$.output')) u),0)) AS tokens,
    MIN(IF(m.direction='in',m.created_at,NULL)) AS first_inbound,
    MIN(IF(m.direction='out' AND m.actor NOT IN ('enrollment','service') AND m.state IN ('sent','delivered','read'),COALESCE(m.claimed_at,m.created_at),NULL)) AS first_reply
    FROM whatsapp_messages m JOIN JSON_TABLE(:p2,'$[*]' COLUMNS(id VARCHAR(36) PATH '$')) cohort ON cohort.id=m.conversation_id
    WHERE m.environment=:p1 GROUP BY m.conversation_id`,[waEnvironment(),JSON.stringify(ids)])).rows:[];
  const sum=(key:string)=>rows.reduce((n:number,r:any)=>n+Number(r[key]??0),0);
  return {...summarizeWhatsAppOrders(links),...summarizeFirstReplies(rows),
    failures:sum('failed'),unknown:sum('unknown_count'),simulated:sum('simulated'),billableMessages:sum('billable'),aiTokens:sum('tokens')};
}

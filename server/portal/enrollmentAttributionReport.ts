import {metaEnvironment,type MetaDb} from './metaConversionSettings.ts';
/** Aggregate business facts in MySQL; no customer records or ledger contents leave this report. */
export async function readEnrollmentAttributionOutcomes(db:MetaDb){
 const rows=(await db.query(`WITH returned AS (
   SELECT refund_reference,SUM(amount) amount FROM enrollment_refund_returns GROUP BY refund_reference
  ), refunds AS (
   SELECT p.order_id,SUM(p.amount-COALESCE(r.amount,0)) amount FROM enrollment_refund_payments p
    LEFT JOIN returned r ON r.refund_reference=p.reference GROUP BY p.order_id
  ), inserted AS (
   SELECT DISTINCT data->>'$.orderId' order_id FROM portal_audit WHERE action='enrollment.order.insert'
  ), orders AS (
   SELECT CASE WHEN a.attribution->'$.crmAssistance' IS NOT NULL THEN 'crm_confirmation'
     WHEN i.order_id IS NOT NULL THEN 'staff_order'
     WHEN a.attribution->'$.salesAssistance' IS NOT NULL THEN 'sales_link'
     WHEN a.attribution->>'$.via'='ai_chat' THEN 'ai_chat'
     WHEN a.attribution->>'$.via'='whatsapp' THEN 'whatsapp_return'
     WHEN a.attribution->>'$.consultationReference' IS NOT NULL THEN 'consultation_reference'
     WHEN a.record_id IS NOT NULL OR o.data->>'$.guestSubmission'='true' THEN 'website_self'
     ELSE 'unknown' END path,
    o.price,o.received-COALESCE(r.amount,0) net,
    EXISTS(SELECT 1 FROM crm_payment_analytics f WHERE f.environment=:p1
      AND f.project_id=CONCAT('enrollment:',o.id) AND f.kind='purchase') first_full,
    COALESCE(JSON_LENGTH(m.first_source->'$.parameters'),0)>0 OR COALESCE(JSON_LENGTH(m.last_source->'$.parameters'),0)>0 has_source
   FROM enrollment_orders o LEFT JOIN enrollment_record_attribution a ON a.kind='order' AND a.record_id=o.id
    LEFT JOIN inserted i ON i.order_id=o.id LEFT JOIN refunds r ON r.order_id=o.id
    LEFT JOIN meta_conversion_touches m ON m.environment=:p1 AND m.business_kind='order' AND m.business_id=o.id
  ), projects AS (
   SELECT p.id,MAX(p.expected_amount) price,
    SUM(CASE WHEN e.state='verified' THEN CASE WHEN e.kind='receipt' THEN COALESCE(e.amount,0) ELSE -COALESCE(e.amount,0) END ELSE 0 END) net
   FROM crm_payment_ledgers l
    JOIN JSON_TABLE(l.value,'$.projects[*]' COLUMNS(id VARCHAR(191) PATH '$.id',expected_amount DECIMAL(18,0) PATH '$.expected' NULL ON EMPTY)) p
    LEFT JOIN JSON_TABLE(l.value,'$.entries[*]' COLUMNS(project_id VARCHAR(191) PATH '$.projectId',
      state VARCHAR(20) PATH '$.state',kind VARCHAR(20) PATH '$.kind',amount DECIMAL(18,0) PATH '$.verifiedAmount' NULL ON EMPTY)) e ON e.project_id=p.id
   WHERE COALESCE(NULLIF(l.value->>'$.transferredTo','null'),'')='' GROUP BY p.id
  ), facts AS (
   SELECT path,price,net,first_full,has_source FROM orders
   UNION ALL SELECT 'independent_project',p.price,p.net,
    EXISTS(SELECT 1 FROM meta_conversion_events e WHERE e.environment=:p1 AND e.event_name='Purchase' AND e.business_key=CONCAT('project:',p.id)),
    COALESCE(JSON_LENGTH(m.first_source->'$.parameters'),0)>0 OR COALESCE(JSON_LENGTH(m.last_source->'$.parameters'),0)>0
   FROM projects p LEFT JOIN meta_conversion_touches m ON m.environment=:p1 AND m.business_kind='project' AND m.business_id=p.id
  ) SELECT path,COUNT(*) records,SUM(first_full) firstFull,
    SUM(CASE WHEN price>0 AND net>=price THEN 1 ELSE 0 END) currentlyFull,
    SUM(net) net,SUM(CASE WHEN first_full THEN price ELSE 0 END) firstFullValue,SUM(has_source) withSource
   FROM facts GROUP BY path ORDER BY path`,[metaEnvironment()])).rows;
 return rows.map(row=>({path:String(row.path),...Object.fromEntries(['records','firstFull','currentlyFull','net','firstFullValue','withSource'].map(key=>[key,Number(row[key]??0)]))}));
}

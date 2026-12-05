import {readOrderProgress} from './enrollmentOrderProgress.ts';
import type {Employee} from './identity.ts';
import {allowed} from './identity.ts';
import {permittedRecord} from '../../src/utils/accessControl.ts';
import {dashboardScopes,type DashboardFilters} from '../../src/utils/crmOperationsDashboard.ts';
import {summarizeSalesDaily,type SalesDailyReport} from '../../src/utils/salesDailyReport.ts';
import {readEnrollmentIntentRecords} from './enrollmentIntentReporting.ts';
import {readEnrollmentFinancePendingItems} from './enrollmentFinanceWorklist.ts';
import {enrollmentFirstPaidSql} from './enrollmentFinancialFacts.ts';
import {classPaymentClock} from './enrollmentClassTimeSql.ts';
import {metaEnvironment} from './metaConversionSettings.ts';
type Client={query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
const iso=(v:unknown)=>v instanceof Date?v.toISOString():typeof v==='string'?(/[Z+-]\d?/.test(v.slice(10))?v:v.replace(' ','T')+'Z'):null;
export async function readSalesDaily(c:Client,actor:Employee,filter:DashboardFilters,start:number,end:number,now:number,
 rule?:{tiers?:string[];states?:string[];sources?:string[]}):Promise<SalesDailyReport>{
 const {finance,followup}=dashboardScopes(actor),environment=metaEnvironment();
 const profileMatches=(profile:any)=>!rule||(!rule.tiers?.length||rule.tiers.includes(profile.tier))&&(!rule.states?.length||rule.states.includes(profile.currentStage))&&(!rule.sources?.length||rule.sources.includes(profile.entryPoint));
 const visible=(profile:any)=>allowed(actor,profile??{owner:null,team:'sales'})&&profileMatches(profile??{});
 const [intents,pending,leadRows]=await Promise.all([
  readEnrollmentIntentRecords(c,actor,{start,end,now,level:filter.level,format:filter.format,includeEvents:false,eventWindow:true}),
  readEnrollmentIntentRecords(c,actor,{now,level:filter.level,format:filter.format,includeEvents:false,pendingOnly:false}),
  c.query(`SELECT id,profile,created_at FROM portal_leads WHERE (created_at>=:p1 AND created_at<:p2 OR STR_TO_DATE(profile->>'$.enrollmentQualifiedAt','%Y-%m-%dT%H:%i:%s.%fZ')>=:p1 AND STR_TO_DATE(profile->>'$.enrollmentQualifiedAt','%Y-%m-%dT%H:%i:%s.%fZ')<:p2 OR profile->>'$.identityLifecycle'='pending') AND profile->>'$.identityMergedInto' IS NULL`,[new Date(start),new Date(end)]),
 ]);
 // Filter before aggregation and before returning any identifiers. Rule filters are applied to customer profiles, never inferred from emails.
 const restricted=Boolean(rule&&(rule.tiers?.length||rule.states?.length||rule.sources?.length));
 const allowedLeads=restricted?new Map((await c.query(`SELECT id,profile FROM portal_leads WHERE id IN (SELECT value FROM JSON_TABLE(:p1,'$[*]' COLUMNS(value VARCHAR(191) PATH '$')) ids)`,[JSON.stringify([...new Set([...intents,...pending].flatMap(r=>r.leadId?[r.leadId]:[]))])])).rows.filter(r=>visible(r.profile)).map(r=>[r.id,r.profile])):null;
 const eligibleIntent=(r:typeof intents[number])=>!restricted||Boolean(r.leadId&&allowedLeads?.has(r.leadId));
 const scopedIntents=intents.filter(eligibleIntent),scopedPending=pending.filter(eligibleIntent);
 const opportunityRows=(await c.query(`SELECT op.id,op.level,op.created_at,op.sales_stage,canonical.id AS lead_id,canonical.profile,
  (SELECT JSON_ARRAYAGG(rel.record_id) FROM enrollment_customer_records rel WHERE rel.opportunity_id=op.id AND rel.kind='order') AS order_ids
  FROM enrollment_opportunities op JOIN portal_leads original ON original.id=op.lead_id
  JOIN portal_leads canonical ON canonical.id=COALESCE(NULLIF(original.profile->>'$.identityMergedInto','null'),original.id)
  WHERE op.created_at<=:p1 AND (:p2='' OR op.level=:p2)
   AND (:p3='' OR EXISTS(SELECT 1 FROM enrollment_customer_records rel JOIN enrollment_orders o ON o.id=rel.record_id JOIN enrollment_classes b ON b.id=o.class_id WHERE rel.opportunity_id=op.id AND rel.kind='order' AND b.data->>'$.format'=:p3)
    OR EXISTS(SELECT 1 FROM enrollment_application_intents i WHERE i.opportunity_id=op.id AND i.data->>'$.course.format'=:p3))`,[new Date(now),filter.level,filter.format])).rows.filter(r=>visible(r.profile));
 const allPending=finance?await readEnrollmentFinancePendingItems(c):null;
 const orderIds=[...new Set([...scopedIntents,...scopedPending].flatMap(r=>r.orderId?[r.orderId]:[]).concat(allPending?.map(r=>r.id)??[],opportunityRows.flatMap(r=>r.order_ids??[])))];
 const orderRows=(await c.query(`SELECT o.id,o.class_id,canonical.id AS lead_id,o.created_at,o.state,o.price,o.received,o.payment_due_at,o.data AS order_data,
  b.state AS class_state,b.data->>'$.recruitmentPausedAt' AS recruitment_paused_at,b.data->>'$.level' AS level,b.data->>'$.format' AS format,
  canonical.profile,${enrollmentFirstPaidSql('o',':p1')} AS paid_at,
  CASE WHEN o.state='awaiting_payment' AND o.received=0 AND o.payment_due_at<${classPaymentClock('b.')}
   AND (o.upload_expires_at IS NULL OR o.upload_expires_at<:p4) THEN 'expired' ELSE o.state END AS effective_state
  FROM enrollment_orders o JOIN enrollment_classes b ON b.id=o.class_id
  LEFT JOIN enrollment_customer_records r ON r.kind='order' AND r.record_id=o.id
  LEFT JOIN portal_leads original ON original.id=r.lead_id
  LEFT JOIN portal_leads canonical ON canonical.id=COALESCE(NULLIF(original.profile->>'$.identityMergedInto','null'),original.id)
  WHERE (:p5='' OR b.data->>'$.level'=:p5) AND (:p6='' OR b.data->>'$.format'=:p6)
   AND (o.created_at>=:p2 AND o.created_at<:p3 OR EXISTS(SELECT 1 FROM enrollment_notification_receipts n WHERE n.subject_id=o.id AND n.channel='email' AND n.payload->>'$.environment'=:p1 AND n.recorded_at>=:p2 AND n.recorded_at<:p3) OR EXISTS(SELECT 1 FROM portal_audit a WHERE a.action IN ('enrollment.order_access.observed','enrollment.order_access.recovered') AND a.data->>'$.orderId'=o.id AND a.data->>'$.environment'=:p1 AND a.created_at>=:p2 AND a.created_at<:p3) OR o.state IN ('awaiting_payment','partial','proof_review') OR
    o.id IN (SELECT value FROM JSON_TABLE(:p7,'$[*]' COLUMNS(value VARCHAR(191) PATH '$')) ids) OR
    EXISTS(SELECT 1 FROM crm_payment_analytics paid WHERE paid.environment=:p1 AND paid.kind='purchase' AND paid.project_id=CONCAT('enrollment:',o.id) AND paid.occurred_at>=:p2 AND paid.occurred_at<:p3))`,
 [environment,new Date(start),new Date(end),new Date(now),filter.level,filter.format,JSON.stringify(orderIds)])).rows.filter(r=>visible(r.profile));
 const guestRows=(await c.query(`SELECT s.id,s.kind,s.created_at,s.payload,canonical.id AS lead_id,canonical.profile
   FROM site_submissions s JOIN portal_leads original ON original.id=s.lead_id
   JOIN portal_leads canonical ON canonical.id=COALESCE(NULLIF(original.profile->>'$.identityMergedInto','null'),original.id)
   WHERE s.kind IN ('guest_waitlist','guest_preferences','guest_private') AND s.created_at<:p1
    AND (:p2='' OR s.payload->>'$.course.level'=:p2) AND (:p3='' OR s.payload->>'$.course.format'=:p3)
   ORDER BY s.created_at,s.id`,[new Date(end),filter.level,filter.format])).rows.filter(r=>visible(r.profile));
 // Retried receipts are aliases of one business submission; use its earliest actual creation.
 const interests=[...new Map(guestRows.slice().reverse().map(r=>[r.payload.recordId??r.id,{id:r.payload.recordId??r.id,kind:r.kind.slice(6),leadId:r.lead_id,createdAt:iso(r.created_at)!}])).values()];
 const filteredLeadIds=new Set([...scopedIntents,...scopedPending].flatMap(r=>r.leadId?[r.leadId]:[]));
 for(const r of interests)filteredLeadIds.add(r.leadId);
 for(const r of orderRows)if(r.lead_id)filteredLeadIds.add(r.lead_id);
 const progress=await readOrderProgress(c,orderRows.map(r=>({...r,state:r.effective_state})));
 const orders=orderRows.map(r=>({progress:progress.get(r.id),id:r.id,classId:r.class_id,createdAt:iso(r.created_at)!,paidAt:iso(r.paid_at),paidKnown:Boolean(r.paid_at)||['paid','recovered','refunding','refunded'].includes(r.state),state:r.effective_state,paymentDueAt:iso(r.payment_due_at)}));
 const customers=leadRows.rows.filter(r=>(r.profile?.enrollmentEmailPending!==true||r.profile?.enrollmentGuestSubmission===true)&&visible(r.profile)&&(!filter.level&&!filter.format||filteredLeadIds.has(r.id)))
  .map(r=>({id:r.id,createdAt:r.profile?.enrollmentQualifiedAt??iso(r.created_at)!,pending:r.profile?.identityLifecycle==='pending'}));
 // Aggregate identical uploads by order and digest, using the earliest actual upload time, not mail/Meta delivery.
 const proofRows=finance?(await c.query(`SELECT p.order_id,p.digest,MIN(p.created_at) AS at,canonical.profile,
  b.data->>'$.level' AS level,b.data->>'$.format' AS format
  FROM enrollment_proofs p JOIN enrollment_orders o ON o.id=p.order_id JOIN enrollment_classes b ON b.id=o.class_id
  LEFT JOIN enrollment_customer_records r ON r.kind='order' AND r.record_id=o.id
  LEFT JOIN portal_leads original ON original.id=r.lead_id
  LEFT JOIN portal_leads canonical ON canonical.id=COALESCE(NULLIF(original.profile->>'$.identityMergedInto','null'),original.id)
  WHERE p.created_at>=:p1 AND p.created_at<:p2 AND NOT EXISTS(SELECT 1 FROM enrollment_proofs earlier WHERE earlier.order_id=p.order_id AND earlier.digest=p.digest AND earlier.created_at<:p1)
   AND (:p3='' OR b.data->>'$.level'=:p3) AND (:p4='' OR b.data->>'$.format'=:p4)
  GROUP BY p.order_id,p.digest,canonical.profile,b.data
  HAVING MIN(p.created_at)>=:p1 AND MIN(p.created_at)<:p2`,[new Date(start),new Date(end),filter.level,filter.format])).rows.filter(r=>visible(r.profile)&&permittedRecord(actor,r.profile??{},'crm.payments.verify')):[];
 const contacts=followup?(await c.query(`SELECT t.id,t.lead_id,t.created_at,t.due_at,l.profile FROM followup_tasks t JOIN portal_leads l ON l.id=t.lead_id
  WHERE t.kind='consultation' AND t.status IN ('open','overdue') AND COALESCE(l.profile->>'$.identityLifecycle','')<>'pending' AND l.profile->>'$.identityMergedInto' IS NULL`)).rows.filter(r=>visible(r.profile)&&permittedRecord(actor,r.profile,'crm.followup')&&(!filter.level&&!filter.format||filteredLeadIds.has(r.lead_id))):[];
 const orderProfiles=new Map(orderRows.map(r=>[r.id,r.profile]));
 const financeItems=allPending?.filter(r=>orderProfiles.has(r.id)&&permittedRecord(actor,orderProfiles.get(r.id)??{},'crm.payments.verify')).map(r=>({id:r.transfer.id,orderId:r.id,at:r.proofAt,dueAt:r.reviewDueAt??null}))??null;
 const visibleOrderIds=JSON.stringify(orderRows.map(r=>r.id));
 const mailRows=(await c.query(`SELECT n.event_key,n.subject_id,n.recorded_at,n.state FROM enrollment_notification_receipts n
  WHERE n.channel='email' AND n.payload->>'$.environment'=:p1 AND n.payload->>'$.recoveryLink'='true'
   AND n.recorded_at>=:p2 AND n.recorded_at<:p3 AND JSON_CONTAINS(:p4,JSON_QUOTE(n.subject_id))`,[environment,new Date(start),new Date(end),visibleOrderIds])).rows;
 const recoveryRows=(await c.query(`SELECT a.action,a.data,a.created_at FROM portal_audit a
  WHERE a.action IN ('enrollment.order_access.observed','enrollment.order_access.recovered') AND a.data->>'$.environment'=:p1 AND a.data->>'$.version'='2'
   AND a.created_at>=:p2 AND a.created_at<:p3 AND JSON_CONTAINS(:p4,JSON_QUOTE(a.data->>'$.orderId'))`,[environment,new Date(start),new Date(end),visibleOrderIds])).rows;
 const recovery={messages:mailRows.map(r=>({id:r.event_key,orderId:r.subject_id,at:iso(r.recorded_at)!,state:r.state})),
  visits:recoveryRows.map(r=>({orderId:r.data.orderId,at:iso(r.created_at)!,outcome:r.action==='enrollment.order_access.recovered'?'recovered' as const:r.data.outcome==='expired'?'expired' as const:'arrived' as const}))};
 const opportunities=opportunityRows.map(r=>({id:r.id,leadId:r.lead_id,createdAt:iso(r.created_at)!,stage:r.sales_stage,orderIds:r.order_ids??[]}));
 const report=summarizeSalesDaily({customers,interests,opportunities,recovery,intents:scopedIntents,pendingIntents:scopedPending,orders,
  proofs:proofRows.map(r=>({id:r.digest,orderId:r.order_id,at:iso(r.at)!})),contacts:contacts.map(r=>({id:r.id,leadId:r.lead_id,at:iso(r.created_at),dueAt:iso(r.due_at)})),finance:financeItems},start,end,now,finance);
 if(!followup)report.backlog.firstContact=null;
 return report;
}

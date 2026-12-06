-- PREPARATION ONLY. Run manually on the independently confirmed production connection.
-- Read-only structural checks generated from the exact target commit's guest schema contract.
-- Every definition_matches must be 1. This does not replace full startup/read-only business QA.
START TRANSACTION READ ONLY;
SELECT DATABASE() AS database_name,VERSION() AS mysql_version,CURRENT_USER() AS executor,UTC_TIMESTAMP(6) AS checked_at_utc;
WITH expected(tbl,col,typ,nullable,def,coll) AS (
SELECT 'enrollment_guest_order_access','environment','varchar(8)','NO',NULL,'utf8mb4_0900_bin'
UNION ALL
SELECT 'enrollment_guest_order_access','order_id','char(36)','NO',NULL,'utf8mb4_0900_bin'
UNION ALL
SELECT 'enrollment_guest_order_access','visitor_digest','varchar(64)','NO',NULL,'utf8mb4_0900_bin'
UNION ALL
SELECT 'enrollment_guest_order_access','expires_at','datetime(6)','NO',NULL,NULL
UNION ALL
SELECT 'enrollment_guest_order_access','created_at','datetime(6)','NO',NULL,NULL
UNION ALL
SELECT 'enrollment_email_attempts','environment','varchar(8)','NO',NULL,'utf8mb4_0900_bin'
UNION ALL
SELECT 'enrollment_email_attempts','id','char(36)','NO',NULL,'utf8mb4_0900_bin'
UNION ALL
SELECT 'enrollment_email_attempts','email','varchar(254)','NO',NULL,'utf8mb4_0900_bin'
UNION ALL
SELECT 'enrollment_email_attempts','visitor_digest','varchar(64)','YES',NULL,'utf8mb4_0900_bin'
UNION ALL
SELECT 'enrollment_email_attempts','intent_id','char(36)','YES',NULL,'utf8mb4_0900_bin'
UNION ALL
SELECT 'enrollment_email_attempts','purpose','varchar(8)','NO',NULL,'utf8mb4_0900_bin'
UNION ALL
SELECT 'enrollment_email_attempts','delivery_state','varchar(16)','NO',NULL,'utf8mb4_0900_bin'
UNION ALL
SELECT 'enrollment_email_attempts','verification_state','varchar(16)','NO',NULL,'utf8mb4_0900_bin'
UNION ALL
SELECT 'enrollment_email_attempts','attempts','int unsigned','NO','0',NULL
UNION ALL
SELECT 'enrollment_email_attempts','requested_at','datetime(6)','NO',NULL,NULL
UNION ALL
SELECT 'enrollment_email_attempts','expires_at','datetime(6)','YES',NULL,NULL
UNION ALL
SELECT 'enrollment_email_attempts','resend_at','datetime(6)','YES',NULL,NULL
UNION ALL
SELECT 'enrollment_email_attempts','last_verification_at','datetime(6)','YES',NULL,NULL
UNION ALL
SELECT 'enrollment_email_attempts','verified_at','datetime(6)','YES',NULL,NULL
UNION ALL
SELECT 'enrollment_application_intents','opportunity_id','char(36)','YES',NULL,'utf8mb4_0900_bin'
UNION ALL
SELECT 'enrollment_opportunities','learner_name','varchar(120)','YES',NULL,'utf8mb4_0900_bin'
)
SELECT e.tbl,e.col,c.column_type AS actual_type,c.is_nullable AS actual_nullable,
 c.collation_name AS actual_collation,
 (c.column_name IS NOT NULL AND LOWER(c.column_type)=e.typ AND c.is_nullable=e.nullable
  AND (LOWER(c.column_default) <=> e.def) AND (e.coll IS NULL OR c.collation_name=e.coll)) AS definition_matches
FROM expected e LEFT JOIN information_schema.columns c
 ON c.table_schema=DATABASE() AND c.table_name=e.tbl AND c.column_name=e.col ORDER BY e.tbl,e.col;

WITH expected(tbl,idx,nu,cols) AS (
SELECT 'enrollment_guest_order_access','PRIMARY',0,'environment,order_id,visitor_digest'
UNION ALL
SELECT 'enrollment_guest_order_access','guest_visitor',1,'environment,visitor_digest,expires_at'
UNION ALL
SELECT 'enrollment_email_attempts','PRIMARY',0,'environment,id'
UNION ALL
SELECT 'enrollment_email_attempts','email_attempt_contact',1,'environment,email,requested_at'
UNION ALL
SELECT 'enrollment_email_attempts','email_attempt_visitor',1,'environment,visitor_digest,requested_at'
), actual AS (
 SELECT table_name,index_name,MAX(non_unique) AS nu,GROUP_CONCAT(column_name ORDER BY seq_in_index) AS cols,COUNT(sub_part) AS prefixes
 FROM information_schema.statistics WHERE table_schema=DATABASE()
 AND table_name IN ('enrollment_guest_order_access','enrollment_email_attempts') GROUP BY table_name,index_name
)
SELECT e.tbl,e.idx,a.cols AS actual_columns,
 (a.index_name IS NOT NULL AND a.nu=e.nu AND a.cols=e.cols AND a.prefixes=0) AS definition_matches
FROM expected e LEFT JOIN actual a ON a.table_name=e.tbl AND a.index_name=e.idx ORDER BY e.tbl,e.idx;

SELECT table_name,engine FROM information_schema.tables WHERE table_schema=DATABASE()
 AND table_name IN ('enrollment_guest_order_access','enrollment_email_attempts');
SELECT id,version,enabled,effective_at,config->>'$.event' AS event_name,
 config->'$.channels' AS channels,config->>'$.group' AS group_id,config->'$.groupIds' AS group_ids
FROM notification_rules WHERE id IN (
 'enrollment.email_verified','enrollment.order_created','enrollment.proof_received',
 'lead.created','handoff.requested','booking.requested','enrollment.requested',
 'assessment.completed','conversation.reactivated','task.overdue','ai.failed','notification.failed','conversation.updated') ORDER BY id;
SELECT id,value->>'$.enabled' AS enabled,value->>'$.mode' AS mode,
 value->>'$.revision' AS revision,value->>'$.liveAfter' AS live_after
FROM portal_settings WHERE id IN ('lark_delivery:prod','lark_personal_channel') ORDER BY id;
SELECT action,COUNT(*) AS audit_rows FROM portal_audit WHERE action IN (
 'schema.guest_enrollment_v2','schema.reporting_views_v1','schema.reporting_views_v2',
 'configuration.enrollment_notifications_v1','configuration.notification_routes_v1') GROUP BY action ORDER BY action;

-- Verify definitions separately against R1/R2. The following fingerprints are for before/after comparison only.
SELECT table_name,security_type,SHA2(view_definition,256) AS view_definition_sha256
FROM information_schema.views WHERE table_schema=DATABASE() AND table_name IN (
 'rpt_daily_leads','rpt_daily_conversations','rpt_daily_chat_replies','rpt_daily_intents',
 'rpt_daily_orders','rpt_daily_payments','rpt_daily_cash','rpt_daily_ga_traffic',
 'rpt_daily_ga_funnel','rpt_daily_notifications','rpt_daily_mail') ORDER BY table_name;
-- These statements intentionally fail if required reporting views were not installed.
SELECT business_date,registered,customers FROM rpt_daily_leads LIMIT 0;
SELECT business_date,conversations,with_customer FROM rpt_daily_conversations LIMIT 0;
SELECT business_date,replies,failed FROM rpt_daily_chat_replies LIMIT 0;
SELECT business_date,submitted,verified,ordered FROM rpt_daily_intents LIMIT 0;
SELECT business_date,orders FROM rpt_daily_orders LIMIT 0;
SELECT business_date,paid FROM rpt_daily_payments LIMIT 0;
SELECT business_date,kind,amount,movements FROM rpt_daily_cash LIMIT 0;
SELECT business_date,sessions FROM rpt_daily_ga_traffic LIMIT 0;
SELECT business_date,landed,viewed_class,started,reserved,saved_proof FROM rpt_daily_ga_funnel LIMIT 0;
SELECT business_date,jobs FROM rpt_daily_notifications LIMIT 0;
SELECT business_date,messages,external FROM rpt_daily_mail LIMIT 0;
-- All rows counted by a delivery view should be represented exactly once across its groups.
SELECT (SELECT COALESCE(SUM(jobs),0) FROM rpt_daily_notifications) AS view_jobs,
 (SELECT COUNT(*) FROM notification_jobs WHERE state IN ('accepted','failed','unknown','cancelled','simulated')) AS table_jobs;
SELECT (SELECT COALESCE(SUM(messages),0) FROM rpt_daily_mail) AS view_messages,
 (SELECT COUNT(*) FROM enrollment_mail_attempts WHERE state IN ('accepted','rejected','unknown','simulated')) AS table_messages;
ROLLBACK;

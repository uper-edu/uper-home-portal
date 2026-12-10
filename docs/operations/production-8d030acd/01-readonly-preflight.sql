-- PREPARATION ONLY. Manually run only after confirming the production connection.
-- SELECTs only inside a read-only transaction. No secrets, contacts, hashes or event payloads.
-- Stop at the first error. Do not concatenate this file with any mutation increment.
START TRANSACTION READ ONLY;
SELECT DATABASE() AS database_name, VERSION() AS mysql_version,
       CURRENT_USER() AS executor, UTC_TIMESTAMP(6) AS checked_at_utc,
       @@session.time_zone AS session_timezone;

SELECT version,state FROM trial_schema_versions ORDER BY version;

SELECT table_name,table_type,engine
FROM information_schema.tables
WHERE table_schema=DATABASE() AND table_name IN (
 'portal_leads','enrollment_orders','enrollment_opportunities',
 'enrollment_application_intents','enrollment_intent_customers',
 'enrollment_guest_order_access','enrollment_email_attempts',
 'enrollment_mail_attempts','enrollment_receipts','enrollment_refund_payments',
 'enrollment_refund_returns','notification_rules','rule_versions',
 'notification_channels','notification_jobs','portal_audit','portal_settings',
 'meta_conversion_consents','meta_conversion_touches','meta_conversion_events','meta_conversion_attempts',
 'rpt_daily_leads','rpt_daily_conversations','rpt_daily_chat_replies','rpt_daily_intents',
 'rpt_daily_orders','rpt_daily_payments','rpt_daily_cash','rpt_daily_ga_traffic',
 'rpt_daily_ga_funnel','rpt_daily_notifications','rpt_daily_mail')
ORDER BY table_name;

SELECT table_name,column_name,LOWER(column_type) AS column_type,is_nullable,
       column_default,collation_name
FROM information_schema.columns WHERE table_schema=DATABASE() AND (
 table_name IN ('enrollment_guest_order_access','enrollment_email_attempts') OR
 (table_name='enrollment_application_intents' AND column_name='opportunity_id') OR
 (table_name='enrollment_opportunities' AND column_name='learner_name'))
ORDER BY table_name,ordinal_position;

SELECT table_name,index_name,MAX(non_unique) AS non_unique,
       GROUP_CONCAT(column_name ORDER BY seq_in_index) AS columns_in_order,
       COUNT(sub_part) AS prefix_column_count
FROM information_schema.statistics
WHERE table_schema=DATABASE() AND table_name IN ('enrollment_guest_order_access','enrollment_email_attempts')
GROUP BY table_name,index_name ORDER BY table_name,index_name;

SELECT action,COUNT(*) AS audit_rows,MIN(created_at) AS first_at,MAX(created_at) AS last_at
FROM portal_audit WHERE action IN (
 'schema.enrollment_intents_v1','schema.guest_enrollment_v2',
 'schema.reporting_views_v1','schema.reporting_views_v2',
 'configuration.enrollment_notifications_v1','configuration.notification_routes_v1')
GROUP BY action ORDER BY action;

-- No full config JSON: webhook and credentials must never be returned.
SELECT id,version,enabled,effective_at,
 config->>'$.event' AS event_name,config->'$.channels' AS channels,
 config->>'$.group' AS group_id,config->'$.groupIds' AS group_ids,
 config->>'$.requiresRoutingReview' AS requires_routing_review,
 config->>'$.deleted' AS deleted
FROM notification_rules WHERE id IN (
 'enrollment.email_verified','enrollment.order_created','enrollment.proof_received',
 'lead.created','handoff.requested','booking.requested','enrollment.requested',
 'assessment.completed','conversation.reactivated','task.overdue','ai.failed',
 'notification.failed','conversation.updated') ORDER BY id;

SELECT id,config->>'$.mode' AS mode,
 config->>'$.systemManaged' AS system_managed,config->>'$.deleted' AS deleted
FROM notification_channels WHERE COALESCE(config->>'$.deleted','false')<>'true'
ORDER BY id;

SELECT id,value->>'$.enabled' AS enabled,value->>'$.mode' AS mode,
 value->>'$.revision' AS revision,value->>'$.liveAfter' AS live_after
FROM portal_settings WHERE id IN ('lark_delivery:prod','lark_personal_channel') ORDER BY id;

SELECT id,value->>'$.datasetId' AS dataset_id,
 COALESCE(CHAR_LENGTH(value->>'$.testEventCode'),0)>0 AS has_test_event_code
FROM portal_settings WHERE id='meta_conversions_v1:prod';

-- Any pending/sending/unknown job for an actually affected N2 rule blocks N2 execution.
SELECT rule_id,channel,state,COUNT(*) AS jobs
FROM notification_jobs WHERE rule_id IN (
 'lead.created','handoff.requested','booking.requested','enrollment.requested',
 'assessment.completed','conversation.reactivated','task.overdue','ai.failed',
 'notification.failed','conversation.updated')
GROUP BY rule_id,channel,state ORDER BY rule_id,channel,state;

SELECT channel,state,COUNT(*) AS jobs FROM notification_jobs
GROUP BY channel,state ORDER BY channel,state;
SELECT environment,state,COUNT(*) AS attempts FROM enrollment_mail_attempts
GROUP BY environment,state ORDER BY environment,state;
SELECT environment,event_name,state,reason,COUNT(*) AS events FROM meta_conversion_events
WHERE environment='prod' GROUP BY environment,event_name,state,reason
ORDER BY event_name,state,reason;

-- Aggregate baseline only. Compare at an agreed write-free time or explain normal business changes.
SELECT 'customers' AS object_name,COUNT(*) AS records FROM portal_leads
UNION ALL SELECT 'opportunities',COUNT(*) FROM enrollment_opportunities
UNION ALL SELECT 'intents',COUNT(*) FROM enrollment_application_intents
UNION ALL SELECT 'orders',COUNT(*) FROM enrollment_orders;
SELECT 'received' AS kind,COUNT(*) AS records,COALESCE(SUM(amount),0) AS amount_idr FROM enrollment_receipts
UNION ALL SELECT 'refunded',COUNT(*),COALESCE(SUM(amount),0) FROM enrollment_refund_payments
UNION ALL SELECT 'refund_returns',COUNT(*),COALESCE(SUM(amount),0) FROM enrollment_refund_returns;

SELECT trigger_name,event_object_table,action_timing,event_manipulation
FROM information_schema.triggers WHERE event_object_schema=DATABASE()
 AND event_object_table IN ('notification_rules','rule_versions','portal_audit');
ROLLBACK;

-- MANUAL ONLY. No startup or deployment execution. MySQL 8. Read-only reporting views; no table, row or account change.
-- Business metric layer for Grafana: daily aggregates by Jakarta business date (UTC+7), no customer names, emails or phones.
-- Definitions mirror the CRM operations dashboard (server/portal/operationsDashboard.ts) and enrollment intent reporting.
-- Created by the application account so mysqldump backups restore the views with the same definer.
SELECT DATABASE() AS target_database,@uper_expected_environment AS target_environment,CURRENT_USER() AS executor;
DO CASE WHEN @uper_expected_database IS NOT NULL AND BINARY @uper_expected_database=BINARY DATABASE() AND @uper_expected_environment='test' AND VERSION() REGEXP '^8[.]' AND VERSION() NOT LIKE '%MariaDB%' THEN 0 ELSE JSON_EXTRACT('Verify database, environment and MySQL 8 before running', '$') END;
SET @uper_reporting_sql_file='v20261205162903_reporting_views.sql';
DO CASE WHEN EXISTS(SELECT 1 FROM trial_schema_versions WHERE version=20 AND state='ready')
  AND (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND engine='InnoDB' AND table_name IN
    ('portal_leads','conversations','messages','enrollment_application_intents','enrollment_orders','enrollment_classes',
     'enrollment_record_attribution','enrollment_notification_receipts','enrollment_receipts','enrollment_refund_payments',
     'enrollment_refund_returns','portal_settings','portal_audit'))=13
  AND NOT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name LIKE 'rpt\_%' AND table_type<>'VIEW')
  THEN 0 ELSE JSON_EXTRACT('Expected ready v20 with enrollment intents and no rpt_ base tables; stop and review', '$') END;

-- New customers registered, by entry point. customers excludes records later merged into another identity.
CREATE OR REPLACE SQL SECURITY DEFINER VIEW rpt_daily_leads AS
SELECT DATE(l.created_at + INTERVAL 7 HOUR) AS business_date,
  COALESCE(NULLIF(l.profile->>'$.entryPoint','null'),'unknown') AS entry_point,
  COUNT(*) AS registered,
  COUNT(CASE WHEN COALESCE(NULLIF(l.profile->>'$.identityMergedInto','null'),'')='' THEN 1 END) AS customers
FROM portal_leads l GROUP BY business_date,entry_point;

-- AI consultations, dated by the visitor's first message.
CREATE OR REPLACE SQL SECURITY DEFINER VIEW rpt_daily_conversations AS
SELECT DATE(f.first_at + INTERVAL 7 HOUR) AS business_date,c.source,
  COUNT(*) AS conversations,COUNT(c.lead_id) AS with_customer
FROM (SELECT conversation_id,MIN(created_at) AS first_at FROM messages WHERE role='user' GROUP BY conversation_id) f
JOIN conversations c ON c.id=f.conversation_id GROUP BY business_date,c.source;

-- AI replies and replies where every model failed.
CREATE OR REPLACE SQL SECURITY DEFINER VIEW rpt_daily_chat_replies AS
SELECT DATE(created_at + INTERVAL 7 HOUR) AS business_date,
  COUNT(*) AS replies,COUNT(CASE WHEN status='failed' THEN 1 END) AS failed
FROM messages WHERE role='assistant' AND status IN ('completed','failed') GROUP BY business_date;

-- Enrollment applications (including before email verification) by submission date; superseded ones excluded.
CREATE OR REPLACE SQL SECURITY DEFINER VIEW rpt_daily_intents AS
SELECT environment,DATE(created_at + INTERVAL 7 HOUR) AS business_date,
  COUNT(*) AS submitted,COUNT(verified_at) AS verified,COUNT(order_id) AS ordered
FROM enrollment_application_intents WHERE state<>'superseded' GROUP BY environment,business_date;

-- Orders by creation date; entry as on the dashboard (chat and WhatsApp hand-offs override the landing entry).
CREATE OR REPLACE SQL SECURITY DEFINER VIEW rpt_daily_orders AS
SELECT DATE(o.created_at + INTERVAL 7 HOUR) AS business_date,
  CASE WHEN a.attribution->>'$.via' IN ('ai_chat','whatsapp') THEN a.attribution->>'$.via'
    ELSE COALESCE(NULLIF(a.attribution->>'$.entry','null'),'unknown') END AS entry,
  COALESCE(b.data->>'$.level','') AS level,COALESCE(b.data->>'$.format','') AS format,
  COUNT(*) AS orders
FROM enrollment_orders o JOIN enrollment_classes b ON b.id=o.class_id
LEFT JOIN enrollment_record_attribution a ON a.kind='order' AND a.record_id=o.id
GROUP BY business_date,entry,level,format;

-- Orders by the date of their first payment confirmation email.
CREATE OR REPLACE SQL SECURITY DEFINER VIEW rpt_daily_payments AS
SELECT DATE(p.paid_at + INTERVAL 7 HOUR) AS business_date,p.level,p.format,COUNT(*) AS paid
FROM (SELECT o.id,COALESCE(b.data->>'$.level','') AS level,COALESCE(b.data->>'$.format','') AS format,MIN(n.recorded_at) AS paid_at
  FROM enrollment_orders o JOIN enrollment_classes b ON b.id=o.class_id
  JOIN enrollment_notification_receipts n ON n.subject_id=o.id AND n.channel='email' AND n.kind IN ('payment_confirmed','payment_and_opening')
  GROUP BY o.id,level,format) p
GROUP BY business_date,p.level,p.format;

-- Cash movements (IDR): received, refunded, returned. Net = received - refunded + returned.
CREATE OR REPLACE SQL SECURITY DEFINER VIEW rpt_daily_cash AS
SELECT DATE(t.created_at + INTERVAL 7 HOUR) AS business_date,t.kind,
  COALESCE(b.data->>'$.level','') AS level,COALESCE(b.data->>'$.format','') AS format,
  SUM(t.amount) AS amount,COUNT(*) AS movements
FROM (SELECT r.order_id,r.created_at,r.amount,'received' AS kind FROM enrollment_receipts r
  UNION ALL SELECT p.order_id,p.created_at,p.amount,'refunded' FROM enrollment_refund_payments p
  UNION ALL SELECT p.order_id,t.created_at,t.amount,'returned' FROM enrollment_refund_returns t
    JOIN enrollment_refund_payments p ON p.reference=t.refund_reference) t
JOIN enrollment_orders o ON o.id=t.order_id JOIN enrollment_classes b ON b.id=o.class_id
GROUP BY business_date,t.kind,level,format;

-- GA sessions from the existing daily GA4 sync.
CREATE OR REPLACE SQL SECURITY DEFINER VIEW rpt_daily_ga_traffic AS
SELECT SUBSTRING_INDEX(SUBSTRING_INDEX(s.id,':',2),':',-1) AS environment,
  CAST(s.value->>'$.date' AS DATE) AS business_date,CAST(s.value->>'$.sessions' AS UNSIGNED) AS sessions
FROM portal_settings s WHERE s.id LIKE 'ga\_traffic\_v1:%';

-- GA enrollment funnel steps from the existing daily BigQuery sync; a synced day without campaigns reports zeros.
CREATE OR REPLACE SQL SECURITY DEFINER VIEW rpt_daily_ga_funnel AS
SELECT SUBSTRING_INDEX(SUBSTRING_INDEX(s.id,':',2),':',-1) AS environment,
  CAST(s.value->>'$.date' AS DATE) AS business_date,
  COALESCE(SUM(f.landed),0) AS landed,COALESCE(SUM(f.viewed_class),0) AS viewed_class,COALESCE(SUM(f.started),0) AS started,
  COALESCE(SUM(f.reserved),0) AS reserved,COALESCE(SUM(f.saved_proof),0) AS saved_proof
FROM portal_settings s LEFT JOIN JSON_TABLE(s.value,'$.campaigns[*]' COLUMNS(
  landed INT PATH '$.landed',viewed_class INT PATH '$.viewedClass',started INT PATH '$.started',
  reserved INT PATH '$.reserved',saved_proof INT PATH '$.savedProof')) f ON TRUE
WHERE s.id LIKE 'ga\_enrollment\_funnel\_v1:%' GROUP BY environment,business_date;

DO CASE WHEN (SELECT COUNT(*) FROM information_schema.views WHERE table_schema=DATABASE() AND table_name IN
  ('rpt_daily_leads','rpt_daily_conversations','rpt_daily_chat_replies','rpt_daily_intents','rpt_daily_orders',
   'rpt_daily_payments','rpt_daily_cash','rpt_daily_ga_traffic','rpt_daily_ga_funnel'))=9 THEN 0
  ELSE JSON_EXTRACT('Reporting views incomplete; stop and review', '$') END;

INSERT INTO portal_audit(actor,action,data) SELECT 'manual-sql','schema.reporting_views_v1',JSON_OBJECT('file',@uper_reporting_sql_file,
  'environment',@uper_expected_environment,'views',9,'tableChanges',0) WHERE NOT EXISTS(SELECT 1 FROM portal_audit WHERE action='schema.reporting_views_v1');

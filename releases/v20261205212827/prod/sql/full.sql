-- MANUAL ONLY. No startup or deployment execution. MySQL 8. Read-only reporting views; no table, row or account change.
-- Delivery reporting for Grafana: notification jobs and enrollment mail attempts per Jakarta business date (UTC+7).
-- Same final states as the portal metrics uper.notification.deliveries and uper.mail.deliveries; no recipients or content.
-- Created by the application account so mysqldump backups restore the views with the same definer.
SELECT DATABASE() AS target_database,@uper_expected_environment AS target_environment,CURRENT_USER() AS executor;
DO CASE WHEN @uper_expected_database IS NOT NULL AND BINARY @uper_expected_database=BINARY DATABASE() AND @uper_expected_environment='prod' AND VERSION() REGEXP '^8[.]' AND VERSION() NOT LIKE '%MariaDB%' THEN 0 ELSE JSON_EXTRACT('Verify database, environment and MySQL 8 before running', '$') END;
SET @uper_reporting_sql_file='v20261205212828_reporting_views_delivery.sql';
DO CASE WHEN EXISTS(SELECT 1 FROM portal_audit WHERE action='schema.reporting_views_v1')
  AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND (
    (table_name='notification_jobs' AND column_name IN ('channel','state','due_at','completed_at')) OR
    (table_name='enrollment_mail_attempts' AND column_name IN ('environment','account','is_external','started_ms','state'))))=9
  AND NOT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE()
    AND table_name IN ('rpt_daily_notifications','rpt_daily_mail') AND table_type<>'VIEW')
  THEN 0 ELSE JSON_EXTRACT('Expected reporting views v1 and the delivery tables; stop and review', '$') END;

-- Finished notification jobs (Lark, in-app) by completion date, channel and final state.
-- Jobs cancelled before any attempt have no completion time and are dated by when they were due.
CREATE OR REPLACE SQL SECURITY DEFINER VIEW rpt_daily_notifications AS
SELECT DATE(COALESCE(completed_at,due_at) + INTERVAL 7 HOUR) AS business_date,channel,state AS result,COUNT(*) AS jobs
FROM notification_jobs WHERE state IN ('accepted','failed','unknown','cancelled','simulated')
GROUP BY business_date,channel,state;

-- Finished enrollment mail attempts by start date, sender mailbox and final state; external counts attempts to outside recipients.
CREATE OR REPLACE SQL SECURITY DEFINER VIEW rpt_daily_mail AS
SELECT environment,DATE(TIMESTAMPADD(SECOND,started_ms DIV 1000 + 25200,TIMESTAMP'1970-01-01 00:00:00')) AS business_date,
  account,state AS result,COUNT(*) AS messages,COUNT(CASE WHEN is_external THEN 1 END) AS external
FROM enrollment_mail_attempts WHERE state IN ('accepted','rejected','unknown','simulated')
GROUP BY environment,business_date,account,state;

DO CASE WHEN (SELECT COUNT(*) FROM information_schema.views WHERE table_schema=DATABASE() AND table_name IN
  ('rpt_daily_notifications','rpt_daily_mail'))=2 THEN 0
  ELSE JSON_EXTRACT('Delivery reporting views incomplete; stop and review', '$') END;

INSERT INTO portal_audit(actor,action,data) SELECT 'manual-sql','schema.reporting_views_v2',JSON_OBJECT('file',@uper_reporting_sql_file,
  'environment',@uper_expected_environment,'views',2,'tableChanges',0) WHERE NOT EXISTS(SELECT 1 FROM portal_audit WHERE action='schema.reporting_views_v2');

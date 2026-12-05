-- MANUAL ONLY. Stop on the first error; ROLLBACK on any failure. No startup/deployment execution.
-- Adds only missing policies; preserves existing policy state, channels, credentials and history.
SELECT DATABASE() AS target_database,@uper_expected_environment AS target_environment;
DO CASE WHEN @uper_expected_database IS NOT NULL AND BINARY @uper_expected_database=BINARY DATABASE() AND @uper_expected_environment='test' AND VERSION() REGEXP '^8[.]' AND VERSION() NOT LIKE '%MariaDB%' THEN 0 ELSE JSON_EXTRACT('Verify target database and test environment on MySQL 8','$') END;
DO CASE WHEN EXISTS(SELECT 1 FROM trial_schema_versions WHERE version=20 AND state='ready')
 AND (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND engine='InnoDB' AND table_name IN ('notification_rules','rule_versions','notification_channels','portal_audit','enrollment_application_intents','enrollment_intent_customers'))=6
 AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND ((table_name='notification_rules' AND column_name IN ('id','version','config','enabled','effective_at')) OR (table_name='rule_versions' AND column_name IN ('id','version','config')) OR (table_name='notification_channels' AND column_name IN ('id','config')) OR (table_name='portal_audit' AND column_name IN ('actor','action','data'))))=13
 AND NOT EXISTS(SELECT 1 FROM information_schema.triggers WHERE event_object_schema=DATABASE() AND event_object_table IN ('notification_rules','rule_versions','portal_audit')) THEN 0 ELSE JSON_EXTRACT('Expected ready v20 and notification/intent schema without mutation triggers','$') END;
SET @uper_notice_events=CAST('["enrollment.email_verified","enrollment.order_created","enrollment.proof_received"]' AS JSON);
SET @uper_notice_config=CAST('{"calendarMode":"inherit","channels":["lark_group"],"recipient":"managers","sources":[],"tiers":[],"states":[],"timing":"immediate","delayMinutes":0,"digestTime":"18:00","businessOnly":true,"dedupeMinutes":0,"retries":[1,5,15],"template":"{{event}} · {{name}} · {{owner}} · {{due}}","timezone":"Asia/Jakarta","start":"09:00","end":"20:00","days":[1,2,3,4,5,6],"maxPerHour":100,"language":"en"}' AS JSON);
START TRANSACTION;
SELECT id FROM access_state WHERE id='policy' FOR UPDATE;
SELECT id FROM notification_channels WHERE COALESCE(config->>'$.deleted','false')<>'true' AND (id='lark-group-default' OR config->>'$.systemManaged'='true') FOR UPDATE;
SET @uper_notice_group_count=(SELECT COUNT(*) FROM notification_channels WHERE COALESCE(config->>'$.deleted','false')<>'true' AND (id='lark-group-default' OR config->>'$.systemManaged'='true'));
DO CASE WHEN @uper_notice_group_count=1 THEN 0 ELSE JSON_EXTRACT('Exactly one existing system group required; review the destination explicitly','$') END;
SET @uper_notice_group=(SELECT id FROM notification_channels WHERE COALESCE(config->>'$.deleted','false')<>'true' AND (id='lark-group-default' OR config->>'$.systemManaged'='true') LIMIT 1);
SELECT id FROM notification_rules WHERE id IN ('enrollment.email_verified','enrollment.order_created','enrollment.proof_received') FOR UPDATE;
DO CASE WHEN NOT EXISTS(SELECT 1 FROM notification_rules r JOIN JSON_TABLE(@uper_notice_events,'$[*]' COLUMNS(event_name VARCHAR(191) PATH '$')) e ON e.event_name=r.id WHERE NOT(r.config->>'$.event' <=> r.id))
 AND NOT EXISTS(SELECT 1 FROM rule_versions v JOIN JSON_TABLE(@uper_notice_events,'$[*]' COLUMNS(event_name VARCHAR(191) PATH '$')) e ON e.event_name=v.id WHERE NOT EXISTS(SELECT 1 FROM notification_rules r WHERE r.id=v.id)) THEN 0 ELSE JSON_EXTRACT('Reserved rule identity conflict or retired policy; no recreation or overwrite','$') END;
SET @uper_notice_added=COALESCE((SELECT JSON_ARRAYAGG(e.event_name) FROM JSON_TABLE(@uper_notice_events,'$[*]' COLUMNS(event_name VARCHAR(191) PATH '$')) e WHERE NOT EXISTS(SELECT 1 FROM notification_rules r WHERE r.id=e.event_name)),JSON_ARRAY());
INSERT INTO notification_rules(id,version,config,enabled,effective_at)
 SELECT e.event_name,1,JSON_MERGE_PATCH(@uper_notice_config,JSON_OBJECT('event',e.event_name,'group',@uper_notice_group,'groupIds',JSON_ARRAY(@uper_notice_group))),TRUE,UTC_TIMESTAMP(6)
 FROM JSON_TABLE(@uper_notice_events,'$[*]' COLUMNS(event_name VARCHAR(191) PATH '$')) e WHERE JSON_CONTAINS(@uper_notice_added,JSON_QUOTE(e.event_name));
INSERT INTO rule_versions(id,version,config) SELECT r.id,1,r.config FROM notification_rules r WHERE JSON_CONTAINS(@uper_notice_added,JSON_QUOTE(r.id));
INSERT INTO portal_audit(actor,action,data)
 SELECT 'manual-sql','configuration.enrollment_notifications_v1',JSON_OBJECT('file','v20261205050507_enrollment_notifications.sql','environment','test','added',@uper_notice_added,'groupId',@uper_notice_group,'historicalReplay',FALSE) WHERE JSON_LENGTH(@uper_notice_added)>0;
COMMIT;
SELECT JSON_LENGTH(@uper_notice_added) AS inserted_policies,@uper_notice_added AS added_ids;

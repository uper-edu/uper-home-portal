-- MANUAL ONLY. Stop on the first error; ROLLBACK on any failure. No startup/deployment execution.
-- Adds the owner's in-app channel to the two saved enrollment order/proof policies.
-- dev never adds a Lark route: the existing group selection is kept and no personal Lark message is introduced.
-- Keeps enabled state, groups, schedule, language, credentials, queued jobs and history. Nothing is replayed.
SELECT DATABASE() AS target_database,@uper_expected_environment AS target_environment;
DO CASE WHEN @uper_expected_database IS NOT NULL AND BINARY @uper_expected_database=BINARY DATABASE() AND @uper_expected_environment='dev' AND VERSION() REGEXP '^8[.]' AND VERSION() NOT LIKE '%MariaDB%' THEN 0 ELSE JSON_EXTRACT('Verify target database and dev environment on MySQL 8','$') END;
DO CASE WHEN EXISTS(SELECT 1 FROM trial_schema_versions WHERE version=20 AND state='ready')
 AND (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND engine='InnoDB' AND table_name IN ('notification_rules','rule_versions','portal_audit'))=3
 AND NOT EXISTS(SELECT 1 FROM information_schema.triggers WHERE event_object_schema=DATABASE() AND event_object_table IN ('notification_rules','rule_versions','portal_audit')) THEN 0 ELSE JSON_EXTRACT('Expected ready v20 notification tables without mutation triggers','$') END;
START TRANSACTION;
SELECT id FROM notification_rules WHERE id IN ('enrollment.order_created','enrollment.proof_received') FOR UPDATE;
-- A surviving policy must carry its own event. Missing, retired or conflicting rows are never created or repaired here.
DO CASE WHEN NOT EXISTS(SELECT 1 FROM notification_rules r WHERE r.id IN ('enrollment.order_created','enrollment.proof_received') AND COALESCE(r.config->>'$.deleted','false')<>'true' AND NOT(r.config->>'$.event' <=> r.id)) THEN 0 ELSE JSON_EXTRACT('Rule identity conflict; review explicitly','$') END;
-- Only an untouched group-only route qualifies. A route that still needs review stops the script instead of being overwritten.
DO CASE WHEN NOT EXISTS(SELECT 1 FROM notification_rules r WHERE r.id IN ('enrollment.order_created','enrollment.proof_received') AND COALESCE(r.config->>'$.deleted','false')<>'true' AND r.config->'$.channels'=JSON_ARRAY('lark_group') AND (COALESCE(r.config->>'$.requiresRoutingReview','false')='true' OR COALESCE(JSON_LENGTH(r.config->'$.teams'),0)>0)) THEN 0 ELSE JSON_EXTRACT('Group-only policy needs routing review; do not overwrite','$') END;
-- Custom channel choices, retired rules and already-updated routes make zero changes.
SET @uper_owner_changes=COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('id',r.id,'version',r.version,'enabled',r.enabled,'before',r.config,'after',JSON_MERGE_PATCH(r.config,JSON_OBJECT('channels',JSON_ARRAY('inapp','lark_group'),'recipient','owner'))))
 FROM notification_rules r WHERE r.id IN ('enrollment.order_created','enrollment.proof_received') AND COALESCE(r.config->>'$.deleted','false')<>'true' AND r.config->>'$.event'=r.id AND r.config->'$.channels'=JSON_ARRAY('lark_group')),JSON_ARRAY());
DO CASE WHEN NOT EXISTS(SELECT 1 FROM rule_versions v JOIN JSON_TABLE(@uper_owner_changes,'$[*]' COLUMNS(rule_id VARCHAR(191) PATH '$.id',old_version INT PATH '$.version',before_config JSON PATH '$.before')) c ON v.id=c.rule_id AND v.version=c.old_version WHERE v.config<>c.before_config) THEN 0 ELSE JSON_EXTRACT('Current version history conflicts with saved policy','$') END;
INSERT INTO rule_versions(id,version,config) SELECT c.rule_id,c.old_version,c.before_config FROM JSON_TABLE(@uper_owner_changes,'$[*]' COLUMNS(rule_id VARCHAR(191) PATH '$.id',old_version INT PATH '$.version',before_config JSON PATH '$.before')) c WHERE NOT EXISTS(SELECT 1 FROM rule_versions v WHERE v.id=c.rule_id AND v.version=c.old_version);
UPDATE notification_rules r JOIN JSON_TABLE(@uper_owner_changes,'$[*]' COLUMNS(rule_id VARCHAR(191) PATH '$.id',old_version INT PATH '$.version',after_config JSON PATH '$.after')) c ON r.id=c.rule_id AND r.version=c.old_version SET r.config=c.after_config,r.version=c.old_version+1,r.effective_at=UTC_TIMESTAMP(6);
INSERT INTO rule_versions(id,version,config) SELECT c.rule_id,c.old_version+1,c.after_config FROM JSON_TABLE(@uper_owner_changes,'$[*]' COLUMNS(rule_id VARCHAR(191) PATH '$.id',old_version INT PATH '$.version',after_config JSON PATH '$.after')) c;
INSERT INTO portal_audit(actor,action,data) SELECT 'manual-sql','configuration.enrollment_owner_notices_v1',JSON_OBJECT('file','v20261209155407_enrollment_owner_notices.sql','environment','dev','changes',CAST(@uper_owner_changes AS JSON),'historicalReplay',FALSE) WHERE JSON_LENGTH(@uper_owner_changes)>0;
COMMIT;
SELECT JSON_LENGTH(@uper_owner_changes) AS updated_policies,CAST(@uper_owner_changes AS JSON) AS changes;

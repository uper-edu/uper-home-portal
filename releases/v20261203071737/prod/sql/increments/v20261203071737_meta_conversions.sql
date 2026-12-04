-- MANUAL ONLY. No startup/deployment execution. MySQL 8, v20 ready.
-- Set @uper_expected_database and @uper_expected_environment independently before execution.
SELECT DATABASE() AS target_database, @uper_expected_environment AS target_environment;
DO CASE WHEN @uper_expected_database IS NOT NULL AND BINARY @uper_expected_database=BINARY DATABASE()
 AND @uper_expected_environment='prod' AND VERSION() REGEXP '^8[.]' AND VERSION() NOT LIKE '%MariaDB%'
 THEN 0 ELSE JSON_EXTRACT('Verify database, environment and MySQL 8 before running', '$') END;
DO CASE WHEN EXISTS(SELECT 1 FROM trial_schema_versions WHERE version=20 AND state='ready')
 AND EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='integration_credentials' AND engine='InnoDB')
 THEN 0 ELSE JSON_EXTRACT('Expected ready v20 integration credential schema', '$') END;

DO CASE WHEN NOT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='meta_conversion_consents')
 OR ((SELECT engine FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='meta_conversion_consents')='InnoDB'
 AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='meta_conversion_consents')=10
 AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='meta_conversion_consents' AND ((column_name='environment' AND LOWER(column_type)='varchar(8)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='id' AND LOWER(column_type)='varchar(36)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='token_hash' AND LOWER(column_type)='varchar(64)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='choice' AND LOWER(column_type)='varchar(16)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='policy_version' AND LOWER(column_type)='varchar(32)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='accepted_at' AND LOWER(column_type)='datetime(6)' AND is_nullable='YES' AND column_default IS NULL) OR (column_name='expires_at' AND LOWER(column_type)='datetime(6)' AND is_nullable='NO' AND column_default IS NULL) OR (column_name='payload' AND LOWER(column_type)='text' AND is_nullable='YES' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='updated_at' AND LOWER(column_type)='datetime(6)' AND is_nullable='NO' AND column_default IS NULL) OR (column_name='actor_key' AND LOWER(column_type)='varchar(64)' AND is_nullable='YES' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin')))=10)
 THEN 0 ELSE JSON_EXTRACT('Incompatible meta_conversion_consents; stop and review', '$') END;
CREATE TABLE IF NOT EXISTS meta_conversion_consents (
  `environment` varchar(8) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `id` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `token_hash` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `choice` varchar(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `policy_version` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `accepted_at` datetime(6) NULL,
  `expires_at` datetime(6) NOT NULL,
  `payload` text CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  `updated_at` datetime(6) NOT NULL,
  `actor_key` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  PRIMARY KEY (`environment`,`id`),
  UNIQUE KEY `meta_consent_token` (`environment`,`token_hash`),
  KEY `meta_consent_expiry` (`environment`,`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
DO CASE WHEN EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='meta_conversion_consents' AND index_name='PRIMARY' GROUP BY index_name HAVING MAX(non_unique)=0 AND GROUP_CONCAT(column_name ORDER BY seq_in_index)='environment,id' AND COUNT(sub_part)=0) THEN 0 ELSE JSON_EXTRACT('Incompatible meta_conversion_consents index PRIMARY', '$') END;
DO CASE WHEN EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='meta_conversion_consents' AND index_name='meta_consent_token' GROUP BY index_name HAVING MAX(non_unique)=0 AND GROUP_CONCAT(column_name ORDER BY seq_in_index)='environment,token_hash' AND COUNT(sub_part)=0) THEN 0 ELSE JSON_EXTRACT('Incompatible meta_conversion_consents index meta_consent_token', '$') END;
DO CASE WHEN EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='meta_conversion_consents' AND index_name='meta_consent_expiry' GROUP BY index_name HAVING MAX(non_unique)=1 AND GROUP_CONCAT(column_name ORDER BY seq_in_index)='environment,expires_at' AND COUNT(sub_part)=0) THEN 0 ELSE JSON_EXTRACT('Incompatible meta_conversion_consents index meta_consent_expiry', '$') END;

DO CASE WHEN NOT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='meta_conversion_touches')
 OR ((SELECT engine FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='meta_conversion_touches')='InnoDB'
 AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='meta_conversion_touches')=11
 AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='meta_conversion_touches' AND ((column_name='environment' AND LOWER(column_type)='varchar(8)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='id' AND LOWER(column_type)='varchar(36)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='business_kind' AND LOWER(column_type)='varchar(16)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='business_id' AND LOWER(column_type)='varchar(191)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='lead_id' AND LOWER(column_type)='varchar(191)' AND is_nullable='YES' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='first_source' AND LOWER(column_type)='json' AND is_nullable='NO' AND column_default IS NULL) OR (column_name='last_source' AND LOWER(column_type)='json' AND is_nullable='NO' AND column_default IS NULL) OR (column_name='consent_id' AND LOWER(column_type)='varchar(36)' AND is_nullable='YES' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='payload' AND LOWER(column_type)='text' AND is_nullable='YES' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='created_at' AND LOWER(column_type)='datetime(6)' AND is_nullable='NO' AND column_default IS NULL) OR (column_name='updated_at' AND LOWER(column_type)='datetime(6)' AND is_nullable='NO' AND column_default IS NULL)))=11)
 THEN 0 ELSE JSON_EXTRACT('Incompatible meta_conversion_touches; stop and review', '$') END;
CREATE TABLE IF NOT EXISTS meta_conversion_touches (
  `environment` varchar(8) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `id` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `business_kind` varchar(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `business_id` varchar(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `lead_id` varchar(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  `first_source` json NOT NULL,
  `last_source` json NOT NULL,
  `consent_id` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  `payload` text CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  PRIMARY KEY (`environment`,`id`),
  UNIQUE KEY `meta_touch_business` (`environment`,`business_kind`,`business_id`),
  KEY `meta_touch_lead` (`environment`,`lead_id`),
  KEY `meta_touch_consent` (`environment`,`consent_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
DO CASE WHEN EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='meta_conversion_touches' AND index_name='PRIMARY' GROUP BY index_name HAVING MAX(non_unique)=0 AND GROUP_CONCAT(column_name ORDER BY seq_in_index)='environment,id' AND COUNT(sub_part)=0) THEN 0 ELSE JSON_EXTRACT('Incompatible meta_conversion_touches index PRIMARY', '$') END;
DO CASE WHEN EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='meta_conversion_touches' AND index_name='meta_touch_business' GROUP BY index_name HAVING MAX(non_unique)=0 AND GROUP_CONCAT(column_name ORDER BY seq_in_index)='environment,business_kind,business_id' AND COUNT(sub_part)=0) THEN 0 ELSE JSON_EXTRACT('Incompatible meta_conversion_touches index meta_touch_business', '$') END;
DO CASE WHEN EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='meta_conversion_touches' AND index_name='meta_touch_lead' GROUP BY index_name HAVING MAX(non_unique)=1 AND GROUP_CONCAT(column_name ORDER BY seq_in_index)='environment,lead_id' AND COUNT(sub_part)=0) THEN 0 ELSE JSON_EXTRACT('Incompatible meta_conversion_touches index meta_touch_lead', '$') END;
DO CASE WHEN EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='meta_conversion_touches' AND index_name='meta_touch_consent' GROUP BY index_name HAVING MAX(non_unique)=1 AND GROUP_CONCAT(column_name ORDER BY seq_in_index)='environment,consent_id' AND COUNT(sub_part)=0) THEN 0 ELSE JSON_EXTRACT('Incompatible meta_conversion_touches index meta_touch_consent', '$') END;

DO CASE WHEN NOT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='meta_conversion_events')
 OR ((SELECT engine FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='meta_conversion_events')='InnoDB'
 AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='meta_conversion_events')=18
 AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='meta_conversion_events' AND ((column_name='environment' AND LOWER(column_type)='varchar(8)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='id' AND LOWER(column_type)='varchar(64)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='event_name' AND LOWER(column_type)='varchar(32)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='business_key' AND LOWER(column_type)='varchar(191)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='touch_id' AND LOWER(column_type)='varchar(36)' AND is_nullable='YES' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='consent_id' AND LOWER(column_type)='varchar(36)' AND is_nullable='YES' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='generation' AND LOWER(column_type)='varchar(36)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='dataset_id' AND LOWER(column_type)='varchar(32)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='mode' AND LOWER(column_type)='varchar(16)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='occurred_at' AND LOWER(column_type)='datetime(6)' AND is_nullable='NO' AND column_default IS NULL) OR (column_name='state' AND LOWER(column_type)='varchar(16)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='reason' AND LOWER(column_type)='varchar(64)' AND is_nullable='YES' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='payload' AND LOWER(column_type)='text' AND is_nullable='YES' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='created_at' AND LOWER(column_type)='datetime(6)' AND is_nullable='NO' AND column_default IS NULL) OR (column_name='next_at' AND LOWER(column_type)='datetime(6)' AND is_nullable='NO' AND column_default IS NULL) OR (column_name='claimed_at' AND LOWER(column_type)='datetime(6)' AND is_nullable='YES' AND column_default IS NULL) OR (column_name='attempt_id' AND LOWER(column_type)='varchar(36)' AND is_nullable='YES' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='attempts' AND LOWER(column_type)='int unsigned' AND is_nullable='NO' AND column_default='0')))=18)
 THEN 0 ELSE JSON_EXTRACT('Incompatible meta_conversion_events; stop and review', '$') END;
CREATE TABLE IF NOT EXISTS meta_conversion_events (
  `environment` varchar(8) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `event_name` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `business_key` varchar(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `touch_id` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  `consent_id` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  `generation` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `dataset_id` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `mode` varchar(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `occurred_at` datetime(6) NOT NULL,
  `state` varchar(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `reason` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  `payload` text CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  `created_at` datetime(6) NOT NULL,
  `next_at` datetime(6) NOT NULL,
  `claimed_at` datetime(6) NULL,
  `attempt_id` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  `attempts` int unsigned NOT NULL DEFAULT 0,
  PRIMARY KEY (`environment`,`id`),
  UNIQUE KEY `meta_event_business` (`environment`,`event_name`,`business_key`),
  KEY `meta_event_due` (`environment`,`state`,`next_at`),
  KEY `meta_event_consent` (`environment`,`consent_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
DO CASE WHEN EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='meta_conversion_events' AND index_name='PRIMARY' GROUP BY index_name HAVING MAX(non_unique)=0 AND GROUP_CONCAT(column_name ORDER BY seq_in_index)='environment,id' AND COUNT(sub_part)=0) THEN 0 ELSE JSON_EXTRACT('Incompatible meta_conversion_events index PRIMARY', '$') END;
DO CASE WHEN EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='meta_conversion_events' AND index_name='meta_event_business' GROUP BY index_name HAVING MAX(non_unique)=0 AND GROUP_CONCAT(column_name ORDER BY seq_in_index)='environment,event_name,business_key' AND COUNT(sub_part)=0) THEN 0 ELSE JSON_EXTRACT('Incompatible meta_conversion_events index meta_event_business', '$') END;
DO CASE WHEN EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='meta_conversion_events' AND index_name='meta_event_due' GROUP BY index_name HAVING MAX(non_unique)=1 AND GROUP_CONCAT(column_name ORDER BY seq_in_index)='environment,state,next_at' AND COUNT(sub_part)=0) THEN 0 ELSE JSON_EXTRACT('Incompatible meta_conversion_events index meta_event_due', '$') END;
DO CASE WHEN EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='meta_conversion_events' AND index_name='meta_event_consent' GROUP BY index_name HAVING MAX(non_unique)=1 AND GROUP_CONCAT(column_name ORDER BY seq_in_index)='environment,consent_id' AND COUNT(sub_part)=0) THEN 0 ELSE JSON_EXTRACT('Incompatible meta_conversion_events index meta_event_consent', '$') END;

DO CASE WHEN NOT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='meta_conversion_attempts')
 OR ((SELECT engine FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='meta_conversion_attempts')='InnoDB'
 AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='meta_conversion_attempts')=8
 AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='meta_conversion_attempts' AND ((column_name='environment' AND LOWER(column_type)='varchar(8)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='id' AND LOWER(column_type)='varchar(36)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='event_id' AND LOWER(column_type)='varchar(64)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='started_at' AND LOWER(column_type)='datetime(6)' AND is_nullable='NO' AND column_default IS NULL) OR (column_name='finished_at' AND LOWER(column_type)='datetime(6)' AND is_nullable='YES' AND column_default IS NULL) OR (column_name='outcome' AND LOWER(column_type)='varchar(32)' AND is_nullable='NO' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin') OR (column_name='http_status' AND LOWER(column_type)='int unsigned' AND is_nullable='YES' AND column_default IS NULL) OR (column_name='reason' AND LOWER(column_type)='varchar(64)' AND is_nullable='YES' AND column_default IS NULL AND collation_name='utf8mb4_0900_bin')))=8)
 THEN 0 ELSE JSON_EXTRACT('Incompatible meta_conversion_attempts; stop and review', '$') END;
CREATE TABLE IF NOT EXISTS meta_conversion_attempts (
  `environment` varchar(8) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `id` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `event_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `started_at` datetime(6) NOT NULL,
  `finished_at` datetime(6) NULL,
  `outcome` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `http_status` int unsigned NULL,
  `reason` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  PRIMARY KEY (`environment`,`id`),
  KEY `meta_attempt_event` (`environment`,`event_id`,`started_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
DO CASE WHEN EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='meta_conversion_attempts' AND index_name='PRIMARY' GROUP BY index_name HAVING MAX(non_unique)=0 AND GROUP_CONCAT(column_name ORDER BY seq_in_index)='environment,id' AND COUNT(sub_part)=0) THEN 0 ELSE JSON_EXTRACT('Incompatible meta_conversion_attempts index PRIMARY', '$') END;
DO CASE WHEN EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='meta_conversion_attempts' AND index_name='meta_attempt_event' GROUP BY index_name HAVING MAX(non_unique)=1 AND GROUP_CONCAT(column_name ORDER BY seq_in_index)='environment,event_id,started_at' AND COUNT(sub_part)=0) THEN 0 ELSE JSON_EXTRACT('Incompatible meta_conversion_attempts index meta_attempt_event', '$') END;

START TRANSACTION;
INSERT INTO portal_settings(id,value)
SELECT CONCAT('meta_conversions_v1:',@uper_expected_environment),JSON_OBJECT('revision',1,'enabled',false,'mode','simulation','datasetId','','testEventCode','','generation','','enabledAt',NULL,'policyVersion','2026-12-03')
WHERE NOT EXISTS(SELECT 1 FROM portal_settings WHERE id=CONCAT('meta_conversions_v1:',@uper_expected_environment));
INSERT INTO portal_audit(actor,action,data)
SELECT 'manual-sql','schema.meta_conversions_v1',JSON_OBJECT('file','v20261203071737_meta_conversions.sql','environment',@uper_expected_environment)
WHERE NOT EXISTS(SELECT 1 FROM portal_audit WHERE actor='manual-sql' AND action='schema.meta_conversions_v1' AND data->>'$.environment'=@uper_expected_environment);
COMMIT;

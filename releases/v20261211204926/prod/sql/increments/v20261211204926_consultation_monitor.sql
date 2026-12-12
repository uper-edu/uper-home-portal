-- Manual only. Verify the target first. No history is populated.
SELECT DATABASE() AS target_database,@uper_expected_environment AS target_environment;
DO CASE WHEN @uper_expected_database IS NOT NULL AND BINARY @uper_expected_database=BINARY DATABASE()
 AND @uper_expected_environment='prod' AND VERSION() REGEXP '^8[.]' AND VERSION() NOT LIKE '%MariaDB%'
 AND EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='consultation_records')
 THEN 0 ELSE JSON_EXTRACT('Verify database, environment and consultation schema','$') END;
CREATE TABLE IF NOT EXISTS consultation_monitor_calls (
 environment VARCHAR(8) NOT NULL,id CHAR(36) NOT NULL,channel VARCHAR(12) NOT NULL,
 conversation_id VARCHAR(191) NOT NULL,message_id VARCHAR(191) NOT NULL,mode VARCHAR(16) NOT NULL,
 outcome VARCHAR(12) NOT NULL,created_at DATETIME(6) NOT NULL,provider VARCHAR(32) NOT NULL,
 model VARCHAR(100) NOT NULL,provider_role VARCHAR(12) NOT NULL,purpose VARCHAR(40) NOT NULL,
 status VARCHAR(12) NOT NULL,error_code VARCHAR(64),elapsed_ms INT UNSIGNED NOT NULL,
 input_tokens INT UNSIGNED,output_tokens INT UNSIGNED,
 PRIMARY KEY(environment,id),KEY monitor_calls_period(environment,channel,created_at),
 KEY monitor_calls_thread(environment,channel,conversation_id,message_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE IF NOT EXISTS consultation_monitor_reviews (
 environment VARCHAR(8) NOT NULL,channel VARCHAR(12) NOT NULL,conversation_id VARCHAR(191) NOT NULL,
 message_id VARCHAR(191) NOT NULL,reviewer VARCHAR(191) NOT NULL,request_id CHAR(36) NOT NULL,
 verdict VARCHAR(12) NOT NULL,categories JSON NOT NULL,note VARCHAR(1000) NOT NULL,created_at DATETIME(6) NOT NULL,
 PRIMARY KEY(environment,channel,conversation_id,message_id),
 UNIQUE KEY monitor_review_request(environment,reviewer,request_id),
 KEY monitor_reviews_period(environment,channel,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
DO CASE WHEN (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='consultation_monitor_calls')=17
 AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='consultation_monitor_reviews')=10
 AND EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='consultation_monitor_calls' AND index_name='monitor_calls_period' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='environment,channel,created_at')
 AND EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='consultation_monitor_reviews' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='environment,channel,conversation_id,message_id')
 THEN 0 ELSE JSON_EXTRACT('Incompatible monitoring schema','$') END;
INSERT INTO portal_audit(actor,action,data)
 SELECT 'manual-sql','schema.consultation-monitor.20261211204926',JSON_OBJECT('environment','prod')
 WHERE NOT EXISTS(SELECT 1 FROM portal_audit WHERE actor='manual-sql' AND action='schema.consultation-monitor.20261211204926' AND data->>'$.environment'='prod');

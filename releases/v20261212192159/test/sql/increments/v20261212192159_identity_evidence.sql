SELECT DATABASE() AS target_database;
SET @identity_timeout = @@SESSION.lock_wait_timeout;
SET SESSION lock_wait_timeout = 5;
SET @identity_shape = DATABASE() = 'uper_trial_home_rebuild_20261127'
 AND (SELECT GROUP_CONCAT(column_name ORDER BY ordinal_position)
      FROM information_schema.key_column_usage
      WHERE table_schema = DATABASE() AND table_name = 'identity_candidates'
        AND constraint_name = 'PRIMARY') = 'visitor_id,candidate_id'
 AND (SELECT COUNT(*) FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'identity_candidates'
        AND column_name IN ('lead_id','decision')) = 2
 AND (SELECT COUNT(*) FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'portal_audit'
        AND column_name IN ('actor','action','data')) = 3;
SELECT COUNT(*), COALESCE(SUM(constraint_name = 'identity_candidates_ibfk_1'
    AND referenced_table_schema = DATABASE() AND referenced_table_name = 'visitor_sessions'
    AND referenced_column_name = 'id' AND ordinal_position = 1),0)
INTO @visitor_keys, @legacy_keys
FROM information_schema.key_column_usage
WHERE table_schema = DATABASE() AND table_name = 'identity_candidates'
  AND column_name = 'visitor_id' AND referenced_table_name IS NOT NULL;
SET @single_key = (SELECT COUNT(*) FROM information_schema.key_column_usage
 WHERE table_schema = DATABASE() AND table_name = 'identity_candidates'
 AND constraint_name = 'identity_candidates_ibfk_1') = 1;
SET @identity_sql = CASE
 WHEN @identity_shape AND @visitor_keys = 0 THEN 'SELECT 0 AS already_compatible'
 WHEN @identity_shape AND @visitor_keys = 1 AND @legacy_keys = 1 AND @single_key
 THEN 'ALTER TABLE identity_candidates DROP FOREIGN KEY identity_candidates_ibfk_1, ALGORITHM=INPLACE, LOCK=NONE'
 ELSE 'SELECT * FROM information_schema.ERROR_unexpected_identity_schema_or_database' END;
PREPARE identity_stmt FROM @identity_sql;
EXECUTE identity_stmt;
DEALLOCATE PREPARE identity_stmt;
SET SESSION lock_wait_timeout = @identity_timeout;
INSERT INTO portal_audit(actor,action,data)
SELECT 'manual-sql','identity.channel_evidence',JSON_OBJECT('file','v20261212192159_identity_evidence.sql','environment','test')
WHERE @identity_shape AND @legacy_keys = 1 AND @visitor_keys = 1 AND @single_key
 AND NOT EXISTS (SELECT 1 FROM information_schema.key_column_usage
  WHERE table_schema = DATABASE() AND table_name = 'identity_candidates'
    AND column_name = 'visitor_id' AND referenced_table_name IS NOT NULL);
SHOW CREATE TABLE identity_candidates;

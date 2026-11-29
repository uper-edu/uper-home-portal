-- MANUAL ONLY. Ready v20 database after releases/v20-production/sql/v20261129111720_existing_v20_business_import.sql.
-- Load the private input written by `releases/v20-production/scripts/credential-transfer.mjs seal` into the SAME fresh mysql
-- client first (it holds ciphertext sealed with the target keyring, never plaintext). Set
-- @uper_expected_database independently, @uper_environment and @uper_credential_direction
-- ('forward' or 'reverse'). Use a batch client without --force; any error stops and rolls back.
-- Forward only fills empty credential slots and an absent Lark application setting. Reverse removes exactly
-- what this import wrote while it is unchanged. No other configuration, delivery mode or queue is touched.
DO CASE WHEN @uper_expected_database IS NOT NULL
  AND BINARY @uper_expected_database = BINARY DATABASE()
  AND VERSION() REGEXP '^8[.]' AND VERSION() NOT LIKE '%MariaDB%'
  AND BINARY @uper_environment IN ('dev','test','prod')
  AND BINARY @uper_credential_direction IN ('forward','reverse')
  AND REGEXP_LIKE(@uper_credential_digest,'^[0-9a-f]{64}$','c')
  THEN 0 ELSE JSON_EXTRACT('Verify MySQL 8, target database, environment, direction and the loaded private credential input', '$') END;

SET @uper_credential_lock=CONCAT('uper:credential-import:',LEFT(SHA2(DATABASE(),256),48));
DO CASE WHEN GET_LOCK(@uper_credential_lock,0)=1
  THEN 0 ELSE JSON_EXTRACT('Another credential import session holds the database lock', '$') END;

DELIMITER //
CREATE PROCEDURE uper_credential_import_20261129113110()
SQL SECURITY INVOKER
COMMENT 'uper:credential-import:20261129113110'
main: BEGIN
  DECLARE v_marker_id VARCHAR(64) DEFAULT 'credential_import_20261129113110';
  DECLARE v_marker JSON;
  DECLARE v_items INT;
  DECLARE v_settings INT;
  DECLARE v_count INT;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF (SELECT COUNT(*) FROM trial_schema_versions WHERE version BETWEEN 1 AND 20 AND state='ready')<>20
    OR EXISTS(SELECT 1 FROM trial_schema_versions WHERE version>20 OR state<>'ready') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='The target must be a clean ready v20 database';
  END IF;
  SELECT COUNT(*) INTO v_items FROM uper_credential_import;
  SELECT COUNT(*) INTO v_settings FROM uper_credential_settings;
  IF v_items=0 OR EXISTS(SELECT 1 FROM uper_credential_import WHERE BINARY environment<>BINARY @uper_environment
      OR kind NOT IN ('ai','lark-app','smtp') OR NOT (state->>'$.managed' <=> 'true') OR NOT (state->>'$.revision' <=> '1')
      OR NOT REGEXP_LIKE(COALESCE(state->>'$.active.sealed',''),'^[A-Za-z0-9_-]{1,40}[.][A-Za-z0-9_-]{16}[.][A-Za-z0-9_-]{22}[.][A-Za-z0-9_-]+$','c')
      OR NOT REGEXP_LIKE(COALESCE(state->>'$.active.target',''),'^[0-9a-f]{64}$','c')) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='The loaded private credential input does not match this target';
  END IF;
  IF EXISTS(SELECT 1 FROM uper_credential_settings WHERE BINARY id<>BINARY CONCAT('lark_application:',@uper_environment)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Unexpected setting in the private credential input';
  END IF;

  START TRANSACTION;
  SET v_marker=(SELECT value FROM portal_settings WHERE id=v_marker_id FOR UPDATE);

  IF BINARY @uper_credential_direction='reverse' THEN
    IF v_marker IS NULL THEN
      COMMIT;
      LEAVE main;
    END IF;
    IF NOT (v_marker->>'$.digest' <=> @uper_credential_digest) OR NOT (v_marker->>'$.environment' <=> @uper_environment) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Reverse requires the same private credential input that was applied';
    END IF;
    SELECT COUNT(*) INTO v_count FROM integration_credentials c JOIN uper_credential_import i
      ON i.environment=c.environment AND i.kind=c.kind AND i.resource=c.resource AND i.state=c.state;
    IF v_count<>v_items THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Imported credentials were changed after the import; manage them in system administration';
    END IF;
    SELECT COUNT(*) INTO v_count FROM portal_settings p JOIN uper_credential_settings i ON i.id=p.id AND i.value=p.value;
    IF v_count<>v_settings THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='The imported Lark application setting was changed; manual review required';
    END IF;
    DELETE c FROM integration_credentials c JOIN uper_credential_import i
      ON i.environment=c.environment AND i.kind=c.kind AND i.resource=c.resource;
    DELETE FROM portal_settings WHERE id IN (SELECT id FROM uper_credential_settings);
    DELETE FROM portal_settings WHERE id=v_marker_id;
    INSERT INTO portal_audit(actor,action,data) VALUES('manual-sql','access.integration.transfer_revert',
      JSON_OBJECT('batch','20261129113110','digest',@uper_credential_digest,'environment',@uper_environment,'items',v_items));
    COMMIT;
    LEAVE main;
  END IF;

  IF v_marker IS NOT NULL THEN
    IF NOT (v_marker->>'$.digest' <=> @uper_credential_digest) OR NOT (v_marker->>'$.environment' <=> @uper_environment) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='The database already holds a different credential import';
    END IF;
    COMMIT;
    LEAVE main;
  END IF;

  -- Only empty slots: absent, or the empty state {"revision": 0} written when an administrator opens a slot.
  SELECT COUNT(*) INTO v_count FROM integration_credentials c JOIN uper_credential_import i
    ON i.environment=c.environment AND i.kind=c.kind AND i.resource=c.resource
    WHERE NOT (c.state=JSON_OBJECT('revision',0));
  IF v_count>0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='A target credential slot is already configured; manage it in system administration';
  END IF;
  -- SMTP credentials need the enrollment mail account written by the business import.
  SELECT COUNT(*) INTO v_count FROM uper_credential_import i WHERE i.kind='smtp' AND NOT EXISTS(
    SELECT 1 FROM enrollment_mail_configuration m WHERE BINARY m.environment=BINARY @uper_environment
      AND JSON_CONTAINS(JSON_EXTRACT(m.config,'$.accounts[*].address'),JSON_QUOTE(i.resource)));
  IF v_count>0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Import the enrollment mail accounts before their SMTP credentials';
  END IF;
  IF EXISTS(SELECT 1 FROM portal_settings p JOIN uper_credential_settings i USING(id)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='The Lark application setting already exists; manage it in system administration';
  END IF;

  DELETE c FROM integration_credentials c JOIN uper_credential_import i
    ON i.environment=c.environment AND i.kind=c.kind AND i.resource=c.resource;
  INSERT INTO integration_credentials(environment,kind,resource,state)
    SELECT environment,kind,resource,state FROM uper_credential_import;
  INSERT INTO portal_settings(id,value) SELECT id,value FROM uper_credential_settings;
  INSERT INTO portal_audit(actor,action,data)
    SELECT 'manual-sql','access.integration.transfer',JSON_OBJECT('kind',kind,'resource',resource,
      'version',state->>'$.active.id','batch','20261129113110') FROM uper_credential_import;
  INSERT INTO portal_settings(id,value) VALUES(v_marker_id,JSON_OBJECT('batch','20261129113110',
    'digest',@uper_credential_digest,'environment',@uper_environment,'items',v_items,'settings',v_settings));
  COMMIT;
END//
DELIMITER ;
CALL uper_credential_import_20261129113110();
DROP PROCEDURE uper_credential_import_20261129113110;
DO RELEASE_LOCK(@uper_credential_lock);

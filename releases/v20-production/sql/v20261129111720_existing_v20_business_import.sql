-- MANUAL ONLY. Existing database upgraded by the 95eea57 v18 -> v20 batch (structure, delivery and
-- system presets completed) and the Threads step, with application and worker stopped.
-- Load the private input from releases/v20-production/scripts/prepare-business-import.mts into the SAME fresh mysql client
-- first. Set @uper_expected_database independently, @uper_environment and @uper_import_direction
-- ('forward' or 'reverse'). Use a batch client without --force; any error stops and rolls back.
--
-- DECLARED CHANGES TO EXISTING DATA (approved 2026-11-29): unedited and unreferenced HSK standard preset
-- courses (presetKey hsk_standard_v1, revision 1) are DELETED so the catalog matches company test, which
-- runs without them; each deletion is audited as course.delete. The CMS collection trendingPrograms is
-- replaced; missing crm_leader grants are added; the enrollment mail accounts and pools are filled
-- while the reviewed delivery mode is kept. Before-images are kept in the import marker.
-- Reverse is only allowed while no enrollment business record exists and imported rows are unchanged.
DO CASE WHEN @uper_expected_database IS NOT NULL
  AND BINARY @uper_expected_database = BINARY DATABASE()
  AND VERSION() REGEXP '^8[.]' AND VERSION() NOT LIKE '%MariaDB%'
  AND BINARY @uper_environment IN ('dev','test','prod')
  AND BINARY @uper_import_direction IN ('forward','reverse')
  AND REGEXP_LIKE(@uper_import_digest,'^[0-9a-f]{64}$','c')
  THEN 0 ELSE JSON_EXTRACT('Verify MySQL 8, target database, environment, direction and the loaded private import', '$') END;

SET @uper_import_lock=CONCAT('uper:business-import:',LEFT(SHA2(DATABASE(),256),40));
DO CASE WHEN GET_LOCK(@uper_import_lock,0)=1
  THEN 0 ELSE JSON_EXTRACT('Another business import session holds the database lock', '$') END;

SET SESSION sql_mode=CONCAT_WS(',',NULLIF(@@SESSION.sql_mode,''),'NO_BACKSLASH_ESCAPES');
DELIMITER //
CREATE PROCEDURE uper_business_import_20261129111720()
SQL SECURITY INVOKER
COMMENT 'uper:business-import:20261129111720'
main: BEGIN
  DECLARE v_marker_id VARCHAR(64) DEFAULT 'business_import_v20_20261129111720';
  DECLARE v_marker JSON;
  DECLARE v_run VARCHAR(191);
  DECLARE v_at VARCHAR(32);
  DECLARE v_count INT;
  DECLARE v_expected INT;
  DECLARE v_before JSON;
  DECLARE v_leader JSON;
  DECLARE v_leader_after JSON;
  DECLARE v_leader_changed BOOLEAN;
  DECLARE v_import_grants JSON;
  DECLARE v_items JSON;
  DECLARE v_items_text LONGTEXT;
  DECLARE v_mail JSON;
  DECLARE v_mail_after JSON;
  DECLARE v_counts JSON;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  -- Structure and release-batch gates.
  IF (SELECT COUNT(*) FROM trial_schema_versions WHERE version BETWEEN 1 AND 20 AND state='ready')<>20
    OR EXISTS(SELECT 1 FROM trial_schema_versions WHERE version>20 OR state<>'ready') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='The target must be a clean ready v20 database';
  END IF;
  SET v_run=(SELECT data->>'$.run' FROM portal_audit WHERE actor='manual-sql' AND action='release.v18v20.begin' ORDER BY id DESC LIMIT 1);
  IF v_run IS NULL
    OR NOT EXISTS(SELECT 1 FROM portal_audit WHERE actor='manual-sql' AND action='release.v18v20.delivery' AND data->>'$.run'=v_run)
    OR NOT EXISTS(SELECT 1 FROM portal_audit WHERE actor='manual-sql' AND action='release.v18v20.seed' AND data->>'$.run'=v_run)
    OR EXISTS(SELECT 1 FROM portal_audit WHERE actor='manual-sql' AND action='release.v18v20.reverting' AND data->>'$.run'=v_run) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Complete the v18 to v20 structure, delivery and system preset steps first';
  END IF;
  IF (SELECT COUNT(*) FROM uper_import_enrollment_mail_configuration WHERE BINARY environment=BINARY @uper_environment)<>1
    OR (SELECT COUNT(*) FROM uper_import_access_roles WHERE id IN ('academic_admin','crm_leader'))<>2
    OR (SELECT COUNT(*) FROM uper_import_cms_collections WHERE name='trendingPrograms')<>1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='The loaded private import does not match this target';
  END IF;
  SET v_at=CONCAT(DATE_FORMAT(UTC_TIMESTAMP(3),'%Y-%m-%dT%H:%i:%s.'),LPAD(MICROSECOND(UTC_TIMESTAMP(3)) DIV 1000,3,'0'),'Z');

  START TRANSACTION;
  SET v_marker=(SELECT value FROM portal_settings WHERE id=v_marker_id FOR UPDATE);

  IF BINARY @uper_import_direction='reverse' THEN
    IF v_marker IS NULL THEN
      IF EXISTS(SELECT 1 FROM enrollment_classes) OR EXISTS(SELECT 1 FROM access_roles WHERE id='academic_admin') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='No import marker, but imported-looking data exists; manual review required';
      END IF;
      COMMIT;
      LEAVE main;
    END IF;
    IF NOT (v_marker->>'$.digest' <=> @uper_import_digest) OR NOT (v_marker->>'$.environment' <=> @uper_environment) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Reverse requires the same private import that was applied';
    END IF;
    IF EXISTS(SELECT 1 FROM enrollment_assisted_applications) OR EXISTS(SELECT 1 FROM enrollment_class_openings)
      OR EXISTS(SELECT 1 FROM enrollment_customer_records) OR EXISTS(SELECT 1 FROM enrollment_demands)
      OR EXISTS(SELECT 1 FROM enrollment_email_challenges) OR EXISTS(SELECT 1 FROM enrollment_email_sessions)
      OR EXISTS(SELECT 1 FROM enrollment_interest_events) OR EXISTS(SELECT 1 FROM enrollment_mail_attempts)
      OR EXISTS(SELECT 1 FROM enrollment_mail_bindings) OR EXISTS(SELECT 1 FROM enrollment_notification_receipts)
      OR EXISTS(SELECT 1 FROM enrollment_opportunities) OR EXISTS(SELECT 1 FROM enrollment_opportunity_progress)
      OR EXISTS(SELECT 1 FROM enrollment_orders) OR EXISTS(SELECT 1 FROM enrollment_payment_credits)
      OR EXISTS(SELECT 1 FROM enrollment_proofs) OR EXISTS(SELECT 1 FROM enrollment_receipts)
      OR EXISTS(SELECT 1 FROM enrollment_record_attribution) OR EXISTS(SELECT 1 FROM enrollment_refund_cases)
      OR EXISTS(SELECT 1 FROM enrollment_refund_payments) OR EXISTS(SELECT 1 FROM enrollment_refund_returns)
      OR EXISTS(SELECT 1 FROM enrollment_transfer_invitations) OR EXISTS(SELECT 1 FROM enrollment_transfers)
      OR EXISTS(SELECT 1 FROM enrollment_vacancy_cycles) OR EXISTS(SELECT 1 FROM enrollment_waitlist)
      OR EXISTS(SELECT 1 FROM crm_users WHERE JSON_CONTAINS(roles,'"academic_admin"')) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Enrollment business data or academic role assignments exist; reverse is not allowed';
    END IF;

    -- Every imported or changed row must still equal what this import wrote.
    SET v_counts=v_marker->'$.counts';
    SELECT COUNT(*) INTO v_count FROM enrollment_classes c JOIN uper_import_enrollment_classes i
      ON i.id=c.id AND i.revision=c.revision AND i.state=c.state AND i.data=c.data;
    IF v_count<>v_counts->>'$.classes' OR (SELECT COUNT(*) FROM enrollment_classes)<>v_counts->>'$.classes' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Imported classes changed after the import; manual review required';
    END IF;
    SELECT COUNT(*) INTO v_count FROM crm_courses c JOIN uper_import_crm_courses i ON i.id=c.id AND i.revision=c.revision AND i.value=c.value;
    IF v_count<>v_counts->>'$.courses' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Imported courses changed after the import; manual review required';
    END IF;
    SELECT COUNT(*) INTO v_count FROM portal_settings p JOIN uper_import_portal_settings i ON i.id=p.id AND i.value=p.value;
    IF v_count<>v_counts->>'$.settings' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Imported settings changed after the import; manual review required';
    END IF;
    SELECT COUNT(*) INTO v_count FROM access_roles r JOIN uper_import_access_roles i
      ON i.id=r.id AND i.config=r.config AND i.revision=r.revision AND r.enabled=1 WHERE r.id='academic_admin';
    IF v_count<>1 OR NOT EXISTS(SELECT 1 FROM access_roles WHERE id='crm_leader'
        AND config=v_marker->'$.after.crmLeader' AND revision=v_marker->>'$.after.crmLeaderRevision')
      OR NOT EXISTS(SELECT 1 FROM cms_collections WHERE name='trendingPrograms'
        AND items=v_marker->'$.after.trending' AND revision=v_marker->>'$.before.trending.revision'+1)
      OR NOT EXISTS(SELECT 1 FROM enrollment_mail_configuration WHERE BINARY environment=BINARY @uper_environment
        AND config=v_marker->'$.after.mail' AND revision=1)
      OR EXISTS(SELECT 1 FROM JSON_TABLE(v_marker,'$.before.courses[*]' COLUMNS(id VARCHAR(191) PATH '$.id')) b
        JOIN crm_courses c ON c.id=b.id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Roles, CMS, mail or deleted course IDs changed after the import; manual review required';
    END IF;

    DELETE FROM enrollment_classes WHERE id IN (SELECT id FROM uper_import_enrollment_classes);
    DELETE FROM portal_settings WHERE id IN (SELECT id FROM uper_import_portal_settings);
    DELETE FROM crm_courses WHERE id IN (SELECT id FROM uper_import_crm_courses);
    DELETE FROM access_roles WHERE id='academic_admin';
    UPDATE access_roles SET config=v_marker->'$.before.crmLeader.config',
      revision=v_marker->>'$.before.crmLeader.revision' WHERE id='crm_leader';
    INSERT INTO crm_courses(id,revision,value)
      SELECT b.id,b.revision,b.value FROM JSON_TABLE(v_marker,'$.before.courses[*]' COLUMNS(
        id VARCHAR(191) PATH '$.id', revision INT PATH '$.revision', value JSON PATH '$.value')) b;
    UPDATE cms_collections SET items=v_marker->'$.before.trending.items',
      items_text=IF(JSON_TYPE(v_marker->'$.before.trending.itemsText')='NULL',NULL,v_marker->>'$.before.trending.itemsText'),
      revision=v_marker->>'$.before.trending.revision', updated_at=v_marker->>'$.before.trending.updatedAt'
      WHERE name='trendingPrograms';
    UPDATE enrollment_mail_configuration SET config=v_marker->'$.before.mail.config', revision=v_marker->>'$.before.mail.revision'
      WHERE BINARY environment=BINARY @uper_environment;
    DELETE FROM portal_settings WHERE id=v_marker_id;
    INSERT INTO portal_audit(actor,action,data) VALUES('manual-sql','business.import.revert',
      JSON_OBJECT('batch','20261129111720','digest',@uper_import_digest,'environment',@uper_environment,'counts',v_counts));
    COMMIT;
    LEAVE main;
  END IF;

  -- Forward. A repeated run with the same input changes nothing.
  IF v_marker IS NOT NULL THEN
    IF NOT (v_marker->>'$.digest' <=> @uper_import_digest) OR NOT (v_marker->>'$.environment' <=> @uper_environment) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='The database already holds a different business import';
    END IF;
    COMMIT;
    LEAVE main;
  END IF;

  IF EXISTS(SELECT 1 FROM enrollment_classes) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Enrollment classes already exist; the import needs an empty class list';
  END IF;
  IF EXISTS(SELECT 1 FROM crm_courses c JOIN uper_import_crm_courses i USING(id)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='An imported course ID already exists';
  END IF;
  IF EXISTS(SELECT 1 FROM crm_courses WHERE NOT (value->>'$.presetKey' <=> 'hsk_standard_v1') OR revision<>1
      OR JSON_LENGTH(value,'$.history')<>1 OR NOT (value->>'$.history[0].actor' <=> 'system')
      OR NOT (value->>'$.history[0].id' <=> CONCAT('system-initialize-',id))) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Existing courses were edited after initialization; manual review required';
  END IF;
  -- The application refuses to delete a course used by a template, class or quote snapshot. Mirror that,
  -- and additionally refuse any lead, fact or engagement that mentions an existing course ID.
  IF EXISTS(SELECT 1 FROM crm_courses c WHERE
      EXISTS(SELECT 1 FROM enrollment_classes e WHERE e.course_id=c.id)
      OR EXISTS(SELECT 1 FROM portal_settings s WHERE LEFT(s.id,20)='enrollment_template:' AND s.value->>'$.courseId'=c.id)
      OR EXISTS(SELECT 1 FROM crm_payment_ledgers l
        WHERE JSON_CONTAINS(l.value,JSON_OBJECT('priceSnapshot',JSON_OBJECT('courseId',c.id)),'$.projects'))
      OR EXISTS(SELECT 1 FROM portal_leads p WHERE LOCATE(CONCAT('"',c.id,'"'),CAST(p.profile AS CHAR))>0)
      OR EXISTS(SELECT 1 FROM crm_facts f WHERE LOCATE(CONCAT('"',c.id,'"'),CAST(f.data AS CHAR))>0)
      OR EXISTS(SELECT 1 FROM crm_engagements g WHERE LOCATE(CONCAT('"',c.id,'"'),CAST(g.data AS CHAR))>0)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='An existing course is in use; it cannot be deleted';
  END IF;
  IF EXISTS(SELECT 1 FROM portal_settings p JOIN uper_import_portal_settings i USING(id)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='An imported setting already exists';
  END IF;
  IF EXISTS(SELECT 1 FROM access_roles WHERE id='academic_admin')
    OR NOT EXISTS(SELECT 1 FROM access_roles WHERE id='crm_leader' AND enabled=1) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Unexpected academic_admin or crm_leader role state';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM cms_collections WHERE name='trendingPrograms')
    OR EXISTS(SELECT 1 FROM uper_import_cms_media_refs r LEFT JOIN cms_media m ON m.id=r.id WHERE m.id IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Trending programs or their referenced CMS media are missing in the target';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM enrollment_mail_configuration WHERE BINARY environment=BINARY @uper_environment
      AND revision=0 AND JSON_LENGTH(config)=1 AND JSON_CONTAINS_PATH(config,'all','$.delivery.mode','$.delivery.generation')) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Enrollment mail must still be in the reviewed delivery-only state';
  END IF;

  SET v_leader=(SELECT JSON_OBJECT('config',config,'revision',revision) FROM access_roles WHERE id='crm_leader' FOR UPDATE);
  SET v_import_grants=(SELECT config->'$.grants' FROM uper_import_access_roles WHERE id='crm_leader');
  IF NOT (JSON_TYPE(v_import_grants) <=> 'OBJECT') OR NOT (JSON_TYPE(v_leader->'$.config.grants') <=> 'OBJECT') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Role grants must be JSON objects';
  END IF;
  SET v_items=(SELECT items FROM uper_import_cms_collections WHERE name='trendingPrograms');
  SET v_items_text=(SELECT items_text FROM uper_import_cms_collections WHERE name='trendingPrograms');
  SET v_mail=(SELECT config FROM uper_import_enrollment_mail_configuration WHERE BINARY environment=BINARY @uper_environment);
  SET v_before=JSON_OBJECT(
    'courses',COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('id',id,'revision',revision,'value',value)) FROM crm_courses),JSON_ARRAY()),
    'crmLeader',v_leader,
    'trending',(SELECT JSON_OBJECT('items',items,'itemsText',items_text,'revision',revision,'updatedAt',updated_at)
      FROM cms_collections WHERE name='trendingPrograms'),
    'mail',(SELECT JSON_OBJECT('config',config,'revision',revision) FROM enrollment_mail_configuration
      WHERE BINARY environment=BINARY @uper_environment));

  -- Courses: replace the unedited preset catalog with the approved catalog, as the course admin would.
  INSERT INTO portal_audit(actor,action,data)
    SELECT 'manual-sql','course.delete',JSON_OBJECT('courseId',id,'name',value->>'$.name','revision',revision,
      'batch','20261129111720') FROM crm_courses;
  DELETE FROM crm_courses;
  INSERT INTO crm_courses(id,revision,value) SELECT id,revision,value FROM uper_import_crm_courses;
  INSERT INTO portal_settings(id,value) SELECT id,value FROM uper_import_portal_settings;
  INSERT INTO enrollment_classes(id,course_id,revision,state,first_lesson_at,enrollment_closes_at,data,updated_at)
    SELECT id,course_id,revision,state,first_lesson_at,enrollment_closes_at,data,updated_at FROM uper_import_enrollment_classes;

  -- Roles: add academic_admin; keep every existing crm_leader grant and add the missing ones.
  INSERT INTO access_roles(id,config,enabled,revision)
    SELECT id,config,enabled,revision FROM uper_import_access_roles WHERE id='academic_admin';
  SET v_leader_after=JSON_SET(v_leader->'$.config','$.grants',JSON_MERGE_PATCH(v_import_grants,v_leader->'$.config.grants'));
  SET v_leader_changed=NOT (v_leader_after=v_leader->'$.config');
  IF v_leader_changed THEN
    UPDATE access_roles SET config=v_leader_after, revision=revision+1 WHERE id='crm_leader';
  END IF;

  UPDATE cms_collections SET items=v_items, items_text=v_items_text, revision=revision+1, updated_at=UTC_TIMESTAMP(6)
    WHERE name='trendingPrograms';
  SET v_mail_after=JSON_SET(v_mail,'$.delivery',v_before->'$.mail.config.delivery');
  UPDATE enrollment_mail_configuration SET config=v_mail_after, revision=1 WHERE BINARY environment=BINARY @uper_environment;

  SET v_counts=JSON_OBJECT(
    'courses',(SELECT COUNT(*) FROM uper_import_crm_courses),
    'deletedCourses',JSON_LENGTH(v_before,'$.courses'),
    'classes',(SELECT COUNT(*) FROM uper_import_enrollment_classes),
    'settings',(SELECT COUNT(*) FROM uper_import_portal_settings),
    'mediaReferences',(SELECT COUNT(*) FROM uper_import_cms_media_refs),
    'crmLeaderChanged',IF(v_leader_changed,CAST('true' AS JSON),CAST('false' AS JSON)));
  INSERT INTO portal_settings(id,value) VALUES(v_marker_id,JSON_OBJECT(
    'batch','20261129111720','digest',@uper_import_digest,'environment',@uper_environment,'at',v_at,'counts',v_counts,
    'before',v_before,
    'after',JSON_OBJECT('crmLeader',v_leader_after,'crmLeaderRevision',v_leader->>'$.revision'+IF(v_leader_changed,1,0),
      'trending',v_items,'mail',v_mail_after)));
  INSERT INTO portal_audit(actor,action,data) VALUES('manual-sql','business.import.apply',
    JSON_OBJECT('batch','20261129111720','digest',@uper_import_digest,'environment',@uper_environment,'counts',v_counts));
  COMMIT;
END//
DELIMITER ;
CALL uper_business_import_20261129111720();
DROP PROCEDURE uper_business_import_20261129111720;
DO RELEASE_LOCK(@uper_import_lock);

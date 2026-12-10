-- MANUAL ONLY. No startup or deployment execution. No historical remark backfill.
SELECT DATABASE() AS target_database,@uper_expected_environment AS target_environment;
DO CASE WHEN @uper_expected_database IS NOT NULL AND BINARY @uper_expected_database=BINARY DATABASE() AND @uper_expected_environment='prod' AND VERSION() REGEXP '^8[.]' AND VERSION() NOT LIKE '%MariaDB%' THEN 0 ELSE JSON_EXTRACT('Verify database, environment and MySQL 8 before running', '$') END;
DO CASE WHEN (SELECT COUNT(*) FROM trial_schema_versions)=20
  AND (SELECT COUNT(*) FROM trial_schema_versions WHERE version BETWEEN 1 AND 20 AND state='ready')=20
  AND (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND engine='InnoDB'
    AND table_name IN ('enrollment_orders','enrollment_receipts','enrollment_proofs','portal_audit'))=4
  THEN 0 ELSE JSON_EXTRACT('Expected ready v20 enrollment schema', '$') END;

SET @uper_remark_lock=CONCAT('uper:payment-remark:',LEFT(SHA2(DATABASE(),256),40));
DO CASE WHEN GET_LOCK(@uper_remark_lock,0)=1 THEN 0 ELSE JSON_EXTRACT('Enrollment payment remark migration is already running', '$') END;

-- Check all existing target objects before making any changes.

DO CASE WHEN NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_orders' AND column_name='payment_remark')
  OR EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_orders' AND column_name='payment_remark' AND column_default IS NULL AND COALESCE(generation_expression,'')='' AND column_type='varchar(24)' AND is_nullable='YES' AND collation_name='utf8mb4_0900_bin')
  THEN 0 ELSE JSON_EXTRACT('Unexpected enrollment_orders.payment_remark', '$') END;

DO CASE WHEN NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_receipts' AND column_name='reference_kind')
  OR EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_receipts' AND column_name='reference_kind' AND COALESCE(generation_expression,'')='' AND column_type='varchar(20)' AND is_nullable='NO' AND collation_name='utf8mb4_0900_bin' AND column_default='bank_ref')
  THEN 0 ELSE JSON_EXTRACT('Unexpected enrollment_receipts.reference_kind', '$') END;

DO CASE WHEN NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_proofs' AND column_name='uploaded_by')
  OR EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_proofs' AND column_name='uploaded_by' AND column_default IS NULL AND COALESCE(generation_expression,'')='' AND column_type='varchar(100)' AND is_nullable='YES' AND collation_name='utf8mb4_0900_bin')
  THEN 0 ELSE JSON_EXTRACT('Unexpected enrollment_proofs.uploaded_by', '$') END;

DO CASE WHEN NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE()
  AND table_name='enrollment_orders' AND index_name='enrollment_order_payment_remark')
  OR EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE()
    AND table_name='enrollment_orders' AND index_name='enrollment_order_payment_remark'
    GROUP BY index_name HAVING COUNT(*)=1 AND MAX(non_unique)=0 AND MAX(column_name)='payment_remark' AND COUNT(sub_part)=0)
  THEN 0 ELSE JSON_EXTRACT('Unexpected enrollment_order_payment_remark index', '$') END;

DO CASE WHEN NOT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='enrollment_receipt_evidences')
  OR (EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='enrollment_receipt_evidences' AND engine='InnoDB')
    AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_receipt_evidences')=6
    AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_receipt_evidences'
      AND is_nullable='NO' AND column_default IS NULL AND COALESCE(generation_expression,'')=''
      AND ((collation_name='utf8mb4_0900_bin' AND (
        (column_name='receipt_reference' AND column_type='varchar(120)') OR (column_name='mime' AND column_type='varchar(24)')
        OR (column_name='digest' AND column_type='char(64)') OR (column_name='uploaded_by' AND column_type='varchar(100)')))
        OR (column_name='proof' AND column_type='longblob') OR (column_name='created_at' AND column_type='datetime(6)')))=6
    AND EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE()
      AND table_name='enrollment_receipt_evidences' AND index_name='PRIMARY'
      GROUP BY index_name HAVING COUNT(*)=1 AND MAX(non_unique)=0 AND MAX(column_name)='receipt_reference' AND COUNT(sub_part)=0))
  THEN 0 ELSE JSON_EXTRACT('Unexpected enrollment_receipt_evidences schema', '$') END;

SET @uper_remark_ddl=IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_orders' AND column_name='payment_remark'),'DO 0','ALTER TABLE enrollment_orders ADD COLUMN payment_remark varchar(24) COLLATE utf8mb4_0900_bin NULL');
PREPARE uper_remark_stmt FROM @uper_remark_ddl; EXECUTE uper_remark_stmt; DEALLOCATE PREPARE uper_remark_stmt;
SET @uper_remark_ddl=IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='enrollment_orders' AND index_name='enrollment_order_payment_remark'),'DO 0','ALTER TABLE enrollment_orders ADD UNIQUE KEY enrollment_order_payment_remark (payment_remark)');
PREPARE uper_remark_stmt FROM @uper_remark_ddl; EXECUTE uper_remark_stmt; DEALLOCATE PREPARE uper_remark_stmt;
SET @uper_remark_ddl=IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_receipts' AND column_name='reference_kind'),'DO 0','ALTER TABLE enrollment_receipts ADD COLUMN reference_kind varchar(20) COLLATE utf8mb4_0900_bin NOT NULL DEFAULT ''bank_ref''');
PREPARE uper_remark_stmt FROM @uper_remark_ddl; EXECUTE uper_remark_stmt; DEALLOCATE PREPARE uper_remark_stmt;
SET @uper_remark_ddl=IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_proofs' AND column_name='uploaded_by'),'DO 0','ALTER TABLE enrollment_proofs ADD COLUMN uploaded_by varchar(100) COLLATE utf8mb4_0900_bin NULL');
PREPARE uper_remark_stmt FROM @uper_remark_ddl; EXECUTE uper_remark_stmt; DEALLOCATE PREPARE uper_remark_stmt;

CREATE TABLE IF NOT EXISTS enrollment_receipt_evidences (
  receipt_reference varchar(120) COLLATE utf8mb4_0900_bin NOT NULL,
  mime varchar(24) COLLATE utf8mb4_0900_bin NOT NULL,
  digest char(64) COLLATE utf8mb4_0900_bin NOT NULL,
  proof longblob NOT NULL,
  uploaded_by varchar(100) COLLATE utf8mb4_0900_bin NOT NULL,
  created_at datetime(6) NOT NULL,
  PRIMARY KEY (receipt_reference)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

INSERT INTO portal_audit(actor,action,data) SELECT 'manual-sql','schema.enrollment_payment_remark_v1',JSON_OBJECT('file','v20261208193230_enrollment_payment_remark.sql','environment',@uper_expected_environment,'historicalBackfill',FALSE)
WHERE NOT EXISTS(SELECT 1 FROM portal_audit WHERE actor='manual-sql' AND action='schema.enrollment_payment_remark_v1');
DO RELEASE_LOCK(@uper_remark_lock);

-- MANUAL ONLY. No startup or deployment execution. No historical remark backfill.
SELECT DATABASE() AS target_database,@uper_expected_environment AS target_environment;
DO CASE WHEN @uper_expected_database IS NOT NULL AND BINARY @uper_expected_database=BINARY DATABASE() AND @uper_expected_environment='prod' AND VERSION() REGEXP '^8[.]' AND VERSION() NOT LIKE '%MariaDB%' THEN 0 ELSE JSON_EXTRACT('Verify database, environment and MySQL 8 before running', '$') END;
DO CASE WHEN EXISTS(SELECT 1 FROM trial_schema_versions WHERE version=20 AND state='ready') THEN 0 ELSE JSON_EXTRACT('Expected ready schema version 20', '$') END;

DO CASE WHEN NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_orders' AND column_name='payment_remark')
  OR EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_orders' AND column_name='payment_remark' AND column_type='varchar(24)' AND is_nullable='YES' AND collation_name='utf8mb4_0900_bin')
  THEN 0 ELSE JSON_EXTRACT('Unexpected enrollment_orders.payment_remark', '$') END;
SET @uper_remark_ddl=IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_orders' AND column_name='payment_remark'),'DO 0','ALTER TABLE enrollment_orders ADD COLUMN payment_remark varchar(24) COLLATE utf8mb4_0900_bin NULL');
PREPARE uper_remark_stmt FROM @uper_remark_ddl; EXECUTE uper_remark_stmt; DEALLOCATE PREPARE uper_remark_stmt;
SET @uper_remark_ddl=IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='enrollment_orders' AND index_name='enrollment_order_payment_remark'),'DO 0','ALTER TABLE enrollment_orders ADD UNIQUE KEY enrollment_order_payment_remark (payment_remark)');
PREPARE uper_remark_stmt FROM @uper_remark_ddl; EXECUTE uper_remark_stmt; DEALLOCATE PREPARE uper_remark_stmt;

DO CASE WHEN NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_receipts' AND column_name='reference_kind')
  OR EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_receipts' AND column_name='reference_kind' AND column_type='varchar(20)' AND is_nullable='NO' AND collation_name='utf8mb4_0900_bin' AND column_default='bank_ref')
  THEN 0 ELSE JSON_EXTRACT('Unexpected enrollment_receipts.reference_kind', '$') END;
SET @uper_remark_ddl=IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_receipts' AND column_name='reference_kind'),'DO 0',CONCAT('ALTER TABLE enrollment_receipts ADD COLUMN reference_kind varchar(20) COLLATE utf8mb4_0900_bin NOT NULL DEFAULT ',QUOTE('bank_ref')));
PREPARE uper_remark_stmt FROM @uper_remark_ddl; EXECUTE uper_remark_stmt; DEALLOCATE PREPARE uper_remark_stmt;

DO CASE WHEN NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_proofs' AND column_name='uploaded_by')
  OR EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='enrollment_proofs' AND column_name='uploaded_by' AND column_type='varchar(100)' AND is_nullable='YES' AND collation_name='utf8mb4_0900_bin')
  THEN 0 ELSE JSON_EXTRACT('Unexpected enrollment_proofs.uploaded_by', '$') END;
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
WHERE NOT EXISTS(SELECT 1 FROM portal_audit WHERE action='schema.enrollment_payment_remark_v1');

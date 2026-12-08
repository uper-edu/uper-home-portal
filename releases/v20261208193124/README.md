# Enrollment payment remark

Manual SQL only. Adds nullable unique enrollment_orders.payment_remark, enrollment_receipts.reference_kind, nullable enrollment_proofs.uploaded_by, and enrollment_receipt_evidences. Existing orders stay without a remark. No startup or deployment hook executes this file.

## Order

Back up the target database. Set @uper_expected_database and @uper_expected_environment to dev, test, or prod, then execute that environment's sql/full.sql. Repeat the file and confirm zero further data changes. Start the application only after this SQL has been applied. The startup check fails closed when the new columns are missing.

## Rollback

Keep the additive columns if any order has a remark or any finance evidence exists. Before any such row exists, the columns, index, and evidence table can be dropped in a separately authorized script. Do not delete receipts or proofs to roll back.

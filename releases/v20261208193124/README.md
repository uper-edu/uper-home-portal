# Enrollment payment remark

Manual SQL only. Adds nullable unique enrollment_orders.payment_remark, enrollment_receipts.reference_kind, nullable enrollment_proofs.uploaded_by, and enrollment_receipt_evidences. Existing orders stay without a remark. No startup or deployment hook executes this file.

## Order

Back up the target database. In a fresh batch client that stops at the first error, set `@uper_expected_database` to the independently verified database name and `@uper_expected_environment` to `dev`, `test`, or `prod`. Execute that environment’s `sql/full.sql` and close the client. Repeat in another batch session and verify that there is one `schema.enrollment_payment_remark_v1` audit entry from `manual-sql`, that the short-code index is unique, and that historical orders without a short code still have `NULL`. Start the application after the migration passes. Startup checks the required columns, table, and indexes.

On a new database, complete the reviewed v20 bootstrap and the required Meta conversion, enrollment intent, and guest enrollment schema releases before this increment.

## Rollback

Keep the additive columns if any order has a remark or any finance evidence exists. Before any such row exists, the columns, index, and evidence table can be dropped in a separately authorized script. Do not delete receipts or proofs to roll back.

# Enrollment operational notifications

Local feature branch `feat/20261205032613-enrollment-notifications`, integrated with local main `1a7873d2`. No commit, push or deployment is authorized.

## Scope

Use the existing notification policies, Lark group channel and delivery records for enrollment email verification, new orders and new payment proofs. A newly eligible customer receives one enriched existing New lead card. Existing customers and identity-review cases have a separate verification card; review remains internal. Sales-assisted enrollment OTP verification uses the same email-verified policy, once per assisted application, and opens the linked opportunity. Login-only OTPs and reused sessions are excluded. Learner email remains separate. No financial or Meta event definition changes.

## Manual configuration SQL

Preconditions: ready v20, existing enrollment intents schema (`v20261204205333`), and exactly one undeleted system Lark group. Back up notification rules, versions, channels and audit first. Review the group destination and members. Independently confirm the actual target database and environment. No startup/deployment SQL.

Using the database client, select the confirmed database; set `@uper_expected_database` to its exact name and `@uper_expected_environment` to `dev`, `test` or `prod`. Manually run that environment's `sql/full.sql`. It is the timestamp-ordered concatenation of its one increment (`v20261205050507_enrollment_notifications.sql`). This reviewed increment uses ordinary MySQL 8 statements, with no stored procedure or DELIMITER dependency. The older uninstalled draft was superseded before delivery. Stop on error and explicitly ROLLBACK before disconnecting; do not use a continue-on-error client option. Verify three policy rows, event matches ID, channels `["lark_group"]`, no customer filters, zero time-window dedupe, current activation time, one configuration audit and unchanged channel/credentials. A second run inserts zero rows and no audit.

The SQL enables only newly added policies. Existing policies (including disabled ones) are not overwritten. Policy activation timestamps prevent old outbox events from becoming new sends. Missing/ambiguous groups, conflicting reserved IDs or previously retired policies fail closed. No new tables, foreign keys, customer/order changes or history backfill.

## Local acceptance boundary

User approved temporary3100 plus an independent socket-only MySQL with fictional fixtures and all external transports blocked/simulated. No credentials or business rows copied. The user separately approved backing up local3000, manually adding only the three policies with their versions/audit, and updating3000 for read-only page acceptance. No SQL is authorized against4000, company test or production. Temporary schema/fixture preparation must be manually reviewed separately from application startup.

## Rollback

Before releasing, record the prior application artifact and export the three new policy IDs plus versions. If reverting code, first manually disable only these policies through the normal authorized editor, preserving rules/versions/jobs/history and audit. Pending jobs retain their normal snapshots; inspect them rather than replaying. Restore the prior code artifact. Do not delete notifications, customers or proof records; do not restore an entire database over newer business activity. This release does not activate historical class-opening or weekly Lark simulations.

## Delivery diagnostics

The existing environment business-delivery gate remains unchanged. Channel APIs report saved mode separately from effective business simulation/blocking/readiness, plus missing group references. Legacy sales/ops destinations are never silently mapped to another group. Manual channel tests retain their separate explicit confirmation. New milestones remain group-only; assignment remains personal-only, and existing customer notice policies retain their saved channels and permissions. No setting, credential, queue history or existing rule is modified by the application update.

## Four-way delivery check

- DDL: none; existing schema only.
- DML: three additive group-only policies, corresponding versions and one audit; existing rules and history preserved. Symmetric dev/test/prod SQL is registered in sql/README.md.
- Infrastructure/environment: no new variables, container changes or credentials. Existing runtime and worker settings retained.
- Business/external configuration: no channel, destination, permission or sending-mode changes. Missing historical group references require explicit operator review, not automatic remapping.

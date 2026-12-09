# Unified consultation V3 — v20261209091002

Maintained on local main and previewed on local3000 after separately approved backup and manual SQL. Company test and production have not received this batch. The accepted local3000 preview is `6bd1a2cf3e06-1f2fa1296bec61be` (source digest `591fa91a1bd6b1d5b031cefab040a9426eab9e4e773aa899039344936f5dd97d`); it predates the local Git commit. Committing this batch does not rebuild or restart that preview.

## Changes

- Five new empty tables: consultation records, decision evidence, acquisition claims, requested services and explicit email subscriptions. No message transcript copies.
- Existing WhatsApp customer placeholders, staff, permissions, customers, opportunities, orders, payments and credentials remain in place.
- Website and WhatsApp use one semantic decision contract, current-message model recovery, and shared acquisition deduplication. Anonymous website records remain anonymous until the normal identity flow safely links them.
- Optional WhatsApp service requests cannot roll back a normal reply; purpose changes, international sender identifiers, equal-time history ordering and order-aware next steps include the five closure fixes.

## Manual SQL

1. Back up the exact target database and runtime configuration.
2. Obtain separate approval for that environment and database. The disposable fixture and local3000 `uper_local_crm` were approved and executed in this round. Company test and production SQL remain unapproved and unexecuted.
3. In the database client set @uper_expected_database to the reviewed database name and @uper_expected_environment to dev/test/prod, then read SELECT DATABASE().
4. Run the matching environment sql/full.sql manually. It equals that directory's sole increment v20261209091002_unified_consultation.sql.
5. Inspect all columns/indexes and the single portal_audit schema record; repeat SQL and verify no business rows or audit rows are added.
6. Only then start the candidate, whose schema preflight must remain read-only.

## Validation gates

Isolated acceptance covers anonymous and linked enquiries, concurrent acquisition claims, rollback, purpose-specific requests, refusal/stop, subscription confirmation, unknown-delivery protection, 205-record pagination, two staff scopes and consultation-to-customer history. The 24 synthetic AI scenarios initially passed20/24; after tightening the contract, all four failed cases passed their separately approved retest. No live WhatsApp, Meta, email, Lark or GA acceptance is implied.

The final closure acceptance also passed 11 paired advertising-to-Chat/WhatsApp cases, both complete enrolment/payment paths and simulated CAPI deduplication, six native-MySQL fault/concurrency/pagination cases, and three live-model record-recovery cases. International-number enrolment reused the original confirmed customer; partial receipts produced no Purchase, and each fully paid order produced only one. Real business sends were intercepted; simulated API acceptance does not prove Meta Processed or advertising attribution.

Final code checks:2771 passed,44 skipped; type checking, dev package build, SQL query catalogue and diff check passed. The skips require additional isolated database/runtime conditions; the affected high-risk paths were separately exercised in the approved disposable MySQL fixture. Chinese desktop readonly acceptance on local3000 covered the customer-list summary, anonymous drilldown/empty state, existing history and WhatsApp windows, and dashboard period-scoped summary. The five new tables remained empty after acceptance; no old enquiries were backfilled. No claim of English/Indonesian, mobile, Windows or Linux runtime acceptance is made. Local commit review only corrects this delivery documentation and reuses the same code acceptance evidence.

## Page review

- `/crm?tab=whatsapp`: shared consultation sidebar, original evidence, voluntary contact purpose, CAPI diagnostics, structured filters and independent WhatsApp windows.
- `/crm?tab=leads`: permission-scoped consultation retention with distinct anonymous/linked drilldowns.
- `/crm?tab=dashboard`: the same consultation cohort under dashboard date/course conditions.
- `/chat/session?lang=zh`: optional requested service, one preferred contact route, separate subscription purpose and always-available official links.

Screenshots are archived privately with scenario, URL, build identity and observed result. Isolated fictitious scenes and the eventual3000 read-only acceptance must be identified separately. Screenshots are visual evidence, not proof of platform delivery or attribution.

## Business settings

`portal_settings.id = consultation_v3:<environment>` may configure services and `deliveryMode`. Missing settings use code defaults: services available, delivery simulation. No startup writes or environment variables create these settings. Existing email, WhatsApp, Meta, Lark and GA settings stay unchanged. Enabling configured email delivery requires the existing mail pool to be ready and a new explicit customer request; old/unknown deliveries are not replayed.

## Rollback

Restore the previous compatible application build and configuration. Preserve new tables, recorded evidence and original messages; do not drop data or replay messages. No production action is authorized.

## Four checks

DDL: five additive tables, no external reference constraints. DML: one idempotent schema audit per environment; no seeds or backfill. Infrastructure: no new environment variables or deployment changes. External/business settings: preserve existing configuration; new delivery configuration must use the database.

# Guest enrollment V2 and closeout corrections

The approved V2 design removes the class-booking OTP gate while preserving email-verified access to the full My enrollments list. A submitted contact, learner-specific opportunity and intent are committed first; order, narrow browser authorization and Checkout are committed second. Failure of the second transaction preserves the first. No membership system is included.

## Scope and records

A canonical customer has contacts and owner/follow-up history; an opportunity represents an applicable learner/course need. Intent IDs record deliberate submissions; order IDs record transactions. Same-visitor, matching contact reuse and the existing identity review prevent unsafe merges. Multiple opportunity candidates are not guessed. Expired unpaid orders retain their sales opportunity; human-closed opportunities are not reopened automatically.

Lead is recorded once when a newly submitted customer becomes processable without requiring OTP. SubmitApplication remains per-intent diagnostic evidence. InitiateCheckout is once per valid order; Purchase remains first verified full settlement with the existing shared deal key. No historical event is replayed. Only the submitted contact's matching data is eligible. OTP is neither a Lead trigger nor proof of membership.

## Guest scope and closeout corrections

Waitlist, course preference and one-to-one first requests use the same guest contact registry and stable request receipts. They may qualify a first processable contact as Lead; they do not create a fixed-class SubmitApplication, Checkout or Purchase. Existing-record management, the full email-wide order list and targeted sales-assisted confirmations retain verified-email access. A first one-to-one request is not a confirmed schedule or payment order.

The closeout corrections permit actual guest opportunity progress; prioritize exact visitor order grants over unrelated email sessions; unify the sales worklist and separate actionable/email diagnostics; record scoped email proof without identity merges or repeated Lead; require explicit acceptance of changed terms; distinguish confirmed no-order, existing-order lookup and unknown outcomes; and align the runtime Bible and reports. Code-request history is paginated and counted by its actual request ID. New assistance events do not automatically create or enable notification policies, and old daily-digest snapshots keep their original definitions.

No further schema or configuration changes are required by these closeout corrections beyond the additive SQL listed below. This release does not backfill historical customer qualification, replay events or enable real delivery.

## Four-dimensional delivery review

- DDL: two tables (guest order authorization and code-free email diagnostics) and nullable intent opportunity / opportunity learner columns; symmetric dev/test/prod SQL in this directory. Startup performs read-only checks only.
- DML: one idempotent manual SQL audit. No historical backfill, customer/account/permission/payment/configuration updates.
- Infrastructure: no new environment variables, containers, production destinations or credentials.
- Business/external configuration: preserve current mail, Lark, Meta, GA, payment and permission settings. Simulated acceptance only; no real sends are enabled.

## Manual SQL order

Prerequisites: ready v20 and the previously delivered enrollment-intent schema. Back up target database/configuration; verify `SELECT DATABASE()` and set `@uper_expected_database` / `@uper_expected_environment` explicitly. Manually execute the target environment's `sql/full.sql`, inspect schema and the unique audit entry, then repeat and confirm no changes. Never attach SQL to application startup or deployment.

The branch began on 2026-12-05 07:29:31 UTC; this additive SQL was created at 09:11:07 UTC. Earlier provisional-worklist changes are retained and adapted to V2. The reviewed implementation is committed on this feature branch and may be merged into local main under the current authorization. GitHub, company test and production remain separate release decisions.

## Verification and rollback

Implementation evidence is retained privately in `evidence-v2`; the seven closeout corrections and expanded guest first requests are covered in `evidence-closeout`. The local3000 schema update was separately approved, backed up and manually applied on 2026-12-05; repeated SQL execution made no additional changes. The code candidate includes guest order access, customer/opportunity reuse, code-free diagnostics and guarded order-mail resending. Final candidate checks and read-only 3000 page acceptance are recorded with the running build identity rather than inferred from the branch HEAD. The authorized isolated 3100 / Unix-socket MySQL uses fictional data, a synthetic keyring and no real sending credentials. Mail/Meta/Lark/GA are simulated or blocked. Windows and Linux native execution are not yet verified.

Keep the additive schema and records during rollback. Once guest orders exist, use a compatible authorization build or forward fix; do not restore a whole database or delete orders/customers to roll back. Before changing local3000 manually, separately confirm the exact SQL scope. This local delivery does not authorize a GitHub push, test or production deployment, new SQL execution, or enabling external delivery.

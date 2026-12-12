# WhatsApp Cloud API v20261206101950

Development batch on branch whatsapp; baseline 06258ea6. This directory supplies manual database increments and configuration instructions. External connections and real sending require environment-specific authorization.

## Four-way review

- DDL: eleven additive tables, no foreign keys. Three environments include structural gates and idempotent manual SQL.
- DML: three schema audits only. No customer, permission, sending mode or credential presets.
- Infrastructure/env/container: no new variables/services.
- Admin/external: database-managed configuration and encrypted credentials; simulation by default. No Meta asset changes or sends.

## Execute and verify

Back up database/configuration and confirm the exact target. Set @uper_expected_database and @uper_expected_environment, then manually execute that environment’s sql/full.sql. Repeat to verify zero business/audit changes. Application startup is read-only and rejects missing tables.

## Rollback

Switch to the previous application; retain additive tables and all message/customer/financial records. Never replay pending or unknown sends during rollback.

## Acceptance

The user approved isolated localhost:5001 and independent Unix-socket MySQL, with fictional data and all external traffic simulated, and requested that this environment be retained for their own testing. Do not stop or remove it without further authorization. No SQL/deployment on 3000/4000/company test/production. Windows/Linux remain unverified.

### Local implementation and evidence (2026-12-06)

- Implemented: signed durable inbound messages; BSUID and phone evidence; shared website knowledge/provider engine; private attachment archive; scoped inbox and personal read positions; human ownership with revision/idempotency protection; approved utility text templates; deterministic enrollment source links; messaging LeadSubmitted and website Lead qualification dedup; source/progress/usage diagnostics.
- 27 explicit isolated MySQL scenarios passed, using fictional contacts, roles, orders and mock provider responses. This includes simultaneous ownership, takeover during model generation, concurrent settings/worker transactions, rollback, shared phone separation, forwarded codes, the real order attribution SAVEPOINT path, identity release, template snapshots, unknown receipt recovery, rate limits, media encryption/origin rejection, and 180-day identifier cleanup.
- Eleven additive tables and three one-time structure audits verified. Incremental SQL was manually applied twice in the isolated test database; read-only startup preflight passed. dev/prod SQL execution has not been performed.
- The shared AI request engine was exercised with mocked responses for Chinese, English and Indonesian input. This verifies the integration contract, not real-model conversational quality.
- Real WhatsApp/Meta sends: zero. No production/test assets, credentials or ad groups changed. 3000/4000 and the original BCA working copy were not updated.

### Browser and business acceptance on 5001

- The actual application handled a signed fictional inbound Webhook, called the shared AI engine with a mocked provider, and generated a class-specific enrollment handoff. A guest used the real enrollment form, submitted proof, and reached enrollment details after submission. No real WhatsApp client or number participated.
- The first web submission preserved the identity review boundary: matching phone/email proposed the existing WhatsApp customer; an administrator confirmed the match through the comparison page. One canonical customer and the archived provisional alias remain, not two active customers. The opaque source code itself granted no identity or order access.
- Finance verified IDR 700,000 first (partial, no Purchase), then IDR 500,000 (paid, exactly one Purchase at the actual IDR 1,200,000 course price). Four concurrent repeats of the original receipt request returned its saved result; two receipt rows and one Purchase remained.
- The same customer booked a different HSK1 class: a second independent opportunity and order were created. Repeating the already-booked class reused the original order. The guest browser's My enrollments showed both authorized orders without another email challenge.
- For this cohort: two SubmitApplication, one messaging LeadSubmitted, zero extra website Lead, two InitiateCheckout, one Purchase, each one local attempt. Website payloads were intercepted and asserted, including course/class, amount/currency and matching keys. The first order's unresolved-identity snapshot correctly omitted contact hashes; the later resolved order included email, phone, external_id and fbp. No accepted old snapshot was rewritten or replayed. `accepted` in the fixture is a mocked HTTP receipt, not Meta acceptance or Processed.
- Two sales accounts opened the same conversation and clicked Take over concurrently: one success, one 409 conflict, non-owner send disabled. A human reply and an internal note were saved separately. A lost HTTP response retained the draft and disabled resend; checking the original request returned the single saved message. Polling kept an unsent draft; attempted module navigation required a discard decision.
- Administrator, ordinary sales and denied-user browser checks passed. The denied account saw no CRM workspace and got HTTP403 on the conversation API; sales got HTTP403 on WhatsApp configuration. The shared mode dropdown supported Escape/focus return and disabled production delivery in this non-production environment.
- The connection form saved/read back fixture settings. The shared credential UI displayed three masked required fields, confirmed the target and saved encrypted fictional credentials without a probe message. Chinese desktop screenshots cover inbox, settings, credentials, identity review, proof, partial/full verification and both guest orders. The full conversation list is bounded and scrollable.
- Fixed issues found during acceptance: prepared-protocol RELEASE SAVEPOINT incompatibility; settings/worker lock ordering; missing shared button styling and an unbounded desktop conversation list. Rebuilt and checked the resulting preview.
- Local-only simulator `/whatsapp-simulator.html` provides disposable account login, signed fictional inbound messages and class links. It is an ignored build artifact, not a shipped bypass endpoint. A private preload intercepts provider requests and adds a browser CSP denying external SDK/connect requests. The app, Unix-socket database and virtual data remain running by request. Local5000 and its Control Center process were untouched.

### Not verified — do not mark production ready

- A real dedicated number, public HTTPS webhook, account permissions, real approved templates, real model evaluation and provider receipt/Processed checks require a separately approved integration round. No external connection is claimed.
- The new channel-specific browser journey covered partial/full/repeated verification. Refund, overpayment and transfer behavior continue to rely on existing website regressions; those were not manually repeated through WhatsApp in this round.
- Windows11, Linux, mobile and non-Chinese UI are unverified. The 44 independent/native fixtures skipped by the standard suite are not represented as passed by the WhatsApp fixture.

Evidence is retained privately under `.local-backups/whatsapp/evidence/`; no credentials or customer records belong in Git. Branch remains local and uncommitted; no main/release merge, push or deployment is authorized by this handoff.

### Final automated checks

- `npm test`: 2,600 total; 2,556 passed, 44 skipped, zero failed. Skipped independent database/platform cases remain unverified.
- `npm run lint`: passed.
- `npm run build`, `npm run build:test`, and final `git diff --check`: passed; output retained in the private evidence directory. Existing locale duplicate-key and chunk-size build warnings remain, not introduced by this feature. These checks do not constitute live-platform acceptance.

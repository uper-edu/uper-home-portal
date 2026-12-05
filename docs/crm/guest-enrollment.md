# Guest enrollment V2 — local implementation candidate

This document describes the approved V2 change, not a claim that test or production has been upgraded. No membership flow is added. Existing historical preverification records remain intact.

## Customer, opportunity, intent and order

- A customer is the submitting contact; contact details, owner, first source and follow-up history are retained. Email verification is a separate fact. Unverified guest contacts can be assigned and followed up under existing permissions.
- An opportunity is an applicable learner/course need. Reuse one uniquely applicable active opportunity; create one only when none applies. Different learners sharing a contact must not be combined. Initialize the sales stage explicitly so a valid need without an order remains visible. Do not reopen human-closed opportunities.
- An intent records one deliberate submission and its server-validated class/source snapshot. Same request with different data is rejected; duplicate content can reuse the same active intent. Expired orders allow a genuinely new submission/order without another customer Lead.
- An order records a specific quote, deadline, seat and finance history. It links the intent/customer/opportunity. Identity conflicts remain reviewable and do not invent a formal opportunity or new Lead.

## Submission and recovery

One user action performs two durable transactions: A saves the contact, intent, applicable opportunity and eligible events; B validates current class/price/seats, then saves the order, its browser authorization, associations and Checkout. Failure of B does not roll back A. A failed A emits no business event. Lookup and retry use the original request and visitor; a missing response is not a new application. No workflow engine or new business environment variable is introduced.

## Access

The existing random HttpOnly visitor cookie can continue only orders explicitly authorized for that visitor. The new table stores a visitor-bound digest and the original visitor expiry. It grants no email-wide session. An order number, same email/name/phone, CRM identity match or link alone grants no access. My enrollments still uses email OTP; order confirmation links only locate orders. Logout revokes guest order grants. Existing sensitive aftercare mutations continue to require email verification and financial permissions.

## Conversion definitions

| Signal | Business object | Trigger and exclusions |
|---|---|---|
| SubmitApplication, CAPI | Intent | Successful deliberate submission, once per intent; diagnostic, not a required funnel step before Lead. Browser-matching only as previously specified. |
| Lead, CAPI | Canonical customer | First processable registration; no OTP prerequisite for V2. Repeat booking/email verification does not repeat it. Identity conflicts wait for actual release. Legacy preverification records are not silently promoted or backfilled. |
| InitiateCheckout, CAPI | Order | Successfully created valid order, once; no event for a failed order. |
| Purchase, CAPI | Explicit deal key | First verified full settlement, preserving existing order/project and linked-deal deduplication; no Purchase for partial payment or proof upload. |

Pixel public PageView/ViewContent, event identity, source evidence, fbc/fbp retention, actual customer IP and same-contact hashed matching remain governed by the existing Meta field contract. Do not present submitted contact data as verified. Do not send OTP, bank evidence, conversation text or employee matching data. API acceptance is not Meta Processed or ad attribution. No real send was authorized by this local change.

## Sales and diagnostics

The customer worklist is the main entry. Email pending is a filter, not a second customer database. Submitted-but-unordered applications appear as a sales assistance need with their original customer, opportunity and failure reason. An expired unpaid order does not automatically close the opportunity. Existing order/financial rules stay in effect, including independent pending proofs on partial payments.

The daily report separates submitted/no order, payable orders, pending finance verification and partial balances; categories overlap and are not customer totals. Email verification remains auxiliary. Per-request email diagnostics store request/result/expiry/resend/verification outcomes, never codes or code digests. Old missing diagnostic fields remain unknown.

## Delivery

`releases/v20261205072931/{dev,test,prod}/sql/` contains manual-only additive SQL for two tables and two nullable columns. No startup or deployment migration. Existing sender, notification, Meta, account, permission, price and deadline configuration remains unchanged. Local3000 execution needs confirmation of the concrete SQL scope. Do not push, merge main, deploy test or deploy production under this implementation authorization.

Order payment pages show the existing confirmation-email delivery state. A manual resend uses the existing resend interval, order lock and stable receipt key; queued or unknown deliveries cannot be replayed. A resend changes no customer, opportunity, payment deadline or Meta event. V2 delegated bookings explicitly request the contact’s name, email and phone; unresolved identities use anonymous browser matching for Checkout.

If an active matching learner/class order already exists, reuse it only with a valid grant for that specific order or a session for its exact email. Matching contact fields, a different verified email or CRM identity alone cannot open it. Without access, show a distinct existing-enrollment lookup message (409), not the new-booking OTP step. Earlier generic-401 attempts are explained through a read-only receipt lookup; no automatic historical grants or data backfill occurs.

## First-request scope and explicit confirmation

Fixed-class applications, waitlists, course preferences and one-to-one first requests are guest submissions. Managing existing requests, the full email-wide My enrollments list and accepting a targeted sales-assisted offer still require email verification. An initial private request is not an order or confirmed schedule.

First requests share the visitor-bound contact registry with fixed-class applications. Stable request receipts recover lost responses, while concurrent identical submissions reuse the active record. Different learners retain separate applicable opportunities. Identity conflicts defer qualification and opportunity linking until review; review does not invent a new submission.

A public quote comparison covers class, price, schedule, first lesson, duration and teacher origin. When terms change, the visitor must accept the current server quote before a new order is created. A committed order is recovered at its saved terms, never repriced. The quote version is a comparison value, not access authorization.

## Seven closeout corrections

1. Guest qualification permits real opportunity progress; sensitive identity/email operations retain their original gates.
2. A specific guest order grant takes precedence over an unrelated verified email session; it never authorizes another order.
3. Sales uses one customer worklist. Application/email diagnostics replaces the old pending-email tab, keeping old deep links. No-code guests and paid orders are not email backlog.
4. Email proof records exact intent/order scope and method; reused sessions do not invent an OTP timestamp, repeat Lead or merge identities.
5. Changed public terms require explicit confirmation; existing orders retain their saved terms.
6. Confirmed no-order, unknown outcome and existing-order lookup differ. Stable assistance events are recorded per intent; no rule is auto-created/enabled and no historical notice is replayed.
7. Runtime Bible, reporting and operating guides use the same definitions. Old digest snapshots retain their original meaning; new version-5 digests keep email auxiliary.

The new first-request counts are independent of fixed-class SubmitApplication and order metrics. Main sales activity has five independent measures, not a mandatory email funnel. No new schema or business configuration is added by these closeout corrections.

# Guest enrollment V2 — local implementation candidate

This document describes the approved V2 change, not a claim that test or production has been upgraded. No membership flow is added. Existing historical preverification records remain intact.

## Customer, opportunity, intent and order

- A customer is the submitting contact; contact details, owner, first source and follow-up history are retained. Email verification is a separate fact. Unverified guest contacts can be assigned and followed up under existing permissions.
- For a fixed-class purchase, an opportunity represents one independent purchase intention. Different classes create separate opportunities even with the same learner, HSK level or class format; dates and formats do not impose a level-wide limit. A repeated submission for an existing active seat reuses its existing association; retries use the original intent/order. Explicit transfers retain their existing transfer workflow. Different learners sharing a contact may book the same class independently. General interests without a selected fixed class keep their existing matching policy. Initialize the sales stage explicitly so a valid need without an order remains visible. Do not reopen human-closed opportunities or split historical multi-order opportunities automatically.
- An intent records one deliberate submission and its server-validated class/source snapshot. Same request with different data is rejected; duplicate content can reuse the same active intent. Expired orders allow a genuinely new submission/order without another customer Lead.
- An order records a specific quote, deadline, seat and finance history. It links the intent/customer/opportunity. Identity conflicts remain reviewable and do not invent a formal opportunity or new Lead.

## Submission and recovery

One user action performs two durable transactions: A saves the contact, intent, applicable opportunity and eligible events; B validates current class/price/seats, then saves the order, its browser authorization, associations and Checkout. Failure of B does not roll back A. A failed A emits no business event. Lookup and retry use the original request and visitor; a missing response is not a new application. No workflow engine or new business environment variable is introduced.

## Access

The existing random HttpOnly visitor cookie can continue only orders explicitly authorized for that visitor. The new table stores a visitor-bound digest and the original visitor expiry. It grants no email-wide session. An order number, same email/name/phone, CRM identity match or link alone grants no access. My enrollments immediately lists every order with a currently valid grant for this browser, including different learners and submitting email addresses. Order details display the submitted email as unverified unless the exact mailbox session was proven. This browser-only list does not imply email verification and cannot discover additional orders from matching contact details. Email OTP is required to find other historical orders under an email address; a valid existing email session is reused. Orders visible through both scopes appear once. Order confirmation links only locate orders. Logout revokes guest order grants and clears their visibility in other tabs. Expired visitor or order grants cannot be used to list or open orders. Existing sensitive aftercare mutations continue to require email verification and financial permissions.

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

Fixed-class applications, waitlists, course preferences and one-to-one first requests are guest submissions. Managing existing requests, email-wide historical lookup in My enrollments and accepting a targeted sales-assisted offer still require email verification. An initial private request is not an order or confirmed schedule.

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

## Payment proof completion

After the server confirms a proof has been saved, navigate to that order’s Enrollment details using replace navigation. Remove proof-editing parameters, retain language and source navigation context, and use the existing browser grant without an OTP detour. The detail shows pending Finance verification and submitted transfers; proof submission is never full payment or a Purchase event. Explicit rejection stays on the upload form with its reason. A lost response first checks the original upload receipt and navigates only after saved status is confirmed; no duplicate proof or event is created.

## Independent fixed-class purchases and sales progress

Only an existing active registration for the same learner and class prevents another seat reservation. Cancelled, expired or refunded registrations do not impose a permanent ban: current intake, price, capacity and access checks still apply. Customer identity matching remains unchanged; the same email by itself never proves the same person. Identity release/merge creates independent associations for previously unlinked purchases and is idempotent. It never rewrites an existing historical opportunity link.

One eligible new contact emits one `Lead`; one saved intent emits one anonymous `SubmitApplication`; one new order emits one `InitiateCheckout`; first fully verified course payment emits one `Purchase` per stable order key. A second independent order under the same customer creates another opportunity/Checkout/Purchase, never another Lead. Partial payments, proof upload, repeated verification and transfers do not invent a second Purchase. Order-creation failure retains its saved customer/intention/opportunity and eligible pre-order events, without Checkout or Purchase.

The customer worklist separates actual registration/payment progress from stored human sales follow-up. Each opportunity displays its own order count and payment states. Historical multi-order opportunities retain all states and orders through the existing opportunity-detail link; counts include closed history and are not sales counts.

## Order email recovery

New order-related emails carry an encrypted, environment- and order-bound capability in the URL fragment. No email, phone, plain customer ID or bearer query parameter is exposed. Its fixed lifetime uses the existing database setting `enrollment_rules.emailSessionHours` (default/max seven days); recovery grants are bounded by that lifetime, the current configured duration and the browser session. It uses the existing private credential keyring; no new environment variable, database schema or configuration is needed. If encryption is unavailable, email keeps its existing URL and normal verified-access requirement; order creation is never blocked. Retaining old keyring versions retains their issued links until expiry. Changing an order's recipient invalidates its earlier capabilities. These links remain private bearer links: forwarding one can grant access to that single order until expiry.

An already authorized browser continues directly. A new browser sees one explicit “Continue to enrollment” action; only that POST grants the existing visitor a single-order authorization. GET, mail previews and link scanning grant nothing. No mailbox-wide session, customer merge, Lead or financial state change occurs. The link is reusable within its fixed expiry to survive delivery scanning, retry or opening on another device; it does not slide or replace a new email verification session. Expired, modified or unavailable links offer normal email verification. Sensitive transfer/refund confirmations retain their existing verification rules.

Pending-payment email has a primary payment/proof action and a secondary detail action. Its destination is evaluated from current order/payment/proof/class facts: only a currently payable order without awaiting verification opens payment; paid, cancelled, expired and proof-review states open details. Other order emails open details (including their existing refund/invitation view). My enrollments remains a secondary footer entry and grants no access to other orders. Legacy emails keep working with their existing verification path; no historical email is resent.


### 经营看板与日报：业务单位和邮件恢复

- 客户、商机、申请、订单各按对应ID去重。申请完成率使用已建单申请／提交申请，旁列去重订单；同一客户的多笔独立购买不合并。首次付费按规范CRM客户计数，不是学员人数，既有目标值不改。
- 付款跟进只含无待核凭证、未暂停的有效待付款／部分付款订单；待核款订单和待核转账组分列。订单到期不关闭商机；历史多订单商机分组可重叠，不可相加。
- 邮箱按实际验证码请求和确认计次，复用会话不新增验证。游客不请求验证不算失败。只统计可关联、已授权的请求，未知历史不补齐。
- 邮件服务器接受不等于收件箱送达。恢复链接到达可能是预览，按订单去重；新观察接口不授予权限，明确恢复仍只开放单笔订单。不记录链接密钥或新增Meta事件。过期链接单列，篡改链接不归因订单。到达后交凭证／付清只观察同一所选期间的业务关联，不宣称邮件促成成交。
- 看板、大屏及新Lark V6日报采用一致口径；历史V4/V5快照、历史通知、销售沟通记录和财务事实保留。班次容量仍按席位订单，教学／经济指标缺少导入数据时显示未接入，不补零。

详见在线统计说明的“销售日报”和“报名结果与付款转化”。本轮无结构变更或历史数据回填；新增恢复诊断复用现有审计表，仅从新版开始记录。

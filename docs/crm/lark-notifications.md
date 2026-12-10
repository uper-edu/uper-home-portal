# Lark standard notifications

The supported Lark event types and the daily digest have standard localized cards. The rule's selected language determines Chinese, English or Indonesian output. The synthetic policy preview shares the same presentation function as delivery. New booking/enrollment requests, reopened consultations, first-contact overdue, AI failures and notification failures opt in via notificationContentVersion=3. Already queued versions preserve their original snapshots and templates; in-app delivery is unchanged.

## Fields and privacy

Customer name and current owner come from the authorized customer and active employee directory. Questionnaire goals must be recognized original questionnaire options from the event's exact questionnaire fact, never a current AI profile summary. Website inquiries resolve the event's exact submission. Advisor requests resolve the exact task_request evidence, and assessment scores resolve the exact attempt and customer. Consolidated source access follows only the stored identity relationship. Missing mandatory request/assessment evidence cancels sending.

Occurrence and recording time are distinct. Unknown occurrence stays unknown. Recording time never substitutes for occurrence. Source types are localized; AI is not a source category. Full transcripts, detected contact/identity/account/address details and arbitrary free-form goals are excluded. A short original-language excerpt may appear only after the conservative whole-input privacy gate. Full evidence remains in CRM. Contact/identity holds show internal-review guidance.

## Scheduling

New outbox events carry notificationPolicyVersion=2; job snapshots retain it. V2 Lark scheduling ignores workdays and work start/end times. Explicit quiet windows, delay, scheduled send time, deduplication, group rate limit and retry controls remain effective. Assessment events retain the rule's individual scheduled-send cadence; the usual configured time is 18:00 Jakarta. They are not a merged daily assessment digest.

In-app notifications retain their existing behavior. Daily aggregate events can produce Lark on nonworking days while excluding in-app generation on those days. Existing per-rule/date event IDs prevent repeated scans from duplicating the aggregate. No migration rewrites historical jobs, changes task deadlines, creates tasks, changes Tier or replays notifications.

## Operations

### Business delivery control

**System settings → Integrations → Lark → Business notifications** is the single administrator entry for the current environment's master mode. **Simulation only** records simulations without sending Lark business messages; **Live permitted** still requires an enabled policy, a live channel, credentials, limits and an eligible recipient. This is permission to send, not delivery confirmation. The existing integration-administrator permission is required to read or change this setting. Sales operations shows its state read-only; authorized administrators get a link to the same integration page.

The master setting covers group and personal business notifications, including employee binding confirmations. It does not change emails, in-app messages, saved channel modes, policy status, recipients, credentials or schedules. Manual channel tests default to **Simulation check**, independent of the business master. An explicitly selected **Real TEST message** requires a live channel, valid credentials/recipient and a second confirmation; it sends one TEST message without customer data and does not enable business delivery. An omitted manual-test mode always simulates, including requests from older clients. Isolated fixtures cannot send real messages.

Configuration stays in the existing `portal_settings` JSON row `lark_delivery:<PORTAL_ENV>`; no new environment variable or schema migration is required. Missing configuration is off and is never initialized during reads or startup. An explicit mode change is version-checked and commits its setting, actor audit and request receipt in one transaction. A repeated operation ID returns its original receipt; stale revisions conflict. When a save response is lost, use **Check operation result** instead of submitting again. Enabling requires an explicit environment/scope confirmation.

Every off-to-on transition records a database UTC timestamp with microsecond precision. Only events recorded strictly after that timestamp can send. Pending jobs and unprocessed outbox events from before activation remain simulated; simulated, failed and unknown records are never replayed. Re-enabling starts a new boundary without rewriting queues or history. The worker checks again immediately before a group request or, for personal messages, after obtaining the app token and before sending the message. Turning off cannot recall a request that has already started. Already-enabled legacy rows retain their behavior until an administrator explicitly changes the mode.

中文：总开关位于“系统设置 → 集成配置 → Lark → 业务通知”，仅管理当前环境。销售运营只读展示；有集成管理权限的管理员可跳转修改。“允许实发”仍须策略、渠道、凭证和接收条件全部满足，不代表已投递。每次开启仅允许开启后发生的新事件，不补发历史；关闭后阻止尚未开始的请求。渠道模式、策略启停、邮件、站内消息和手动测试保持各自原有控制。配置存现有数据库，无新增环境变量或 SQL；保存有权限校验、版本冲突、审计和操作回执。

Bahasa Indonesia: Kontrol utama ada di **Pengaturan sistem → Integrasi → Lark → Notifikasi bisnis** dan hanya berlaku untuk lingkungan saat ini. Operasional penjualan menampilkan status hanya-baca; administrator integrasi dapat membuka pengaturannya. Izin pengiriman nyata tetap memerlukan kebijakan, kanal, kredensial dan penerima yang memenuhi syarat, bukan bukti terkirim. Pengaktifan hanya berlaku untuk peristiwa baru; riwayat tidak dikirim ulang. Penghentian memblokir permintaan yang belum dimulai. Mode kanal, status kebijakan, email, pesan dalam aplikasi dan uji manual tetap terpisah. Pengaturan memakai database yang ada, tanpa variabel lingkungan atau SQL baru, dengan pemeriksaan izin, versi, audit dan tanda terima operasi.

### Policy list

The policy page uses one compact list: event, recipients with each channel's saved mode, schedule, policy status and actions. Search matches event names, recipients and policy IDs; the status filter defaults to all policies. “Details” expands the trigger, routing, delivery rules and a synthetic message preview. IDs, version and timezone are under technical details. “Edit” keeps the existing form; deletion stays in the More menu with the existing confirmation and permission checks. Expand, search and filter do not save configuration or send notifications. Enabled means the policy is enabled; Live mode describes channel configuration, not delivery success or recipient eligibility. Check delivery records for actual results. A personal-channel test blocked by the signed-in administrator's missing binding does not imply that all policy recipients are unbound.

中文：通知策略使用单列紧凑列表，显示事件、接收对象及各渠道模式、发送安排、策略启停和操作。搜索支持事件、接收对象与策略编号，默认显示全部策略。展开“详情”查看触发、接收及投递规则和虚构消息预览；编号、版本、时区按需查看。调整沿用原编辑表单，删除保留在更多菜单及原确认流程中。展开、搜索、筛选不保存配置、不发消息。“已启用”不代表已发送，“实发模式”不代表收件人符合条件或投递成功；实际结果查看发送记录。当前管理员未绑定 Lark，不代表策略的所有接收人都未绑定。

Bahasa Indonesia: Kebijakan ditampilkan dalam satu daftar ringkas: peristiwa, penerima dan mode setiap saluran, jadwal, status kebijakan, serta tindakan. Cari berdasarkan peristiwa, penerima, atau ID; filter awal menampilkan semua kebijakan. Buka Detail untuk pemicu, rute penerima, aturan pengiriman dan pratinjau fiktif; ID, versi dan zona waktu tersedia di detail teknis. Edit dan konfirmasi penghapusan tetap menggunakan alur dan izin yang ada. Membuka detail, mencari atau memfilter tidak menyimpan konfigurasi dan tidak mengirim notifikasi. Status Aktif dan Mode langsung tidak membuktikan keberhasilan pengiriman atau kelayakan penerima; periksa catatan pengiriman. Administrator yang belum menautkan Lark tidak berarti semua penerima belum menautkannya.

Deleting a policy removes it from the active list and stops it from being used for future events. Queued notifications retain their original schedule and snapshot. Delivery and change history remain available. A deleted default policy is not recreated on restart.

Policies can select Lark group notifications and Lark personal notifications independently. Personal notifications use the enterprise app and the policy's per-owner limit, without a group channel or Webhook. Live app delivery requires the personal channel to be in live mode, the app credentials and a matching, authorized owner binding. The same channel mode applies to account binding confirmations. Simulated confirmations do not contact Lark. Personal preferences continue to apply. Customer assignment supports the eligible new owner's private message. Daily summaries and notification delivery failures support group delivery. The editor displays the equivalent options for existing combined Lark rules. Untouched legacy rules and already queued snapshots retain their original recipient and group restrictions. The personal channel can further restrict those private deliveries to simulation. Saving the split options makes future events follow the explicit selection.

Local 3000 and regular company test start notification workers with the API. Stop the application for offline maintenance or use an independent simulation database for company-test acceptance. Real acceptance messages require explicit authorization. Simulated acceptance does not establish actual group receipt or Lark-client visual rendering.

On first upgrade, keep the two retired variables in the running environment until the migration has recorded the modes. Existing live groups stay live only if legacy configuration allowed live sending. The personal channel inherits live mode only if both legacy settings permitted business delivery. Missing settings migrate to simulation. If binding confirmations used to bypass a business delivery restriction, the new shared personal channel also applies simulation to those confirmations. Check the saved modes before removing the variables. The process switch remains in force. Local CRM and company test read the built-in group destination from `LARK_GROUP_CRM` in the private server environment. The test button follows its saved channel mode.

## Content update

Empty and unknown fields are hidden, including unknown occurrence time and unassigned owner. Substance precedes metadata: original questionnaire needs for registration; exact triggering customer-message excerpt (sales text labeled separately) for advisor requests; stored assessment outcomes and section counts for assessments. Short excerpts retain their original language; the whole source is checked for recognized privacy risks before truncation. Protected excerpts are omitted entirely, not replaced by an AI paraphrase. This filter is conservative and does not guarantee detection of every sensitive fact. Full original text remains in CRM. Assessment display does not change the scoring rules or infer an official level from total score.

### 每日汇总正文

新版 `daily.digest` Lark 正文使用每日新增客户卡片，页面预览和发送共用渲染器。统计源为 `dailyStageCounts`：指定运营日期新建的客户、按汇总时当前销售阶段分组，保留既有规则筛选；不表示全量客户分布或阶段推进次数。只展示非零阶段；已知零新增显示0，异常数据提示核对，旧阶段不推断映射。站内模板仍独立保留，Lark使用标准卡片。系统预置的每日汇总默认启用，使用「Lark 群通知」和站内消息。曾因旧团队范围待复核而停用的预置策略会恢复启用，保留已有渠道、筛选和排期。管理员后来主动停用时，重启不会重新开启。

## Other six active event types

| Event | Business content and exact source |
| --- | --- |
| booking.requested | Pending booking request; exact task_request evidence and corresponding customer message, never a confirmed appointment. |
| enrollment.requested | Pending enrollment request; exact task_request evidence and customer message, never confirmation of enrollment or payment. |
| conversation.reactivated | Reopening the consultation session, not proof of a new customer message. The new event includes its conversation ID; no arbitrary latest message is attached. |
| task.overdue | Existing consultation first-contact requirement and its original response deadline. No new task, deadline or Tier action. Contact/identity restrictions retain internal-review guidance. |
| ai.failed | Existing failed AI reply and its conversation association. No raw error, partial generated answer, endpoint or credential is transmitted. |
| notification.failed | Exact failed/unknown job: affected notification type, channel and attempts. Unknown delivery explicitly requires checking before retry; no raw errors or replay. |

New request cards verify customer ownership and action type. Missing mandatory request evidence cancels delivery. Operational cards use notification settings/logs or the customer's conversation as the button destination. Policy previews use a separate synthetic sample factory, never a fallback for real customer data. Shared cards use the event header categories documented below.

### Remaining activation and acceptance boundaries

The daily rule reports daily new customers, rather than all-customer health or conversions. Simulation verifies aggregation-to-delivery without establishing real group receipt. See the dated acceptance records for assessment test deliveries.

## Deadline context in Lark notifications

A concrete task/request/commitment deadline is accompanied by a localized remaining/overdue duration, explicitly marked as the status at send time. The exact deadline remains visible. Standard cards and the generic scheduled-notice path use the same countdown helper as CRM. The worker computes against each delivery attempt's processing clock; the card builder overrides any stale preview reference with its send clock. Retries and deferred delivery therefore do not preserve an outdated remaining-time string. The duration is natural elapsed time, not working hours. Date-only commitments keep their date and never acquire an invented midnight or hourly countdown. This is message presentation only: no change to due dates, schedules, business states, channel enablement, deduplication or retries. Existing Lark messages are immutable and are not resent to refresh their countdown.

## Exact button destinations (local implementation, 2026-10-31)

New cards carry only opaque source IDs in their links. The CRM authorizes the customer before resolving any source. Assessment cards open the exact attempt; customer requests open the original interaction box in the customer panorama (sales-record requests open their source history); reactivation opens the specific conversation; AI failure opens the exact failed message. First-contact and agreement notices open their respective existing records. Delivery alarms open the original delivery job in notification settings. New-customer cards use the linked questionnaire fact or website submission when available, otherwise explicitly open the profile. A missing target produces an unavailable/no-access message, never a latest-record fallback.

Daily links retain the saved operating date, timezone and rule filters, intersected with current customer visibility. New digest snapshots persist that scope. Older snapshots use their original saved rule/calendar when sufficient; incomplete scope is rejected. Header templates now use the shared event color mapping documented below. Existing sent cards are not updated or replayed.

## Header colors

One shared mapping controls both outgoing card headers and synthetic policy previews: blue for new customers/reactivation, ordinary requests and agreement/appointment reminders, orange for overdue contact requirements or unconfirmed delivery, turquoise for completed assessments, red for definite AI/delivery failures, and grey for daily summaries. The existing textual event and failure/unknown distinction remains visible. These categories do not imply payment, successful enrollment, assessment quality or new task urgency. Preview colors use existing admin semantic pairs; actual Lark colors are platform-rendered templates. No old card is resent to apply color.

## New-configuration defaults (2026-10-31)

New notification policies default to English (`en`). New Lark channels and the no-configuration hourly fallback default to100 messages per group per hour. Frontend forms and backend use `larkNotificationDefaults`. Explicit saved language/channel limits remain unchanged, including zero and nondefault limits. Historical rule/job limits still use the existing strictest-legacy fallback when no explicit channel limit is saved; changing a default does not rewrite historical snapshots or existing settings. New policies still require an explicit Lark channel selection and save; nothing is enabled automatically.

## Customer agreement reminders

`commitment.due` defaults to in-app, Lark group and Lark personal delivery. The policy uses the existing system group and sends the personal copy to an eligible, bound customer owner. It is an always-on system reminder, not an optional update. New defaults do not silently overwrite existing rules; local activation is explicit, versioned and audited. Existing custom filters, language and limits remain unchanged.

The blue card shows the customer, privacy-screened agreement text, exact agreed time (or original date only), deadline status at send time when an instant exists, and owner. Empty values stay hidden. “View agreement” opens the specific agreement in Follow-up. Paused contact or unresolved identity retains the internal-review warning. No new task, automatic contact or Tier change is created.

New events use the shared localized card. Cancelled/changed-away agreements are not delivered. Activation does not replay processed events or create Lark reminders for agreement instants before activation; date-only agreements compare dates in the agreement timezone without inventing a time. The notification worker remains paused during local acceptance; no real sends are part of this verification.

## Enrollment operational notices

The policy editor and Delivery records now cover three enrollment milestones alongside existing CRM state notices. They use the same group channels, policy language, schedule, hourly limits, queue and failed/unknown handling. They do not use a second enrollment-only Lark sender.

| Saved event | Trigger and repeat behavior | Card and destination |
| --- | --- | --- |
| `lead.created` with enrollment verification evidence | A newly eligible customer is first created by successful enrollment email verification. One enriched New lead card; no additional `enrollment.email_verified` for the same transition. Existing new-lead policy selection remains in force. | New lead · enrollment email verified, selected class, exact verification record. Existing source facts remain available. |
| `enrollment.email_verified` | A real enrollment OTP verifies a previously unverified intent for an existing customer or identity-review case. One event per intent or assisted application. Assisted OTP verification records its committed fact in the same outbox and links the exact existing opportunity; a prepared but unverified offer is not evidence of verification. A reused valid session, login-only code, resend or repeated verification does not notify again. | Selected class and verification result. Identity review is explicitly internal, not a valid new Lead. Opens the exact enrollment intent in CRM. |
| `enrollment.order_created` | A valid public, assisted or staff-created order is successfully committed. One event per order, including independent orders created in the same minute. | Current order total, verified receipts and current enrollment state. Group card: exact financial order, plus linked opportunity when present. Owner copy: the linked opportunity, otherwise the customer record. Does not promise payment. |
| `enrollment.proof_received` | A new proof is committed. One event per order + file digest, regardless of repeat callbacks or identical reuploads. A different proof remains a separate event. | Reported amount is explicitly unverified; current order and receipts are read at send time. Group card opens the exact financial order. Owner copy shows that verification is pending and opens the linked opportunity. Upload does not establish verified payment. |

The enrollment milestones are operational records. Order and proof notices additionally reach the customer's owner (see below); the other enrollment records are group-only. Their policy editor hides customer source/Tier/stage filters and per-customer time-window deduplication; server validation enforces this. This prevents unrelated null-customer orders from suppressing one another and lets staff see an identity-review milestone without promoting that identity, assigning ownership or creating a follow-up task. One business event/group is delivered once even when multiple policies select that group, and one business event reaches each owner recipient once across the in-app and Lark channels. Normal group limits still apply. No role or financial visibility is expanded.

Every new event is enqueued in the same transaction as its business change, with a stable environment/event/source ID and database uniqueness. Failure rolls both back. The worker resolves the exact saved verified intent/order/proof; missing source cancels the job. Cards exclude OTPs, full email/phone, bank references and proof files. Buttons carry only opaque record IDs and the destination applies the current user's normal CRM/Finance permissions.

**Management:** CRM → Sales operations → Notifications → Notification policies / Lark channels / Delivery records. New defaults are installed by the manually reviewed environment SQL in [v20261205032613](../../releases/v20261205032613/README.md), never at startup. Review the existing group's members and delivery mode before activation. Learner emails stay in the enrollment mail queue; these group notices use `notification_jobs`. No new historical `enrollment_notification_receipts` Lark simulation is created for payment proofs. Already saved receipts are retained. Class-opening and weekly legacy Lark simulations are unchanged and are not activated or replayed by this release.

### Owner notices for orders and payment proofs

From [v20261209155407](../../releases/v20261209155407/README.md), `enrollment.order_created` and `enrollment.proof_received` also notify the customer's owner, so Sales learns that a customer has entered payment and can answer progress questions while Finance verifies a proof. `enrollment.email_verified` and `enrollment.application_needs_help` stay group-only.

- **Recipients.** The owner copy follows the order's own customer: order → `enrollment_customer_records` → customer. A merged identity uses its surviving record. An assigned customer notifies the current owner; an unassigned customer uses the existing global route to authorized CRM managers. Personal notification preferences, roles, record permissions and the linked-account rule for Lark personal messages apply unchanged.
- **Channels.** An in-app notice and, when the saved policy selects `lark_personal`, a Lark personal message to a linked account. The group card to operations keeps its financial actions.
- **Content.** The in-app line shows the customer, the event and the current enrollment state with the class in the policy language, for example `Awaiting payment · HSK1 · Standard · 12 Dec` and `Proof awaiting verification · HSK1 · Standard · 12 Dec`. Opening it goes to the opportunity linked to the order, or to the customer record when no opportunity is linked. The owner's Lark personal card uses its primary button for the same destination.
- **Skipped owner routes.** A missing order/proof source, an order without a customer record, or a customer whose identity review is pending produces the group record only. The planning audit records `enrollment_source_missing`, `enrollment_customer_unavailable` or `identity_pending`. A staff-inserted order for a new unverified contact therefore stays an operational record until the identity is confirmed.
- **Unchanged.** No ownership is assigned, no follow-up task is created, nothing is replayed, and Finance keeps the exact financial order as its primary action.

A job marked **simulated** made no external request. **Accepted** means Lark's interface accepted it, not proof that everyone read or received it. **Unknown** must be checked before another attempt; do not replay history. This local release has no authorization to send real group messages or change existing environment configuration.

## Effective delivery and recipient diagnostics

Notification policies, channels and integration checks share a read-only effective-delivery summary. A saved live channel can still be simulated because the environment business gate is closed or the runtime is isolated; a zero hourly limit means waiting, and a missing group reference is a configuration block. The interface shows those reasons without creating settings or changing destinations. Opening a diagnostic link filters the exact policy; editing and saving remain explicit, versioned and permission-checked. Missing `sales`/`ops` references are never silently mapped to the system group. Existing failures and unknown outcomes remain visible and are not replayed. The global operational alert separates configuration issues from failures among the latest 200 returned jobs.

| Audience | Existing behavior retained |
| --- | --- |
| `enrollment.email_verified`, `enrollment.application_needs_help` | Selected groups only; no personal jobs or in-app items. |
| `enrollment.order_created`, `enrollment.proof_received` | Selected groups, plus the customer's owner in-app and by eligible Lark personal message. An unassigned customer follows the existing global route. |
| New eligible customer after email verification | One enriched `lead.created`; keep that saved policy's group/personal selection and eligibility checks. |
| Customer assignment | Eligible new owner only; no manager/group fallback when unbound or unavailable. |
| Daily summary and notification delivery alerts | No personal direct messages. |
| Other existing notices | Keep saved channels, preferences, owner routing and current record permissions. |

中文：已保存的实发模式不等于当前会实发。页面分别说明环境业务暂停、隔离模拟、限额等待、群引用缺失及凭证问题，不自动改投、不重放历史。报名邮箱验证和待协助记录只发所选群；报名订单创建和付款凭证提交另外通知订单客户的负责人（站内，及已绑定账号的 Lark 私信），未分配客户沿用全局路由至有权处理的 CRM 管理者；新有效客户的验证合并至原新客户策略，沿用该策略的群／个人选择。分配仅通知有资格的新负责人，未绑定不回退给群。配置问题与发送失败分开显示；异常排查按雅加达运营日统计全部明确失败，并跨日期展示所有未知结果。历史详情可游标分页查询，不受最近200条限制。

Bahasa Indonesia: Mode langsung yang tersimpan tidak berarti pengiriman nyata sedang aktif. Antarmuka membedakan jeda lingkungan, simulasi terisolasi, batas kanal, referensi grup yang hilang dan masalah kredensial, tanpa pengalihan atau pengiriman ulang otomatis. Verifikasi email pendaftaran dan catatan yang perlu bantuan hanya ke grup terpilih. Pesanan pendaftaran dan bukti pembayaran juga memberi tahu penanggung jawab pelanggan melalui notifikasi dalam aplikasi dan pesan pribadi Lark dengan akun tertaut; pelanggan yang belum ditugaskan mengikuti rute global. Verifikasi pelanggan baru mengikuti kebijakan Pelanggan baru yang tersimpan. Penugasan hanya ke penanggung jawab baru yang memenuhi syarat; akun belum tertaut tidak dialihkan ke grup. Masalah konfigurasi dipisahkan dari kegagalan dalam 200 catatan terakhir.

## Reviewed default routes

These defaults apply to new installations and the separately authorized legacy-route cleanup. They do not automatically replace saved administrator choices.

| Event | Default group route | Other selected channels |
| --- | --- | --- |
| lead.created, handoff.requested, booking.requested, enrollment.requested | Existing Lark system group | In-app and personal |
| assessment.completed, conversation.reactivated, task.overdue, ai.failed | None | In-app and personal |
| notification.failed | None | In-app only |
| conversation.updated | None; remove dormant legacy references | In-app only |
| enrollment.email_verified | Existing Lark system group | None |
| enrollment.order_created, enrollment.proof_received | Existing Lark system group | In-app and personal to the customer's owner; existing global route when unassigned |
| lead.assigned | None | In-app and personal to the eligible new owner |
| commitment.due | Existing Lark system group | In-app and personal |
| daily.digest | Existing Lark system group | In-app |

Personal selections retain the existing owner, binding, preference and permission checks. They do not broadcast private messages to every manager. AI-failure in-app notices use the existing manager scope. The private recipient still needs to qualify under the existing rules.

The cleanup changes only selected channels and group/groupIds. It preserves enabled states, recipients, filters, schedules and previous versions. Each edit records a new version and audit entry. Old jobs and failure records remain unchanged. The existing environment business-delivery gate stays off. The daily digest still covers only new customers and their current stages; it does not replace assessment, overdue or failure notices.

中文：四类销售入口通知统一使用现有“Lark 群通知”。测评完成、重新咨询、首次跟进逾期和AI失败保留站内／个人选择，取消群广播；投递最终失败仅保留管理员站内提醒。聊天更新清除不生效的旧群引用。个人接收仍按原负责人、绑定、偏好和权限判断，不新增管理员私信广播。规则启停、排期、权限和历史不变，不补发旧消息，不开启实发。

Bahasa Indonesia: Empat notifikasi masuk penjualan memakai grup Lark sistem yang ada. Penyelesaian asesmen, konsultasi dibuka kembali, kontak pertama terlambat dan kegagalan AI tetap memakai kanal dalam aplikasi/pribadi tanpa siaran grup. Kegagalan pengiriman hanya memakai notifikasi dalam aplikasi untuk manajer. Hapus referensi grup lama yang tidak aktif dari pembaruan percakapan. Penerima pribadi tetap mengikuti penanggung jawab, akun tertaut, preferensi dan izin yang ada. Status, jadwal, izin dan riwayat tetap dipertahankan; tanpa pengiriman ulang atau aktivasi pengiriman nyata.


## 异常排查与销售日报

- 销售运营 → 异常排查沿用 `integration-readiness` 地址和 `notifications.manage` 权限；当前配置按渠道与原因归并，停用引用不报故障，模拟／关闭实发为模式说明。所选日失败使用作业完成时间；未知结果不受日期限制，历史保留作业仍可查。按作业数、累计尝试数分别呈现，不把重试当新业务。历史无可靠完成时间的失败只在历史范围查询，不伪造时间。
- 经营看板 → 销售日报复用原日期、HSK级别、班型和客户访问范围。发生量、当前积压、同批申请进展分开；指标详情与总数同次读取，查看详情或刷新会产生新的查询截至时间。详细口径见 [销售日报](sales-daily-report.md)。
- 新生成 `daily.digest` 的 `notificationContentVersion=4`；保存生成时的无个人资料汇总快照，Lark正文采用与日报相同定义，链接至报表。旧事件与排队作业保持原版本、原内容、原规则／日去重键；不重新生成、不重放。既有站内模板与收件范围保留。
- 无新增数据库表、SQL、环境变量、权限或发送开关；当前模式、渠道、凭证、启停状态和调度不变。只读排查不新增“已处理”、自动重试或人工补发。

English: Troubleshooting aggregates all jobs for the selected Jakarta operating date and shows unknown outcomes across all dates. Current configuration recovery does not erase failed history. Sales daily reports separate independent activity, current backlog and a common submitted-application cohort. New version-4 Lark digests snapshot the same definitions at generation time without contact details; old snapshots, permissions, rules, modes and schedules stay intact.

Indonesia: Penelusuran masalah menghitung seluruh pekerjaan pada tanggal operasional Jakarta dan menampilkan hasil tidak diketahui dari semua tanggal. Pemulihan konfigurasi tidak menghapus riwayat gagal. Laporan penjualan memisahkan aktivitas, antrean saat ini, dan kelompok pengajuan yang sama. Ringkasan Lark versi 4 menyimpan angka saat dibuat tanpa kontak pribadi; snapshot lama, izin, aturan, mode, dan jadwal tetap dipertahankan.

### Guest V2 local candidate

Guest contacts can become processable before OTP. Existing `enrollment.email_verified` notices still require a real enrollment OTP; session reuse and order reads do not manufacture verification notices. Order/proof milestones retain their exact-record semantics.

`enrollment.application_needs_help` records a saved fixed-class intent with an unknown or confirmed no-order outcome, once per intent. It excludes existing-order duplicates and quote changes awaiting explicit acceptance. If an order subsequently exists, source resolution suppresses the obsolete assistance card. No notification rule or destination is created/enabled automatically; administrators may use the existing policy editor after reviewing routing. This local change does not enable sends or replay old records. Cards say whether the outcome is unknown; staff check the original result before resubmission.

New daily digest content version 5 separates five core sales activities from optional email diagnostics and adds first-request counts. Historical digest snapshots remain unchanged.

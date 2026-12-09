# 报名付款进度：负责销售通知（第一版）

版本目录 `v20261209155407`。分支 `feat/20261209155407-enrollment-owner-notices`，基于 `origin/release` 的 `312db92` 切出（按本次要求不带入 `main` 上未测试的代码）。目标提交号以远端功能分支 `origin/feat/20261209155407-enrollment-owner-notices` 的最新提交为准。

## 内容

本版只做两件事，复用已有的报名事件和通知框架，不新建事件、不新建表：

| 场景 | 触发事件 | 销售看到 | 点开后 |
| --- | --- | --- | --- |
| 订单创建、待付款 | `enrollment.order_created`：报名订单提交成功，尚未付款 | 站内通知「报名订单已创建」，内容为当前状态加班次，状态取系统既有名称「待付款」（英文 Awaiting payment） | 订单关联的商机；没有关联商机时打开客户资料 |
| 客户提交付款凭证 | `enrollment.proof_received`：客户上传付款凭证成功 | 站内通知「付款凭证已提交」，状态显示「凭证待财务核实」（英文 Proof awaiting verification） | 同上 |

- **接收人**：订单所属客户的当前负责人。客户没有负责人，或负责人已不合规时，沿用“全局通知路由”发给有权处理该客户的 CRM 管理者。合并后的客户按合并后保留的记录找人，不按“最近一个客户”猜测。
- **渠道**：站内通知，以及策略勾选「Lark 个人通知」时的 Lark 私信。私信要求员工已绑定 Lark 账号，且个人渠道和环境业务开关已开启。原有 Lark 群里的运营卡片不变，财务仍以具体订单或凭证为入口。
- **不通知个人的情况**：订单或凭证记录不存在、订单没有关联客户、客户身份待核对（例如运营代建订单时新录入的联系方式）。这时只保留群里的运营记录，规划审计写明原因。不自动分配负责人，不建跟进任务。
- **去重**：一张订单、一份凭证各产生一个事件。同一条业务记录对同一个接收人只规划一次，站内与 Lark 私信各算一个渠道。
- **个人偏好**：这两类属于“可选动态”，销售可在「账号菜单 → 通知设置」关闭 Lark 私信，站内通知不受影响。
- **不补发**：只对策略生效后新产生的订单和凭证生效，历史事件不重放。
- **文案语言**：站内通知里的状态和班次跟随该策略的“通知语言”，与现有群卡片一致。

实现位置：`src/utils/enrollmentNotification.ts`（事件范围与负责人入口）、`server/portal/enrollmentOwnerNotice.ts`（按订单找客户）、`server/portal/worker.ts`（规划与发送）、`server/portal/notificationDelivery.ts`（Lark 卡片按钮）、`server/portal/inappInbox.ts`（站内入口）、`server/portal/policy.ts`（策略校验）。使用说明见 [docs/crm/lark-notifications.md](../../docs/crm/lark-notifications.md)。

## 三环境差异

| 环境 | 执行 SQL 后两条策略的渠道 | Lark 个人通知 |
| --- | --- | --- |
| dev | 站内 + 原有 Lark 群 | 不新增。按本次要求 dev 不用 Lark 通知；本地库没有 `lark_delivery:dev` 开关，群任务也只模拟 |
| test | 站内 + Lark 群 + Lark 个人 | 需个人渠道为 live、`lark_delivery:test` 开启、员工已绑定 Lark |
| prod | 站内 + Lark 群 + Lark 个人 | 需个人渠道为 live、`lark_delivery:prod` 开启、员工已绑定 Lark |

代码默认值（新装库）为站内 + Lark 群 + Lark 个人。Lark 业务实发在每个环境默认关闭，只有数据库开关显式开启才会外发。

## 数据库与执行

- **内容**：一条幂等 DML，`{dev,test,prod}/sql/increments/v20261209155407_enrollment_owner_notices.sql`，各环境 `full.sql` 与同目录增量逐字节一致。它只把仍为 `["lark_group"]` 的两条已保存策略（`enrollment.order_created`、`enrollment.proof_received`）改为新渠道，并把接收人设为 `owner`：版本加 1，`effective_at` 取执行时刻，旧配置写入 `rule_versions`，新增一条审计 `configuration.enrollment_owner_notices_v1`。启停、所选 Lark 群、排期、语言、限额、其他策略、凭证、已排队任务和历史发送都不动。
- **不建表、不改结构**，不动 `trial_schema_versions`，无外键。
- **前置**：MySQL 8，`trial_schema_versions` 的 v20 为 `ready`，三条策略表存在且没有触发器。
- **门禁**（任一不满足即报错并保持零变更）：库名与环境核对、版本与结构、策略的 `event` 与 ID 不一致、群策略带“待路由复核”或旧团队筛选、`rule_versions` 与当前配置冲突。
- **保持零变更的情况**：两条策略的渠道已被人工改过、策略已删除、脚本已执行过，或库里没有这两条策略。脚本不新建也不覆盖，这类情况在通知策略界面单独处理。
- **执行**（由获授权人员手工执行，启动和发布步骤都不执行 SQL）：

  1. 先做下面的只读预检，确认两条策略仍是 `["lark_group"]`；
  2. 备份 `notification_rules`、`rule_versions` 中这两条策略的行；
  3. 核对 `SELECT DATABASE()`，把 `@uper_expected_database` 设为核定库名，`@uper_expected_environment` 设为 test 或 prod；
  4. 执行对应环境的 `sql/full.sql`。遇错即停并 `ROLLBACK`，客户端不要开启“遇错继续”；
  5. 用下面的核对语句确认两条策略各多一个版本，渠道和接收人正确，审计为 1 条且 `changes` 含 2 个元素；
  6. 再执行一次，确认 `updated_policies = 0`，审计仍为 1 条。

只读预检：

```sql
SELECT id, enabled, version, config->>'$.event' AS event, config->'$.channels' AS channels,
       config->>'$.recipient' AS recipient,
       COALESCE(config->>'$.requiresRoutingReview','false') AS needs_routing_review,
       COALESCE(JSON_LENGTH(config->'$.teams'),0) AS legacy_teams
FROM notification_rules
WHERE id IN ('enrollment.order_created','enrollment.proof_received');
```

执行后核对（test 环境 `channels` 为 `["inapp", "lark_group", "lark_personal"]`）：

```sql
SELECT id, enabled, version, config->'$.channels' AS channels, config->>'$.recipient' AS recipient
FROM notification_rules
WHERE id IN ('enrollment.order_created','enrollment.proof_received');

SELECT action, data->>'$.environment' AS environment, JSON_LENGTH(data->'$.changes') AS changed_policies
FROM portal_audit
WHERE action='configuration.enrollment_owner_notices_v1';
```

执行顺序没有强制要求：先执行 SQL 再发布，旧版对报名事件只处理群渠道，不会多发；先发布再执行 SQL，则执行前只有群通知。

## 回退

- **只收回销售通知，代码不回退**：在「销售运营 → 通知策略」把这两条策略的「站内消息」和「Lark 个人通知」取消后保存，或直接停用。保存会产生新版本和审计，历史发送记录保留。
- **回退应用镜像**：先按上一条把两条策略改回仅 Lark 群并保存，再切回发布前记录的上一版镜像。顺序不能反。旧版规划器对报名事件只处理群渠道，不会多发，但旧版策略编辑器无法保存带站内或个人渠道的这两条策略。
- 不回滚整库，不删除通知、订单、凭证或审计记录，不重放任务。

## 验证

- **单元与集成测试**：`tests/enrollmentOwnerNotice.test.ts` 7 项（路由、站内入口、三语原因文案、三端 SQL 对称与门禁），`tests/enrollmentNotifications.test.ts` 覆盖策略校验、负责人卡片按钮、站内文案和个人偏好文案。
- **最终版本全量检查**（2026-12-09，分支工作区）：`npm test` 共 2611 项，2567 通过、0 失败、44 跳过；`npm run lint`、`npm run build`、`node scripts/mysql-query-catalog.mjs --check`、`git diff --check` 通过。
- **SQL 演练**：本地 MySQL 8.0.46 的一次性库，三端各 21 项共 63 项通过。覆盖正常应用、重跑零变更、停用保持停用、自定义渠道不动、待路由复核／身份冲突／版本冲突／环境／库名／结构门禁阻断且零变更、其他报名策略不动。演练库已删除。
- **本地 dev 库**：2026-12-09 08:32:50 UTC 执行 dev 增量，两条策略为 v2，渠道 `["inapp","lark_group"]`，接收人 `owner`；重跑 `updated_policies=0`。
- **本地端到端**（真实 HTTP 入口，20 项通过）：销售在商机上发起协助报名，学员完成邮箱验证并确认，订单进入待付款，负责人 Robert 收到站内通知，Lark 群任务为 simulated；学员提交付款凭证，订单进入凭证待核实，负责人再次收到站内通知；两条通知都能打开对应商机。未分配客户的订单通知发给 4 位有权处理的 CRM 管理者，不发给仅有销售角色的账号。运营代建的待核对身份订单只生成群记录。全程 Lark `accepted` 数量为 0。
- **内置浏览器目视**（中文桌面端）：站内铃铛列表、点开后的商机页、通知策略详情和编辑器的渠道显示正常。
- **未验证**：Lark 私信实发（本地没有绑定，业务开关关闭）；test 和 prod 未执行 SQL、未部署；英文、印尼文界面和移动端未做浏览器验证。

## 执行记录

- dev（本地 3000 的 Docker MySQL `uper_local_crm`）：2026-12-09 08:32:50 UTC 执行，SHA-256 `2f8eda8ae6b18ed31f4b1261c9938d47605e652e6a3b069f30d28dd614c9faa8`，重跑零变更。
- test：未执行。
- prod：未执行。

## 四维核对

- DDL：无。
- DML：一条幂等增量，只改两条通知策略的渠道和接收人。三端只有渠道计划和环境名不同。
- 环境变量／容器：无变化。
- 后台与外部配置：test 和 prod 执行 SQL 后，负责销售会收到站内通知和 Lark 私信。Lark 私信依赖已有的个人渠道模式、`lark_delivery:<环境>` 开关和员工 Lark 绑定，本版不改这些配置，也不开启实发。dev 不新增 Lark 路由。

## 发布通知文案

发布时把下面两段发到相关群。本版只影响内部同事，学员端没有变化。

### 中文

【发布通知】CRM 新增“报名付款进度”销售通知（第一版）

上线后，客户付款进度的两类情况会通知负责销售：

1. 订单创建、待付款：客户报名成功生成订单（尚未付款）时，负责销售收到通知，知道客户已进入付款环节。
2. 客户提交付款凭证：客户上传付款凭证后，负责销售同步收到通知，状态显示“凭证待财务核实”，可以直接答复客户“正在核款”。实际到账以财务核验为准。

对销售
- 通知在 CRM 右上角铃铛（站内通知）。Lark 个人通知已启用的同事同时收到 Lark 私信。
- 点开通知直达该客户的商机；没有关联商机时打开客户资料。
- 客户没有负责人时，通知发给有权处理的 CRM 管理者，与现有规则一致。
- Lark 私信可在「账号菜单 → 通知设置」按类型关闭，站内通知不受影响。
- 客户身份待核对时（例如运营代建订单时新录入的联系方式），暂不通知个人。身份确认后新产生的通知按负责人发送，之前的不补发。

对运营
- 原 Lark 群里的「报名订单已创建」「付款凭证已提交」运营卡片不变，仍发到所选群。
- 需要调整时，在「销售运营 → 通知策略」修改这两条策略的渠道、群和启停。

对财务
- 核款流程、页面和权限不变。
- 销售看到“凭证待财务核实”后可能来询问进度，请按现有流程答复。

对学员
- 没有变化，不新增任何短信、邮件或 WhatsApp 通知。

其他
- 只对上线后新产生的订单和凭证生效，不补发历史记录。

### English

[Release notice] CRM: payment-progress notices for Sales (Phase 1)

After this release, the Sales owner of a customer receives two new notices:

1. Order created, awaiting payment. When a customer's enrollment order is created and is not yet paid, the owner is notified that the customer has entered payment.
2. Payment proof submitted. When a customer uploads a payment proof, the owner receives a notice showing “Proof awaiting verification” and can tell the customer that verification is in progress. Actual receipt is confirmed by Finance.

For Sales
- Notices appear in the CRM bell (in-app). Colleagues with Lark personal notifications enabled also receive a Lark personal message.
- Opening a notice goes to the customer's opportunity, or to the customer record when no opportunity is linked.
- When a customer has no owner, the notice goes to authorized CRM Managers, as with existing rules.
- The Lark personal copy can be switched off by type under Account menu → Notification settings. The in-app notice is unaffected.
- While a customer's identity is still under review (for example, a contact newly entered by Operations on a staff-created order), no individual is notified. Notices created after confirmation follow the owner. Earlier ones are not replayed.

For Operations
- The existing group cards “Enrollment order created” and “Payment proof submitted” are unchanged and still go to the selected Lark group.
- To adjust, edit the channels, groups and on/off state of these two policies under Sales operations → Notification policies.

For Finance
- The verification flow, pages and permissions are unchanged.
- Sales may ask about proof status after seeing “Proof awaiting verification”. Answer through the existing process.

For learners
- No change. No new SMS, email or WhatsApp messages.

Other
- Applies only to orders and proofs created after the release. History is not replayed.

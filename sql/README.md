# 数据库增量 SQL 目录

## v20261217223159 — WhatsApp 历史首次获客复核

2026-12-18 02:27:20（本地），MySQL 8 v20 + WhatsApp、统一咨询、Meta 回传。三个环境均为 `releases/v20261217223159/{dev,test,prod}/sql/increments/v20261218022720_whatsapp_history.sql`。无 DDL，仅在获批时按[本版手册](../releases/v20261217223159/README.md)用脚本预览、逐条备份和手工执行。核对原始消息、首次获客、事件状态和 portal_audit。无投递且无后续获客才可按备份回退，不重放。

## v20261212192159 — WhatsApp 身份查重

2026-12-12 19:21:59 UTC+8，MySQL 8 v20 + WhatsApp。手动执行 `releases/v20261212192159/{dev,test,prod}/sql/increments/v20261212192159_identity_evidence.sql`，仅解除旧官网访客外键，核对主键、客户外键与重复号码入站。见[门禁与回退](../releases/v20261212192159/README.md)。

## v20261205032613 — enrollment group notices

| Increment | Created (UTC) | Environment / target | Purpose / execution / verification |
| --- | --- | --- | --- |
| `releases/v20261205032613/{dev,test,prod}/sql/increments/v20261205050507_enrollment_notifications.sql` | 2026-12-05 05:05:07 | Three environment-specific files; ready v20 + enrollment intent schema | Manual only; add three missing group policies and version/audit rows, preserve existing data/configuration. Re-run yields zero changes. See [release instructions](../releases/v20261205032613/README.md) for guards, destination review and rollback. |
| `releases/v20261205032613/{dev,test,prod}/sql/increments/v20261205053208_notification_routes.sql` | 2026-12-05 05:32:08 | Three environment-specific files; ready v20 | Manual alternative to the authorized editor/API: four shared-group sales routes, five removed broadcasts and one dormant-reference cleanup. Preserves custom choices and history; business delivery must be off. SQL static checks, eight read-only guards and ten JSON projections passed; DML execution not tested. Local3000 uses the audited editor API. |


本目录统一管理**可分发、需人工执行**的数据库增量 SQL。适用于同事本地库、测试环境和生产环境的增量发布；无论是人还是 AI，新增数据库增量时都必须遵守本规范。

## 命名规范

```
v<YYYYMMDDHHMMSS>_<简短用途>.sql
```

- 版本号 = `v` + **创建时刻的时间戳**（本地时间，精确到秒），例如 `v20261106115022_cms_cos_incremental.sql`。
- **禁止**使用 `v1`、`v2`、`…v20` 这类连续小数字：多人并行开发时会互相占用编号造成冲突。时间戳天然唯一且可读出创建时间。
- 时间戳取文件创建时的当前时刻，不要复用已存在文件的时间戳，也不要事后修改已发布文件的时间戳。
- 文件名只允许小写字母、数字和下划线；用途段用英文短词，能看懂这个增量做什么。

## 每个文件必须登记到下表

新增、移动或废弃增量 SQL 时，**同一次提交**内更新本 README 的登记表和必要说明，保证目录自解释：

| 文件 | 创建时间 | 目标结构 | 作用 | 执行方式 | 验证 |
|---|---|---|---|---|---|
| [`releases/v20261208193124`](../releases/v20261208193124/README.md) · `v20261208193230_enrollment_payment_remark.sql` | 20261208193230 | `enrollment_orders.payment_remark`, `enrollment_receipts.reference_kind`, `enrollment_proofs.uploaded_by`, `enrollment_receipt_evidences` | 报名短码、财务凭据和代传操作人。不回填旧订单 | 分环境手工执行 `sql/full.sql`，禁止挂到启动或发布 | 重复执行零变更；缺列时启动检查失败 |
| [`releases/v20261205212827`](../releases/v20261205212827/README.md) · `v20261205212828_reporting_views_delivery.sql` | 20261205212828 | 2 个 `rpt_` 报表视图（需先有 `schema.reporting_views_v1`） | Grafana 投递口径：按雅加达营业日汇总通知任务（渠道、最终结果）和招生邮件尝试（发信账号、最终结果）；只读视图，不含收件人，不改表、不改数据、不建账号 | 应用账号按版本 README 手工执行对应环境 `sql/full.sql` | 2 个视图存在、与原表计数一致；`schema.reporting_views_v2` 审计 1 条；重复执行零变更 |
| [`releases/v20261205162902`](../releases/v20261205162902/README.md) · `v20261205162903_reporting_views.sql` | 20261205162903 | 9 个 `rpt_` 报表视图 | Grafana 业务口径层：按雅加达营业日汇总客户登记、咨询、AI 回复、报名申请、下单、付款、资金和 GA 同步数据；只读视图，不改表、不改数据、不建账号 | 应用账号按版本 README 手工执行对应环境 `sql/full.sql` | 9 个视图存在、能查询；`schema.reporting_views_v1` 审计 1 条；重复执行零变更 |
| [`releases/v20261204205333`](../releases/v20261204205333/README.md) · `v20261204210423_enrollment_intents.sql` | 20261204210423 UTC | 两张报名预登记表 | 待验证客户、报名意向及验证/投递/建单事实；无历史回填 | 分环境、备份后获授权手工执行 | 尚待本次隔离验收；重跑应零变更 |
| `v20261105220918_cms_cos_incremental.sql` | 2026-11-05 22:09 | COS v16（含于 v18 体系） | 已有库对象存储改造：补 COS 字段/索引，写入 208 张正式媒体真实 COS URL，定向替换 CMS 图片引用；保留业务内容、账号与原 BLOB，可重复执行 | 新 mysql 进程 stdin 重定向整文件执行，禁 `--force`，详见 [docs/operations/cms-cos-incremental.md](../docs/operations/cms-cos-incremental.md) | 幂等零变更、9 个原生场景与 17 项回归，见该文档 |
| `v20261126182423_portal_v18_to_v20.sql` | 2026-11-26 18:24:23 | `95eea57` v18 → v20，28 张新表 | 在 DDL 前记录本次升级的唯一标识，在每张新表创建时写入同一标识。保留旧表业务数据，只记录版本与升级审计 | 停写并备份后，经授权手工执行 | 自动化核对表结构、归属与检查点；本修订未执行 SQL |
| `v20261126182717_reviewed_delivery_state.sql` | 2026-11-26 18:27:17 | 本批已记录归属的 v20 库 | 按核定模式初始化投递，记录变更字段原值及变更前后摘要。Webhooks、凭证和未改配置不写入审计 | ① 完成后，运维核定旧模式并手工执行 | 静态检查及独立 MySQL 用例；本修订未执行 SQL |
| `v20261126192807_system_default_seeds.sql` | 2026-11-26 19:28:07 | 本批投递配置已完成的 v20 库 | 补缺少的通知规则、系统飞书群标记、常驻推广预设和索引。逐条记录新增对象及被修改的原字段 | ② 完成后，保持停写并手工执行 | 自动化核对默认值和写入范围；本修订未执行 SQL |
| `v20261127101113_rollback_v20_to_v18.sql` | 2026-11-27 10:11:13 | 由本批带归属标记 SQL 升级的库，含已标记的部分升级 | **破坏性回退**。命中本次标记、为空且通过门禁才删表。邮件配置仅放行本次初始化的原样记录。仅按归属撤销预设和恢复配置。发现业务数据、短链、归因或配置变化即停止 | 单独授权，停写和备份后手工执行；要求核对库名及 `v20-to-v18` 确认值 | 静态检查清单、归属与事务顺序；独立 MySQL 用例待实测 |
| `v20261126213651_empty_portal_schema.sql` | 2026-11-26 21:36:51 | 全新 MySQL 8 空库，当前 v20 启动契约的 70 张表 | 按批次标记建立完整结构，核对列与索引后登记 1–20；有归属且无数据的中断可续跑 | 空库 ①，核对库名后手工执行 | 结构、门禁、同名表保护、中断续跑及重跑见空库测试 |
| `v20261126213844_empty_portal_system.sql` | 2026-11-26 21:38:44 | 空库 ① 已完成 | 建立系统初值；公司 test 可在同一事务合并获批的经营初值、教师附件和运营配置 | 空库 ②，核对环境后手工执行；公司 test 的私有业务输入与此脚本同一会话执行 | 目标库绑定、启动门禁、事务回滚与保留后续编辑见空库测试 |
| `v20261126213845_empty_portal_accounts.sql` | 2026-11-26 21:38:45 | 空库 ② 已完成，账号未初始化 | 以 local 3000 的七种角色和 11 个登录名为模板，只开户经批准且提供新临时密码的账号 | 空库 ③，在同一客户端会话先读私有开户文件，再手工执行 | 角色、首次改密、销售越权及重跑见空库测试 |
| `v20261127020339_threads_promotion_ids.sql` | 2026-11-27 02:03:39 | MySQL 8、v20 就绪、`social-bio` 已初始化 | 仅把两条 Threads 推广 ID 改为 `bio-th`、`chat-th`，同步推广索引和已发放的短码。客户与报名历史保留原始 ID | 关闭应用和 worker 后手工执行。新库先完成系统初值；已有库在切换新版前执行 | 独立库覆盖原 ID、新 ID、重复执行、冲突回滚和切换前反向恢复 |

### 全新空库初始化

按表中空库 ① → ② → ③ 的顺序执行。需要干净的目标库、独立核对的库名、环境和获批开户清单。开户文件根据新临时密码离线生成，始终存放在私有位置。完成后的脚本重跑保留账号改密、权限调整、运营配置和业务数据。公司 test 重建按手册的 [经营初值步骤](../docs/operations/manual-database-startup.md#公司-test-经营初值)准备独立私有 SQL。空库中断与回退使用 [空库手工初始化手册](../docs/operations/manual-database-startup.md#全新空库初始化)。配套测试为 [manualEmptyDatabase.mysql.test.mjs](../tests/manualEmptyDatabase.mysql.test.mjs)。

### Threads 推广 ID 切换

核对实际库名、保存推广配置及索引备份，并在停写窗口执行。使用 MySQL 8 批处理客户端，遇错即停。已有库先具备 v20 结构和 `social-bio` 系统预设。新库在系统初值完成后执行，私有初值含旧 ID 或短 ID 均可。新版启动前须核对索引已包含两个短 ID。

```sh
mysql --host=<主机> --port=<端口> --user=<账号> -p --batch --default-character-set=utf8mb4 \
  --init-command="SET @uper_expected_database='<核定库名>', @uper_threads_direction='forward'" \
  <核定库名> < sql/v20261127020339_threads_promotion_ids.sql
```

核对 `social-bio` 的两条配置、推广索引和已发放的短码。新旧短链应分别到达 `/link?p=bio-th` 和 `/chat?p=chat-th`，并保留原 UTM 参数。核对客户与报名统计，重跑应零变更。

失败时事务回滚。若留下 `uper_threads_promotion_ids_20261127020339` 例程，用 `SHOW CREATE PROCEDURE` 比对脚本定义，确认归属后清理再重试。新版承接流量前，可在停写时将同一命令的方向改为 `reverse`，核对原 ID 和短码恢复后切回旧应用。若新版已承接流量，保留现有 ID 和业务写入并向前修复。v20 整体回退前，须先核对这一步的状态。

### `95eea57` → v20 批次：前置版本、执行顺序与回退

前置版本：目标库为 `95eea57` 对应的 v18，版本 1–18 均为 `ready`，无恢复屏障。升级 ①②③、回退文件必须来自同一候选版本。旧脚本留下的版本或表没有本次归属证明，由备份恢复或按目标库单独评审。

执行顺序：① `v20261126182423_portal_v18_to_v20.sql`（结构）→ ② `v20261126182717_reviewed_delivery_state.sql`（投递方式）→ ③ `v20261126192807_system_default_seeds.sql`（系统预设）。按此顺序执行，回退按相反顺序还原共享配置。全程停应用、队列和其他写入者。批次锁只防止同库升级与回退脚本互撞。

回退方式：

- 批次审计和新表标记均能核对、无新业务数据、无相关配置变更时，可单独批准回退。脚本保留通知任务、短链、客户、账号和已有归因。旧配置还原至原字段值及缺省状态，含 `social-bio.updatedAt` 和飞书群原名、原模式。
- 旧配置还原与 `rolling_back` 标记在一个事务提交，随后单条语句删除本次创建且仍在的 InnoDB 表，最后删除 v19/v20 记录并记完成审计。意外中断后保持停写，核对存储过程和检查点，重跑通过复核才从中断处继续。完成后重跑不新增审计、不改数据。
- 未记录归属、已经产生业务或检测到修改时停止。保留现库与证据，评审制品兼容或从升级前备份恢复并补录。旧版启动可能写库，切换前须单独验证。

详见[手工数据库升级与启动门禁](../docs/operations/manual-database-startup.md)。

## 编写与发布要求（人与 AI 相同）

1. **先查 `trial_schema_versions` 与实际结构，再写增量**：不得只看最大版本号；增量需自带结构门禁，已应用的目标重复执行必须是数据零变更。
2. **不破坏既有数据**：默认保留目标库自己的业务内容、账号、权限和运行数据；破坏性操作（清空、删列、覆盖他人内容）必须在 README 登记行和 SQL 头部显式声明，并单独取得授权。
3. **禁止外键**：增量 SQL 不得新增 `FOREIGN KEY`/`REFERENCES`/级联子句，与 `AGENTS.md` 数据库规范一致。
4. **可移植**：不硬编码 IP、库名、账号、密码或某次私有备份；连接信息由执行者自己提供。
5. **遇错即停**：SQL 必须自带校验与明确的错误信号；文档中写明允许的执行客户端与终止行为。
6. **发布流程**：直接在 `main` 开发或经功能分支开发均可（用户 2026-11-06 确认两种方式并行允许；较大或多端并行的改动建议功能分支隔离）。推送前跑 `npm test`、`npm run lint`、`npm run build`、`git diff --check`；生产执行仍需单独确认与备份。

## 与其他 SQL 的关系

- **发布目录内的 SQL**：针对某一次发布的一次性 SQL 可随该发布放在 `releases/<发布名>/sql/`，命名规则同上，由该发布目录的 README 登记执行顺序、门禁、验证和回退，不重复登记到本表。当前有 [`releases/v20-production`](../releases/v20-production/README.md)（生产 v18 → v20：经营配置导入与跨环境凭证导入）。另有 [`releases/v20261202201629`](../releases/v20261202201629/README.md)（报名新建客户补记首次活动来源：三端 `sql/increments/v20261202202613_enrollment_first_touch_backfill.sql`，仅 DML）。

- 以下为历史 schema 来源（旧版本曾在启动时执行）；现版本启动只核验，禁止用重启、迁移程序或容器入口代替手工 SQL。
- `cloud/mysql/schema-enrollment-20261114172847.sql`（2026-11-14 17:28）由历史迁移创建并核对 `enrollment_classes`，用于报名班次的草稿和发布。重复运行只核对结构，不更改数据。
- `cloud/mysql/schema-enrollment-20261114174435.sql`（2026-11-14 17:44）由历史迁移创建报名邮箱验证、订单、凭证、实收和开班记录表。重复执行保留业务记录。
- 仓库 CMS 正式种子与图片在 `cloud/mysql/seeds/cms/v2/`，是内容数据源，不是增量脚本。
- 当前完整空库结构、系统初值及开户见 [空库手工初始化手册](../docs/operations/manual-database-startup.md#全新空库初始化)。[CMS COS 初始化](../docs/operations/cms-cos-bootstrap.md)记录的是历史内容导入与旧版初始化包。
- `cloud/mysql/schema-enrollment-20261114175859.sql`（2026-11-14 17:58）由历史迁移创建候补、选课需求、余位轮次和通知事件表。重复执行保留记录。
- `cloud/mysql/schema-enrollment-20261114181313.sql`（2026-11-14 18:13）由历史迁移创建转班邀请、转班历史、退款单和分笔退款记录。重复执行保留记录。
- `cloud/mysql/schema-enrollment-20261114182623.sql`（2026-11-14 18:26）由历史迁移创建商机以及客户与报名、候补、选课需求的关联表。重复执行保留已有关联。
- `cloud/mysql/schema-enrollment-20261114183459.sql`（2026-11-14 18:34）由历史迁移创建报名来源及模拟通知留痕表。重复执行保留已有业务记录和通知流水。
- `cloud/mysql/schema-enrollment-20261114193153.sql`（2026-11-14 19:31）由历史迁移在缺列时为候补记录增加可空的学员姓名，供同一验证邮箱下的报名和转班匹配。既有记录按原 CRM 来源读取，无法确认学员时保留候补。重复执行不修改记录。
- `cloud/mysql/schema-enrollment-20261114234419.sql`（2026-11-14 23:44）由历史迁移为付款凭证增加可空的学员申报金额和流水号。旧凭证保留原样，金额继续显示未知。重复执行只核对结构。
- `cloud/mysql/schema-enrollment-20261114235011.sql`（2026-11-14 23:50）由历史迁移为财务实收流水增加可空的实际收款账户。历史流水保持原样，已有空值显示为未记录。重复执行只核对结构。
- `cloud/mysql/schema-enrollment-20261114235404.sql`（2026-11-14 23:54）由历史迁移为退款单增加可空的申请时刻和预计发出期限快照。历史退款单保留原有记录，不补造期限。重复执行只核对结构。
- `cloud/mysql/schema-enrollment-20261115000007.sql`（2026-11-15 00:00）由历史迁移为报名订单和候补增加可空的最近业务变更时间，用于「我的报名」排序。保留旧记录并优先复用已有留痕。
- `cloud/mysql/schema-enrollment-20261115014556.sql`（2026-11-15 01:45）由历史迁移创建报名订单款项冲抵记录。保留银行原流水和旧订单，无历史冲抵回填，重复执行不改变业务记录。

## v20261203071737 Meta 网站转化

- 创建时间：2026-12-03 07:17:37 UTC；前置：MySQL 8、v20 与现有加密凭证表。
- 三环境交付：[releases/v20261203071737](../releases/v20261203071737/README.md)。各环境增量 `v20261203071737_meta_conversions.sql` 与 full.sql 一致。
- 新增四张 meta_conversion_* 表及索引，原 SQL 只初始化缺少的旧关闭配置；手动执行，启动只读检查，不补发历史。旧启停字段不再控制当前自动回传版本，见 [v20261203170356](../releases/v20261203170356/README.md)。
- 执行前核对库名/环境；门禁、重跑、验证及回退见版本 README。本地 dev 已手动执行；公司 test／生产尚无本轮执行记录，发布前分别核实。本次文档更新不执行 SQL。

## v20261205072931 · Guest enrollment V2

Manual increments: `releases/v20261205072931/{dev,test,prod}/sql/increments/v20261205091107_guest_enrollment.sql`, created 2026-12-05 09:11:07 UTC. Prerequisite: ready v20 and enrollment intents. Adds order-scoped guest authorization and code-free email diagnostics tables, plus nullable intent opportunity / opportunity learner columns; no customers, accounts, configuration, money or historical events are changed. Re-running is a no-op including audit. Execute after environment/database confirmation and backup. Keep the additive schema on rollback; guest data requires compatible application rollback.


## v20261206101950 — WhatsApp Cloud API

Created 20261206101950. dev/test/prod: eleven additive WhatsApp tables plus three schema audits. Baseline ready v20 and existing Meta schema. Manually execute releases/v20261206101950/{dev,test,prod}/sql/full.sql after backup and target approval. Verify by repeat execution and read-only startup checks; rollback application without dropping tables.

v20261206101950 additional source-entry increment v20261206103631_whatsapp_entry.sql: encrypted Google/TikTok click evidence and scoped prefilled reference; no CRM identity/permission grant.

v20261206101950 additional encrypted attachment archive v20261206104632_whatsapp_media.sql; existing keyring, no credential/config seed, manual execution only.

| `releases/v20261207042502/{dev,test,prod}/sql/increments/v20261207042502_reception.sql` | 20261207042502 UTC | 2 reception tables | shared help, modes, factual activities; no backfill | Manual after environment/schema gates | Rerun zero-change; retain tables on application rollback |

## v20261209091002 — Unified consultation V3

Created 20261209091002; targets dev/test/prod. Five empty additive tables for shared consultation evidence, acquisition deduplication, service requests and explicit subscriptions; no historical customer/message migration.

- Files: releases/v20261209091002/{dev,test,prod}/sql/increments/v20261209091002_unified_consultation.sql; each full.sql is the exact concatenation of its increment.
- Manual execution only after exact database/environment approval and backup; startup never executes SQL.
- Gate: baseline prerequisites, target table columns/indexes and environment match. Verify all five table structures, one schema audit and idempotent rerun.
- Rollback: restore prior application; preserve new data. Local3000 was separately approved, backed up and manually upgraded; disposable native-MySQL acceptance and idempotent reruns passed. Company test and production have not applied this version; each still requires its own approval and manual execution.

- `releases/v20261211000322/{dev,test,prod}/sql/increments/v20261211000322_whatsapp_billing.sql` | 20261211000322 | WhatsApp计费3张空表和1条结构审计 | 手动执行，先核对库名与环境 | 幂等、结构门禁、只读启动校验；回退运行包并保留新表。

## v20261209155407 · 报名订单与付款凭证的负责人通知

- 创建时间：2026-12-09 15:54:07（UTC+8）；前置：MySQL 8、v20 为 `ready`，且库里已有 `enrollment.order_created`、`enrollment.proof_received` 两条策略。
- 三环境交付：[releases/v20261209155407](../releases/v20261209155407/README.md)。增量 `v20261209155407_enrollment_owner_notices.sql` 只含 DML，各环境 `full.sql` 与同目录增量一致。
- 作用：把仍为仅 Lark 群的两条策略改为通知订单客户的负责人。test、prod 增加「站内消息」和「Lark 个人通知」；dev 只增加「站内消息」，不新增 Lark 路由。版本加 1、生效时间取执行时刻、旧配置写入 `rule_versions`，并留下一条 `configuration.enrollment_owner_notices_v1` 审计。
- 不变：启停、所选群、排期、语言、其他策略、凭证、已排队任务和历史发送。不补发历史事件。
- 执行：手工执行，启动不执行。环境、库名、结构、策略身份、待路由复核和版本历史任一不符即报错并保持零变更；已被人工改过渠道或已删除的策略不覆盖也不新建。重跑零变更，审计仍为 1 条。
- 验证与回退见版本 README。本地 dev 已执行并重跑确认；公司 test 和生产尚无本轮执行记录。

## v20261211060410 — 客户会话在线人员

| 文件 | 创建时间（UTC） | 目标结构 | 作用与执行 | 验证 |
|---|---|---|---|---|
| [releases/v20261211060410](../releases/v20261211060410/README.md) · v20261211060410_reception_presence.sql | 2026-12-11 06:04:10 | crm_reception_presence | 分环境手工执行；新增1张空表及1条幂等审计，无客户回填 | 结构门禁、索引、重复执行及只读启动检查 |

- [v20261211204926 咨询运营监控](../releases/v20261211204926/README.md)：2026-12-11 UTC；手动新增模型调用和人工抽查两表，验证结构与幂等审计后更新应用。

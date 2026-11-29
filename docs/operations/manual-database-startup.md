# 手工初始化和升级数据库；启动只做核验

先确认目标是全新空库还是已运行的 v18 业务库。两条路径都由获授权人员单独执行，应用、worker、容器入口和部署只做启动核验。已有 v18 业务库的升级基线为 `95eea57`，以实际表结构和版本记录为准。

## 全新空库初始化

### 输入与执行顺序

1. 在指定 MySQL 8 实例准备独立空库，字符集为 `utf8mb4`，排序规则为 `utf8mb4_0900_bin`。独立复核连接、库名和 `dev`、`test` 或 `prod` 环境。演练仅使用模拟账号，并在服务未连接目标时执行。目标库已有对象时，只有本批留下、结构一致且仍为空的建表中断可以续跑。
2. 用 mysql 8 批处理客户端执行 [空库结构](../../sql/v20261126213651_empty_portal_schema.sql)。执行结束应有 70 张表且版本 1–20 全部为 `ready`。每张表带同一初始化批次标记。结构签名检查列和索引，要求与本批初始结构一致。
3. 执行 [空库系统初值](../../sql/v20261126213844_empty_portal_system.sql)。写入 8 个空 CMS 集合、4 门标准 HSK 课程、自然来源及站点常驻推广和索引、WIB 工作日历与 SLA、`teamless` 和 13 条通知规则。飞书群和个人渠道使用模拟模式，邮件禁用，通知规则初始停用。发布内容、教师、班次、客户、付款、历史任务和集成密钥由各自获批的来源另行处理。
   从零重建公司 test 时，第 ② 步改用下文的「公司 test 经营初值」。业务包须和系统初值同一次执行。
4. 核准本环境要开的账号。开户脚本以已核对的 local 3000 名单为初始值，包含 11 个登录名、对应显示名、账号 ID 和角色，以及 7 个角色定义。准备仅文件所有者可访问的 JSON 文件，键为获批的**登录名**，值为各不相同的临时密码，至少 16 个字符。清单须包括首次系统管理员 Robert。只为需要的账号提供密码，生产名单由负责人确认。用以下离线命令产生一个新私有 SQL 文件，文件中保存加盐哈希。将它与 [空库开户](../../sql/v20261126213845_empty_portal_accounts.sql) 送入**同一个**新的客户端会话。首次改密标记、角色和账号在同一事务提交。临时密码通过获准渠道单独交给使用者。

```sh
node --import tsx scripts/prepare-empty-portal-accounts.mts PRIVATE_PASSWORDS.json NEW_PRIVATE_ACCOUNTS.sql
```

下例在 Bash 或 Zsh 执行。<库名> 填独立核准的目标库，<环境> 填本次核准值。每步使用新会话，按需提示 MySQL 登录密码。不要使用 `--force`。第 ③ 步要求输入文件先于开户脚本，且由同一次连接完整执行。

```sh
set -o pipefail
mysql --host=<主机> --port=<端口> --user=<账号> -p --batch --default-character-set=utf8mb4 \
  --init-command="SET @uper_expected_database='<库名>'" \
  <库名> < sql/v20261126213651_empty_portal_schema.sql
mysql --host=<主机> --port=<端口> --user=<账号> -p --batch --default-character-set=utf8mb4 \
  --init-command="SET @uper_expected_database='<库名>', @uper_environment='<环境>'" \
  <库名> < sql/v20261126213844_empty_portal_system.sql
cat NEW_PRIVATE_ACCOUNTS.sql sql/v20261126213845_empty_portal_accounts.sql |
  mysql --host=<主机> --port=<端口> --user=<账号> -p --batch --default-character-set=utf8mb4 \
    --init-command="SET @uper_expected_database='<库名>', @uper_environment='<环境>'" <库名>
```

开户文件、临时密码和任何含账号哈希的导出存放在受权限保护的位置，按凭证交付流程处置。系统初始化和业务预置都不需要新增环境变量。同一批次重试开户使用原私有 SQL，重新生成会得到不同的加盐哈希。

### 公司 test 经营初值

先在[经营初值清单](company-test-business-seed.md)核对快照版本、SHA-256、数据范围与目标环境重配事项。

1. 从 local 3000 生成私有 SQL。该命令在一个只读快照中提取课程、班型、班次、教师档案及附件、CMS 内容及 COS 引用、推广、运营规则、月度 KPI、AI 和投递配置。用获批清单核对命令输出的计数，并保存输出的摘要。将新文件存放在仓库外的私有目录。

   私有 SQL 绑定核定的新库名和 `test` 环境。库名以 `uper_trial_` 开头，后缀只允许小写英文字母、数字和下划线。若实际库名与演练不同，按实际库名生成新文件，再核对导出计数和获批清单。

   ```sh
   node --import tsx scripts/prepare-empty-portal-business.mts <核准的公司test新库名> <私有目录>/business.private.sql \
     --exclude-campaign camp-261129092230
   ```

   本轮获批排除活动 `camp-261129092230` 及其两条模拟链接，仅从导出包和据此重建的索引中排除，来源库保留。此参数要求活动实际存在且不是系统保留活动，不按名称自动过滤。核对当前包为2个活动、14条链接。以后活动范围变化须先核定，不无条件沿用或扩大排除清单。当前包版本、完整摘要、数量和未执行项见经营初值清单；不能用旧包空库验收代替新包验收；本包已完成的实测见下节。

2. 新库完成第 ① 步建表后，在**同一次**批处理客户端会话中先加载私有输入，再执行第 ② 步。保持应用和 worker 停止。

   ```sh
   set -o pipefail
   cat <私有目录>/business.private.sql sql/v20261126213844_empty_portal_system.sql |
     mysql --host=<主机> --port=<端口> --user=<账号> -p --batch --default-character-set=utf8mb4 \
       --init-command="SET @uper_expected_database='<核准的公司test新库名>', @uper_environment='test', @uper_require_business_defaults=1" <核准的公司test新库名>
   ```

3. 开户前，核对 `portal_settings` 中 `empty_bootstrap_system_v20` 的 `businessDigest` 与导出的摘要一致。用获批清单核对导入计数、班次状态和日期。逐件比较源库和新库中教师照片和简历的文件校验值。核对客户、订单和通知队列仍为空，再单独按第 ③ 步开户。

教师照片和简历随档案写入数据库。CMS 媒体携带 COS 对象引用。班次日期、状态、教师关联和已有期号照录，期号计数和推广索引由导入数据重建。通知、邮件和 GA4 开关以 local 3000 为初值，实际启用前按下节配置。

业务初值和系统初值在同一事务提交。首次准备的私有输入须留到验收完成。重复使用同一输入只核对初始化记录，保留目标后续编辑和删除。已有系统初值但缺少对应业务包标记、输入不同或库中已有数据时，停止并核对。业务导入失败时按[验收与中断恢复](#验收与中断恢复)处理。

### 空库初始化后的目标环境配置

1. 启动应用前，核对目标库、运行账号、连接及证书、环境和 HTTPS 来源。按开户步骤使用新的临时密码建立获批账号。配置目标环境的私有凭证密钥环，并单独备份。
2. 开放对应功能前，为目标环境配置实际使用的 AI 供应商、招生 SMTP、Lark 群 Webhook 及按需使用的签名密钥。配置 Lark 应用的 App ID、租户、App Secret 和本环境回调，让员工重新授权绑定。逐项核验凭证并测试主备模型。按[集成凭证手册](../integration-credentials-runbook.md)操作。
3. 启动 worker 前，核对实际收件人、发件池、账号成员和投递模式。确认公司 test 使用 UPER Test 的 Staging 流。启用 CRM 收退款外发前按该流配置 Measurement Protocol API Secret。隔离演练使用模拟账号和禁用网络的环境。[GA4 三环境映射](../analytics/ga4-environments.md)
4. 开放 CMS 和报名付款前，核对目标 COS 桶、区域、前缀和现有媒体可访问性，按需配置写入凭证。请财务核对本环境应展示的收款账户与付款说明，并用模拟订单核验。
5. 恢复经营看板时，使用本环境的 GA4 报表与 BigQuery 日表权限，按本环境的数据流和完整 WIB 日期获取并导入获批的按日汇总。[GA4 事件和漏斗口径](../analytics/ga4-event-contract.md#经营看板的报名站内漏斗)

6. BigQuery 是独立运行配置：准备test专用服务账号私有JSON，核对查询项目、`analytics_561827503` 数据集和UPER Staging流的权限。将 `uper-enrollment-funnel@<核准新库名>.timer` 与service绑定到新库，核对12:05、14:05、16:05、18:05、20:05、22:05 WIB。来源同步进度、日表计算结果和日志不导入；重新获取获准完整日并补算最近3天。不能只换应用数据库而让定时任务仍绑定旧库。
7. Meta 在 **系统管理 → 集成配置 → Meta广告** 配置账户与只读Token，核验币种IDR和Asia/Jakarta；已有Token复用须另有授权，并使用test密钥重新加密。明确启用06:10、12:10、18:10、23:10 WIB调度，首次取7个完整日，后续最近3天及漏日补算。初值包不带Meta开关、日报和运行状态。核对Campaign/Ad Set/Ad逐日对账、数据截至日期，CRM测试订单和付款不参与真实转化成本。生产仍不支持本次Meta调度。
8. 按[完整重配清单](company-test-business-seed.md#目标环境需要重配或核对)逐项确认SMTP发件池和模式、Lark群及个人授权、AI主备具体型号、GA4采集及收退款上报起点、COS读写和对象、BCA收款显示与工作日历/KPI。不复制旧通知队列、订单、账号会话或个人状态；真实外发另行授权。上述配置通过正常管理操作准备，不挂到应用启动或发布钩子执行SQL。

### 验收与中断恢复

- 系统初值完成后、启动新版前，按 [Threads 推广 ID 切换](../../sql/README.md#threads-推广-id-切换)手工核对并执行增量。新版启动检查要求 `social-bio` 使用 `bio-th` 和 `chat-th`。
- 核对 70 张表、1–20 `ready`、系统及开户的批次记录、七个角色和获批账号数量。逐人核对有效授权是否与批准的开户名单一致，包括五位教务管理员的 `academics.manage = all`、CRM Manager 的月度 KPI 管理权限、以及 Eric 和 Hao 的财务角色。健康检查通过仅说明达到启动条件，角色仍须逐人校验。
- 实测完全空库、建表中断、仅建表、初值完成但未开户均拒绝启动。完全初始化后核对健康、首次改密前的访问限制、改密后的教务访问和普通销售的拒绝结果。用同一输入连续重跑，对比全部库表快照；已改密码、已调整的权限和保存的运营配置必须保留。
- 系统初值或开户发生错误时，事务回滚。建表可能已单独提交；保持停写。若有残留例程，应先用 `SHOW CREATE PROCEDURE` 对比本文件的同名例程、批次标记及差异，核实后只清理该残留，再用新连接重跑。如已有其他表、资料、结构差异或非本批例程，停下来核对；保留现场和备份。
- 新库尚未接流量时，保留原环境连接与数据，可撤销切换或换另一独立空库重新初始化。若新库已承接业务写入，先停写和备份，再评审数据如何保留和回切。旧版 v20 → v18 回退 SQL 只适用于它自己标记的增量升级，空库初始化不使用该脚本。

### 新版私有包空库验收（2026-11-29）

包版本 `20261129T092104Z-d10dfa61`，SQL SHA-256为 `83d89c203d49c9cbed123043ef3338bca6c53cb73ab847bc46d4dd0787f984af`。在 macOS 27.2.1 / MySQL 8.4.11 的独立临时实例实测，最终12项通过、0失败。仅开放私有Socket，禁用TCP、X Plugin和MySQL事件调度器；没有启动应用、通知/邮件worker或外部同步任务。

- 导入4门课程、12个模板、39个班次、18份教师档案、16份现行课酬、8个CMS集合、208个媒体引用、2个系统活动、14条链接、13条通知规则、1个系统群及1套邮件配置，逐行内容与包一致。82条经营配置导入后加系统初始化标记为83条，模拟开户后再加开户标记为84条，标记不属于额外经营数据。
- 16张照片及1份简历逐件SHA-256及档案引用一致。指定模拟活动及两条链接、教师课酬历史、Meta日报/运行状态均未导入。
- 使用模拟密码验证11个开户模板和7种角色，完整数据库通过只读启动门禁；客户、订单、收退款、通知和凭证等业务/运行表保持空。
- 同包完整重跑后，原始全库快照零变更；修改教师资料、课酬、SLA、角色、密码，删除简历和草稿班次后重跑，修改和删除全部保留；不同业务摘要被拒绝，原数据不被覆盖。
- 建表中断、经营初值事务中断、模拟开户事务中断均可在核对并清理本批残留例程后安全续跑。开户事务回滚仅使 `portal_audit` 自增计数由1变2，业务行全部回滚；编号空号不代表重复记录。除这一计数外，全库内容一致，正常同包重跑仍按未经归一化的原始快照核对零变更。
- 临时库、实例和数据目录已清理，新旧私有SQL校验值未变，现有local/test/生产库和配置未参与演练。

边界：本轮只验证数据库和只读启动门禁，未验证首次登录界面、真实投递、Meta/BigQuery外部读取、COS在线对象或Windows/Linux原生运行，也未实测受限数据库账号权限。之前版本的应用/页面验收不冒充本包新验证。实际目标库名不同须重新导出并核对，不手改此包摘要。

## 已有 v18 库的升级顺序

1. 核实目标实例和库名、版本 1–18 的 `ready` 记录、真实表结构、账号权限及可恢复备份。记录金额、订单、客户归属、通知和邮件队列基线。盘点旧配置是否依赖 `ACCESS_PUBLIC_ORIGIN`、`PORTAL_WORKER_ENABLED=false`；新版需要已批准的公开域名配置且生产 worker 不依赖旧暂停开关。没有可控的停写、停消费和回退窗口就停止。
2. 本修订首次执行前需在**经单独授权的隔离库**演练（具体命令见「执行手册」）；手动执行[结构 SQL](../../sql/v20261126182423_portal_v18_to_v20.sql)。使用新的 mysql 8 批处理客户端进程（理解 `DELIMITER`，遇错即停，不用 `--force`，不要依赖 GUI 的“继续执行”）。通过客户端选中目标库，同时在同一会话显式设置 `@uper_expected_database` 为从变更单独立核对的库名，不要用 `DATABASE()` 自动填入。SQL 需读取元数据、创建表和临时使用具名存储过程，并写入 v19/v20 版本记录与升级审计。新表在创建时写入本次升级标记。已存在但结构不符的目标表、脏版本、恢复屏障均拒绝，不擅自清理或修复。
3. 单独准备[首次投递配置 SQL](../../sql/v20261126182717_reviewed_delivery_state.sql)。会话输入不是 `.env` 新增项：`@uper_expected_database`、`@uper_environment`（`dev`/`test`/`prod`）。在缺少初始化记录时还须提供人工审核的 `@uper_group_mode`、`@uper_personal_mode`、`@uper_mail_mode`。群／个人只接受 `live` 或 `simulation`；旧群总开关未配置真实发送时二者应为 `simulation`；旧群已配置真实发送但个人未获准时，个人仍为 `simulation`。群 `live` 只保留已有真实渠道，不把模拟渠道提为真实。招生邮件按原设置选择，正式环境无获批 SMTP 时使用 `disabled`。**不得仅为通过门禁而选择真实投递。** DML 在事务中执行，保留已有有效设置；不会消费或重放历史队列。重复执行不应新增审计或覆盖已保存的代际标识。
4. 手动执行[系统预设 SQL](../../sql/v20261126192807_system_default_seeds.sql)，同样设置 `@uper_expected_database`。它只补旧版启动会写入、而 `95eea57` 的库里还没有的三类预设：`lead.assigned` 通知策略（库中没有该 ID 时新增并启用，通过站内和飞书个人渠道通知负责人；个人渠道是否真实发送取决于上一步核定的模式），`social-bio` 缺失的常驻推广预设和索引（含 4 个报名入口），以及系统飞书群标记（库中没有系统群时，把唯一沿用旧系统名称的群改名为「Lark 群通知」并标记为系统群，使其不能被删除或改名；模式和 Webhook 引用不变）。已有策略、自定义链接和短链不改写；保留标识冲突时拒绝并交人工复核。缺少任何一类时，应用启动检查会报错停止。
5. 检查账号策略、teamless 标记、自然来源 Campaign、SLA、CMS 集合、其余通知策略（含已停用和已删除标记）、课程/角色和邮件池。已有业务数据、账号、密码、策略版本、推广关系和历史回执不由这三份 SQL 重写。若旧环境缺少预期业务初始值，或日报仍待收件路由复核，须列出具体差异，由负责人确认后**另写定向 SQL**。全新空库走本手册的独立初始化路径，离线副本和部分旧版本须先核对实际状态。
6. 对照初始化之前的基线、各表和索引，重复运行手工 SQL 验证目标数据零变更。在隔离环境验证应用/worker 的只读启动、阻断状态和回退兼容性。失败时先停止；DDL 的隐式提交不能用业务事务回滚。失败可能留下脚本自己的存储过程，先审查其名称、定义与归属再人工处理，绝不覆盖同名现有过程。
7. 经批准后才在正式窗口逐项执行；确认生产流水线使用获批的 `release` 完整提交。应用只读核验通过后方可监听；邮件和任务 worker 的正常运行仍可能处理到期业务。只读启动不等于允许带真实队列做演练。制品回退前必须核对旧应用与新库及切换后写入的兼容性。

## 执行手册

以下命令适用于本修订的配套 SQL。旧版演练只供比较，不能用来确认本修订在 MySQL 上的行为。公司 test、prod 和隔离演练分别取得执行授权。

### 1. 执行前核对（只读）

在目标库执行，结果与预期不符就停止：

```sql
SELECT GROUP_CONCAT(CONCAT(version,':',state) ORDER BY version SEPARATOR ' ') FROM trial_schema_versions;
SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE();
SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name LIKE 'access\_restore\_guard\_%';
SELECT routine_name FROM information_schema.routines WHERE routine_schema=DATABASE() AND routine_name LIKE 'uper\_%';
SELECT id, config->>'$.mode', config->>'$.groupName' FROM notification_channels;
SELECT channel, IF(recipient LIKE 'personal:%','personal','group') kind, state, COUNT(*) FROM notification_jobs GROUP BY 1,2,3;
```

预期：版本 1–18 全部 `ready` 且没有 19、20；42 张表；恢复屏障 0；没有 `uper_` 开头的存储过程。后两条用于核定投递方式，见第 3 步。

### 2. 备份与停写

完成可恢复备份并记录恢复点。停止应用、通知和邮件队列、定时任务及其他数据库写入者，全程保持停写。脚本使用同库排他锁，约束这组脚本之间的并行调用。执行前另行保存 `notification_channels`、`notification_rules`、`trial_campaigns` 中 `social-bio` 行、`campaign_promotion_index` 和 `portal_settings` 的当前内容，供回退使用。

### 3. 依次执行三份 SQL

每份 SQL 用一个新的 mysql 8 命令行客户端进程执行，文件经标准输入传入，不加 `--force`。密码通过交互提示或登录配置提供，不写在命令行里。会话变量用 `--init-command` 在同一会话内设置。`<库名>` 填变更单上独立核对过的库名。

```sh
# ① 结构
mysql --host=<主机> --port=<端口> --user=<账号> -p --default-character-set=utf8mb4 \
  --init-command="SET @uper_expected_database='<库名>'" <库名> < sql/v20261126182423_portal_v18_to_v20.sql

# ② 投递方式
mysql --host=<主机> --port=<端口> --user=<账号> -p --default-character-set=utf8mb4 \
  --init-command="SET @uper_expected_database='<库名>', @uper_environment='<dev|test|prod>', @uper_group_mode='<live|simulation>', @uper_personal_mode='<live|simulation>', @uper_mail_mode='<disabled|smtp|simulation>'" \
  <库名> < sql/v20261126182717_reviewed_delivery_state.sql

# ③ 系统预设
mysql --host=<主机> --port=<端口> --user=<账号> -p --default-character-set=utf8mb4 \
  --init-command="SET @uper_expected_database='<库名>'" <库名> < sql/v20261126192807_system_default_seeds.sql
```

第 ② 步的三个模式必须由负责人按旧部署的实际配置核定，不能照抄演练值：

- 旧配置 `PORTAL_NOTIFICATION_MODE=configured` 时群为 `live`，否则为 `simulation`。
- 群为 `live` 且旧配置 `LARK_PERSONAL_DELIVERY_ENABLED=true` 时个人为 `live`，否则为 `simulation`。
- 招生邮件按旧传输配置选择；`prod` 不接受 `simulation`，没有获批 SMTP 时用 `disabled`。
- 第 1 步的任务统计可作旁证：`accepted` 的群任务或个人任务说明对应渠道此前在真实发送。旁证不能代替对部署配置的核对。

每步成功的标志是客户端退出码为 0 且没有输出。执行后核对：

| 步骤 | 核对查询 | 预期结果 |
|---|---|---|
| ① | 表数；`trial_schema_versions` | 70 张表；版本 1–20 全部 `ready`。28 张新表为空并带同一批次标记。旧表仅 `trial_schema_versions` 和 `portal_audit` 有新增 |
| ② | `portal_settings` 的 `lark_personal_channel`；`notification_channels` 的 `mode`；`enrollment_mail_configuration` | 个人渠道为 `{"mode": <核定值>, "revision": 1}`；群选 `simulation` 时原 `live` 的群改为 `simulation`，选 `live` 时群不变；邮件配置新增一行，`revision` 为 0 |
| ③ | `notification_rules` 的 `lead.assigned`；`notification_channels`；`social-bio` 的链接数和索引数 | 规则版本 1、已启用；缺少系统群时，符合条件的旧系统群改名为「Lark 群通知」并标记 `systemManaged`，模式和 Webhook 引用不变；`social-bio` 链接和索引都由 10 增至 14 |

三份 SQL 写入的审计记录 `actor` 均为 `manual-sql`，可据此核对执行次数和数量。

### 4. 重跑与失败处理

- 三份 SQL 可在同一次且状态完整的升级中重跑。已完成的步骤保留首次审计和配置。第 ② 步绑定首次记录的运行环境，第 ③ 步在第 ② 步后执行。
- 门禁拒绝或中途报错时，客户端以非 0 退出并停在第一条错误。第 ②、③ 份的全部写入在同一事务内，遇到冲突，业务写入与该步骤审计一起撤销。第 ① 份的建表会隐式提交，按设计已建好的表保留，修复原因后重跑会核对并跳过它们；建表中途失败这一情形没有单独演练。
- 失败会留下脚本自己的存储过程：`uper_release_20261126182423`、`uper_delivery_20261126182717`、`uper_seed_20261126192807`，回滚 SQL 则是 `uper_rollback_20261127101113`。直接重跑会在创建过程时报「已存在」并停止，不会调用旧过程。核对该过程确为本次脚本所建后手工 `DROP PROCEDURE`，再重跑。成功执行后脚本会自行删除过程。

### 5. 启动核验

三份 SQL 全部完成并核对后才能启动新版应用。启动检查只读；演练中共执行 14 条只读语句并通过。缺任何一步都会报 `Database not ready: …` 并停止：演练中未升级的库报缺少 `crm_payment_analytics` 表，只做完 ① 或 ①、② 时报缺少 `lead.assigned` 通知策略。启动检查按 `PORTAL_ENV` 查找邮件配置，第 ② 步的 `@uper_environment` 必须与部署环境一致。

### 6. 回退

回退只适用于本修订的结构、投递和预设脚本所登记的升级批次。三个正向脚本和回退脚本取自同一候选版本。缺少批次记录或表归属标记时，保留数据库，按升级前备份或另行评审的方案处理。

1. 保持全程停写，确认可恢复备份、实际库名和批次标记。执行账号须能读取必要的元数据（含目标表、触发器及引用），并具备相应的存储过程、表和数据权限。
2. 取得本次回退的单独授权后，用一个新的 mysql 8 批处理连接执行：

```sh
mysql --host=<主机> --port=<端口> --user=<账号> -p --default-character-set=utf8mb4 \
  --init-command="SET @uper_expected_database='<库名>', @uper_rollback_confirm='v20-to-v18'" \
  <库名> < sql/v20261127101113_rollback_v20_to_v18.sql
```

3. 脚本核对每张待删表的本次标记、InnoDB 类型、触发器及引用。新表必须没有业务记录。邮件配置只允许本次写入且仍精确匹配的一行。已产生的通知任务、推广短链、客户归因，或者被编辑的配置和索引会阻止回退。保留这些记录及当前库状态后，评审下一步。
4. 在同一事务中恢复升级涉及的旧配置及时间值，核对结果与升级前摘要一致。只移除本批新增且可确认未使用的规则、推广项和索引。配置恢复和 `release.v18v20.reverting` 审计一起提交，v19/v20 改为 `rolling_back`，新版启动门禁随即阻止启动。随后由一条 DDL 原子删除本次已验证的 InnoDB 表，最后移除 v19/v20 并写 `release.v18v20.reverted` 审计。
5. 成功后核对版本 1–18、没有本次标记的表、原配置和索引与备份一致。保留原审计和本次回退审计。完成后重跑不会再改业务数据或产生回退审计。

**中断后的处理。** 保持停写。若没有 `reverting` 审计，配置回退未提交，复核报错后从头检查。若已有 `reverting`、没有 `reverted`，已恢复的配置须保持原样，脚本重查它们和表归属及数据，继续完成删表或版本收尾。若批处理留有存储过程，先通过 `SHOW CREATE PROCEDURE` 核对为本次脚本创建的过程，取得清理授权后仅移除这个残留，再用新连接重跑。归属不清、出现业务记录或已恢复配置被修改时停止。不要跳过门禁或用重新升级覆盖 `rolling_back` 状态。

该脚本覆盖结构步骤中途停下、完整升级后放弃和回退中断后的续跑。以上修订的 MySQL 真实行为、受限账号权限和备份恢复所需时间尚未在本轮执行验证。

### 7. 生产部署配置

新版以生产方式启动时会先校验部署配置，任何一项不符都会在监听前退出。切换制品前逐项核对正式环境已注入的键（只核对键名和非敏感取值，不导出密钥）：`PORTAL_ENV=prod`、`PORTAL_DEPLOYMENT=production`、`PORTAL_PRODUCTION_READY=true`、`NODE_ENV=production`、`APP_ENV=production`、`PLATFORM_MODE=local`、`TRIAL_DATASET=synthetic`、`APP_URL` 和 `PORTAL_PUBLIC_ORIGIN` 均为 `https://uperedu.com`、`ACCESS_ALLOWED_ORIGINS` 只含获批域名、`MYSQL_TLS_MODE=disabled`、`ACCESS_TRUSTED_PROXIES` 为确切的内网代理地址。旧版使用的 `ACCESS_PUBLIC_ORIGIN` 和 `PORTAL_WORKER_ENABLED` 新版不再读取；生产方式下 worker 随应用启动。缺少的键属于新增环境变量，须按 `AGENTS.md` 逐项取得批准后才能加入。

## 旧版演练记录

| 项目 | 内容 |
|---|---|
| 日期与环境 | 2026-11-26；本地 MySQL 8.0.46（Docker，Linux 容器内官方 mysql 客户端），生产库副本及其克隆。库默认排序规则为 `utf8mb4_unicode_ci`，表均为 `utf8mb4_0900_bin` |
| 起始状态 | 版本 1–18 `ready`，42 张表，无恢复屏障；没有 `lark_personal_channel`，没有 `lead.assigned`；`social-bio` 有 10 个链接 |
| 门禁 | 未声明库名、库名不符、结构未升级、未提供模式、「群模拟＋个人真实」组合：全部拒绝，且不改数据 |
| 分支 | 「群 `live`／个人 `simulation`」「群和个人均 `live`」「全部 `simulation`」三种组合各完整执行一遍，邮件均为 `disabled`；`smtp` 分支未执行 |
| 与旧启动路径对比 | 在另一份克隆上运行旧迁移程序和原挂载步骤作参照。两者的表、列及顺序、默认值、排序规则、索引、约束完全一致；数据差异只有时间戳、审计记录和邮件配置行（参照路径未运行邮件初始化） |
| 对旧数据的影响 | 旧 42 张表中 35 张逐表校验无变化；变化的 7 张为版本表、`portal_settings`、`portal_audit`、`notification_rules`、`notification_channels`、`trial_campaigns`、`campaign_promotion_index` |
| 字符集 | 第 ③ 份用 `latin1` 客户端执行，写入的「·」与 `utf8mb4` 客户端逐字节相同 |
| 应用启动 | 用提交 `e344651` 的开发构建，以隔离数据集方式（无通知 worker，飞书固定模拟，不提供任何外部凭证）在升级后的克隆上启动：2 秒就绪，`/api/health`、`/api/version` 正常，`/api/promotion-links/enroll-ig` 返回 `verified`。启动加 8 个只读请求后全库逐表校验无变化 |
| 耗时 | 每份约 1 秒（库约 7 MB） |
| 旧版回退（2026-11-27，早于本修订） | 在与生产同名的本地库（由生产库副本克隆，演练后已删除）上，用生产执行包的原文件依次执行预检、三份升级、核验，再执行回滚。回滚后 42 张表与升级前逐表校验一致，仅 `portal_audit`（保留 4 条审计）和 `trial_campaigns`（`social-bio` 的 `updatedAt`）不同。另验证：回滚重跑零变更；只做完结构步骤后回滚；回滚后再次升级并通过启动检查；新表有一行数据时拒绝且零变更；库名不符时拒绝；待发的 `lead.assigned` 任务被取消、`enroll-*` 短链被删除 |
| 未覆盖 | 使用 root 账号执行，受限账号所需权限未验证；真实生产实例的锁等待、复制延迟和恢复时间未验证；没有以生产部署方式启动应用，没有运行 worker，没有消费队列或发送通知；生产配置（公开域名、代理、发布门禁、密钥环）与新版启动要求是否一致未核对 |

## 启动路径的变化

| 原触发点 | 现在的行为 |
|---|---|
| API 或独立 worker → `store.initialize` → 自动建表、ALTER、种子写入 | 共用 `cloud/mysql/startup-database.mjs`：只读检查数据库、恢复屏障、版本，检查基线表及 28 张目标表的列/索引等；不调用旧迁移。 |
| API 挂载 → 本地员工、角色、teamless、通知规则、SLA、投递方式初始化 | 只核对必要状态；不创建员工、不替换角色、不启用通知、不重置邮件代际。默认通知策略逐项核对是否存在（含停用、删除标记），缺失时报错。 |
| API 入口 → 默认 organic Campaign；CMS 路由挂载 → 补空集合 | 从启动移除，改在预检中读取确认；缺失时报错。 |
| 迁移收尾 → 系统 Campaign、`social-bio` 常驻推广预设、推广索引和短链回填、系统飞书群标记 | 从启动移除；预检核对每个常驻预设在推广索引中归属 `social-bio`，并核对存在未删除的系统飞书群，缺失时报错。 |
| 挂载报名路由即创建后台定时器 | 正常 HTTP 监听成功后登记，按既有业务条件定时消费，启动不立即执行周报。 |

验证边界：自动化测试用模拟查询，只证明启动检查不发写语句；上述演练使用修订前的 SQL。修订后的语法及执行行为需在另行授权的隔离 MySQL 上验证。受限账号权限、生产实例的锁等待和恢复时间仍未验证。仓库内的历史初始化/恢复工具不属于启动路径，禁止把它们接作部署步骤。

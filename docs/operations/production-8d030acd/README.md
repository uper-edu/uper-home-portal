# UPER 8d030acd 业务版本生产上线清单

交接对象：生产部署负责人、数据库管理员、销售／财务验收人。

本目录仅补充交接文档、人工只读工具及测试。正式构建读取release最新提交，所以文档补充也会改变对外版本号；部署人须核对最后获批SHA。IP核查需要的真实订单／客户编号通过受控渠道提供，不写入仓库。


**当前状态：仅准备清单。此次没有执行生产备份、SQL、配置修改、构建发布或测试发送。执行前须另行确认生产窗口、SQL范围和发布授权。**

## 1. 发布对象与放行条件

| 项目 | 本次对象／现场填写 |
| --- | --- |
| 正式仓库 | `uper-edu/uper-home-portal` |
| 生产发布分支 | `release` |
| 已验收业务基线 | `8d030acdffd8877008784706b3bcb11694639aeb` |
| 最终生产发布提交 | 填写另行获批的release完整40位SHA：____。加入本目录后提交号会变化，不能仍以8d030acd作为远端HEAD要求 |
| 对应 test 已验收提交 | `9c7a3c1dd13fa47bc4d9ed6491a163bec7be8c33` |
| 业务基线与test文件内容 | 业务基线与test的Git tree均为 `18b020f5eaf9f6cc7a0559c23a6c7006312a7313`，完全一致；release 保留原生产历史 |
| 上次核对的生产提交 | `c022eec04d2beefc28d9e4bbec40f1a3853a6f73`；执行前重新确认，不能当作当前事实直接使用 |
| 正式域名 | `https://uperedu.com` |
| 流水线内的资源名 | namespace `prod`；Deployment／应用容器均为 `uper-home-portal`。执行人须与实际集群独立核对 |

本批包括游客报名、独立购买商机、本浏览器订单列表、单订单邮件恢复、凭证提交后回详情、来源展示和游客取消，以及客户销售进展、营销列表／筛选、通知与日报整合。生产不会自动拆分旧商机、解除旧身份冲突、回填历史客户或补发事件。

放行前填写：批准人____；部署人____；DBA____；销售／财务验收人____；窗口与UTC偏移____；回退决策人____；观察负责人____。

- [ ] 确认目标 SHA 和远端 release 未变化；若变化，停止并重新核对。
- [ ] 备份可恢复；原镜像、配置版本和密钥环版本已登记。
- [ ] 完成第3节只读检查，逐份确认需要执行／已经满足／停止处理的SQL。
- [ ] 手动SQL已单独获批，结构和通知策略满足新版只读启动检查。
- [ ] Lark与其他外发行为已明确，未授权的真实通知不会因升级开启。
- [ ] 确认旧版与升级后数据的回退兼容性；已有新游客订单时不能仅凭旧版健康就判定业务已恢复。

## 2. 备份与生产基线

由部署同事在获批窗口完成，备份留在现有受控存储，交接记录只写编号和校验值。

1. 记录 `/api/version` 的前后端完整SHA、buildId、`consistent`；记录当前镜像标签、镜像摘要、Pod／Deployment和副本状态。若现版本已不是 `c022eec0`，先评审额外差异。
2. 备份生产业务库及结构、视图定义、审计和通知规则版本。使用现有生产备份流程，核对备份成功、大小、校验值、恢复点和近期恢复验证记录。无可用恢复证据时先安排恢复验证；另起恢复库须获授权。
3. 受控备份当前应用配置、Secret／ConfigMap版本、解密所需密钥环及旧密钥版本。不要把Token、连接串、密钥、Cookie或完整客户资料贴到Jenkins日志、聊天或本交接包。
4. 记录客户、商机、申请、订单和实收／退款汇总，账号权限／客户归属，邮件与通知队列状态、在途和结果未知任务。SQL只允许本清单列出的变更。
5. 确定停写、在途请求和worker消费的处理窗口及恢复负责人。通过现有运维机制协调，不为执行SQL擅自修改业务发送开关；无法隔离并发变更时先停止。

可用的只读记录命令（先确认集群上下文，以下资源名须现场复核）：

```bash
kubectl config current-context
kubectl -n prod get deployment uper-home-portal \
  -o jsonpath='{.metadata.name}{"\n"}{range .spec.template.spec.containers[*]}{.name}{"\t"}{.image}{"\n"}{end}'
curl -fsS https://uperedu.com/api/version
curl -fsS https://uperedu.com/api/health
```

## 3. 先只读核对生产库，再决定SQL范围

在数据库客户端独立核对连接的是生产库。同目录的 [01-readonly-preflight.sql](01-readonly-preflight.sql) 只读查询结构、审计、有限配置字段、队列和汇总，不读取凭证或客户明细。不要因数据库名看起来正确就跳过连接身份确认。

前置条件：MySQL 8、非MariaDB；`trial_schema_versions` 恰好1—20且全部ready；既有报名意向、Meta、账号与招生邮件基础结构已就绪。前置不满足时停止，不运行旧版全库初始化／迁移／种子导入。

### SQL决策表

以下链接指向本仓库的生产增量原文件。**没有一份可以只凭“test执行过”就认定生产需要执行。**

| 顺序 | 文件 | 作用与核对结果 |
| --- | --- | --- |
| N1 | [v20261205050507_enrollment_notifications.sql](../../../releases/v20261205032613/prod/sql/increments/v20261205050507_enrollment_notifications.sql) | 缺少时新增3条通知策略、对应版本及审计；新增策略为启用，但不修改总开关或渠道模式。三条策略ID为 `enrollment.email_verified`、`enrollment.order_created`、`enrollment.proof_received`。已有策略保留原启停；保留ID冲突或曾退役时停止。新版启动要求这些规则存在。 |
| N2 | [v20261205053208_notification_routes.sql](../../../releases/v20261205032613/prod/sql/increments/v20261205053208_notification_routes.sql) | 仅修复仍指向旧 `sales`／`ops` 的最多10条规则，保留自定义目标、原启停与历史。已在页面修好则不重复改。要求 `lark_delivery:prod` 未开启；受影响任务有pending／sending／unknown或配置冲突时停止，不删队列、不绕过检查。 |
| G1 | [v20261205091107_guest_enrollment.sql](../../../releases/v20261205072931/prod/sql/increments/v20261205091107_guest_enrollment.sql) | 两张表：`enrollment_guest_order_access`、`enrollment_email_attempts`；两个可空字段：`enrollment_application_intents.opportunity_id`、`enrollment_opportunities.learner_name`；一条 `schema.guest_enrollment_v2` 审计。无旧客户回填。新版启动依赖结构，必须核对类型、排序规则和索引。 |
| R1（报表前置） | [v20261205162903_reporting_views.sql](../../../releases/v20261205162902/prod/sql/increments/v20261205162903_reporting_views.sql) | 9个报表视图及 `schema.reporting_views_v1` 审计。该文件已在旧生产代码中，不属于本次新增脚本；仅在实际缺失且另行确认后补齐。 |
| R2 | [v20261205212828_reporting_views_delivery.sql](../../../releases/v20261205212827/prod/sql/increments/v20261205212828_reporting_views_delivery.sql) | 增加 `rpt_daily_notifications`、`rpt_daily_mail` 和 `schema.reporting_views_v2` 审计；依赖R1。版本README记载生产曾于北京时间2026-12-05 21:29执行；先核对定义和审计，正确则跳过。 |

N1 → N2 → G1按创建时间逐份处理；报表按R1 → R2处理。若生产现状已满足某项，登记核对结果后跳过该项。审计存在但实际对象缺少、定义不符、对象被定制或当前版本更高时，停止评审，不能自动覆盖。

N2的10条候选：四条销售群事件 `lead.created`、`handoff.requested`、`booking.requested`、`enrollment.requested` 统一到现有系统群；`assessment.completed`、`conversation.reactivated`、`task.overdue`、`ai.failed` 移除群广播但保留原站内／个人渠道；`notification.failed` 仅站内；`conversation.updated` 清除原本不用的群引用。所有规则原启停和历史发送保留。

报表README与config包含额外的监控部署、账号授权建议。本次应用发布不自动执行这些操作；见第5节。

## 4. 手工执行获批的缺失增量

本节只在生产SQL范围另行批准、备份和窗口就绪后执行。

1. 在数据库客户端选择已经独立确认的生产库。检查 `SELECT DATABASE(), VERSION(), CURRENT_USER();`。
2. 在**同一连接会话**设置门禁变量。将示例库名替换为现场确认值：

```sql
SET @uper_expected_database = '填写已确认的生产库名';
SET @uper_expected_environment = 'prod';
SET SESSION time_zone = '+00:00';
SELECT DATABASE(), @uper_expected_database, @uper_expected_environment;
```

3. 按决策表逐文件手动执行对应 `prod/sql/increments/`，客户端必须遇到第一个错误就停止。不得使用忽略错误继续选项。**不执行 `full.sql` 后再重复执行其increments；不把SQL挂到Jenkins、启动、init容器或部署钩子。**
4. 每份执行后立即核对，再执行下一份。N1应只新增缺少的规则，最多3条；N2只改变符合旧引用条件的规则，最多10条，实际0条也可能正确。版本历史和审计数量应与本次实际变更对应。
5. G1核对两表全部字段和索引、两个可空字段及审计；报表核对9+2个视图的定义、可查询性、审计和与原表汇总的一致性。使用同目录的 [02-readonly-postcheck.sql](02-readonly-postcheck.sql) 做初步检查，再按对应README／结构契约核对完整定义。对象数正确不等于结构通过。
6. 首次执行、确认结果后可在同一批准范围内复跑检查幂等性；预期不再新增规则、版本或审计。R1／R2会重新声明视图，不应把“业务数据零变化”理解为完全没有DDL。
7. 任何失败立即停止，执行 `ROLLBACK` 结束尚未提交的事务，保存文件名、哈希和报错。**MySQL的CREATE／ALTER／视图DDL可能已经隐式提交；ROLLBACK不会撤销这些结构变更。** 逐项确认已完成对象，不删新表、不改掉门禁继续上线。

## 5. 配置核对：保持现有生产对象

| 配置入口／对象 | 核对内容与停止条件 |
| --- | --- |
| 系统设置 → 集成配置 → Lark | 总开关实际来自DB `lark_delivery:prod`。缺少配置默认关闭；已有启用值不会因升级自动变成关闭。记录其enabled／revision／生效时间。总开关开启且N2未完成时停止，不擅自关闭总开关来执行SQL。 |
| 销售运营 → 通知渠道／通知策略 | 真实发送还依赖渠道live模式、策略启用、凭证、权限、接收人和日历。策略启用不等于一定实发。核对现有系统群唯一性和成员，N1会加入3条启用策略；若现有生产总开关及渠道均为真实，新版可能发送今后新事件，须先明确批准范围。未确认前不触发这类真实业务验收。 |
| 邮件配置 → 发件账号／发信池／招生邮件 | 保留生产SMTP、发信池、额度、投递模式及凭证。核对新订单邮件生成正式域名的单订单恢复链接；保持原密钥环及旧版本，保证已发链接和密文仍可使用。不手动重发历史或结果未知邮件。 |
| 集成配置 → Meta网站转化 | 目标为生产Dataset `1137126925705823`（`UPER-CRM-PRODUCT-DATASET`）；Token从生产DB加密托管读取，核对绑定目标和可用状态，不调用连接诊断发送。正式配置不应带测试代码；若仍有测试代码或指向DEV/TEST，停止并单独处理，不能在发布时顺手改。保持既有连接，不改广告组。 |
| Google Analytics | 生产Web流映射为 `G-SZCY9WLK8X`；保留DB中的生产服务端配置。不得复制 test 的 `G-YTELN0GKTF`、测试凭证或测试发送模式。 |
| 应用运行配置 | 生产身份为prod／production，正式Origin为 `https://uperedu.com`；确认仍连接原生产库。沿用现有Secret注入和密钥环路径，不以示例.env覆盖生产私有值。本批无新增基础设施环境变量。 |
| 客户IP链路 | 按 [客户IP只读核查说明](ip-readonly.md) 在升级前返回实际代理链、可信代理和指定订单的匹配快照类别。断点尚未确认；不擅自修改 `ACCESS_TRUSTED_PROXIES`，不将所有来源设为可信，不补发旧事件。若版本已变化，先核对脚本适配。 |
| 监控与报表 | 本次仅核对报表视图可查询。`deploy/monitoring/`的PVC、Ingress、保留期、Grafana、ES等变更不随应用默认apply。已有说明记载Grafana只读账号可能权限过宽，先确认；账号创建、授权／收权、监控基础设施变更另行批准。不得直接复制示例库名、账号Host或口令。 |

生产Dataset已配置并收过业务事件，本次不是从零部署Pixel／CAPI。已批准的Meta自动采集设置以实际平台现值为准，不在本次重复调整。尚未提交的本地Meta配置说明不属于此目标提交。

## 6. Jenkins构建与生产切换

**重要：目标提交内的 `.jenkins-pipeline.groovy` 没有SHA输入参数。它取 `release` 最新提交，构建、推送镜像后自动执行生产 `kubectl set image`。点击构建即启动发布流程。**

1. 部署同事核对实际生产Job确实使用目标提交中的该流水线。若实际配置不同，先返回差异，不能按本文猜测。
2. 完成备份、SQL、配置核对和上线授权后，协调release冻结窗口。读取GitHub远端提交：

```bash
git ls-remote git@github.com:uper-edu/uper-home-portal.git refs/heads/release
```

必须等于第1节填入、另行获批的最终40位SHA。该提交须包含业务基线8d030acd，且本目录补充范围仅为文档、只读手工工具及其测试。冻结窗口内不得再更新release。不能在部署前核对并保证固定版本时，不触发Job。

3. 触发正式Job；核对Checkout日志完整SHA，并核对生成的 `build/prod/.uper-release.json`、前后端 `portal-build.json` 都为本次提交、环境prod、dirty=false。若不同，在进入部署阶段前终止。
4. 仓库流水线使用 `node:24.19.0-bookworm-slim`，运行依赖安装、类型检查、`npm run build:prod`、差异检查、构建镜像并推送；本地已通过的全量测试在Jenkins不重复跑。保留构建编号、完整SHA、prod buildId和镜像摘要。当前本地通过的是dev目标构建，正式目标打包结果以此次prod构建为准。
5. 流水线随后自动更新 `prod/uper-home-portal` 中的应用镜像，等待rollout（脚本超时180秒）。SQL必须已在第4节独立完成，构建和应用启动不得执行迁移或初始化。
6. 核对所有应有副本就绪、重启数稳定、启动日志无结构缺失／解密／连接错误，读取健康及版本接口。只看Jenkins的“至少一个副本ready”不能代替完整验收。

## 7. 上线验收

### 7.1 默认执行：只读验收

| 操作 | 通过标准 |
| --- | --- |
| `/api/health`、`/api/version` | 健康；前后端完整SHA为第1节获批的最终提交；环境prod；consistent=true；无新旧副本混跑 |
| 管理员进入CRM | 登录、原权限和客户范围不变；普通无权账号的入口和接口仍拒绝 |
| 客户工作列表／商机列表 | 当前待处理报名／付款优先，真实销售跟进辅行保留；已结束且无遗留订单收进历史；默认Tier不冒充实际评级；独立购买商机不被级别合并 |
| 已有订单与财务记录 | 原报价、付款期限、已收款、凭证、退款、客户归属和关联商机不变；未解释差异必须停止放行 |
| 来源展示 | 区分来源声明、已核实与冲突；无CRM Campaign／Link不被误显示为直接访问；未展开的广告宏不作为有效广告编号 |
| 通知／日报／经营看板 | 页面和只读报表正常；总开关与渠道／策略关系清楚；人数、商机、申请、订单、款项分别统计；不把未请求邮箱验证的游客算验证失败 |
| 旧队列和事件 | 原任务／回执保留；无历史重放；unknown保留待排查；应用重启不批量新建客户／订单／转化 |

本次默认不在生产新建虚构客户、订单，不上传凭证、不做虚假核款、不发送Meta连接诊断，不重发旧事件或旧邮件。打开带Pixel／GA的公开页面本身可能产生真实浏览统计；由验收负责人提前明确普通浏览范围，不把它描述为“完全无外发”。

### 7.2 已在test／隔离环境验过，生产写入仍需另行批准

| 场景 | 应有结果 |
| --- | --- |
| 新游客提交固定班报名 | 不必先验邮箱；先持久保存客户／意向／适用商机，再建订单。建单失败不丢线索，不产生Checkout或Purchase |
| 同一联系人再买不同班次 | 复用适用客户；独立购买产生独立商机／订单；同学员同班次的有效席位不可重复占用；不同学员可各自购买 |
| 身份冲突 | 保留待核对，不能仅凭邮箱或邮箱+电话相同强行合并；不为冲突记录提前制造Lead或正式商机 |
| My enrollments | 同浏览器有效授权订单可直接查看；其他邮箱历史订单仍需验证；退出、清缓存／授权过期后不可借订单号越权访问 |
| 待付款邮件／订单恢复 | 正常待付指向付款／凭证，已付／已过期／有待核凭证转详情；新浏览器明确点击继续后只授权单笔，邮件预览GET不授权；过期或篡改走正常验证 |
| 提交付款凭证 | 成功后进入该报名详情，显示待财务核验；刷新／重试不重复凭证、客户或事件 |
| 游客取消 | 只允许已获本人浏览器授权、未到期、未支付、无凭证／到账／退款／进行中上传，且班次未取消的待付款单；其他情况隐藏入口并由服务端拒绝 |
| 邮箱恢复、重复登记／刷新 | 不重复客户／商机，不重复Lead；不重置既有订单期限 |

没有新增生产测试授权时，保留test证据，并观察下一笔真实自然业务。不以虚构付款补齐生产验收。

### 7.3 Pixel／CAPI的验收口径

| 事件 | 触发与去重单位 |
| --- | --- |
| PageView／ViewContent，Pixel | 公开页面浏览／公开班次详情；订单恢复和个人订单等私密页不应成为公开追踪页 |
| SubmitApplication，CAPI | 完整固定班意向保存成功，每意向一次；使用该事件既定的匿名浏览器匹配，不上传验证码或报名表明文 |
| Lead，CAPI | 首次成为可正常处理的客户，每规范客户一次；V2无需预先OTP，旧身份冲突不自动解除、不补报 |
| InitiateCheckout，CAPI | 成功建立有效订单，每订单一次 |
| Purchase，CAPI | 订单／独立收款项目首次足额财务核验，按稳定成交键一次；部分付款、上传凭证、重复核验和转班不新增成交 |

只读核对事件与业务ID、生产Dataset、真实发生时间、IDR金额、课程／班次口径和事件状态。匹配资料只核对有无及类型，不导出联系方式哈希、fbc/fbp或客户IP原值。

Meta接口accepted ≠ Meta页面Processed ≠ 广告归因。客户IP缺失断点、PageView去重仍解析的结论分别保留，不写成已通过。指定旧付款缺匹配资料不补发；新订单尚未足额核验时没有Purchase是正确行为。由销售／财务在下一笔真实足额核验后，核对业务键、唯一Purchase、接口结果及Meta逐笔Processed，再完成生产成交闭环签核。

## 8. 停止与回退

触发条件：SHA不符、结构门禁失败、启动／权限错误、账务或归属差异、重复建单／事件、越权访问、误发或异常积压。

1. 停止放行，通知回退决策人。按事先获批的运维方案保护受影响入口和外发，保留未知结果、日志和回执，不通过重试猜测是否已发送。
2. 若SQL失败而尚未切换应用：保留旧应用，逐条核对已经提交的DDL／DML，停止继续执行。不要删新表或强行回滚整个生产库。
3. 若需回切应用：先确认上一镜像能处理当前新增记录和访问授权。**出现新游客订单／新恢复链接后，旧c022eec0不具备新版完整访问体验；优先修复前进或使用兼容回退包。未证明兼容时不能无条件回切旧版。**
4. 在已确认镜像可用且已批准回退时，用现有部署方式指定备份中的旧镜像。例如（必须替换镜像占位内容并复核资源）：

```bash
kubectl -n prod set image deployment/uper-home-portal \
  uper-home-portal='填写已确认且兼容的上一版镜像@sha256:摘要'
kubectl -n prod rollout status deployment/uper-home-portal --timeout=180s
```

5. 默认保留两张新增表、两列、规则版本和业务数据。应用回退不等于删除结构；通知配置若需恢复，使用有权限的版本化配置流程另行批准，保留审计和原总开关／模式，不硬删规则。
6. 整库恢复须另行决策，先保护升级后的新订单、收付款和客户变更，明确对账与恢复点。不得用上线前全量备份直接覆盖新业务。
7. 回退后重新核对健康、实际SHA、权限、原订单／新游客订单可访问性、账务与队列；旧镜像恢复ready只是其中一项。

## 9. 交付结果与待确认事项

请部署同事返回下表，使用脱敏汇总或受控证据编号，不附密钥或完整客户资料：

| 返回项 | 结果 |
| --- | --- |
| 发布窗口、批准人、执行人、实际生产基线 | ____ |
| DB备份／配置备份／旧镜像摘要／恢复验证编号 | ____ |
| N1／N2／G1／R1／R2逐项执行或跳过原因、文件哈希、结果、审计 | ____ |
| Lark总开关、群／个人模式、三条新策略；是否有未授权行为 | ____ |
| 实际Jenkins Job、Checkout完整SHA、构建号、prod buildId、新镜像摘要 | ____ |
| 全部副本就绪、健康／前后端版本、只读页面与权限验收 | ____ |
| 旧队列、客户／订单／账务对比；正常业务差异解释 | ____ |
| IP只读检查、PageView去重、首笔真实Purchase观察负责人及结果 | ____ |
| 是否回退／回退版本／遗留项与负责人 | ____ |

## 10. 本清单的核对依据与限制

- 目标提交的完整tree已与test验收版核对一致；业务基线release已推送GitHub；文档补充提交及生产部署分别确认，不据此推断补充提交已经推送或生产已经升级。
- 最终提交本地检查记录：2546项通过、44项跳过，类型检查、dev目标构建和差异检查通过。该次执行环境缺少npm入口，按package.json对应命令直接用Node执行。Windows／Linux原生测试未完成；Jenkins正式Linux打包和生产运行结果待实际执行。
- 当前没有现场查询生产库或集群，SQL实际完成状态、真实发送配置和旧镜像兼容性不能由本清单代替确认。
- 报表执行记录来自版本README，实际数据库定义与审计优先；通知配置经页面改过时，不仅看SQL审计是否存在。
- 目标提交内部分通用文档仍保留早期“邮箱先验证”或“填写SHA参数”等表述。本清单以该提交的实现、`.jenkins-pipeline.groovy` 和游客V2文档为准；实际Job若不同，先核对再执行。
- 配套说明直接使用仓库中的 [生产发布手册](../../production-release-runbook.md)、[游客V2](../../crm/guest-enrollment.md) 和 [发布流程](../release-workflow.md)。增量SQL保留业务基线原文，哈希见 [source-manifest.json](source-manifest.json)。核查脚本见本目录，无自动执行全部SQL、启动应用或发送事件的入口。

源码核对：[目标提交](https://github.com/uper-edu/uper-home-portal/commit/8d030acdffd8877008784706b3bcb11694639aeb) · [Jenkins流水线](https://github.com/uper-edu/uper-home-portal/blob/8d030acdffd8877008784706b3bcb11694639aeb/.jenkins-pipeline.groovy) · [游客V2](https://github.com/uper-edu/uper-home-portal/blob/8d030acdffd8877008784706b3bcb11694639aeb/docs/crm/guest-enrollment.md)

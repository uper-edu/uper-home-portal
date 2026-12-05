# 可观测性与运营监控大屏：标准方案 v2（待确认）

分支：`feat/20261205154512-ops-monitoring-screen`（基于 `origin/main` eb5ab4f）。本文只是方案，确认前不改代码、不改集群。

## 0. 和 v1 的区别

v1 有 4 处是自定义做法，不符合业界标准，以后指标多了会难以维护。v2 全部改为标准做法：

| 环节 | v1（自定义） | v2（业界标准） |
|---|---|---|
| 应用埋点 | 自写指标库 | **OpenTelemetry**（CNCF 标准）+ Prometheus 导出器，命名遵循 OTel 语义约定 |
| 状态类历史 | 自建快照表 | **Prometheus 时序库**，保留 13 个月 |
| 阈值 | 存数据库，由应用计算告警级别 | **告警即代码**：阈值写在 Prometheus 规则里，由 Git 版本管理 |
| 大屏 | 应用内自写 `/ops` 页面 | **Grafana 看板即代码**：看板 JSON 纳入 Git，电视用 kiosk 模式 |
| 业务口径 | 应用代码内计算 | **数据库报表视图**（语义层）+ 只读账号，Grafana 直接查询 |

这样改的直接好处是：以后新增一个指标，大多数情况下只要加一条视图或一个面板，不用改应用、不用发版。只有新的埋点需要发版。

## 1. 标准架构

```
            ┌────────────── 采集 ──────────────┐   ┌──── 存储 ────┐   ┌─ 告警 / 展示 ─┐
系统层   node(cAdvisor)/kube-state/blackbox ─────> Prometheus ─────> 规则 ─> Alertmanager ─> 企业微信
应用层   OpenTelemetry SDK ─ /metrics:9464 ─────>  (13个月)  ──┐
         · HTTP 请求（RED）· 运行时 · 业务运行指标             │
业务层   MySQL 业务表 ─> 报表视图 rpt_*（口径层）─────────────┼─> Grafana（大屏 / 看板，看板即代码）
过程层   GA4 → BigQuery → 已有日同步 ─> 报表视图 ───────────────┤
日志层   Filebeat → ES（不变）──────────────────────────────────┘   ElastAlert2 只保留纯日志规则
```

职责划分（标准做法）：

| 问题 | 用什么 | 原因 |
|---|---|---|
| 系统、应用是否健康，现在卡在哪 | Prometheus 指标 + 告警 | 实时、可以告警、自动保留历史 |
| 业务结果有多少，同比环比如何 | 业务库报表视图 | 精确，和账务一致。Prometheus 官方文档明确说不适合要求精确的计数（如计费），所以业务报表不走 Prometheus |
| 访客行为、漏斗过程 | GA4 埋点（已有） | 这些行为在数据库里没有记录 |
| 某次请求、某个错误的细节 | ES 日志 | 不变 |

## 2. 各层选型与理由

### 2.1 应用埋点：OpenTelemetry

- **选型**：
  - 用 `@opentelemetry/sdk-metrics` 和 `@opentelemetry/exporter-prometheus`，后者自带拉取端点，默认端口就是 9464。
  - 运行时指标用 `@opentelemetry/instrumentation-runtime-node`。
- **为什么不用其他方案**：
  - `prom-client` 只能对接 Prometheus。
  - OTel 是厂商中立的标准：以后要加链路追踪（日志里已经有 traceId），可以用同一套 SDK；Prometheus 3 也原生支持 OTel。
- **命名规范**：
  - HTTP 指标遵循 OTel 语义约定，例如 `http.server.request.duration`，在 Prometheus 中对应 `http_server_request_duration_seconds`。
  - 业务指标统一用 `uper.` 前缀，见 §3。
- **配置方式**：服务名、环境等写在代码里，按部署身份区分。不使用 `OTEL_*` 环境变量，因为新增环境变量需要单独审批。

### 2.2 时序存储：Prometheus 保留 13 个月

- **保留时长**：从 15 天改为 400 天，这样状态类数据（排队、额度、积压）也能做同比。
- **磁盘**：现在的 CBS 存储类不能扩容。新建一个允许扩容的存储类，再建一块 50Gi 的新盘。
  - 按现有约 8 千条序列估算，13 个月约 15GB，留有余量。
  - 现在 Prometheus 里只有 3 天数据，切到新盘时直接从零开始，不迁移旧数据。
- **录制规则**：把常用的业务聚合（例如每日推广打开数）预先算好存下，看板查询更快。

### 2.3 业务口径层：数据库报表视图

- **做法**：在业务库建一组 `rpt_` 开头的只读视图，按雅加达营业日汇总业务结果，作为唯一的业务口径。新建一个只读账号，只授予这些视图的 SELECT 权限，账号由你创建。
- **视图只输出汇总数字**，不含任何客户姓名、邮箱或电话；只读账号也看不到业务表本身。
- **同比、环比**：Grafana 按日期范围求和，同比就是把日期平移一年。用的是同一个视图、同一套口径，所以数字可比。
- **为什么暂不建数据仓库**：
  - 把业务数据复制到 BigQuery 等数仓是更大规模时的标准做法，但客户数据会离开公司数据库，还会产生费用。
  - 现在的数据量用不着。以后要上数仓，这些视图的口径可以原样搬过去。
- **和 CRM 经营看板的一致性**：视图按看板现有的口径编写，再加自动核对测试，同一期间两边的数字必须相同。以后 CRM 看板也可以改为直接读这些视图，彻底只剩一套口径。

### 2.4 告警：告警即代码

- **阈值写在 Prometheus 规则里**，由 Git 管理并经过评审。阈值是运维监控配置，不影响业务行为，不属于项目规范里要求存数据库的业务配置。
- **大屏颜色**：卡片的状态颜色取 Prometheus 的 `ALERTS` 序列，即当前哪些告警正在触发，不在 Grafana 里另设一套阈值。告警规则就是唯一的阈值来源。
- **SLO**：给关键流程定义服务水平目标（报名接口的可用性和延迟、站点可用性），并按 Google SRE 标准做法设置**多窗口燃烧率告警**。

### 2.5 展示：Grafana 看板即代码

- **看板即代码**：所有看板的 JSON 存在 Git 里，通过 ConfigMap 自动加载到 Grafana；在界面上改过的看板要导出回 Git。
- **电视展示**：用 kiosk 全屏模式，配合播放列表轮播「运营大屏」和「系统总览」。
- **跳转**：面板上的数字可以点进 CRM 对应页面（客户、财务核验、系统管理的邮件池和通知）。
- **数据源**：Prometheus（已有）、Alertmanager（内置）、MySQL（内置插件，连接只读账号）。

### 2.6 日志：继续用 Filebeat，补齐索引模板和保留策略

- **应用端**：沿用「每行一条 JSON，输出到 stdout」。这是容器日志的标准做法，应用不直接往 ES 推日志。
- **采集**：继续用现有的 **Filebeat 8.17 DaemonSet**，它和 ES 版本一致，资源占用低，已经稳定运行。Java 服务继续走现有的 Logstash TCP 通道，不变。
- **不换采集器的原因**：
  - **OpenTelemetry Collector**：现在换掉 Filebeat 没有新收益。以后接入链路追踪时，再评估用 OTel Collector（或 Elastic 的 OTel 发行版）统一采集日志和链路，替换 Filebeat。
  - **Loki**：会多出一套日志存储，和现有的 ES、Kibana 重复，不采用。
- **要补的两项标准配置**（目前都没有）：
  1. **索引模板**：给 `level`、`event`、`path`、`traceId`、`status` 等字段显式设为 keyword 或数值类型。现在是 ES 自动推断的，`level` 被当成全文字段，聚合时必须写 `.keyword`。
  2. **保留策略（ILM）**：门户日志现在每天一个索引，没有任何删除策略，会一直累积（目前 34 个索引、约 51MB）。按天滚动，超过保留期自动删除；默认保留 90 天，待确认。
- **日志用途**：日志只用来排查问题和追溯审计。业务数字由报表视图提供，运行指标由 Prometheus 提供，都不从日志里统计。ElastAlert2 只保留纯日志类的告警。

## 3. 指标规范（以后加指标都按这个）

1. **命名**：
   - 业务指标用 `uper.<领域>.<对象>.<度量>`，例如 `uper.mail.queue.age`，导出后为 `uper_mail_queue_age_seconds`。
   - 通用指标用 OTel 语义约定的名称。
2. **单位**：使用基本单位，即秒、字节、比例（0～1）。不用分钟或百分比。
3. **类型**：
   - 事件用计数器（Counter）；
   - 当前状态用仪表（Gauge 或 ObservableGauge）；
   - 耗时用直方图（Histogram）。
4. **标签**：取值必须是有限集合，例如渠道、结果、发信账号、邮件池、路由模板。**不允许**用客户 ID、邮箱、手机号、原始 URL 做标签。
5. **登记**：每个指标都要登记到 `docs/operations/metrics-catalog.md`，写清名称、类型、单位、标签、含义、负责人和用途（看板/告警）。
6. **评审**：新增指标随代码一起评审，检查标签数量、是否含个人信息、是否已登记。
7. **业务报表**：不用指标，改为新增或修改 `rpt_` 视图，通过增量 SQL 交付。

## 4. 第一批指标目录

### 4.1 应用通用（RED + 运行时）

| 指标 | 类型 | 标签 |
|---|---|---|
| `http_server_request_duration_seconds` | 直方图 | `http_request_method`、`http_route`（路由模板）、`http_response_status_code` |
| 运行时：事件循环延迟、堆内存、GC、常驻内存 | OTel 运行时插件 | — |
| `uper_build_info` | 仪表 | `version`、`environment` |

### 4.2 业务运行指标（实时状态，来自数据库，缓存 60 秒）

| 指标 | 含义 | 标签 |
|---|---|---|
| `uper_mail_queue_messages` / `uper_mail_queue_age_seconds` | 招生邮件排队数 / 最久一封已排队时长 | — |
| `uper_mail_quota_used` / `uper_mail_quota_limit` | 发信账号用量和上限 | `account`、`period`（daily/external/monthly） |
| `uper_mail_pool_used` / `uper_mail_pool_limit` | 邮件池日用量和上限 | `pool` |
| `uper_notification_overdue_jobs` / `uper_notification_overdue_age_seconds` | 到期未发的通知数 / 最久已逾期时长 | `channel` |
| `uper_outbox_pending_events` / `uper_outbox_age_seconds` | 未处理的业务事件数 / 最久已等待时长 | — |
| `uper_finance_review_pending` / `uper_finance_review_age_seconds` | 待审付款凭证数 / 最久已等待时长 | — |
| `uper_enrollment_intake_open` / `uper_enrollment_enabled` | 报名入口实际是否开放 / 后台是否设为开放 | — |
| `uper_data_sync_age_seconds` | 外部数据最新数据距今多久 | `source`（ga_traffic/ga_funnel/meta_spend） |
| `uper_worker_heartbeat_timestamp_seconds` | 后台任务最后一次正常运行的时间 | — |
| `uper_metrics_collect_errors_total` | 采集失败次数 | `collector` |

### 4.3 业务事件计数（实时速率，用于告警，不做报表）

| 指标 | 标签 |
|---|---|
| `uper_promotion_opens_total` | `campaign`（数据库中的累计数，保证不会因应用重启而回退） |
| `uper_notification_deliveries_total` | `channel`、`result`（accepted/failed/unknown/cancelled/simulated） |
| `uper_mail_deliveries_total` | `result`（accepted/rejected/unknown/simulated） |
| `uper_chat_replies_total` | `outcome`（completed/all_providers_failed） |
| `uper_ai_requests_total` | `provider`、`result` |
| `uper_enrollment_orders_total` / `uper_enrollment_payments_confirmed_total` | `entry` |

### 4.4 报表视图（业务口径，按雅加达营业日）

| 视图 | 内容 |
|---|---|
| `rpt_daily_leads` | 新客户登记（不含被合并的） |
| `rpt_daily_conversations` | AI 咨询（首条访客消息落在当天的对话） |
| `rpt_daily_intents` | 报名申请、邮箱验证、已下单 |
| `rpt_daily_orders` | 下单、付款确认，按入口和来源 |
| `rpt_daily_cash` | 实收、退款、退回、净收款 |
| `rpt_daily_ga_traffic` / `rpt_daily_ga_funnel` | GA 访问、查看课程、打开申请表、占座、凭证（来自已同步的日数据） |

## 5. 告警规则（新增部分）

- **应用通用**：
  - 5xx 比例超过 5%，持续 5 分钟；
  - p95 延迟超过 2 秒，持续 10 分钟；
  - 事件循环延迟的 p99 超过 0.5 秒；
  - 门户指标采集中断。
- **SLO**：报名相关接口可用性 99.5%、站点可用性 99.9%，按多窗口燃烧率告警（1 小时/5 分钟窗口报严重，6 小时/30 分钟窗口报警告）。
- **业务卡点**（初始阈值，经评审后可改）：

| 告警 | 条件 | 级别 |
|---|---|---|
| 招生邮件排队过久 | 最久一封超过 15 分钟 / 60 分钟 | 警告 / 严重 |
| 发信额度将满 | 用量达到上限的 80% / 95%（路由给验证码预留了 5%） | 警告 / 严重 |
| 邮件发送失败 | 近 1 小时有失败或被拒 | 警告 |
| 通知积压 | 最久已逾期超过 10 分钟 / 30 分钟 | 警告 / 严重 |
| 通知发送失败 | 近 1 小时有失败或结果未知 | 警告 |
| 业务事件积压 | outbox 最久超过 10 分钟 / 30 分钟 | 警告 / 严重 |
| 付款凭证待审过久 | 超过 24 小时 / 72 小时 | 警告 / 严重 |
| AI 咨询失败率高 | 近 1 小时失败率超过 30%，且回复数不少于 5 | 严重 |
| 报名入口意外关闭 | 后台设为开放，但实际入口不开放 | 严重 |
| 数据同步中断 | GA 超过 2 天没有新数据 / Meta 超过 30 小时没有成功同步 | 警告 |
| 后台任务停摆 | 心跳超过 2 分钟 / 10 分钟没有更新 | 警告 / 严重 |

- **ElastAlert2 收敛**：新规则验证生效后，删掉被替代的 5 条规则（招生邮件、通知失败、worker 错误、AI 对话失败、Meta 同步）。保留 error 激增、fatal 和 AI 提取失败 3 条纯日志规则；5xx 改由 RED 指标告警。
- **一并修复日志 bug**：worker 记录通知失败时，日志的 `event` 被业务事件名覆盖。改为 `notificationEvent`，并让 logger 保护 `time`、`level`、`event` 三个保留字段。

## 6. Grafana 看板

| 看板 | 内容 | 对象 |
|---|---|---|
| **运营大屏**（电视） | 顶部：系统健康（当前告警、站点可用、SLO 剩余错误预算）· 主流程漏斗 10 步（数量、环比、同比、转化率）· 卡点（邮件、通知、收款审核、AI、报名入口、数据同步、后台任务；颜色来自告警状态）· 收入（净收款的环比和同比） | 管理层、运营 |
| 系统总览 | 现有的「集群与站点概览」 | 技术 |
| 应用性能 | RED、运行时、慢接口排行、错误率 | 技术 |
| 业务分析 | 漏斗明细、渠道分析、按日/周/月趋势、同比环比 | 运营、市场 |

- **周期切换**：用 Grafana 的时间范围选择：今日、本周、本月、自定义。
- **环比和同比**：同一个查询把时间平移一个周期或一年，并排显示。数据不足时显示「无数据」，不显示 0。
- **语言**：Grafana 界面使用中文，面板标题和说明用中文。它是内部运维工具，不属于 CRM/CMS/系统管理的三语范围；如果需要三语，请说明。

## 7. 安全与权限

- **Grafana 访问**：在生产集群的内网入口加一个域名，只能通过 VPN 访问。DNS 记录需要你们添加，现有的 `*.uat` 通配解析指向的不是这个集群。另一种方式是继续用 `kubectl port-forward`。
- **Grafana 账号**：
  - admin 账号只在维护看板时使用；
  - 电视使用只读的 Viewer 账号；
  - 其他员工按需开通账号。
- **MySQL 只读账号**：只授予 `rpt_` 视图的 SELECT 权限。账号和密码由你创建；Grafana 数据源的密码由你在 Grafana 界面里填写，我不经手。
- **`/metrics`**：只在 Pod 内网可达，不经过 Service 和 Ingress；标签中不含客户信息。

## 8. 项目规范的符合情况

- 不新增环境变量；生产 Deployment 不用改，Prometheus 按 Pod 标签自动发现采集目标。
- 视图和只读账号通过人工执行的增量 SQL 交付，启动时不写库，不使用外键。
- 告警阈值属于运维监控配置，存在 Git 中；不改变任何业务行为。
- Windows、macOS、Linux 三端都能正常使用：OTel SDK 只用 Node 的跨平台 API。

## 9. 交付清单

| 类别 | 内容 |
|---|---|
| 应用代码 | `server/observability/`：OTel 初始化与导出器、HTTP 指标中间件、业务运行指标采集（只读，缓存 60 秒）；在通知、邮件、对话、AI、订单、付款、推广打开处加计数器；worker 心跳；logger 修复；新增依赖 OTel 的 4 个包 |
| 数据库 | `releases/v<时间戳>/{dev,test,prod}/sql/increments/`：`rpt_` 视图 + 只读账号授权模板（账号名和密码由你填写）；`full.sql`；`sql/README.md` 登记 |
| 日志 | 给门户日志加 ES 索引模板（显式字段类型）和 ILM 保留策略；ES 设置变更前先导出备份现有配置 |
| 监控 | 新建可扩容存储类和 50Gi 新盘；Prometheus 保留 400 天，新增门户采集任务、录制规则、告警规则；Grafana 增加 MySQL 数据源、4 个看板 JSON 和内网入口 |
| 文档 | `docs/operations/observability.md`（架构、规范、加指标的流程）；`docs/operations/metrics-catalog.md`（指标目录）；发布 README 和各环境 `config.md` |
| 测试 | 埋点不含个人信息、标签取值有限；业务运行指标的计算与缓存；HTTP 中间件只使用路由模板；视图与 CRM 看板核对；logger 保留字段；SQL 目录；告警规则 `promtool test rules` 单元测试 |

## 10. 上线顺序与回退

1. **开发与检查**：在功能分支上开发，跑全量检查（`npm test`、`npm run lint`、`npm run build`、`git diff --check`），告警规则跑 `promtool` 测试。
2. **本地验收**：本机没有 MySQL，3000 跑不起来，见 §12。
3. **公司 test**：动之前先问你。
4. **生产**：
   - ① 执行视图 SQL（纯新增视图，执行后只读核对）；你创建只读账号。
   - ② 推送 release 并触发 Jenkins（需要你授权）。
   - ③ 监控侧：新盘和 Prometheus 保留期、采集任务、规则，再加 Grafana 数据源和看板。
   - ④ 验证：Grafana 和 CRM 看板的数字一致；人为制造一个可控的警告，确认企业微信能收到。
   - ⑤ 新告警稳定后，收敛 ElastAlert2。
5. **回退**：
   - 应用：回退到上一个镜像。
   - 视图：直接删除，不影响业务。
   - 监控：删除新增的采集任务、规则和看板；Prometheus 可以切回原来的盘。

## 11. 风险

| 风险 | 应对 |
|---|---|
| 生产 Pod 内存上限 1Gi，12-05 发生过 OOM | OTel SDK 约增加 10～20MB 内存；新增的运行时指标正好用来判断是否要调高上限（调高需另行审批） |
| 视图和 CRM 看板的口径分别实现 | 用核对测试保证一致；以后 CRM 看板改为读视图 |
| 视图会出现在数据库备份和结构工具里 | 上线前检查备份脚本和启动校验对视图的处理 |
| GA 数据延迟一天 | 「今日」的 GA 面板显示无数据并说明原因 |
| 同比数据不足 | 业务表最早数据是 2026-11-14；状态类数据从新 Prometheus 上线那天开始累积；如实显示「无数据」 |

## 12. 需要你确认的事项

1. 采用 v2 标准架构：OpenTelemetry + Prometheus（13 个月）+ 报表视图 + 告警即代码 + Grafana 看板即代码。
2. Grafana 的访问方式：内网域名（需要你们添加 DNS）还是 `kubectl port-forward`。
3. Grafana 只做中文，还是也要三语。
4. 第 5 节的初始告警阈值和 SLO 目标（99.5% / 99.9%）。
5. 新建可扩容存储类和 50Gi 新盘（会产生少量云盘费用）。
6. 验收方式：先在本机建 MySQL，在 3000 上验收；还是接受「自动化测试 + 生产只读验证」。是否经过公司 test。
7. 日志继续用 Filebeat，补索引模板和保留策略；门户日志保留 90 天是否合适。

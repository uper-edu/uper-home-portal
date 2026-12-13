# 可观测性：架构、规范与操作

## 应用异常排查

- 用响应头 `X-Trace-Id` 搜索 `traceId`，对照 `http.request`、`http.error`、`whatsapp.webhook.failed`。优先看 `stage`、路由模板、`code`、`cause` 与 `stack`。`http.unreported_5xx` 表示请求结束时没有标记专门的 HTTP 错误记录，无法从状态码恢复原始堆栈，需要回查处理分支。网关直接返回的错误需查网关日志。
- `mysql.rollback_failed` 应与最初的业务异常分开查。`whatsapp.transport_unknown` 和 `whatsapp.response_unreadable` 不代表未送达，先核对回执，不要直接补发。后台任务可能没有请求 ID，按事件、实例、时间和可用的 `jobId` 查找。
- `deploy/monitoring/50-elastalert.yaml` 中错误激增规则是 15 分钟至少 20 条 error/fatal，单次异常和 warn 不保证触发。上线后核对采集端 JSON 字段解析、索引和通知送达。
- 仓库根目录运行 `node scripts/audit-error-handling.mjs --details`。它按语法识别 catch、Promise 拒绝处理及常用日志函数，不能证明每个分支均已记录。优先人工检查 `empty` 和 `review`，不要给预期取消、可选存储或诊断传输失败递归上报。

决策记录见 [ops-monitoring-screen-plan.md](./ops-monitoring-screen-plan.md)，指标清单见 [metrics-catalog.md](./metrics-catalog.md)，集群清单在 [`deploy/monitoring/`](../../deploy/monitoring/README.md)。

## 架构

| 问题 | 数据 | 工具 |
|---|---|---|
| 系统、应用是否健康，现在卡在哪 | 指标 | 应用 OpenTelemetry → `/metrics`（Pod 内网 9464 端口）→ Prometheus（保留 30 天）→ 告警规则 → Alertmanager → 企业微信 |
| 业务结果有多少，同比环比如何 | 业务库 | `rpt_daily_*` 报表视图 → 只读账号 → Grafana |
| 访客行为、漏斗过程 | GA4 埋点 | 日同步写入业务库 → 报表视图 → Grafana |
| 某次请求或错误的细节 | 日志 | 应用每行输出一条 JSON 到 stdout → Filebeat → ES（保留 90 天）→ Kibana |

Grafana 地址（同一个 Grafana，两个入口）：

- 外网：https://grafana.uperedu.com （公网入口 → TKE ingress → `prod` 命名空间的 ExternalName 服务 → Grafana；证书用 `*.uperedu.com`）。
- VPN：https://grafana.vpn.uperedu.com （`*.vpn.uperedu.com` 通配解析到跳板机，再经 TKE 内网 ingress 转发）。

外网入口只靠 Grafana 自己的登录保护（不开放注册、不允许匿名、有暴力破解防护），管理员密码必须是强密码；其他同事建议发只读（Viewer）账号。

Grafana 看板：「UPER 运营大屏」（电视用 kiosk 模式）、「UPER 应用性能」、「UPER 业务分析」、「UPER 集群与站点概览」。

## 规范

1. **业务结果只从报表视图取数**，不从指标或日志统计。Prometheus 不适合要求精确的计数：数据库累计数做成的计数器只有指标上线后的历史，`increase()` 还会外推出小数。看板里"今日"和"所选时间范围"的业务计数都查报表视图（含 `rpt_daily_notifications`、`rpt_daily_mail`）；只有当前状态（排队、积压、额度、心跳）和接口 RED 用 Prometheus。
   - 进程内计数器（HTTP 请求、采集失败）统计某段时间的次数时，看板用"窗口末值 − 窗口起点值（新序列按 0）"，不用 `increase()`，避免漏掉一个序列的第一次事件。
2. **指标**：
   - 用 OpenTelemetry API 创建，通过 `server/observability/telemetry.ts` 的 `onMeter` 注册。
   - 名称遵循 OTel 语义约定，业务指标用 `uper.<领域>.<对象>.<度量>`，使用基本单位（秒、字节、0～1 比例）。
   - 事件用计数器，状态用仪表，耗时用直方图。
3. **标签**：只能用有限取值，例如渠道、结果、公司发信邮箱、邮件池、活动编码、模型、路由模板。**禁止**用客户 ID、姓名、邮箱、手机号、原始 URL 做标签。来自数据库的取值统一经过 `boundedLabel` 约束。
4. **阈值只写在告警规则里**（`deploy/monitoring/prometheus/rules/`），由 Git 评审；大屏卡片的颜色取正在触发的告警，不另设阈值。
5. **每条规则都带标签**：`severity`（critical/warning）和 `category`（system/availability/business）；`summary`、`description` 用中文，需要人处理的写 `action`。
6. **看板即代码**：看板 JSON 在 `deploy/monitoring/grafana/dashboards/`。在 Grafana 界面改过的看板，要导出 JSON 提交回 Git。
7. **日志**：
   - 每行一条 JSON 输出到 stdout；`time`、`level`、`event` 是保留字段，同名字段会被改写为 `context_<名>`。
   - 日志用于排查问题和追溯审计，不用来统计业务数字。

## 新增一个指标的流程

| 需求 | 做法 | 是否发版 |
|---|---|---|
| 新的业务报表数字、新维度 | 新增或修改 `rpt_` 视图（按数据库规范交付增量 SQL），在 Grafana 加面板 | 不需要发应用，需要人工执行 SQL |
| 用已有指标做新的图或告警 | 改看板 JSON 或告警规则，跑 `promtool test rules` | 不需要 |
| 新的运行状态或事件 | 在 `server/observability/` 加指标（只读，加入采集缓存），登记到目录，补测试 | 需要 |

每次新增都要做到：
- 登记到 [metrics-catalog.md](./metrics-catalog.md)；
- 检查标签数量和是否含个人信息；
- 告警规则带测试样例（`deploy/monitoring/prometheus/tests/`）。

## 告警与 SLO

- **SLO**：
  - 报名接口可用性 99.5%（报名相关接口的 5xx）；
  - 公开站点可用性 99.9%（集群内探测）。
  - 采用多窗口燃烧率告警：1 小时与 5 分钟窗口超过 14.4 倍为严重；6 小时与 30 分钟窗口超过 6 倍为警告。报名接口还要求近 1 小时至少 20 次请求，避免请求很少时偶发一次错误就告警。
- **业务卡点**：邮件排队与额度、通知积压与失败、业务事件积压、凭证待审、AI 失败率、报名入口、数据同步、后台任务。阈值见 `business.yml`。

## 操作（生产）

全部经跳板机执行，每一步都要单独授权：

1. **报表视图**：按 `releases/v20261205162902/README.md`、`releases/v20261205212827/README.md` 依次用应用账号手工执行 SQL。只读账号由数据库管理员在控制台创建（授权模板见 `prod/config.md`），然后执行：
   ```bash
   read -rsp 'Grafana 只读库密码: ' P; echo; kubectl -n monitoring create secret generic grafana-mysql-readonly --from-literal=password="$P"; unset P
   ```
   密码由管理员本人输入，不会显示，也不能出现在任何文件中。
2. **监控**：先 `kubectl diff -k deploy/monitoring` 核对差异，确认后再 `kubectl apply -k deploy/monitoring`。Prometheus 换到新盘后，旧的 `prometheus-data` 盘保留到确认无误再释放。
3. **日志**：执行 `sh deploy/monitoring/elasticsearch/apply.sh`。脚本会先把现有设置备份到 `backups/`。
4. **ElastAlert2 收敛**：新告警验证生效后，从 `50-elastalert.yaml` 删除被替代的规则，然后 apply。

# 可观测性：业务指标、报表视图与监控大屏

版本目录 v20261205162902；基线 origin/main eb5ab4f。方案见 [docs/operations/observability.md](../../docs/operations/observability.md)。

## 内容

- 应用：OpenTelemetry 指标，内部端口 9464 的 `/metrics`。
  - HTTP 请求耗时（RED）、Node 运行时指标；
  - `uper.*` 业务运行指标：发信额度与排队、通知积压与结果、outbox、待审凭证、报名入口、数据同步、worker 心跳，以及各类累计数。
  - 修复 worker 通知日志覆盖 `event` 字段的问题；logger 保护 `time`、`level`、`event` 三个保留字段。
- 数据库：9 个只读报表视图 `rpt_daily_*`，作为 Grafana 的业务口径层。
- 监控（集群配置，不在应用镜像内）：
  - Prometheus 采集门户 Pod，保留 400 天；新增告警规则（含 SLO）；
  - Grafana 增加 MySQL 数据源和看板；
  - ES 门户日志增加索引模板和 90 天保留策略。

## 数据库与执行

- **内容**：只新增视图，不建表、不改列、不动数据、不建账号；无外键。视图由应用账号创建，`mysqldump` 备份后可用同一账号恢复。
- **执行**：
  1. 先核对 `SELECT DATABASE()` 和目标环境；
  2. 执行者设置 `@uper_expected_database` 为核定库名，`@uper_expected_environment` 为 dev/test/prod；
  3. 用应用账号手工执行对应环境的 `sql/full.sql`；
  4. 应用启动、发布步骤都不会执行这些 SQL。
- **前置**：MySQL 8、v20 ready，报名预登记表已存在（v20261204205333）。
- **重复执行**：重跑时视图定义不变，数据零变更。
- **只读账号**：由数据库管理员在控制台另建，见各环境的 `config.md`，不在 SQL 中创建。

## 验证与回退

- **验证**：
  - 9 个视图都能查询；
  - `schema.reporting_views_v1` 审计记录 1 条；
  - 同一期间内，视图汇总的下单、付款、实收与 CRM 经营看板一致；
  - Prometheus 能采集到门户的 `/metrics`。
- **回退**：
  - 应用回退到上一个镜像，视图保留不影响旧版。
  - 如需删除视图：`DROP VIEW rpt_daily_*`，只删视图，不影响任何业务表。

## 四维核对

- DDL：新增 9 个视图；启动校验不依赖它们。
- DML：只有一条幂等审计记录。
- 环境变量/容器：无新增环境变量；容器内新增 9464 指标端口，不进入 Service/Ingress，Deployment 不改。
- 后台/外部配置：监控命名空间的 Prometheus、Grafana、ES 配置见各环境 `config.md`；应用配置无变化。

# 可观测性：投递报表视图

版本目录 v20261205212827；前置版本 [v20261205162902](../v20261205162902/README.md)（9 个报表视图已执行）。方案见 [docs/operations/observability.md](../../docs/operations/observability.md)。

## 内容

- 数据库：新增 2 个只读报表视图，按雅加达营业日汇总，供 Grafana 精确统计通知和招生邮件：
  - `rpt_daily_notifications`：通知任务按渠道、最终结果统计。完成日期按 `completed_at`；发送前即被取消、没有完成时间的，按到期日期统计。
  - `rpt_daily_mail`：招生邮件尝试按环境、发信账号、最终结果统计，日期按开始发送时间。不含收件人。
- 原因：Prometheus 计数器只从指标上线时（2026-12-05）开始有历史，无法回答"本月通知多少条"这类问题。业务口径的计数一律从报表视图取。
- 应用代码、镜像、环境变量都不变。

## 数据库与执行

- **内容**：只新增视图，不建表、不改列、不动数据、不建账号；无外键。视图由应用账号创建。
- **执行**：
  1. 先核对 `SELECT DATABASE()` 和目标环境；
  2. 执行者设置 `@uper_expected_database` 为核定库名，`@uper_expected_environment` 为 dev/test/prod；
  3. 用应用账号手工执行对应环境的 `sql/full.sql`；建议会话先 `SET time_zone='+00:00'`，让审计记录的时间与应用一致（UTC）；
  4. 应用启动、发布步骤都不会执行这些 SQL。
- **前置**：`schema.reporting_views_v1` 审计记录存在；`notification_jobs` 和 `enrollment_mail_attempts` 含所需列（SQL 自带门禁）。
- **重复执行**：重跑时视图定义不变，数据零变更，审计记录仍为 1 条。
- **只读账号**：Grafana 只读账号需能查询这 2 个视图，授权见各环境 `config.md`。

## 验证与回退

- **验证**：
  - 2 个视图都能查询；`schema.reporting_views_v2` 审计记录 1 条；
  - `SUM(jobs)` 按渠道和结果与 `notification_jobs` 原表计数一致；
  - `SUM(messages)` 按结果与 `enrollment_mail_attempts` 原表计数一致。
- **回退**：`DROP VIEW rpt_daily_notifications, rpt_daily_mail`，只删视图，不影响业务表；Grafana 对应面板会显示查询错误，直到恢复视图。

## 执行记录

- dev（本地 3000 的 Docker MySQL）：2026-12-05 执行两次，第二次零变更，视图可查询。
- prod：2026-12-05 21:29（北京时间）执行，文件 SHA-256 `476941606d434eb3b8c5b28b19cff89ff138dcf028f4a08882e6abd5faecf019`。核对结果：通知 inapp accepted 583、lark accepted 467、lark cancelled 108、lark unknown 1；招生邮件 accepted 46。视图与原表全部一致。
- test：未执行。

## 四维核对

- DDL：新增 2 个视图；启动校验不依赖它们。
- DML：只有一条幂等审计记录。
- 环境变量/容器：无变化。
- 后台/外部配置：Grafana 看板改为从这 2 个视图统计通知和招生邮件；只读账号需要这 2 个视图的查询权限。

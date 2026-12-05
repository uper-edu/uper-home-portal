# prod 配置

- 无新增环境变量、外发开关、凭证或发信池变更。应用和 Deployment 不改。
- 先单独获授权手工执行本目录 `sql/full.sql`。

## 只读账号授权（数据库管理员在腾讯云控制台执行）

只读账号只应查询报表视图。按 v20261205162902 的模板建账号后，补授这 2 个视图：

```sql
GRANT SELECT ON `prod_uper_trial_home`.`rpt_daily_notifications` TO 'grafana_ro'@'10.20.0.%';
GRANT SELECT ON `prod_uper_trial_home`.`rpt_daily_mail` TO 'grafana_ro'@'10.20.0.%';
```

2026-12-05 核对发现，生产的 `grafana_ro` 能查整个业务库（例如 `portal_leads`），比模板宽。建议收回库级权限，只保留 11 个 `rpt_daily_*` 视图的 SELECT。

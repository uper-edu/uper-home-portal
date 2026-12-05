# prod 配置

- 无新增环境变量、外发开关、凭证或发信池变更。应用 Deployment 不改。
- 先单独获授权手工执行本目录 `sql/full.sql`，再发布本版。
- 应用在 Pod 内监听 9464 端口提供 `/metrics`（容器内绑定 0.0.0.0，只在集群内网可达）。

## 监控命名空间（生产集群，单独授权后执行）

清单在本地 `.local-backups/monitoring/` 和跳板机 `/root/uper-monitoring/`，按顺序执行：

1. **新盘**：新建可扩容存储类 `cbs-expandable` 和 50Gi 的 `prometheus-data-v2`。Prometheus 切换到新盘，保留期改为 400 天。旧盘保留到确认无误后再删。
2. **采集**：新增 `portal-app` 采集任务，按 `prod` 命名空间里 `app=uper-home-portal` 的 Pod 自动发现，采集 9464 端口。
3. **规则**：`business.yml` 加入业务卡点、应用 RED 和 SLO 告警，每次修改都先过 `promtool test rules`。
4. **Grafana**：
   - 增加 MySQL 数据源，使用只读账号，密码由管理员在 Grafana 界面填写；
   - 按 Git 中的 JSON 加载看板；
   - 加内网访问入口（需要 DNS 记录）。
5. **ES**：门户日志加索引模板 `prod-uper-home-portal` 和 ILM 策略，热数据 90 天后删除。修改前先导出现有设置做备份。
6. **ElastAlert2**：新告警验证生效后，删除被替代的 5 条规则。

## 只读账号（数据库管理员在腾讯云控制台执行）

账号名示例为 `grafana_ro`，来源只限集群 Pod 网段，密码由管理员设置，不写入任何文件：

```sql
CREATE USER 'grafana_ro'@'10.20.0.%' IDENTIFIED BY '<由管理员设置>';
GRANT SELECT ON `prod_uper_trial_home`.`rpt_daily_leads` TO 'grafana_ro'@'10.20.0.%';
GRANT SELECT ON `prod_uper_trial_home`.`rpt_daily_conversations` TO 'grafana_ro'@'10.20.0.%';
GRANT SELECT ON `prod_uper_trial_home`.`rpt_daily_chat_replies` TO 'grafana_ro'@'10.20.0.%';
GRANT SELECT ON `prod_uper_trial_home`.`rpt_daily_intents` TO 'grafana_ro'@'10.20.0.%';
GRANT SELECT ON `prod_uper_trial_home`.`rpt_daily_orders` TO 'grafana_ro'@'10.20.0.%';
GRANT SELECT ON `prod_uper_trial_home`.`rpt_daily_payments` TO 'grafana_ro'@'10.20.0.%';
GRANT SELECT ON `prod_uper_trial_home`.`rpt_daily_cash` TO 'grafana_ro'@'10.20.0.%';
GRANT SELECT ON `prod_uper_trial_home`.`rpt_daily_ga_traffic` TO 'grafana_ro'@'10.20.0.%';
GRANT SELECT ON `prod_uper_trial_home`.`rpt_daily_ga_funnel` TO 'grafana_ro'@'10.20.0.%';
```

只授予视图的查询权限，看不到任何业务表。

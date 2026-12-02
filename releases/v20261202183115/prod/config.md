# Prod 增量配置（v20261202183115）

## 废弃的环境变量

| 变量 | 处理 |
| --- | --- |
| `UPER_PORTAL_ENROLLMENT_SERVICE_ENABLED` / `PORTAL_ENROLLMENT_SERVICE_ENABLED` | 不再读取。2026-12-02 只读核对：生产 Secret `uper-home-portal-prod-env-20261130-v20c` 中没有该变量，无需删除。以后若在任何生产 Secret 中发现，先完整备份该 Secret 到本地再删除。 |

## 后台配置（上线即生效，请先确认目标状态）

- 「开放课程报名」：2026-12-02 只读核对为打开（审计 `enrollment.rules.save`，2026-12-02 18:14 北京时间）。上线后即开始接受真实报名；如需延后，先在后台关闭。
- 报名收款账户：已配置（非占位值）。
- 招生发信：投递模式 `smtp`，发信池启用。

新增环境变量：无。

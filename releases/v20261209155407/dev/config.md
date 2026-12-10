# dev 配置

- 无新增环境变量、外发开关、凭证或发信池变更。应用和 Deployment 不改。
- dev 不新增任何 Lark 路由。执行本目录 SQL 后，`enrollment.order_created` 和 `enrollment.proof_received` 只比原来多「站内消息」，原有群选择保留，不加 `lark_personal`。这是按本次要求处理的：dev 不用 Lark 通知，不影响真实用户。
- 本地库没有 `lark_delivery:dev` 开关，Lark 任务（含群任务）一律是 simulated，不会外发。
- 先单独获授权手工执行本目录 `sql/full.sql`。2026-12-09 已在本地 3000 的库执行并重跑确认零变更。

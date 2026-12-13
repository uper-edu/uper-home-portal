# WhatsApp 身份查重 503 热修

MySQL 8，v20 + WhatsApp。官网与 WhatsApp 分别使用访客 ID 和渠道身份 ID 作为查重证据。仅解除旧库 visitor_id 的官网会话限制，不改客户外键、主键或业务数据。配置、基础设施、应用与第三方均无变更。

1. 各环境单独授权，核对 SELECT DATABASE()、备份和 SHOW CREATE TABLE identity_candidates。确认无长事务、允许 ALTER 和写 portal_audit。
2. 使用独立连接、遇错即停，手工执行对应环境 sql/full.sql 一次。DDL 自动提交；锁等待超时先排查，禁止强制执行。已有兼容结构不写审计。若 DDL 成功而审计失败，单独核对并补审计。
3. 核对 visitor_id 无外键，原客户外键和联合主键不变。用重复手机号首次入站验证生成 pending 候选、消息入库、重复推送不重复建档，并检查官网查重。
4. 应用可独立回退。恢复约束前暂停相关写入，确认所有 visitor_id 均存在于 visitor_sessions，再审批按变更前建表定义恢复；已有渠道证据时保留兼容结构，不删除记录。

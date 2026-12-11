# WhatsApp 计费台账与用量

仅手动执行。前置：72cb3636 对应结构。开发、测试、生产交付目录齐全；本次只申请本地3000，不执行test或prod。

## 结构范围
新增3张空表：whatsapp_billing_messages（物理消息去重与计费快照）、whatsapp_billing_receipts（最小计费证据）、whatsapp_billing_analytics（官方汇总快照）。不含聊天正文、手机号、密钥或广告点击明文。不回填历史、不重发。另写一条幂等结构审计。无外键。

## 操作顺序
先备份目标库和运行配置。数据库客户端核对 SELECT DATABASE()，设置 @uper_expected_database 为实际库名，@uper_expected_environment 为 dev/test/prod；手动运行对应 sql/full.sql。复跑必须零变更；结构不符门禁失败。检查3表及一条 portal_audit。随后启动代码，启动仅做只读结构核查。

本地目标仅 uper_local_crm；不修改客户、订单、账号、权限、凭证或既有发送设置；不补录旧消息或事件。

## 回退
先切回原运行包；新表保留，旧版忽略新表，不回滚或删除业务数据。不得通过启动执行SQL。

## 四维核对
DDL：3张新表，三端对称；DML：仅1条结构审计；环境变量／容器：无；后台与外部配置：旧配置零变更，新费用配置缺省只读，无凭证或连接变更。

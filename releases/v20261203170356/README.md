# Meta 自动回传与弹窗移除

对应行为说明：docs/operations/meta-conversions.md。

本版删除公开 Meta 选择弹窗、隐私选择入口、同意接口和后台 Pixel／CAPI 启停及模式选择。旧字段不再控制新事件，生产固定实发、dev/test 固定测试事件。发布前核对 Dataset、有效 Token 和 dev/test 测试代码；不在发布时发诊断、迁移数据库或补历史事件。

无 DDL、一次性 DML、新增环境变量或 SQL。既有数据库配置正常读取，旧字段不再控制；正常保存连接配置仍走原权限、事务和审计。无需改动旧 SQL。dev/test/prod config.md 分别说明目标行为。

本地验收限当前授权；本目录不授权 GitHub、公司 test 或生产发布。可用旧制品及原配置回退，但旧版不会发送无旧授权的新快照。

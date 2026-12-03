# prod 增量配置

- 数据库配置 `meta_conversions_v1:prod`：首次只初始化关闭、simulation；重跑保留现有值。
- 系统管理 → 集成配置 → Meta → 网站转化：另行配置网站 Dataset 与加密托管 CAPI Token。不要使用 App ID 1473811624874204。
- dev/test 只能 simulation 或 test_events；测试 Dataset 不得与生产绑定相同。生产实发保持关闭，须另行授权启用。
- 新增环境变量、容器变更：无。使用现有环境标识、数据库和凭证密钥环注入路径。
- 本文件不包含凭证。没有配置或凭证不可用时拒绝外发。

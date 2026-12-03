# dev 增量配置

- 数据库配置 `meta_conversions_v1:dev`：首次只初始化关闭、simulation；重跑保留现有值。
- 系统管理 → 集成配置 → Meta → 网站转化：另行配置网站 Dataset 与加密托管 CAPI Token。广告报表 App 已更名为 `UPER-CRM-REPORTING-APP`（App ID `1473811624874204`），不能用它作为网站 Dataset。
- 开发使用 `UPER-CRM-DEV/TEST-DATASET`（`1636263164937261`），与生产 `UPER-CRM-PRODUCT-DATASET`（`1137126925705823`）分开。本轮只更新说明，不修改开发数据库、发送模式或凭证。报表 App ID、凭证目标和接口不变。
- dev/test 只能 simulation 或 test_events；测试 Dataset 不得与生产绑定相同。生产实发保持关闭，须另行授权启用。
- 新增环境变量、容器变更：无。使用现有环境标识、数据库和凭证密钥环注入路径。
- 本文件不包含凭证。没有配置或凭证不可用时拒绝外发。

隔离验收沿用现有基础设施变量的 `PORTAL_DEPLOYMENT=local-acceptance` 标识，仅在逐次获批的临时本机环境使用。要求 test/local/synthetic、独立非 3000/4000 端口、同端口 localhost origin、临时 acceptance 数据库及绝对路径的模拟邮箱同时匹配；不满足即拒绝启动相关运行路径。邮件只允许模拟，即使数据库选择 SMTP 也不能实际发送。业务外发仍由临时库中的配置控制，不从变量读取。该标识不用于本地 3000、公司 test 或生产；不新增变量名，也不随启动建表或导入数据。

凭证核验：先保存 Dataset 和 Test Event Code，再在确认框核对环境与目标。确认后实际发送一个虚构的 `UPERConnectionCheck`；API 接受才替换加密凭证，不改变业务投递开关。资料读取权限与上传能力分别显示；未知结果不自动重发。实际发送须另行授权，不能用配置保存代替发送授权。详见 `docs/operations/meta-conversions.md`。

## 浏览器 Pixel 独立配置

- 同一数据库配置新增可选 `pixelEnabled`；缺少时关闭，只由后台正常保存写入，不需要额外 SQL 或环境变量。
- 「浏览器 Pixel」和「服务端 CAPI 回传」独立；CAPI 发送模式只控制服务端事件。Pixel 不需要 CAPI Token，访客未同意、拒绝或撤回时均不发送。
- 本环境仍默认全部关闭；页面验收使用虚构配置和拦截的 SDK，不向生产 Dataset 发送。

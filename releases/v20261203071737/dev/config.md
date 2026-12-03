# dev 数据库前置及连接配置

当前行为以 [自动回传版本](../../v20261203170356/dev/config.md) 为准。

- 原 SQL 仅补 `meta_conversions_v1:dev` 缺省记录，重跑保留现有值；旧启停和模式字段不再控制新版发送。
- 开发网站数据源使用 `UPER-CRM-DEV/TEST-DATASET`（`1636263164937261`），与生产数据源隔离。
- 系统管理 → 集成配置 → Meta → 网站转化：保存网站 ID、当前测试事件代码，再配置与该 ID 匹配的加密 CAPI Token。公开页面 Pixel 自动加载，服务端固定使用测试事件；不提供模拟／启停选项。
- 缺少网站 ID 时不加载 Pixel。CAPI 缺少匹配凭证或测试代码时不能正常投递，查看回传记录排查。不要把旧“关闭”值（`enabled=false` 或 `mode=simulation`）当成新版停发设置。
- 广告报表 `UPER-CRM-REPORTING-APP`（App ID `1473811624874204`）与网站 Dataset 用途不同，不能互换。
- Token 核验会实际发送一笔虚构 `UPERConnectionCheck`，需在页面确认具体目标后执行；结果未知不自动重发。连接配置保存不发送该诊断事件。
- 无新增环境变量或容器变更，不在文件中放凭证。

## 隔离验收

沿用现有 `PORTAL_DEPLOYMENT=local-acceptance` 基础设施标识，只用于逐次获批的临时环境。必须同时满足 test/local/synthetic、非3000／4000端口、同端口 localhost origin、临时 acceptance 数据库和绝对路径模拟邮箱。邮件强制模拟；不随启动建表或导入数据。

隔离标识不会自动阻止 Meta 实发。验收必须另行采用明确的请求拦截／模拟，或取得指定测试数据源及发送额度的授权。此模式不用于3000、公司 test 或生产。

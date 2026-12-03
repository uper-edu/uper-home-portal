# prod 增量配置

- 数据库配置 `meta_conversions_v1:prod`：首次只初始化关闭、simulation；重跑保留现有值。
- 系统管理 → 集成配置 → Meta → 网站转化：另行配置网站 Dataset 与加密托管 CAPI Token。广告报表 App 已更名为 `UPER-CRM-REPORTING-APP`（App ID `1473811624874204`），不能用它作为网站 Dataset。
- dev/test 只能 simulation 或 test_events；测试 Dataset 不得与生产绑定相同。生产实发保持关闭，须另行授权启用。
- 新增环境变量、容器变更：无。使用现有环境标识、数据库和凭证密钥环注入路径。
- 本文件不包含凭证。没有配置或凭证不可用时拒绝外发。

凭证核验：先保存 Dataset 和 Test Event Code，再在确认框核对环境与目标。确认后实际发送一个虚构的 `UPERConnectionCheck`；API 接受才替换加密凭证，不改变业务投递开关。资料读取权限与上传能力分别显示；未知结果不自动重发。实际发送须另行授权，不能用配置保存代替发送授权。详见 `docs/operations/meta-conversions.md`。

## 已准备的生产接入对象（保持关闭）

- Meta 业务主体：`2201905653936730`；网站 Dataset：`UPER-CRM-PRODUCT-DATASET`，ID `1137126925705823`。
- 现有广告账户：`Career Uper China`，ID `27856981617269632`；已在 Meta 关联生产 Dataset。关联权限不会自动修改现有广告组的 Pixel 或优化事件。
- 待管理员录入的数据库配置：`meta_conversions_v1:prod`，`datasetId=1137126925705823`、`enabled=false`、`mode=simulation`、`testEventCode=`（空）。`revision`、`generation` 和 `enabledAt` 由现有保存流程维护，不手工覆盖。
- 本轮只准备配置，不执行生产 SQL、不保存生产业务配置、不加载生产 Pixel、不发送连接诊断或业务事件。现有部署和广告组不变。
- 生产 CAPI Token 已独立生成，已核对与 DEV/TEST Token 不同，仅暂存本机私有交接文件；尚未导入生产数据库或执行发送验证。明文不进入本文件、环境变量、SQL、日志或 Git。运行时仍由 `prod/meta-capi/default` 数据库凭证槽加密托管。
- 当前凭证入口「发送测试并保存」会实际发送 `UPERConnectionCheck`，不能为保存凭证而绕过本轮不发送要求。Token 准备不等于已入库或已验证；后续单独授权连接诊断后再验证并保存。
- 以后启用需要另行批准：完成本版生产 SQL、版本发布、凭证验证、隐私与数据源验收后，再保存 `mode=live` 并明确开启；不自动补历史事件。
- `UPER HSK & Career Hub`（`972635702568992`）仍被现有广告组引用；本轮不迁移或删除。`UPER Education & Tech`（`1102762782483417`）亦列为待退役源，停用前核对所有发送方。

## 浏览器 Pixel 独立配置

- 同一数据库配置新增可选 `pixelEnabled`；缺少时关闭，只由后台正常保存写入，不需要额外 SQL 或环境变量。
- 「浏览器 Pixel」和「服务端 CAPI 回传」独立；CAPI 发送模式只控制服务端事件。Pixel 不需要 CAPI Token，访客未同意、拒绝或撤回时均不发送。
- 本次申请目标：`datasetId=1137126925705823`、`pixelEnabled=true`、`enabled=false`、`mode=simulation`。仅批准 Pixel，不导入 CAPI Token、不执行 CAPI 连接诊断或业务事件发送；不修改广告组。配置待本批生产发布与手工 SQL 完成后由后台保存。
- 发布前只读核对 Meta 自动事件、自动高级匹配、自动页面／商品详情采集，避免隐式扩大发送范围；调整须包含在最终获批批次。

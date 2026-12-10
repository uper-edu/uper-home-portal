# 生产客户IP只读核查

本工具用于人工核查：代理转发链 → 应用可信代理 → 指定订单／客户的匹配快照 → 已保留事件载荷。准备本工具不等于获准执行；不改生产配置，不发事件，不补发旧事件。

## 1. 确认范围

- 先核对当前生产SHA、镜像和集群；业务基线是8d030acd及其前置c022eec0。版本已变化时先确认SQL和打包模块仍适配。
- 由业务负责人通过受控渠道提供一笔获准检查的订单UUID及其预期规范客户UUID。编号不放入仓库或源码；不要凭姓名／电话猜测。
- 现场独立核对数据库名、namespace、API Pod和应用容器。不得自动选择第一个Pod。脚本目前只接受 `prod_uper_trial_` 开头的生产库；实际库名不符时停止，不放宽检查。
- 不返回Token、密钥、连接串、客户IP原值、联系方式或哈希、fbc/fbp、Cookie、密文或解密后的完整对象。不要导出全部Secret或环境变量。

## 2. 核对代理链

在现有腾讯云／TKE控制台只读查看实际域名对应的CDN／WAF（如有）、CLB、Ingress／Nginx、Service、API Pod。逐层记录：四层或七层、TLS终止点、下一跳，以及客户IP如何传递。

核对 `X-Forwarded-For`、`X-Real-IP`、`Forwarded` 在各层是覆盖还是追加；如用Nginx，核对 `real_ip_header`、`set_real_ip_from`、`real_ip_recursive` 和相关 `proxy_set_header`。不要把整份配置或访问日志返回。

核对应用当前 `ACCESS_TRUSTED_PROXIES` 是否覆盖实际可信代理，并逐副本比对。不要改成全部信任或猜测大网段。现有请求日志没有保存的历史 `req.ip`，不能靠事后猜测补齐。

## 3. 只读运行信息

在已登录的管理终端设置以下命令变量，值由运维从实际资源填写。它们只用于该终端，不注入应用、不新增环境变量配置。

```bash
UPER_AUDIT_NS='填写生产namespace'
UPER_AUDIT_POD='填写已确认的API Pod'
UPER_AUDIT_CONTAINER='填写应用容器'
```

从本目录执行，将脚本通过stdin交给现有容器内的Node，不复制文件、不安装依赖、不启动应用：

```bash
kubectl -n "$UPER_AUDIT_NS" exec -i "$UPER_AUDIT_POD" \
  -c "$UPER_AUDIT_CONTAINER" -- node --input-type=module - runtime \
  < ./ip-readonly.mjs
```

需要返回runtime JSON：生产环境标识、工作目录、生产库名、可信代理类别及打包模块是否存在。只显示符合现有格式的代理内网地址；不显示客户IP。该模式不连接数据库、不读取密钥内容。

## 4. 单笔订单匹配快照

先独立核对runtime返回的库名。再填写本次获准范围；不得原样使用占位符。

```bash
UPER_AUDIT_DB='填写已确认的生产库名'
UPER_AUDIT_ORDER='填写获准检查的订单UUID'
UPER_AUDIT_CUSTOMER='填写该订单预期关联的客户UUID'
kubectl -n "$UPER_AUDIT_NS" exec -i "$UPER_AUDIT_POD" \
  -c "$UPER_AUDIT_CONTAINER" -- node --input-type=module - \
  snapshot "$UPER_AUDIT_DB" "$UPER_AUDIT_ORDER" "$UPER_AUDIT_CUSTOMER" \
  < ./ip-readonly.mjs
```

不要加 `-t`。脚本拒绝缺少或格式不符的UUID、错误环境／库名、客户关联变化和解密失败。正常流程仅执行限定编号SELECT：订单与关联、订单／客户两类匹配快照、该订单的Checkout／Purchase；设置当前连接只读和SELECT超时，最后ROLLBACK并关闭。

只导入现有打包的数据库／加密函数，不导入服务器、worker、迁移、初始化或投递入口。现有密钥环仅在容器内存中解密，输出仅为字段有无、IP类别、事件状态和时间。接口接受后按设计删除了事件载荷时，脚本会明确标记无法再从该载荷核对，不能推断为未采集IP。

若脚本看不到应用现用配置、标准工作目录或打包函数，不通过导出Secret、更改权限、安装软件或重启绕过。返回stopCode和缺项名称，请开发确认。

## 5. 返回结果

1. 生产SHA、镜像摘要、检查时间及实际代理链；各代理的转发规则。
2. runtime JSON；snapshot JSON须为 `status=complete`、`databaseReadOnlyGuardPassed=true`、`transactionEndedByRollback=true`。
3. 对比浏览器采集与事件字段：IP是缺失、内网／排除、格式无效，还是通过当前应用过滤；不要返回原值。
4. 任何停止或未知结果原样保留，不重试发送，不修改历史事件。源码／假数据测试通过不代表已完成生产核查；Windows／Linux原生执行单独记录。

配套自动化测试：[productionIpReadonly.test.mjs](../../../tests/productionIpReadonly.test.mjs)。所有测试只使用虚构记录、模拟连接及临时密钥，不连接生产。

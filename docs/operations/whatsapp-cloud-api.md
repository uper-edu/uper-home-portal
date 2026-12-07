# WhatsApp Cloud API：接入、排查与回退

适用：已获目标环境操作授权的管理员。产品口径见[完整需求](../crm/whatsapp-cloud-api.md)。本地5001已完成专用号码的一次真实AI收发，并收到已读回执；3000、公司test和生产尚未因此接通。

## 准备

1. 确认公司持有的Business portfolio、Meta App、WhatsApp Business Account及专用号码。不要删除/迁移原手机App账号。
2. 核对WhatsApp消息和管理权限、显示名、号码注册、付款方式、额度和Webhook订阅。
3. dev/test可使用官方测试号码，或获明确授权的公司专用号码。测试发送只回复已批准的测试收件人。生产独立核对号码、配置与数据源；不把测试事件发送到生产。
4. 确认代码提交与本版releases目录，备份目标库与配置。SQL执行需单独授权。

## 数据库

手动确认SELECT DATABASE()及目标环境，设置@uper_expected_database/@uper_expected_environment，执行对应环境sql/full.sql。重跑检查零业务变更；启动只读校验，不自动建表。

回退优先切回旧应用，保留新增表和消息历史。不删除客户/订单，不补发历史通知。

## 页面配置

1. 系统设置 → 集成配置 → WhatsApp，先保存Business/App/WABA/号码ID，发送模式保持仅模拟。
2. 管理凭证：填写Access Token、App Secret、Verify Token，加密保存。保存只验证本地格式，不发送消息，也不证明平台权限可用。
3. 将当前环境公开HTTPS地址加上/api/integrations/whatsapp/webhook，填入Meta回调设置并完成GET验证。不要让生产订阅测试入口。
4. POST使用原始字节验签；检查签名、WABA和号码ID。反向代理不能先重新序列化JSON。
5. 单独获批后配置限定测试模式和测试收件人。先验证来信、回复及送达回执，再验证人工接管。
6. 在该页刷新获批模板。只有完整读取成功才替换可用列表；失败不把部分列表当完整快照。
7. 消息转化Dataset须与WABA关联；管理事件权限与消息发送权限分别核对。网站CAPI Token不当然具备WhatsApp权限。无ctwa_clid的联系信息匹配还需Facebook Page ID；缺少时显示whatsapp_page_id_missing，不能伪造点击标识。

配置页沿用系统管理的主题配置样板：顶部只有一组刷新、放弃修改和保存操作；长页滚动时保持可见。账号字段分组排列，消息转化参数按需展开，凭证通过唯一的“管理凭证”入口进入共享弹窗。必填未完成不提交，失败保留输入，结果未知先查询原请求。未配置对应凭证时，模板刷新禁用并说明原因；刷新模板是外部读取操作，不能把隔离环境的模拟响应当成真实平台验证。

已有会话的连接不能直接替换Business/App/WABA/号码ID，以免将历史挂到另一个账号。需要由获授权人员保留原库和配置，再准备独立配置库；不得删除历史或取消保护来绕过限制。本地5001本轮已获此授权，原模拟库仍保留。Token和App Secret从Meta取得；Verify Token由管理员自行设置并在两端保持一致。显示或保存凭证均不代表已接通公开Webhook或可以真实发送。

## 故障排查

| 现象 | 检查 |
| --- | --- |
| GET验证失败 | 当前环境、Verify Token、公开HTTPS、响应challenge，不打印Token |
| POST 403 | 原始字节签名、App Secret、账号及号码归属 |
| 收到消息但无回复 | 模式、AI/人工状态、模型配置、持久任务、客服窗口 |
| 页面显示仅模拟 | 模拟是配置结果，不是Meta已接受 |
| 结果未知 | 查询本地原请求和平台回执，不再次点击发送 |
| 接受但未送达 | message ID、后续Webhook、号码质量/限额/计费；接受不等于送达 |
| 窗口关闭 | 只能获批模板且具备联系许可；人工也不能绕过 |
| CAPI未发送 | 有效线索、身份、匹配资料、目标Dataset、权限及诊断原因 |

## 发布与验收

本地提交、main合并、GitHub推送、test、production分别授权。真实WhatsApp/CAPI发送须确认号码、收件人、事件和数量；保存配置不构成该授权。

运行npm test、npm run lint、npm run build、git diff --check，记录实际版本与通过/未验证项。浏览器默认中文桌面；未实测平台和设备不可宣称通过。

## 来源入口

Meta CTWA直接保存来信referral。Google/TikTok等可使用本环境`/go/whatsapp?utm_source=google&utm_medium=cpc`，按广告平台要求追加真实参数；跳转只生成带入口码的预填文字，不自动替用户发消息。用户删除入口码时来源可能缺失；另一人转发复用时标为冲突。不要把入口码当作身份验证或历史订单权限。

## 当前本地交付状态

本版在用户批准的localhost:5001及独立Unix socket MySQL完成隔离模拟。用户要求保留环境自行测试；不删除测试库，不停止或替换3000/4000。5000仍由系统Control Center使用。

经单独授权，5001已接入公司API专用号码。新WABA已订阅现有App，受限HTTPS回调已接收真实来信。共享AI引擎生成的首条回复获得Meta消息编号，后续回调确认已读。仅向获批手机回复其主动发起的测试消息；邮件、Lark、网站与消息CAPI仍不实发。一次真实收发不代表模型质量、全部消息类型、模板或销售协作均已验收。

仅模拟、限定测试收件人和正式发送是三个独立模式。名单只限制测试模式的外发，不限制接收来信。正式发送不使用测试名单，但当前版本仅允许生产环境选择。销售在公司test试用之前，先确认试用人员和发送范围，不通过修改环境标识绕过限制。切换模式会取消旧待发任务，不补发历史。

5001换号使用独立配置库，原测试号码的对话、消息及配置库完整保留。不要把本地Token、私有测试数据库、回调隧道或聊天记录放入Git或发布包。其他环境须单独执行SQL和配置账号；合并代码不复制任何运行配置。

本地入口：`/crm?tab=whatsapp`（共享会话）、`/system?tab=credentials&credentialTopic=whatsapp`（连接与加密凭证）、`/enrollment`（虚构班次）。本地模拟工具和虚构账号保存在私有验收目录，不随源码发布。真实联调前另行核对测试WABA、Phone number ID、App ID、收件人及凭证权限；不要在聊天或Git中提供Token/App Secret。

## Local5001 reception V4 candidate

The approved isolated application uses `build/reception-v4/web`, the existing5001 configuration database and a private all-external-traffic interceptor. No additional business application or public route is exposed. Original conversation data, credentials and prior application build are retained. New SQL is in `releases/v20261207042502/{dev,test,prod}/sql/increments/`; only the explicitly approved5001 fixture has applied it. Startup validates the two tables without writing schema.

Entry: `/crm?tab=whatsapp`; separate tab: `/crm?tab=whatsapp&reception=standalone`. Existing WhatsApp template/contact-permission tools remain under `legacy=1`. No production integration, external escalation, performance scoring or real send is enabled by this delivery. Native Windows/Linux and physical mobile devices require separate validation; browser viewport checks do not establish device compatibility.

## 接待模式与响应事实

客户接待只显示自动／人工两种模式。人工模式的AI建议按按钮生成，仅保留预览；采用与发送分开，后台刷新不得覆盖草稿。旧assist记录兼容为人工，不做启动迁移。

人工回复后按实际保存／平台接受状态自动记录响应；送达与已读仍以真实回执为准，模拟不冒充送达。销售选择自动即结束本轮人工接待，不再强制填写结果，记录handled而不是问题已解决。未回复、发送中、失败或未知时，先核对原请求或交回队列，不重复发送。

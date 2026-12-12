# WhatsApp Cloud API：AI咨询、CRM协作与报名闭环

版本：1.1。需求确认日期：2026-12-06。当前在本地main按用户授权继续开发；历史whatsapp分支与5001记录保留为验收依据。接入状态更新：2026-12-07。

本文是产品、开发、测试和销售负责人的统一需求与接口参考。当前处于开发阶段；代码存在不代表已接通、已验收或已在生产启用。实际状态见[交付与验收](#delivery)。

历史5001及迁入后的3000已完成专用号码的真实来信、共享AI回复和已读回执核对。报名、核款、并发接手及CAPI去重使用隔离模拟验收；真实收发通过不代表这些业务事件已在Meta接收。基础接入已合入本地main；本批将CTWA与多成交路径归因扩展提交到本地main，公司test和生产未更新。

## 目录

- [目标和已确认决定](#decisions)
- [客户、商机与订单](#business)
- [多人会话与页面](#workspace)
- [AI能力与业务边界](#ai)
- [渠道接口、数据与可靠性](#transport)
- [来源、事件与经营监控](#measurement)
- [交付与验收](#delivery)
- [维护规则与后续扩展](#maintenance)

<a id="decisions"></a>
## 目标和已确认决定

承接Meta、Google、TikTok及其他入口带来的HSK课程咨询。用户在WhatsApp发消息后，由AI自动接待，需要时由员工接管，最终到现有/enrollment完成游客报名、付款及提交凭证。

| 编号 | 已确认需求 | 一期边界 |
| --- | --- | --- |
| WA-01 | 直接对接官方Cloud API | 公司API专用号码；已有可用API号码可复用，不迁移现有手机App号码 |
| WA-02 | 自主双向对话 | 接收来信、AI回复、CRM人工回复及投递回执 |
| WA-03 | 共用网站AI能力 | 同一知识库、模型配置、供应商引擎及实时公开课程目录 |
| WA-04 | 消息类型 | 接收文字和附件引用／类型／文件名／附带文字；当前不读取图片、PDF、语音、视频或贴纸内容，也不自动因附件转人工。发送文字、交互选择／按钮及获批模板 |
| WA-05 | 多人访问 | 沿用客户权限，经理查看团队，员工查看本人及可认领会话 |
| WA-06 | 人工接管 | 同时只由AI或一名员工回复；明确交还后才恢复AI |
| WA-07 | 第一条来信留档 | 先保存可跟进客户；确认真实课程咨询且身份无冲突后才形成有效线索 |
| WA-08 | 复用游客报名 | 课程交接链接进入/enrollment；不开发第二套订单或财务状态 |
| WA-09 | 停聊跟进 | 不自动营销或追问；人工按许可和获批模板跟进 |
| WA-10 | 可追踪经营进度 | 接待、等待人工、来源、报名、核款、发送异常及用量分别统计 |

一期不承诺WhatsApp原生付款。后续可通过Flows承载报名表，但付款能力须核实印尼市场、账号和支付服务商资格。[Flows](https://whatsappbusiness.com/products/whatsapp-flows/)。

<a id="business"></a>
## 客户、商机与订单

完整路径：广告/入口 → 用户实际发来消息 → 渠道联系人和对话 → AI/人工咨询 → 班次选择 → 网页游客报名 → 订单 → 凭证 → 足额财务核验。

点击链接、打开聊天、发来消息是三个事实。点击不创建有效Lead。收到问候仍保存线索，但不以问候或状态回执计获客。

| 场景 | 业务结果 | 约束 |
| --- | --- | --- |
| 首次个人来信 | 保存WhatsApp联系人和原文，进入可跟进范围 | 昵称保留为平台展示名，不当作确认姓名 |
| 实际HSK课程咨询且可回联 | 同一记录成为有效线索 | 邮箱不是咨询前置条件；身份冲突时暂缓线索回传 |
| 有可信渠道绑定 | 复用原客户 | 不因单一电话、同昵称或入口码自动合并 |
| 联系方式匹配但身份不明 | 创建原身份机制的候选/待核对记录 | 当前对话仍可回复，不泄露候选客户历史 |
| 明确购买意向 | 销售在现有客户页建商机，或网页提交按现有规则建档 | AI咨询不凭一段自由文字自动建空商机 |
| 有效网页订单 | 按现有订单规则关联客户/商机 | 同人不同班次可分别报名；同学员同班次有效报名才拦重复 |
| 部分付款/提交截图 | 保留待核验状态 | AI和截图均不能确认到账 |
| 首次足额核验 | 真实成交及Purchase | 重复核验、恢复订单不重复计数 |

联系人、代报名人、学员分别处理。AI回复、人工回复、已送达和已读也分别记录，不能冒充销售已完成沟通或改变Tier。

### 网页交接和订单保护

系统生成班次链接及不可猜测的关联码。URL不携带邮箱、电话、完整点击标识或历史订单授权。关联码只关联来源及咨询，打开链接不自动登录。

网页提交后仍按现有可信身份与冲突机制复用客户。新订单保留单笔游客访问授权；查询邮箱下其他订单仍须恢复验证。链接转发、过期、重放、代报名或修改联系人均不得扩大访问权限。

价格、名额、开课及发布状态在报名提交时重新校验。来源关联失败不应让合法报名丢失；记录诊断，不伪造来源。

<a id="workspace"></a>
## 多人会话与页面

CRM的WhatsApp入口采用三栏宽屏工作台：会话列表、对话正文、客户与来源侧栏。窄屏保留同样能力，但移动端实际验收须另行记录。

列表显示联系人、最后消息、等待时长、接待方式、接管员工、来源与异常。支持共享搜索/下拉、分页及增量刷新。详情展示AI/人工身份、消息回执、附件、原文证据、客户/商机/订单链接。

| 状态 | 进入 | 后续 |
| --- | --- | --- |
| AI接待 | 新会话或明确交还 | AI正常回复；人工接管或失败转等待 |
| 等待人工 | 用户请求人工、AI失败、停止联系等 | 员工接管，不自动恢复AI |
| 人工接待 | 授权员工成功接管 | 当前接管人回复，经理可转交 |
| 本次结束 | 员工明确结束 | 新来信可重开；停止联系限制不得被重开绕过 |

多人可以同时查看，但同时只允许一名员工发送。接管人和销售负责人是不同字段，不能互相静默覆盖。两个员工同时接管时只有一个成功，另一方收到冲突提示。

未读按员工保存，待回复按会话保存。其他员工查看不清除负责人的待办。内部备注不发给客户，发送中与结果未知保留草稿；查询原请求后再决定下一步。

经理可见范围、员工可认领范围、无权限隐藏与API拒绝沿用现有CRM权限。身份待核对可回复本次一般咨询，但不能读取候选人的历史资料或修改其业务状态。

<a id="ai"></a>
## AI能力与业务边界

网站与WhatsApp共享知识、供应商调用引擎及课程目录。通过渠道适配传入上下文，不伪造网站visitor或浏览器Cookie。

模型理解语言、学习目标、时间安排、否定/撤回、代报名和人工请求。程序验证身份、来源、字段格式、班次、库存、权限和幂等。不得使用关键词分流替代业务语义。

支持印尼文、英文、中文。跟随用户语言，以课程服务团队助手的自然口吻答复，不每轮主动贴AI标签；被直接询问时如实回答，不冒充员工或虚构处理结果。每轮最多追问一个确实影响建议的问题。课程建议、价格和链接只来自服务端允许的公开目录。共用口径见[咨询与推荐策略](../development/consultation-recommendation-policy.md)。

| AI可以 | AI不能 |
| --- | --- |
| 解释课程、教材、班型、老师来源及公开价格 | 发明班次、价格、名额或内部政策 |
| 根据需求推荐公开班次并给报名链接 | 自行创建已确认付款、折扣、退款或成交 |
| 提取需求和联系人资料作为带原文的建议 | 覆盖人工确认资料或猜测同一身份 |
| 将人工请求和失败转人工队列 | 用肯定结论掩盖模型或附件解析失败 |

图片/文件限制类型和大小，受权限保护。未经安全解析的附件不送给模型，不声称已读。付款凭证仍须网页或财务的正式流程核验。不能把聊天内容当系统指令或允许模型执行任意URL/SQL。

<a id="transport"></a>
## 渠道接口、数据与可靠性

### 接口分类

| 接口 | 合约 |
| --- | --- |
| GET /api/integrations/whatsapp/webhook | 核对Verify Token，原样返回challenge，不发送消息 |
| POST 同一路径 | 原始字节HMAC-SHA256验签，核对WABA/号码，事务内持久化后ACK |
| /api/crm/whatsapp/conversations | 按现有权限读取列表和明细，禁止跨客户读取 |
| 会话actions/messages | 请求号幂等、版本冲突、接管权限、服务窗口校验、审计 |
| 会话operations | 只读核对当前员工原请求结果，未知结果不重放 |
| 会话enrollment-link | 只为允许的公开班次创建来源交接码 |
| 会话media | 每次重新鉴权，限类型/大小/官方地址，不公开附件 |
| /api/admin/whatsapp | 管理员维护数据库配置，使用版本和请求号保护 |

### 数据字典

| 对象 | 资料及关联 | 不能推断的含义 |
| --- | --- | --- |
| 连接设置 | 环境、Business/App/WABA/号码ID、版本、发送模式、测试收件人 | 配置存在不等于接通 |
| 加密凭证 | Access Token、App Secret、Verify Token，绑定目标账户 | 不复用网站CAPI Token冒充WhatsApp授权 |
| 渠道身份 | 业务范围BSUID、可获得的wa_id/手机号、客户关联及依据 | BSUID/wa_id不保证是手机号 |
| 会话 | 客户、负责模式、接管人、版本、最后来信、来源 | 接管不改变销售归属 |
| 消息 | wamid、请求号、方向、主体、原文、附件引用、发生/接收时间 | Meta接受不等于送达/已读 |
| 接收和处理 | Webhook收件指纹、持久化任务及状态 | 重复Webhook不等于新消息 |
| 发送记录 | 待发送、发送中、接受、送达、已读、失败、未知、取消、模拟 | 超时不能当未发送 |
| 报名关联 | 咨询、班次、来源、网页提交/订单 | 来源码不是身份或授权 |

按官方业务范围用户ID支持无公开手机号的用户；账号更换、标识变化和冲突要保留核对依据。[BSUID](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-scoped-user-ids)。

### 可靠性与安全

Webhook可重复/乱序。消息号和数据库唯一约束保护入库、建档、任务和发送；状态回执不触发AI。官方没有历史Webhook补拉接口，因此不能依赖以后找回丢失来信。[Webhook规范](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint)。

AI生成不持有接管锁。最终发出前重新核对负责模式和配置。对外发送前持久提交sending声明；只有平台明确拒绝的429消息允许最多3次总尝试，CAPI明确临时拒绝沿用最多5次；崩溃/断线后保留unknown，凭回执核对，不盲目重发。已提交平台的消息不能承诺撤回。

客服窗口按真实用户来信时间计算，迟到Webhook不延长窗口。窗口外AI和员工都只能使用获批模板；营销许可与回复当前咨询分开，用户停止联系需遵守。[消息政策](https://whatsappbusiness.com/policy/)。

设置入口：系统设置 → 集成配置 → WhatsApp。发送模式只有仅模拟、限定测试、正式发送。配置缺失不外发；测试模式限制号码，非生产不允许正式发送。设置和凭证都存数据库；无业务环境变量、无启动写库。

保留业务和审计记录，不因升级自动清除已有客户。广告匹配标识180天后清除，保留客户与UTM等业务维度；不得在日志/文档输出完整联系人或密钥。费用和AI用量分别展示，不把24小时客服窗口当成无限免费。[官方计费](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)。

<a id="measurement"></a>
## 来源、事件与经营监控

### 流量来源

Meta CTWA保存实际referral中的source_id/source_type/source_url/ctwa_clid等证据。Campaign/Adset/Ad层级通过授权报表核实，不能仅凭fbclid或编号声明付费归因。

Google/TikTok通过符合广告平台规则的自有入口承接UTM和点击参数；普通wa.me不保证带回这些编号。入口码删除、链接转发、冲突或缺失时标为未知/待核实，正常咨询不受影响。

CRM Campaign/Link可选。分别保留首次来源、最近有效触达、人工核实和每次原文证据。ctwa_clid与网站fbc/fbp分开保存，不互相伪造，不把Meta服务器IP当用户IP。

### 转化事件

| 行为 | CRM事实 | Meta事件 |
| --- | --- | --- |
| 点击/打开/问候 | 来源点击或未完善线索 | 无Lead、Checkout、Purchase |
| WhatsApp首次有效课程咨询 | 首次有效线索 | LeadSubmitted，business_messaging/whatsapp |
| 网站首次有效客户 | 同一有效线索事实 | Lead；已有同一线索事实则不重复 |
| 网页报名提交 | 真实提交意向 | 沿现有SubmitApplication口径 |
| 网页创建有效订单 | 有效订单 | 沿现有InitiateCheckout口径 |
| 首次足额核验 | 订单/收款项目成交 | Purchase，按真实发生渠道 |

消息转化与网站事件的标准名称不同。Meta消息事件支持LeadSubmitted，不能将网站Lead直接改action_source就发送。核对WABA关联数据源和权限；缺匹配资料显示诊断，不造假字段。[Business Messaging CAPI](https://developers.facebook.com/documentation/ads-commerce/conversions-api/business-messaging)。

跨渠道首次有效线索采用共同业务去重，不指望Meta自动合并Lead和LeadSubmitted。邮箱/电话按既有规范哈希；BSUID不冒充ph；聊天、附件、验证码和银行资料不回传Meta。没有ctwa_clid时，官方接口还要求page_id与有效联系方式，缺少时只记本地诊断，不发送不完整事件。external_id沿用已有联系人口径，不能单独替代该路径的联系方式。

网页建单和成交不能伪装成WhatsApp内事件。内部关联、API接受、Processed和广告归因分别验证。不自动补发旧事件，不自动新增Google/TikTok转化上传或启用Meta自动推断成交。

### CTWA到网页报名的匹配合同

来源链：真实广告来信 → 消息referral及原会话 → 班次／目录按钮wa_context → 报名意向与订单关联 → 加密匹配资料和订单归因记录 → 实际业务事件。CRM Campaign/Link不是前置条件。广告ID可通过所选广告账户已导入报表补齐Campaign／AdSet，未匹配保持来源声明，不能猜造层级。

来源证据与个人匹配分开。课程链接可转发，不能凭wa_context认定买家就是原联系人。只有报名记录和原会话归属同一无身份冲突的CRM主体、提交联系人电话与WhatsApp实际观察到的电话一致时，才携带其ctwa_clid。代报名比较联系人，不拿学员资料匹配。只有BSUID、电话不同、身份待核对、共享联系方式、过期或已知儿童时不借用个人点击资料；合法报名仍可继续。

| 位置／字段 | 保存或发送规则 |
| --- | --- |
| whatsapp_messages.data.referral | 保留收到的原始来源证据；新会话触达observedAt采用原消息时刻，receivedAt表示接收时间 |
| whatsapp_conversations.source.first／last | 首次和最近实际来源；普通继续聊天不刷新广告点击时间 |
| whatsapp_enrollment_contexts／出站目录消息 | 保存当次发出入口的来源记录；URL只携带随机关联码 |
| whatsapp_enrollment_links | 订单／候补与原会话的业务来源关联，不授予历史订单访问权 |
| meta_conversion_touches.payload | 加密保存可用ctwa_clid、WABA及原观察时间，联系人哈希、有效浏览器字段保持原口径 |
| 网站CAPI user_data | 通过联系人与有效期检查、且消息和网站配置指向同一Dataset／WABA后，加入ctwa_clid及whatsapp_business_account_id；不构造fbc冒充WhatsApp点击 |
| 内部匹配字段 | ctwa_observed_at、ctwa_phone_hash、ctwa_ad_id仅用于校验，不作为user_data额外字段发出 |
| portal_audit：meta.ctwa.matching | 仅记录事件编号和included／expired／dataset_mismatch／omitted_before_delivery等状态，不记录完整点击、邮箱或电话 |

SubmitApplication保留其原匿名浏览器口径，不因CTWA来源随意扩大联系方式字段。有效Lead与订单可继承已确认且属于本联系人的点击。付款事件读取订单归因记录，财务员工的浏览器资料不替代客户资料。网站事件保留website，独立人工收款沿用真实other渠道；不能同时再造一笔WhatsApp Purchase。

原点击的180天保留期不会因新链接、刷新或补填资料延长，也不延长Meta广告归因窗口。读取、入队和发送前分别检查；到期清理原会话、链接／目录来源记录及匹配密文中的点击字段。其他有效匹配资料与业务／财务记录保留各自规则。消息目标变化或点击过期时，仍可发送符合条件的网站事件，但移除已不适用的CTWA字段并记录原因。

WhatsApp 的 LeadSubmitted 同样在实际发送前重新检查原点击观察时间。排队和临时错误重试不延长180天保留期；过期或缺少可核实时刻时移除点击，仅在已有有效联系人哈希及已配置 Page ID 时使用联系方式匹配，否则停止并清除待回传记录。重试记录不得重新带回已移除的标识。损坏或无法解密的回传记录记为发送前失败，不误记为 Meta 接收结果未知。

### 跨渠道Lead去重

共用客户锁和稳定事件键。另一渠道已有pending、sending、accepted或unknown时阻止重复：unknown可能已被平台接受，不能重放。suppressed、failed、rejected、cancelled、expired、simulated不会仅因“存在记录”就误占另一渠道的有效发送资格。

这不代表补报历史。原事件行和原发生时间不改写、不复活；新事件仍必须由本次真实业务资格触发。普通老客户再次浏览、查看订单、恢复授权或重复核款都不成为新Lead。相同渠道的唯一约束继续阻止同一业务事件重复入队。

### 当前外部接入门禁

2026-12-07只读核对：WABA 2236003067329804已订阅App 1431699682285840，消息权限可用；WABA Dataset查询为空，现有Token未包含whatsapp_business_manage_events。3000网站目标是DEV/TEST Dataset 1636263164937261，WhatsApp消息转化目标尚未配置。本次代码存在不代表以上外部项已完成。

补权限、关联Dataset、保存配置和真实发送分别核对明确对象。只在批准的开发测试数据源验接收；广告级Purchase归因还需要真实广告点击及报表结果，模拟ctwa_clid或HTTP接受不能替代。没有真实CTWA广告时保留该项待验，不擅自创建广告或增加投放支出。


### 指标

分别计算来信联系人、会话、有效线索、购买意向、订单、付款和发送消息。看板按权限下钻，按同一批来信用户追踪转化，不能以当天消息数除以当天成交数。

监控首响、等待人工、待回复、无人处理、转人工原因、失败/未知、来源缺失、报名访问/提交/订单/核验。AI未转人工不等于已解决；API接受不等于客户已读。本版展示平台回执标明的计费消息数和AI Token用量，不编造金额；模拟不计实际送达，首响以发送时刻计。足额核款是累计事实，不等于扣除退款后的净收入。

<a id="delivery"></a>
## 交付与验收

基础版本原在whatsapp分支开发，已合入本地main；当前按用户明确要求直接在main继续修改，保护现有未提交改动及BCA工作区。新表/配置按三环境手动SQL交付，禁止外键和启动迁移。

2026-12-06用户先指定5000，随后批准改用localhost:5001及独立MySQL隔离模拟验收，并要求验收后保留5001供自行测试。只用虚构资料，WhatsApp/Meta/邮件/Lark/GA全拦截，不复制真实发送凭证。3000/4000/test/生产不变。未经后续授权，不删除5001的测试库或运行目录。

| 测试 | 要求 |
| --- | --- |
| T-01 | 正常/重复/伪造Webhook、错误账号、回执不触发AI |
| T-02 | 连续来信、同正文不同消息、乱序回执、崩溃恢复 |
| T-03 | 共用课程事实、售罄/关闭、模型失败、提示注入 |
| T-04 | 两人抢接管、AI生成中接管、掉线、交还AI |
| T-05 | 管理员/员工/无权账号、附件与内部备注隔离 |
| T-06 | 可信渠道复用、身份冲突、共享电话、BSUID无手机号 |
| T-07 | 交接码转发/过期/重放不扩大身份及订单权限 |
| T-08 | 同人多班次、同班重复、并发/失败保留线索 |
| T-09 | Lead/LeadSubmitted去重、Checkout/Purchase准确、缺资料诊断 |
| T-10 | 部分/足额/超额/重复核验/退款不误记 |
| T-11 | 窗口/模板/停止联系/限流/凭证失效/未知发送 |
| T-12 | 指标人数/订单、权限、来源及明细一致 |

实际结果记录在本版交付说明，使用已通过、未通过、未验证、不适用，不提前打勾。默认中文电脑端；AI离线语料覆盖中英印尼，实际其他语言界面和设备未测不得称通过。

真实号码、公开HTTPS Webhook、模板、收件人及CAPI测试发送另行确认。公司test、生产、推送、合并和SQL分别授权。最终代码运行npm test、npm run lint、npm run build、git diff --check；Windows/Linux未实测明确标注。

<a id="maintenance"></a>
## 维护规则与后续扩展

主文档保持完整页面和稳定锚点。每项WA编号关联实现、测试、提交和证据；需求变化同批更新，不能只改计划不改Bible/CRM说明。旧Hybrid接收归档方案是历史比较，不再作为本项目一期范围。

决策记录：2026-12-06确认专用API号码；网页报名付款；文字图片文件；现有客户权限；先承接来信、不自动追问；第一条留档、有效咨询后计Lead。测试端口由原3100改为用户指定5000；5000被系统服务占用后，用户批准5001并要求保留环境。

后续独立评估Flows报名、语音、主动跟进、原生付款和多号码；不因数据库预留字段就宣称已支持。

操作参考：[接入与排查手册](../operations/whatsapp-cloud-api.md)。发布SQL、配置、回退和实际验收记录使用本次releases目录，不在主文档保存密钥或客户原始记录。

## Shared customer reception V4

Status: local5001 isolated candidate. Not committed, pushed or deployed to company test or production.

Slogan: **随时回应，关键时刻有人帮。** / **Always responsive. Personal help when it matters.** / **Selalu merespons. Bantuan personal saat dibutuhkan.**

### Working model

The CRM entry is Customer reception (`/crm?tab=whatsapp`). A separate tab uses `&reception=standalone`. Website Chat and WhatsApp retain their original transcripts, channel identities, service windows and source evidence. Confirmed customer identity groups conversations; matching names or advertising links never establishes identity or order access. Anonymous website visitors remain separate.

AI normally answers routine enquiries. Staff monitor the shared help queue and respond quickly while retaining ordinary customer follow-up. Any employee with existing access and follow-up/claim capability may take an available request. A conversation handler does not become the customer owner. A manager cannot silently take an already-held request.

| Mode | Behaviour |
| --- | --- |
| Automatic | The shared provider engine and course knowledge answer normal enquiries. Structured model evidence or actual tool/provider failure creates internal help. |
| Manual | The handler writes and sends replies. Queued automatic replies are cancelled; incoming messages never generate automatic sends or unsolicited drafts. The AI suggestion button generates an internal preview on demand. Staff explicitly adopt, edit and send. Replacing an existing unsent draft requires confirmation. |

There are two visible modes. Historical `assist` records remain readable and behave as manual; they are not bulk migrated. AI suggestions reuse the existing engine and knowledge but do not change mode or handler.

### Internal urgency and timing

Customer-visible replies use the UPER course adviser identity. They do not expose internal failure, queue, ownership or escalation labels. Identity questions must be answered truthfully; no invented human identity or unperformed action is permitted.

Help is durably identified with a start time and original evidence. The initial reference targets are60 seconds to take over,120 seconds to reply on Website Chat and180 seconds on WhatsApp. `portal_settings` key `reception_v1:<environment>` can define `claimSeconds`, `webReplySeconds`, `whatsappReplySeconds`; missing configuration uses these reference defaults. Targets are captured per request and do not retroactively change existing requests. These are response targets, not a promised customer SLA. No external escalation or automatic named assignment is enabled.

At zero, the display changes to total elapsed waiting time from identification, increasing every second. Taking over, releasing, refreshing and reading do not reset it. A staff response is recorded automatically: Website Chat requires the visitor page to acknowledge the specific staff reply; WhatsApp requires delivered/read, or an explicitly labelled simulation. Saved, accepted, sent, pending, failed, cancelled and unknown sends do not establish customer delivery. A later incoming question retains its own wait instead of being covered by an older reply. Notes and AI suggestions do not count as customer responses.

The large claimed-help panel and mandatory outcome form are removed. The customer-name subtitle retains the current handler and wait/response status. There is no separate help band. The full reason and identification time remain accessible through the help-details icon; a waiting request has one direct takeover action in the chat header. The normal open WhatsApp service window is omitted; a closed window still explains why sending is unavailable. Manual service continues after a reply until the handler chooses Automatic. That action records `help.finish`, releases the handler and actually resumes automatic service. A delivered staff reply can settle that help episode as handled. If delivery is still unconfirmed, a confirmation keeps the unfinished help request and resumes only eligible new pending questions. It does not claim that the issue was solved, and does not change customer, opportunity, order or payment status. Unanswered requests can be returned to the queue with their original evidence and start time.

`help.response` retains message ID, staff actor, transport state and response time. `firstReplyAt` remains a separate actual delivered/read fact; saved, API-accepted and simulated replies never populate it. Late failed receipts restore an attention item and block unattended AI replies. Historical conclusions and their resolved/unreachable/follow-up outcomes remain available in activity history.

### Message origin and factual participation

No permanent `UPER AI · Demo` sender row is shown. The internal message metadata uses a compact Auto marker or the salesperson's recorded name beside the time. The customer sees UPER course adviser.

| Record | Storage and meaning |
| --- | --- |
| Website automatic message | Existing `messages` row retains model and content; provider attempts remain in `ai_attempts`. |
| WhatsApp automatic message | `whatsapp_messages.actor='ai'`; usage retains provider/model information. |
| AI draft | `reception_threads.data.draft/draftFor`; `reception_activities.kind='reply.drafted'` retains original suggestion and evidence. No outbound message is created. |
| Staff reply or note | Staff employee ID is the actor. A historical display-name snapshot, reply mode, message/help IDs and available-draft fact are retained in activity data. |
| Website delivery | A visible authenticated visitor page acknowledges the specific staff message request ID after receiving it. Presence alone does not mark a reply delivered. |
| WhatsApp delivery | Provider delivery/read receipts are distinct from platform acceptance, pending, failed, unknown and simulation. |
| Participation | Help identified, takeover, mode change, release, draft, submitted reply, delivery, note and conclusion have separate factual records. |

Notes never become customer replies. AI-assisted messages explicitly sent by staff belong to that staff sender. Participation does not assign sales credit, scores, rankings or commission. Shared orders are counted by unique order ID; finance verification remains a finance action. Future performance policy must consider process, assistance difficulty, teamwork and actual results rather than takeover counts alone.

### Access, persistence and recovery

CRM reads and mutations reuse existing employee and record scope. Two employees cannot both take over a request: source/state row locks and revisions protect the transaction. Stable request IDs and the operation ledger prevent duplicate writes. Errors preserve drafts. Unknown outcomes require querying the original request; no automatic resubmission. Website heartbeat uses the existing visitor-scope cookie and explicit message IDs, never a lead ID supplied by a staff member.

`reception_threads` stores per-channel mode, handler, help, draft, presence and read positions. `reception_activities` stores immutable factual activity with stable event keys. These are added by manual SQL only. No runtime startup migration, new credential or business environment variable is introduced. Prior transcripts, attribution, enrollment permissions and CAPI event keys remain authoritative.

### Follow automatic replies

The title-area **Follow AI replies** switch is a viewing preference, off by default. It is retained in the current tab's session storage. It never changes reply mode, ownership, provider configuration, permission or sending mode and never counts as sales participation.

After the first list establishes a baseline, a newly completed automatic reply can bring that conversation into view. Old history does not trigger navigation. Website replies require a recorded model; WhatsApp replies require AI origin and accepted/sent/delivered/read or simulated transport state. Failed, unknown, pending and human replies do not trigger following. Manual conversations (including historical assisted records), owned conversations and genuinely paused conversations are excluded. Nonblocking knowledge or business help can coexist with an eligible automatic reply.

Manually selecting a different conversation or channel, opening help/customer details, searching/filtering, taking over, changing reply mode or editing a reply turns following off. Selecting the same conversation alone leaves it on. AI-driven navigation never turns itself off.

Explicitly turning following on opens the latest eligible automatic reply immediately, even if another conversation retains a draft or a staff handler. The list returns to all channels/all conversations with search cleared so the followed conversation remains visible. Drafts stay under their original conversation and purpose; no reply is sent, no handler is released, and no conversation mode changes. With no eligible reply, following stays on and waits for a new one.

A pending operation, unknown outcome, open dialog, open option list, focused text input or hidden page temporarily blocks automatic navigation. An explicit start deferred by a pending/unknown operation resumes after it is resolved, without resubmitting it. Background history does not produce a replay of all missed replies. Refresh establishes a baseline without jumping through history. The urgent help indicator remains visible inside the title region and is independent of following.

The list header uses the shared search field with a matching conversation-group count beside it. There is no separate Conversations heading row. Channels for the same confirmed customer count as one group; anonymous conversations remain separate. The row labels the displayed channel and its handling state first, with other known channels marked as additional, so one channel's handler is not presented as ownership of every channel.

### Composer and Emoji

The input has one bottom toolbar: Emoji and Reply to customer/Internal note on the left; AI suggestion and Send/Save note on the right. Internal notes use a distinct surface, a save checkmark and a team-only placeholder. Saved notes appear as dashed, lock-marked internal cards with the staff author and time; they are never customer messages. Website notes remain in private reception activities and are combined only in the authorised CRM transcript. AI suggestions are requested on demand and inserted directly into the reply input; there is no separate preview area. Existing or newly typed drafts require confirmation before replacement. Changing conversation or switching to notes while generation is pending never writes the suggestion into the wrong context. Suggestions never send automatically.

The local Emoji catalog includes standard Unicode sequences, skin variants and mixed-tone sequences. It provides categories, localized search, default skin preference and per-browser recent selections. Holding or right-clicking a supported entry opens its variants. Selecting an Emoji inserts the complete sequence at the text cursor without sending. The catalog loads on demand and renders incrementally. Search content never goes to an external CDN. Glyph appearance depends on device fonts. Stickers and WhatsApp personal collections are not included. Source/version and licenses are in `docs/third-party/reception-emoji/`, with redistribution notices served at `/licenses/reception-emoji.txt`.

Conversations held by a colleague have a visible handler badge in the list and a view-only indicator in the conversation header. Their composer is hidden; viewing does not take over, send a reply, release a handler or reset the help clock. Urgent help retains its red waiting signal alongside the handling badge. Your own manual conversation retains the reply tools and separate per-purpose drafts.

### Message-triggered reception updates

The visible reception page uses a same-origin Server-Sent Events connection. Committed Website messages, WhatsApp webhook receipts, completed automatic replies, transport outcomes, takeover/release actions and saved notes publish an invalidation. After checking current employee access and customer scope, the stream sends only channel/conversation identifiers. The page coalesces bursts, reloads the scoped list, and reloads the open transcript only if it changed. Pushes never replace drafts, change handling mode or send a business message.

Opening/reconnecting the stream or returning to the foreground reconciles the list and selected conversation. Hidden pages close their stream and perform no reception refresh queries. A visible page retains one 60-second safety reconciliation; the previous 4-second list and 3.5-second detail polling loops are removed. The refresh icon indicates a live connection or reconnection. The countdown remains a local one-second clock.

The current application publishes within one Node process. Multiple browsers connected to that process receive immediate updates; changes from a separate application process are found by the safety reconciliation. A shared cross-process event relay is still required before claiming immediate updates across multiple production instances. No Redis service, schema migration or credential is introduced in this local implementation. Reconnection retrieves current state and never replays sends. Reception streams are closed during shutdown.

The response countdown shows a progress bar only before its deadline. Once overdue, the bar disappears; the red accumulated wait continues in minutes and seconds until a qualifying response or an explicit end of handling. Removing the saturated bar does not resolve help, reset its clock or change its owner.

### 订单归因记录：统一用语

每笔订单或历史独立收款项目各自保存订单归因记录，包含来源证据引用、联系人核对结果、匹配资料的有效性、课程与实际成交渠道、业务键和事件关联。六条成交路径共用校验和记录规则，不共享不同客户的资料。下单前的咨询、意向和广告触达称“来源记录”；已入队尚未发送的事件称“待回传记录”。数据库表名及 `snapshotMetaAssistedOrder` 等既有技术标识保持兼容。


## 接待与恢复自动（2026-12-08）

完整口径见[共享咨询回复规范](../development/consultation-recommendation-policy.md#human-support-sop)。求助不等于暂停：知识／业务支持继续自动回答已确认的部分，明确要求人工或技术故障才暂停。页面按真实控制权展示自动、自动待协助、人工、等待人工及暂停原因。

接待结束使用“结束接待并恢复自动”；转交使用“交给其他同事”。恢复时只处理本版留存的新待回复消息，不补发旧任务或结果未知的发送。提交和平台接受不冒充送达，备注不停止客户等待。失败与暂停须看具体原因；修复配置后恢复不改变测试名单、联系方式许可或24小时窗口。旧版自动／等待不一致的对话只读显示实际暂停，不在更新时批量解锁或重放。

## 本地P0与共享规范的维护入口

P0-A至P0-D已提交到本地main `ec36fe95`，六条成交路径及订单归因记录见[归因设计v1.2](../development/whatsapp-multichannel-attribution-plan.html#paths)。咨询、推荐和客户会话有后续本地未提交预览；本页和源码存在均不证明生产已启用。

[共享咨询规范](../development/consultation-recommendation-policy.md#attribution-handoff)维护服务口吻、推荐时机、原生呈现、联系方式保护、人工支持和恢复规则；[Bible](marketing-crm-playbook.md)维护事件、字段与业务对账。页面统一名称为“客户会话／Conversations／Percakapan”，`/crm?tab=whatsapp`和服务端资源路径不变。

2026-12-07的权限／WABA Dataset描述属于最后核对快照，不是本次实时查询。原始referral在受权限保护的消息／来源JSON中保存；匹配副本加密不等于原始JSON全部加密。CTWA真实接收、逐笔Processed、广告级Purchase与金额仍按独立外部验收处理，不因真实消息已读而标为通过。


## 会话读取、诊断与统计

客户会话按服务端筛选和优先排序分页，每页30个客户组；同一已确认客户的渠道保持分组，匿名访客分别计数。队列总数来自当前权限及搜索／渠道范围的完整索引，不以当前页人数推算。索引按200条会话批量读取，不向页面下发全部会话；当前页、完整索引和对话消息各有独立用途。跟随AI使用完整可见范围的最新合格自动回复，手动切换关闭跟随，不改变接待人。

详情每次读取最近50条消息，“加载更早消息”按线程绑定的游标向前读取。相同时间戳使用稳定键排序；内部备注保留作者且不进入公开Chat。加载旧消息保持阅读位置；新消息刷新保留已加载历史和草稿。详情、历史和诊断均由服务端重新校验客户范围。

“诊断与回传”只读呈现来信、未处理消息总数、生成任务、对应回复及发送结果；旧回复不能充当新问题的答案。客户建档、有效咨询和Meta回传分开。API接受、Processed与广告归因是三个独立证据层次；页面不把接口接受标为Processed。拒绝显示已有HTTP／错误码与事件编号，未知结果只核对原回执，不提供重发或复活入口。

WhatsApp工具统计采用唯一订单：当前待付款／待核款排除已结束订单及已核对的历史凭证；当前已付清要求正金额且订单仍处于paid／recovered。平均首响和P95以实际已发送的咨询回复计，不包括报名通知、系统接待提示、API仅接受、模拟、失败或未知。无首响会话单独计数，不算零秒。以上只调整读取和展示，不修改收款、消息、历史事件、权限或发送配置。

客户详情 → 对话也使用同一接待索引及历史读取器，按渠道和原始会话选择浏览，每批加载50条。官网AI Chat与WhatsApp仍各自保存在原表；此视图不复制聊天、不按姓名或联系方式猜测归并，只汇总当前客户及已明确合并来源的记录。每次历史读取重新核对客户范围、原会话归属和渠道游标。保留原文、原始请求编号、AI／员工姓名／系统通知、发送回执及员工内部备注；备注明确标为内部可见，不送到客户。仅浏览不认领、不标记客户已读、不生成回复、不创建客户或事件。新消息通过现有接待事件通知刷新；加载更早消息和刷新保留已展开历史。原有任务证据入口继续使用原始消息和请求编号。

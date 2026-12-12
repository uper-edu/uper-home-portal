# Meta 网站转化（自动回传）

> **V2本地候选版本说明**：用户已批准游客报名后置邮箱验证。新流程的客户、商机、意向、订单、权限和事件口径以 [Guest enrollment V2](../crm/guest-enrollment.md) 为准；下文原先“报名必须先验邮箱／未验证不得产生Lead”的描述仅适用于旧流程，不适用于V2新提交。历史记录不自动转正或补发事件。本地实现与test／生产发布分别核对。

当前交付批次、实际验收与保留项见 [自动回传交付说明](../../releases/v20261203170356/README.md)。四表 SQL 前置见 [数据库交付说明](../../releases/v20261203071737/README.md)；原 SQL 的旧关闭字段不能用来控制本版发送。

## 当前行为

公开页面没有 Meta 广告衡量弹窗，也没有允许、拒绝、撤回或广告隐私按钮。后台网站转化不再提供 Pixel、CAPI 启停开关或发送模式选择。

- 保存有效网站 Dataset／Pixel ID 后，公开页面自动加载 Pixel 并记录 PageView／ViewContent，服务端再按同一事件编号回传一份副本供 Meta 去重，见下文「页面浏览回传与去重」。私密报名、订单、聊天会话和管理端继续排除。
- 业务事件由服务端状态产生。完整报名意向保存成功产生 SubmitApplication；首次有效 CRM 客户产生 Lead，官网有效建单产生 InitiateCheckout，订单或独立收款项目首次足额核验产生 Purchase。
- CAPI 在存在与当前 Dataset 匹配的有效加密凭证时自动投递；缺少或失效凭证会显示失败，不绕过凭证检查。
- dev、test 固定使用 Meta 测试事件，必须配置测试事件代码；prod 固定正式发送，不携带测试代码。测试与生产 Dataset 不能互用。
- 旧 enabled、pixelEnabled、mode、浏览器选择、同意 Cookie 和同意记录不再决定新事件是否发送；配置读取时按上述规则计算状态。正常保存配置时不再写入旧启停及模式字段。旧同意接口已删除，旧表仅用于历史保留与到期清理，不创建新的“已同意”记录。
- 配置变更取消未发送旧目标事件；版本变更使旧队列不再匹配新代次。不扫描历史客户或补发历史成交。

## 来源与匹配

广告链接可直接使用 meta_campaign_id、meta_adset_id、meta_ad_id 和 UTM，无需先创建 CRM Campaign／Link。首次来源、最近来源、冲突证据及与导入 Meta 报表核实的规则不变；只有 fbclid 不能证明付费广告。

Lead／InitiateCheckout／Purchase的联系人匹配只使用实际提交联系信息者本人的适用联系方式，规范化并哈希。SubmitApplication的浏览器匹配例外见下节。同一联系人可同时使用邮箱和手机号；明确本人报名时可使用本人电话，V2代报名明确采集联系人的姓名、邮箱和电话后可使用该联系人的邮箱与电话；旧流程资料不明时仅使用适用的已验证邮箱，不借用学生姓名、电话或员工浏览器。匹配信息还包括有效 fbc／fbp、联系主体 external_id，以及网站事件采集的客户浏览器和有效公网 IP。已知未满18岁联系人不产生匹配信息。聊天正文、测评、姓名、银行资料及付款凭证不发送给 Meta。新匹配快照保留原采集时刻，180天到期清理，过期快照不用于回传；点击标识保留真实时间，超过90天不用于匹配。

## SubmitApplication：报名已提交，邮箱不一定已验证

- 当前游客V2：用户完整填写报名表并主动提交后，服务端先保存意向及联系资料，按既有身份规则建立客户／商机，再尝试建单；不先强制邮箱验证码。历史邮箱待验证、恢复订单的验证码另行计量。浏览、输入、仅点Apply和“我的报名”登录不触发。
- 已有有效邮箱会话直接报名也先保存新意向，可以出现 `not_requested` 和0次发送。此事件不等于“请求了一封验证码”。
- 意向保存与事件入队同事务。业务键 `intent:<意向ID>`、按环境／名称／业务键生成的稳定 `event_id`及唯一约束去重。同一请求或24小时内同一访客相同内容复用意向；重发验证码不新增事件。换班、改资料或后续申请可能是新意向。
- 载荷为 `event_name=SubmitApplication`、真实 `event_time`、`event_id`、`action_source=website`、公开 `event_source_url`，以及服务器读取的课程字段。
- `user_data` 仅包含适用的 `fbc`、`fbp`、`client_ip_address`、`client_user_agent`；不发送待验证邮箱 `em`、电话 `ph`或基于它们生成的 `external_id`。不带 `value`／`currency`。明文联系资料仍在CRM独立待验证表中受权限保护。
- 有已安装的Meta配置、网站User agent和有效fbc／fbp／公网IP之一才具备发送条件。浏览器资料不足留为 `suppressed`／`browser_context_missing`，不影响CRM保存；配置尚未安装时不建立Meta事件队列。
- 当前游客V2按首次可处理客户及身份条件产生一次Lead，不以邮箱OTP为统一前提；已在网站咨询或WhatsApp有效咨询取得同一客户资格的，不重复计获客。创建有效订单才是InitiateCheckout，首次足额财务核验才是Purchase。

从CRM客户详情、销售运营异常排查或日报进入“报名与邮箱排查”，查看进度及对应事件ID；在经营看板 → 获客与转化查看“报名提交与订单进展”及分组明细下钻。统计区分人数与意向数，排除已替换意向；按同批意向计算验证率。不要用Meta SubmitApplication减Lead估算收不到邮件的人数。

操作与限制见[报名待验证说明](../crm/enrollment-preverification.md)。邮件被服务商接受不代表进入收件箱；自动跟进与短时预警未实现。DEV/TEST已有一笔真实报名事件显示Processed，仍不能代替其他事件逐笔核对或生产归因验收。

## 页面浏览回传与去重

Events Manager → 对应事件 → 去重键的「事件覆盖率」是近 7 天平均值：被 Conversions API 覆盖且与其共用去重键的 Pixel 事件占比，Meta 建议至少 75%。此前 Pixel 浏览事件使用随机事件编号且只在浏览器上报，服务端仅回传业务事件，PageView 覆盖率长期为 6.79%。

- 浏览器每次 Pixel `PageView`／`ViewContent` 生成一个小写 UUID，既作为 `eventID` 传给 Pixel，也随 `POST /api/portal/marketing/view` 提交 `{eventId,event,path[,classId]}`。两者都在 SDK 就绪后才发出，编号相同。
- 服务端按公开路径和字段白名单校验后，以同一 `event_id` 和 `event_name` 写入 `meta_conversion_events`，由同一调度器回传。Meta 在首条事件到达后 48 小时内按 `event_id`＋`event_name` 去重。Dataset 上其他来源（例如已启用的网关）产生的服务端浏览事件编号与本系统不同，既不会被去重，也不会提高覆盖率；确认来源后应在 Events Manager 关闭，避免重复计数。
- 入参只接受 `eventId`（小写 UUID）、`event`（仅 `PageView`／`ViewContent`）、`path`（`metaPublicPath` 允许的公开路径）和 `classId`（仅 `ViewContent`，且 `path` 必须等于 `/enrollment/<classId>`）。多余字段、我的报名／支付／协助等私密路径和管理端路径一律 400 `meta_view_invalid`，不写库。私密页面和带敏感查询参数的入口仍由 Pixel 侧排除，不产生上报。
- 载荷为 `action_source=website`、`event_source_url=https://uperedu.com<path>`；`user_data` 仅含 `client_ip_address`、`client_user_agent`、`fbc`、`fbp`，取自本次请求。不建立联系人快照，不发送邮箱、电话或 `external_id`。`ViewContent` 的 `custom_data` 由服务端重新解析公开班次，不信任浏览器提交的课程字段；班次不可见时省略。
- 行主键即浏览器事件编号，业务键为 `view:<eventId>`，重复提交不新增行，不写 `meta_conversion_touches`。页面不等待该接口，接口失败不影响浏览、报名和付款。
- 缺少发送条件时记为 `suppressed` 并保留原因：`browser_context_missing`（无公网 IP、有效 fbc／fbp 或 User agent）、`matching_unavailable`（匹配加密不可用）、`target_missing`（未保存网站 ID）。本地或内网访问没有公网 IP 时落到 `browser_context_missing`，属预期。
- 接口按进程限流：10 分钟窗口内全局 1000 条、单 IP 300 条，超限返回 429 `meta_view_rate_limited`；多实例各自计数。客户端不重试并忽略失败，仅表现为该次浏览没有服务端副本。
- 调度先发业务事件，再按创建时间发浏览副本；每 10 秒最多投递 1 条，约 8,640 条／天，线上近 7 天日均约 63 次 PageView，余量充足。浏览副本不写 `meta.conversion.receipt` 审计行，避免刷审计日志；投递结果仍见 `meta_conversion_attempts`。

后台「回传记录与排查」把状态计数和明细分为「业务事件」与「页面与课程浏览回传」两部分，后者显示事件编号和最近 20 条，业务事件口径不变。

验证入口是 Events Manager → PageView／ViewContent → 去重键：事件覆盖率为 7 天平均值，发布后数日回升。dev／test 的服务端副本带测试代码，而 Pixel 端不带，所以测试事件页只会出现服务端副本；它的 Event ID 与浏览器 Pixel 请求的 `eid` 或后台浏览回传列表的事件编号一致即配对成功，覆盖率只能在生产观察。接口返回 202 只表示已受理，被抑制或未安装 Meta 时同样返回 202。

已知边界：浏览副本与投递尝试目前没有留存清理，数据量随访问增长；URL 语言归一化（如 `/hsk/3` 跳转到 `/hsk/3?lang=zh`）会记为两次 PageView，属既有行为，两次均有服务端副本；公开接口可被伪造请求刷量，限流只做兜底。

## 完整字段参考

CRM Bible第7.4节列出入口字段、CAPI完整路径、资料来源、回传条件及内部存储；维护入口见[营销获客与CRM转化反馈体系](../crm/marketing-crm-playbook.md)。Campaign／Adset／Ad ID与UTM来自已配置的入口参数，仅作内部来源证据；联系人提交、系统事件身份、业务课程金额及管理员连接配置分别说明，不混同为流量资料。

当前CAPI接收地址为 `https://graph.facebook.com/v25.0/{Dataset ID}/events`。网站事件的 `event_source_url` 则固定为 `https://uperedu.com` 加允许的入口路径；dev/test也使用该前缀，由目标Dataset隔离环境。此地址字段不能证明生产已部署或收到真实访问。

## 课程事件字段

课程、模板和班次沿用现有固定 ID。名称、开课日期及 Batch 数字不参与唯一编号，既有预设课程 ID 也不重编。

| 字段 | 含义与来源 |
| --- | --- |
| `content_ids` | 数组，使用课程 ID；不再混用班次或收款项目 ID |
| `content_type` | 有课程 ID 时为 `product`；本版按课程级统计，不创建商品目录 |
| `course_id` | 与 `content_ids` 中的课程 ID 相同 |
| `template_id` | 已选择的班级模板 ID |
| `class_id` | 实际班次 ID；一对一尚未排班时省略 |
| `hsk_level` | 已确认的课程级别，如 `HSK 3`；不使用联系人的自报水平代替 |
| `class_format` | `standard`、`small` 或 `one-on-one` |
| `teacher_origin` | 现有教师类型对应的 `china` 或 `indonesia`；未知时省略 |

- Pixel `ViewContent` 从当前公开班次读取这些字段。失效、旧页面残留或没有课程 ID 的选择不产生带错误编号的课程浏览事件。私密页面的排除规则不变。
- CAPI `SubmitApplication` 使用本次意向经服务端核对的班次、课程、模板及已明确属性，不带金额。
- CAPI `Lead` 只携带登记时已明确选择的信息。班次咨询入口由服务端重新核对公开班次；普通咨询不猜测课程。需求登记只知道级别或班型时，可仅传这些属性。Lead 不携带应付金额，也不因后续选课再次计数。
- `InitiateCheckout` 携带实际订单的课程、模板、班次和订单金额。`Purchase` 使用该业务自己的课程快照及已确认的实际课程总价，币种为 IDR。
- 课程信息保存在 `meta_conversion_touches.payload` 的加密快照中，随后随事件保存在加密投递内容中。待核对身份解除时，Lead 使用已采集的选课信息；不按核对时的页面或员工浏览器重建。
- CRM 收款项目使用自身课程信息，不继承先前咨询的另一门课程或班次。缺少可靠课程编号时只传有效成交金额，不用项目编号补位，也不阻断有效成交事件。
- 这些属性写入 `custom_data`，不进入用户匹配的 `user_data`。附加属性不会自动创建 Meta 报表维度、自定义转化、商品目录或广告组。
- 业务事件仍使用原有稳定 `event_id`。后续编辑、转班、重复核验和重试不改写已入队事件，不补发历史事件。

## 可靠性与诊断

稳定事件编号、数据库唯一约束、同事务入队、领取互斥、明确临时错误有限重试、结果未知不自动重放继续保留。部分付款、上传凭证不算成交，超额到账不增加课程成交价，重复核验、转班与退款后补款不重复生成同键 Purchase，不发送负值成交。

后台保留网站 ID、测试代码、Token 管理及回传记录排查，业务事件与浏览副本分开展示。API 接受不等于 Processed、匹配或广告归因成功。Token 核验会发送一笔独立诊断事件，仍需明确确认，保存连接配置本身不发送诊断事件。

## 数据库与发布

自动回传基础版沿用原四张 meta_conversion_* 表。报名待验证功能另需[本版两表增量SQL](../../releases/v20261204205333/README.md)，须先备份、确认环境并手动执行；没有启动自动迁移。页面浏览回传同样沿用现有表，不新增表、列或配置，没有增量 SQL。本次文档修订不新增SQL或配置。生产和公司 test 的现有开关值将失去控制作用，因此部署本版即采用自动回传行为；各环境发布需另行授权。回退到旧版本将恢复旧开关与同意判断。新版本产生的无同意快照不得在回退后伪造成旧授权。


本地游客V2候选：固定班完整意向保存产生SubmitApplication，首次可处理联系人产生Lead，无需预先OTP；候补／偏好／一对一首次需求只按联系人条件产生Lead，不冒充订单或固定班意向。邮箱验证仅用于历史管理与访问保护；销售协助具体确认仍需OTP。详见[游客报名](../crm/guest-enrollment.md)。不自动补发历史，不以文档推断生产已更新。

## 多渠道与六条成交路径（本地main ec36fe95）

[归因设计v1.2](../development/whatsapp-multichannel-attribution-plan.html#paths)是路径与证据主文件；[Bible第7、8节](../crm/marketing-crm-playbook.md)提供统一业务口径。P0已本地提交；本轮不推断test／生产是否同版，不因文档维护修改环境配置。

共用规则覆盖官网自助、WhatsApp回站、销售协助客户确认、后台建单、候补／课程偏好／一对一需求转单和历史独立收款项目。`conversionJourney.ts`读取同一客户的可靠来源历史；`metaConversions.ts`保存订单归因记录并入队。后台／独立项目不再以必须存在网站Lead来源快照为前提，也不会收集员工浏览器。

WhatsApp有效咨询的LeadSubmitted使用business_messaging／whatsapp，与网站Lead共用客户资格及投递领取。网页Checkout／Purchase保持website，后台／独立项目沿other；不复制同一成交为消息Purchase。仅有需求或报价不造订单事件，首次足额、重复核验及已关联订单／项目共用成交去重。

当原WhatsApp会话、规范化客户、提交联系人电话、身份及期限均符合要求时，可继承实际ctwa_clid及WABA。网站事件加入这两个字段前，须核对网站／消息Dataset与WABA一致。原始ctwa_observed_at、ctwa_phone_hash、ctwa_ad_id用于内部校验，不作为额外user_data发送。CTWA当前匹配保留上限为180天，fbc／fbp仍为90天；不是广告归因窗口。缺少字段或目标不匹配保留原因，不造fbc、IP或联系方式。

普通来源码、目录按钮、联系方式确认及订单恢复不新增转化。网站SubmitApplication仍只用适用浏览器匹配与课程资料，不发em／ph／external_id或金额；其浏览器门槛不因有CTWA而绕过。原始referral与加密匹配副本的存储边界见Bible7.8。

尚需按独立授权核对事件管理权限、WABA关联Dataset、当前字段真实接收与Processed，以及真实CTWA广告层级Purchase和金额。消息送达或模拟回执不能代替以上结果。托管CAPI的PageView去重及生产代理IP另按已有排查项核对，不在本轮改连接或补发事件。

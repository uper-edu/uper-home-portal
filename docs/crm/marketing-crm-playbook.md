# 营销获客与CRM转化反馈体系

当前Bible正文为 **v2.4**，本次按2026-12-07（America/Vancouver）的本地实现核对。UTC交付目录可已为12月8日。归因核心提交为 `ec36fe9561799459cbf33ed89bb4e21e8bc1a629`；咨询、通知和客户会话仍有未提交预览，HEAD不能代表全部预览。本文不证明GitHub、公司test或生产已经更新。

## 从哪里阅读和维护

- CRM入口：`/crm?tab=docs#crm-guide-marketing-playbook`。正文连续展示，保留原13节目录及稳定锚点，新增第14章完整咨询规范。
- 当前正文源：[marketingPlaybook.json](../../src/components/crm/marketingPlaybook.json)。渲染与三语固定提示：[CrmMarketingPlaybook.tsx](../../src/components/crm/CrmMarketingPlaybook.tsx)。正文中文维护，不执行上传HTML脚本或第三方嵌入。
- 归因实现与后续设计：[多渠道归因及六条成交路径 v1.2](../development/whatsapp-multichannel-attribution-plan.html)。
- Bible第14章阅读入口：`/crm?tab=docs#crm-guide-marketing-playbook-sec-14`。
- 第14章唯一编辑源：[UPER课程咨询、推荐与报名衔接规范](../development/consultation-recommendation-policy.md)。全文生成到Bible，章节目录、搜索和稳定锚点共用现有文档页。
- 运维与字段：[Meta网站转化](../operations/meta-conversions.md)、[WhatsApp接入](../operations/whatsapp-cloud-api.md)。

源文件更新不会自行重建任何运行环境。若随已授权的UI更新加载到3000，应核对实际制品；公司test／生产始终另行核对和授权。

## 本次统一的内容

| Bible章节 | 本次口径 |
| --- | --- |
| 1、2 | 网站与直接WhatsApp两种入口；本地代码、模拟、真实消息送达、Meta接收及广告归因分别判断。四张历史图不冒充当前部署拓扑。 |
| 4.3、4.8 | CTWA可直接落WhatsApp；网页／AI Chat转WhatsApp与CTWA分开。按实际落地和成熟成交设计投放比较，不强推用户换渠道。 |
| 6.5 | 来源记录、联系人核对、订单归因记录、销售参与独立；不将接手等于成交归属或绩效。 |
| 7.8 | 六个网站业务事件之外，消息首次有效咨询使用LeadSubmitted。列出ctwa_clid、WABA、Page ID、原始referral、内部校验字段、加密副本和发送条件。 |
| 7.9 | 官网自助、WhatsApp回站、客户确认协助、后台建单、候补／课程偏好／一对一转单、历史独立项目六条路径共用规则，按真实渠道发送。 |
| 8.2、8.7 | 首次／最近／各平台触达、源记录与个人匹配分开；分别解释90天、180天、7天、30天和10分钟期限，不等于广告归因窗口。 |
| 9.4、11.8 | CTWA回站示例、未下单用户留痕、财务事实对账、支持事项和销售响应。现成报表与后续分析需求分开。 |
| 14 | 完整课程咨询规范：服务目标与口吻、场景、推荐与重复控制、班次／目录入口、预填与保护、人工支持及附件边界、客户会话队列、归因责任和验收要求。 |
| 12.6、13.9 | 外部权限、WABA Dataset、逐笔Processed、真实广告结果及发布门槛；标明当前未验证项及代码依据。 |

## 保持一致的业务边界

六个网站业务事件为Pixel PageView／ViewContent，以及CAPI SubmitApplication／Lead／InitiateCheckout／Purchase。消息线索LeadSubmitted与网站Lead共用同一规范化客户的首次有效资格和投递领取，不依赖Meta自动合并不同名称。UPERConnectionCheck独立诊断，不作为获客或成交。

有效WhatsApp咨询不必先进入enrollment；普通问候或仅有号码不算有效线索。只有打开WhatsApp而没有发消息时，Cloud API没有逐人来信证据。发按钮不等于点击，点击不等于申请；没有观察到的行为不补造。

当前报名与付款仍在enrollment及CRM财务流程完成。网站成交保持website；后台／独立项目沿当前other渠道；不把同一成交镜像上传为WhatsApp Purchase。只有首次足额核验才算Purchase，超额实收、重复核验、退款后补款不制造第二次成交。

来源码只接续来源。联系方式预填、原联系人核对、邮箱验证和历史订单访问权限分别校验，代报名不把学员当联系人。员工浏览器、Meta回调IP、转发链接原主人的个人资料均不能用来补匹配。

当前客户会话入口为 `/crm?tab=whatsapp`，名称为“客户会话／Conversations／Percakapan”。AI持续回复但需支持与AI停止、等待人工必须区分；我处理中不等于待回复或已解决。具体操作以共享咨询规范为准。

## 尚未证明的外部结果

已有本地WhatsApp真实收发与已读证据，不等于事件上传权限或CTWA广告归因完成。2026-12-07最后只读记录显示旧Token缺事件管理权限、消息转化目标尚未齐；本次未重新操作Meta后台，不能把该记录当实时状态。新权限Token、WABA Dataset、当前路径逐笔接收／Processed及真实广告Purchase仍按独立授权验收。

Google／TikTok本批只留来源与点击证据，未新增广告平台转化直传。原始WhatsApp referral在受权限保护的数据库JSON中保存，Meta匹配副本加密不等于原始JSON已字段级加密。真实归因、原始来源进一步最小化／加密、WhatsApp内完整支付和销售绩效评定不冒充已完成。

## 历史与维护规则

原始文件：[UPER_Marketing_CRM_Playbook_v2.0.html](../reference/UPER_Marketing_CRM_Playbook_v2.0.html)，基线2026-10-30，SHA-256 `3b65a82af7c839c3b12c8a5549084b9500b2acc044c2dd6c5808fae8319f6b22`。静态归档为 [marketingPlaybook.v2.0.json](../reference/marketingPlaybook.v2.0.json)。归档、四张历史SVG、3个Campaign／245次对话／46行CSV的证据原意保持不变。

2026-12-03生产无活动和DEV/TEST事件数量仅为当时视图；12月4日SubmitApplication的Processed仅证明该笔。不得作为当前生产状态、最新字段覆盖或广告效果的依据。

第1至13章在JSON正文维护；第14章只编辑规范Markdown，再运行 `node scripts/crm-consultation-policy.mjs` 生成。`node scripts/crm-consultation-policy.mjs --check` 与文档定向测试检查全文、合同版本、内容指纹及锚点，发现未同步即失败。生成过程只读取仓库文档，不读取数据库或运行凭证。

咨询原则变化时应同时评审模型合同、提示词、实现及对应验收；Bible不是运行时知识库，改文档不会自动修改AI行为。

修订时同步正文、阅读提示、本索引与需求主文件，保持引用可解析、HTML允许清单及历史指纹。文档不包含Token、原始客户资料或真实对话。本次不改变归因代码、数据库、外发配置或外部连接，不推送、部署远端或补发历史事件。

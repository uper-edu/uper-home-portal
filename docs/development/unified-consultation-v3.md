# 统一咨询V3：开发与验收索引

业务规范统一在 [Growth Bible 第25章：课程咨询与转化](../growth-bible.html#unified-consultation-v3) 维护。该章完整包含咨询与推荐、匿名线索、留资邀请、联系人与学员、人工支持、渠道分工、正式通知、营销订阅、品牌邮件、语言选择及归因边界，并提供中／英／印尼语。

不在本页另维护第二份业务规则。相关设计变化先更新Growth Bible，再核对提示词、实现和验收；文档更新不会自动改变模型或发送配置。

## 实现入口

| 范围 | 实现与合同 |
| --- | --- |
| 课程事实与FAQ | `chatCourseContent.ts`由官网Chat与WhatsApp共用；FAQ指向现有`/hsk`、`/enrollment`，具体价格不另表维护 |
| 测评入口 | `chatWorkspaceAction.ts`、`whatsappClassMessages.ts`、现有`/chat/session`工作区；来源链接不授予身份或历史结果权限 |
| 意图与证据 | `src/utils/consultationRecord.ts`、`server/portal/consultationInstruction.ts`；合同 `consultation-v3` |
| 留存与来源 | `consultationRecords.ts`、`consultationAcquisitions.ts`；原消息引用，不重复存储正文 |
| 身份与预填 | `contactPrefill.ts`、`whatsappEnrollment.ts`及既有报名身份流程；预填不授予历史订单 |
| 邀请、订阅与投递 | `consultationServices.ts`、`consultationDelivery.ts`、`courseUpdateMail.ts` |
| 品牌与语言 | `src/utils/mailBrand.ts`、`mailBrandSettings.ts`、`consultationEmail.ts`、`enrollmentEmail.ts` |
| 销售页面 | `/crm?tab=whatsapp` → 客户资料；已确认订阅后的课程邮件预览与明确操作 |
| 邮件品牌配置 | 系统设置 → 邮件 → 品牌与模板；完整管理员编辑，销售运营只读 |
| 联系偏好与窗口外模板 | `contactPreferences.ts`、`contactUnderstanding.ts`、`whatsappTemplate.ts`；Growth Bible 25.23；既有JSON列，无结构变更 |
| 归因 | Growth Bible 第09、11、12章；沿现有订单归因记录和各渠道事件适配，不另设口径 |

## 数据与运行状态

V3首次实施所需五张表及幂等审计见 [v20261209091002](../../releases/v20261209091002/README.md)。手工SQL与启动分开，不能由本地已执行推断test／生产已执行。当前品牌与课程邮件复用现有设置、服务请求及订阅表，不新增表、列或环境变量。

本页只登记实现入口，不用固定旧提交描述当前交付状态。源码范围以Git提交和工作区差异为准，运行版本以`/api/version`为准；SQL、发送模式和实际平台归因分别核对。Growth Bible不作为上线或真实归因证明。

## 验收入口

- [统一咨询V3验收标准](../acceptance/consultation-v3-acceptance-standard.md)：场景与逐项通过条件。
- [业务评价](../acceptance/consultation-v3-business-review.md)：当时证据与后续方向，不冒充当前全量验收。
- [独立品牌邮件Demo](../design/demos/unified-consultation-email-v3.html)：虚构场景，不连接业务接口、不发送。

关键截图与数据库／接口断言分别保留。真实模型、真实送达、真实广告归因各自报告；不由局部通过推断全部完成。


## 客户会话右侧工作区（2026-12-10）

- 右侧按概览、报名、跟进、记录四个共享页签组织，窄栏字段名称左对齐、值右对齐；求助原话与长说明允许跨行。隐藏空值，保留缺少站外联系方式等可行动提示。
- 有待回复、身份核对、财务遗留、联系限制或回传异常的分组默认展开；手动收起后保留摘要和数量，刷新不强制展开。切页签不卸载草稿与表单。
- 有效咨询统一读取共享 consultation_records 的 qualification，不再按 WhatsApp 旧画像字段单独判断；尚未关联客户不等于无效咨询。
- 商机、学员与报名逐笔关联；待核款及已结束但有款项／凭证遗留的记录留在当前事项，无遗留历史默认收起。查看详情在当前工作区操作层打开，完整页面入口使用现有授权路由；移除旧版 WhatsApp 收件箱入口。
- 普通回复按最后来信后24小时倒计时。广告免费入口期按Meta确认回执的实际到期时间显示，不写死72小时或7天；后续同窗口回执不续期，无回执不显示虚构免费倒计时。不修改平台真实计费、24小时发送权限，不触发自动跟进或补发。

本轮停联隔离：官网AI Chat与WhatsApp的服务／营销范围各自判断，明确所有渠道要求及旧全局记录保留；只通过咨询记录确认关联的对话沿用该关联，匿名自填联系方式不推断客户。实现使用现有JSON，无新增SQL或历史回填；业务主规范见[Growth Bible25.23](../growth-bible.html#consultation-contact-templates-0)。

计费与来源边界统一维护于 [Growth Bible 25.24](../growth-bible.html#whatsapp-billing-0)。实现：`whatsappBilling.ts`、`whatsappBillingRoutes.ts` 和消息回执／发送分支；费用读取与发送权限独立，不回填、不重放。

### 独立工作台与AI模板发送控制

销售可通过 `/inbox` 进入同一认证客户会话工作台；`/crm?tab=whatsapp` 及旧独立窗口链接继续可用。入口、语言及会话切换不改变客户身份、归属、回复模式或发送配置。

AI获批模板发送开关由管理员在集成配置中维护，默认关闭；派送前再次校验。人工模板及报名通知独立。本轮不新增主动跟进场景、定时扫描或历史补发，主动跟进场景另行明确。

双号码分流规范统一维护于 [Growth Bible 25.25](../growth-bible.html#whatsapp-dual-routing-0)：网页新咨询使用旧App号码，Meta原生直达使用API号码；已存在API咨询的可校验返回信息优先于网页新咨询配置。订单授权与来源／返回引用独立，跳转不创建Lead或回传事件。

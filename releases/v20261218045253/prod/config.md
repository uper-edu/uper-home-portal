# PROD 客户来源与成交路径

未上线，尚未核实生产数据、账号权限、素材或展示覆盖率。本版本没有数据库结构变更、一次性数据变更、环境变量或启动步骤。

| 展示 | 数据依赖和缺失时表现 |
| --- | --- |
| 接待和历史广告 | `whatsapp_messages.data` 中的 referral、journeyEntry、journeyNew 与 firstAdEntry，`whatsapp_conversations.source`，`conversations.attribution`。图片、视频只能由经过权限校验的服务端读取可信媒体域。无媒体或已过期时保留文字和入口。无最新入口不借用旧广告。 |
| 客户路径 | `portal_leads.profile`、`whatsapp_identities`、`messages`、`consultation_records`、`meta_conversion_touches.first_source`、`meta_conversion_events`、`enrollment_opportunities` 及进展。仅使用已建立的客户关联，待核实身份不扩展。 |
| 报名和付款 | `enrollment_customer_records`、`enrollment_orders.received`、`enrollment_record_attribution.attribution`、`whatsapp_enrollment_links.source`、`crm_payment_analytics`、退款支付和退回记录。冲突记录不计入具体广告，缺财务权限不返回金额。 |
| 客户转化路径 | 获客依据为 `whatsapp_messages.created_at` 和 `data` 中的新客入口标记，或 `meta_conversion_touches.first_source`、客户创建时间与可核实的历史 Lead 事件。`portal_leads.profile` 中的 identityMergedInto、identityLifecycle 用于合并去重及排除待确认身份。缺少入口记录时按主客户的 `portal_leads.created_at` 和 `profile.entryPoint` 补入销售手工录入、WhatsApp、网站或未记录，不从回访补认广告。 |
| 意向、负责人和有效咨询 | `consultation_records.data` 中的 `facts.current.level.fact.value` 和 `facts.current.format.fact.value` 数组按 updated_at、id 倒序取同一次咨询。级别可回退到 `portal_leads.profile.targetHskLevel`，若仍缺失且 `enrollment_opportunities.level` 只有一个级别，按“商机”单列，多个级别保留未记录。多选按组合计一次。有效咨询取最早的 `first_qualified_at`。当前负责人来自 `portal_leads.profile.owner` 和 `crm_users.display_name`。 |
| 看板权限与快照 | 「经营看板 → 获客与转化 → 客户转化」要求全范围 `crm.read`。另有全范围 `crm.operations.manage` 可看含非广告入口的路径和负责人，有全范围 `campaigns.manage` 可看已匹配的广告及素材。两项兼有且账户、日期及快照摘要匹配时，全渠道路径才带广告列。净实收和 ROAS 另需全范围 `crm.payments.verify`。 |
| 广告数据 | 通过系统管理中的 Meta Ads 集成读取 `integration_credentials` 托管的账户和 `portal_settings` 保存的报表。无对应快照时运营仍可看来源、课程意向与转化，投放数据提示不可用。快照不一致时拒绝混用，需刷新。 |

网站广告链接模板保留 `meta_campaign_id={{campaign.id}}`、`meta_adset_id={{adset.id}}`、`meta_ad_id={{ad.id}}`、`utm_source={{site_source_name}}`，增加 `ad_placement={{placement}}`。已上线广告没有自动改动。投放团队如采用新模板，应先核实实际落地参数。原生 WhatsApp 广告未返回平台或版位时保持未知。

按[版本说明](../README.md)逐项核对有数据、空数据、权限不足、异常处理与回退。若回退，恢复此前已验证的应用版本，无需清库、回放事件或变更集成凭证。

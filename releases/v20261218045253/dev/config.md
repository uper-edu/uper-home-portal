# DEV 客户来源与成交路径

仅用合成样本作自动化验证。尚未在 3000 验证本分支。 本版本没有数据库结构变更、一次性数据变更、环境变量或启动步骤。

| 展示 | 数据依赖和缺失时表现 |
| --- | --- |
| 接待和历史广告 | `whatsapp_messages.data` 中的 referral、journeyEntry、journeyNew 与 firstAdEntry，`whatsapp_conversations.source`，`conversations.attribution`。图片、视频只能由经过权限校验的服务端读取可信媒体域。无媒体或已过期时保留文字和入口。无最新入口不借用旧广告。 |
| 客户路径 | `portal_leads.profile`、`whatsapp_identities`、`messages`、`consultation_records`、`meta_conversion_touches.first_source`、`meta_conversion_events`、`enrollment_opportunities` 及进展。仅使用已建立的客户关联，待核实身份不扩展。 |
| 报名和付款 | `enrollment_customer_records`、`enrollment_orders.received`、`enrollment_record_attribution.attribution`、`whatsapp_enrollment_links.source`、`crm_payment_analytics`、退款支付和退回记录。冲突记录不计入具体广告，缺财务权限不返回金额。 |
| 市场端 | 系统管理中现有 Meta Ads 集成，读取 `integration_credentials` 托管的账户和 `portal_settings` 内已保存的报表。经营看板只对全范围 crm.read 和 campaigns.manage 开放，净实收及 ROAS 另需全范围 crm.payments.verify。没有快照时沿用原报表空态，接口不可用时显示重试。 |

网站广告链接模板保留 `meta_campaign_id={{campaign.id}}`、`meta_adset_id={{adset.id}}`、`meta_ad_id={{ad.id}}`、`utm_source={{site_source_name}}`，增加 `ad_placement={{placement}}`。已上线广告没有自动改动。投放团队如采用新模板，应先核实实际落地参数。原生 WhatsApp 广告未返回平台或版位时保持未知。

按[版本说明](../README.md)逐项核对有数据、空数据、权限不足、异常处理与回退。若回退，恢复此前已验证的应用版本，无需清库、回放事件或变更集成凭证。

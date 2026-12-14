# 指标目录

每个指标在此登记，规范见 [observability.md](./observability.md)。

- **命名**：业务指标统一用 `uper.` 前缀。
- **Prometheus 名**：JS 导出器 `@opentelemetry/exporter-prometheus` 0.302.0 **不追加单位后缀**，计数器追加 `_total`。所以下表中的 Prometheus 名与 OTel 名一一对应，单位写在 `# UNIT` 元数据里。
- **升级保护**：导出器版本已锁定，导出名由 `tests/observabilityTelemetry.test.ts` 固定。升级导致改名时，测试会先失败，告警规则不会悄悄失效。

## 应用通用

| Prometheus 名 | OTel 名 | 类型 | 单位 | 标签 | 含义 | 用途 |
|---|---|---|---|---|---|---|
| `http_server_request_duration_{bucket,sum,count}` | `http.server.request.duration` | 直方图 | s | `http_request_method`、`http_route`（Express 路由模板；未匹配路由时不带）、`http_response_status_code` | HTTP 请求耗时，RED 三项都从它计算 | 应用性能看板、5xx 与延迟告警、SLO |
| `nodejs_eventloop_delay_*`、`nodejs_eventloop_utilization`、`v8js_memory_heap_*`、`v8js_gc_duration` | OTel Node 运行时语义约定 | 多种 | s / By | 堆空间名、GC 类型 | 事件循环延迟、堆内存、GC | 应用性能看板、事件循环告警 |
| `uper_build_info` | `uper.build.info` | 仪表 | — | `version`、`environment` | 当前运行的版本，恒为 1 | 发布核对 |
| `target_info` | — | 仪表 | — | `service_name`、`service_version` | 资源属性 | 关联 |

## 业务运行指标（采集时读数据库，缓存 60 秒）

| Prometheus 名 | 类型 | 单位 | 标签 | 含义 | 告警 |
|---|---|---|---|---|---|
| `uper_mail_queue_messages` | 仪表 | 封 | — | 排队中的招生邮件 | — |
| `uper_mail_queue_age` | 仪表 | s | — | 最久一封已排队时长，无排队时为 0 | MailQueueStuck |
| `uper_mail_delivery_enabled` | 仪表 | 0/1 | `mode` | 招生邮件投递是否开启 | — |
| `uper_mail_quota_used` / `uper_mail_quota_limit` | 仪表 | 封 | `account`（公司发信邮箱）、`period`（daily/external/monthly） | 已启用且在池中的账号的用量与后台上限 | MailQuotaHigh / Critical |
| `uper_mail_pool_used` / `uper_mail_pool_limit` | 仪表 | 封 | `pool`、`kind`（messages/recipients） | 发信池今日用量与上限 | MailPoolQuotaHigh |
| `uper_mail_deliveries_total` | 计数器 | 封 | `result`（accepted/rejected/unknown/simulated） | 已结束的发信尝试累计 | MailDeliveryFailures |
| `uper_notification_overdue_jobs` | 仪表 | 条 | `channel` | 已到期未发送的通知 | — |
| `uper_notification_overdue_age` | 仪表 | s | `channel` | 最久已逾期时长 | NotificationBacklog |
| `uper_notification_stuck_jobs` | 仪表 | 条 | `channel` | 发送租约已过期仍在发送中 | NotificationStuck |
| `uper_notification_deliveries_total` | 计数器 | 条 | `channel`、`result`（accepted/failed/unknown/cancelled/simulated） | 已结束的通知累计 | NotificationFailures |
| `uper_outbox_pending_events` / `uper_outbox_age` | 仪表 | 条 / s | — | 未处理的业务事件，以及最久等待时长 | OutboxBacklog |
| `uper_finance_review_pending` / `uper_finance_review_age` | 仪表 | 份 / s | — | 待审付款凭证，以及最久等待时长 | ProofReviewWaiting |
| `uper_enrollment_intake_open` / `uper_enrollment_enabled` | 仪表 | 0/1 | — | 报名入口是否实际开放 / 后台是否设为开放 | IntakeUnexpectedlyClosed |
| `uper_data_sync_age` | 仪表 | s | `source`（ga_traffic/ga_funnel/meta_spend） | 最新同步数据距今多久；未配置的来源不输出 | DataSyncStale / MetaSpendSyncStale |
| `uper_promotion_opens_total` | 计数器 | 次 | `campaign`（活动编码） | 经服务端核实的推广链接打开累计（数据库计数） | — |
| `uper_chat_replies_total` | 计数器 | 条 | `outcome`（completed/failed） | AI 咨询回复累计 | ChatFailureRateHigh |
| `uper_ai_requests_total` | 计数器 | 次 | `model`、`result`（success/error） | 各模型调用累计 | — |
| `uper_enrollment_orders_total` | 计数器 | 笔 | `entry`（与经营看板相同） | 报名订单累计 | — |
| `uper_enrollment_payments_confirmed_total` | 计数器 | 笔 | — | 已确认付款的订单累计 | — |
| `uper_worker_heartbeat_timestamp` | 仪表 | s（Unix 时间） | — | 本进程后台任务最后一次正常运行的时间 | WorkerStalled |
| `uper_metrics_collect_errors_total` | 计数器 | 次 | `collector` | 业务指标采集失败 | BusinessMetricsCollectFailing |

计数器取的是数据库里的累计数，应用重启不会让它清零，`increase()` 的结果是准确的。

## 报表视图（业务口径，Grafana 通过只读账号查询）

日期都是**雅加达营业日**（UTC+7）。

| 视图 | 维度 | 数值 | 口径来源 |
|---|---|---|---|
| `rpt_daily_leads` | `entry_point` | `registered`、`customers`（不含被合并的） | `portal_leads` |
| `rpt_daily_conversations` | `source` | `conversations`（按首条访客消息计日期）、`with_customer` | `messages` + `conversations` |
| `rpt_daily_chat_replies` | — | `replies`、`failed` | `messages` |
| `rpt_daily_intents` | `environment` | `submitted`、`verified`、`ordered`（不含被替换的） | 与 `enrollmentIntentCohort` 相同 |
| `rpt_daily_orders` | `entry`、`level`、`format` | `orders`（按创建日） | 与经营看板 `summarizeDashboardOrders` 相同 |
| `rpt_daily_payments` | `level`、`format` | `paid`（按首次付款确认邮件日） | 同上 |
| `rpt_daily_cash` | `kind`、`level`、`format` | `amount`、`movements` | 与经营看板 `cashRows` 相同；净收款 = 实收 − 退款 + 退回 |
| `rpt_daily_ga_traffic` | `environment` | `sessions` | GA4 日同步 |
| `rpt_daily_ga_funnel` | `environment` | `landed`、`viewed_class`、`started`、`reserved`、`saved_proof` | BigQuery 日同步，按活动汇总 |

## 咨询运营监控

销售管理的 [咨询运营监控](/monitor) 按雅加达营业日查看官网 Chat 与 WhatsApp API。页面每个指标旁的问号给出单位、例子、适用范围和下钻入口。页面的口径集中在 [监控指标定义](../../src/components/crm/monitor/monitorText.ts) 与服务端统计读取层，独立于 Prometheus 告警。

- 来信按消息，会话按首次来信，订单按订单编号，模型调用按实际请求。回复关联依据采用已记录的原消息与回复关系。
- 等待和人工队列显示当前状态。付款率按足额核实记录与已满七天观察的关联订单计算。模拟请求及消息单列。
- 转化全览单列「缺少 V3 记录」「已判断为非有效咨询」「尚未确认有效咨询」。有订单凭据的会话按实际订单阶段显示。7 天视图只显示该期间已有依据的判断，缺少时间或观察期外作出的判断保持待确认。
- CRM事件接受与平台处理、广告归因分别核验。旧App的聊天、没有展示证据的历史Chat及无法核对的费用不得补记。
- 预警阈值按环境储存。优先问题链接到已有业务处理入口。技术告警继续使用原监控体系。


### WhatsApp 发送与接待异常

先看客户是否收到回复，再判断需要谁介入。以下数字使用当前账号有权查看的会话。发送结果按所选期间的消息统计，积压和无人接待反映此刻的队列。

| 监控项 | 如何判断 | 如何处理 |
| --- | --- | --- |
| 发送结果未确认 | 没有可靠的接收或拒绝结果。人工未确认是其中的子集，例如共 4 条、人工 3 条，合计仍是 4 条 | 打开原消息，核对时间、平台响应和后续回执，避免重复发送 |
| 等待送达回执 | 平台已接收或已发出，仍未确认送达 | 结合等待时间和后续回执核对，不能当作明确失败 |
| 同号集中发送异常 | 同一发送号码在 120 秒内有至少 3 条明确失败或未确认的消息。共用消息的时间段合并为一次，明细按消息去重。缺少号码 ID 时不凭尾号推断 | 比较同一时段的人工和 AI 消息，核对排队、请求耗时和错误码 |
| 发送积压 | 待发送从应执行时刻算，发送中从领取任务时刻算。满 10 秒提醒，满 30 秒标红 | 核对排队与平台请求两个环节。计划重试时间未到的消息不计积压 |
| AI 暂停且无人接手 | 因生成或投递异常暂停，当前没有接待人。满 60 秒标红 | 先核对原话与最近回复。原消息送达或已读可解除对应的投递暂停。人工确认只恢复后续接待，保留原问题和原发送结果 |

人工接手、停联、许可待核实或另有冲突事项时不可自动恢复。发送结果未确认时，仅模拟模式可以用审核通过的新来信验证恢复。实际发送模式下，客户再次来信不能证明前一条已经送达。历史记录没有采集到的请求证据保持缺失。

### V3 咨询覆盖提测清单

使用虚构访客和号码，模拟 WhatsApp、邮件和 Meta 等外部投递。对照原会话、V3 记录和监控状态逐项核对。

|路径|操作|通过标准|
|---|---|---|
|官网 Chat 新会话|让两个虚构访客分别只发问候、明确询问 HSK 班次或报名。|两个会话分别写入 V3。问候显示「已判断为非有效咨询」，课程需求显示有效咨询。|
|WhatsApp API 新会话|模拟两种客户来信，分别为简单问候、询问课程或报名。|回调去重后，V3 记录按原会话写入。监控分别显示对应判断。|
|官网 Chat、WhatsApp API 的旧会话各一段|准备有历史消息、尚无 V3 记录且处于 AI 自动接待的会话，先查初始状态，再让客户在同一会话发送一条新的有效咨询。|处理前显示「缺少 V3 记录」。处理后沿用原会话写入 V3，判断依据和时间来自新来信。该来信晚于首条来信 7 天时，「截至当前」可显示有效咨询，原会话的 7 天内结果保持原有口径。|
|缺失、明确非有效、尚未确认和已核验订单并存|用监控筛选、柱段下钻和原会话入口核对四种记录，另模拟一次无可用模型判断。|缺失和明确非有效分别统计，可进入原会话。已有 V3 记录但 AI 判断仍待确认时显示「尚未确认有效咨询」。已有明确来源的报名和核款结果照常显示。|
|去重与外发边界|重复投递同一条新来信，检查客户、订单和回传任务。|同一会话只保留一份 V3 咨询记录。保留原消息和接待状态，未回填老消息、未补发旧事件。|

## WhatsApp 首次回复与回调耗时

| Prometheus 名 | OTel 名 | 类型 | 单位 | 标签 | 统计范围 |
|---|---|---|---|---|---|
| `uper_wa_webhook_response_seconds_{bucket,sum,count}` | `uper.wa.webhook.response.seconds` | 直方图 | s | `outcome` | POST 进入路由到响应完成或提前断开，每个请求记录一次 |
| `uper_wa_webhook_transaction_seconds_{bucket,sum,count}` | `uper.wa.webhook.transaction.seconds` | 直方图 | s | `outcome` | 事务调用开始到返回，含获取连接和提交。在异常路径测到错误响应或断开为止 |
| `uper_wa_webhook_phase_seconds_{bucket,sum,count}` | `uper.wa.webhook.phase.seconds` | 直方图 | s | `stage` | 同一请求中同名阶段累计耗时，含读取请求体、校验、去重、客户身份锁调用和提交等 |

`outcome` 区分正常、重复、错误、提前断开（`ok / duplicate / error / aborted`）。在响应直方图中用 0.25 秒和 1 秒桶观察分布。慢请求（至少 1 秒）、错误和断开可查 `whatsapp.webhook.timing` 日志。`transaction` 阶段仅包括进入数据库回调前的等待。`identity_lock` 包含数据库往返，单凭耗时无法证明已获锁。应用响应完成时间无法推断 Meta 收到响应的时刻。

咨询运营监控的「流量与接待 → 消息与回复」以会话的首次非表情来信时间筛选，同秒按消息 ID 排序。广告直达要求这条消息自身带广告来源。按当前关联回复 ID、环境、会话核对 AI 回复，无关联时仅列出来信证据。抵达用 POST 入口时间。AI 生成包括上下文准备，发送取最后一次请求。送达取原始 delivered 回执最早的事件时刻。只读回执能证明已送达，但无法还原送达时间。每个阶段只统计可核对且时间顺序有效的样本。Meta 事件为秒精度，可能无法计算同秒内的局部耗时。没有历史回填。

来信抵达延迟满 10 秒提示，满 30 秒优先核查。已接收或已发出但没有送达或已读回执满 60 秒提示，满 300 秒优先核查。等待从最后请求结束起算，旧记录缺失时依次采用领取时间、创建时间估算。所选时段的回执提醒统计出站消息，首询表按入站消息筛选，散点图反映会话当前待核对状态。上述提示只用于查看，不改变消息发送、重试或接手规则。

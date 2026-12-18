# prod · 销售手工录入展示依赖

生产尚未核实。发布前按已批准的生产版本只读核对实际角色、客户和商机数据，记录回退镜像。禁止用测试场景写入真实客户。

增量配置、环境变量、DDL 及一次性 DML 均无。无需新增后台开关、配置外发服务或执行 SQL。

| 展示条件和入口 | 既有来源 | 条件不满足时 |
| --- | --- | --- |
| 系统管理的员工与角色权限决定「客户跟进 › 录入客户」是否可见 | crm_users.id、active、roles 及 access_roles.id、enabled、config。需具备本人的 crm.own、crm.read、crm.write、crm.followup | 不显示按钮，服务端拒绝越权访问。不要为验收修改实际权限 |
| 客户跟进中的姓名、编号、负责人、来源和历史 | portal_leads.id、business_number 和 profile 中的 fullName、whatsapp、email、owner、identityLifecycle、identityMergedInto、contactArrangement、entryPoint、manualIntake、followUpLogs。identity_candidates.decision 参与身份保护 | 无匹配才可新建。无法唯一确认或无权追加时禁止写入。来源说明为空时不展示该行 |
| 运营日历与编号 | portal_settings 中 id 为 sla 的 value.timezone，lead_daily_counters.business_date 和 last_value | 沿用既有 Asia/Jakarta 时区缺省。编号生成失败回滚。具体联系时刻使用浏览器当地时间 |
| 商机关联与回执 | 报名管理的 enrollment_opportunities.lead_id、level、revision、learner_name、sales_stage，enrollment_customer_records.opportunity_id、record_id、kind 及 enrollment_orders.state。crm_operations.actor、request_id、result | 没选级别时不建商机，同级唯一须确认同一学员，多笔时不自动关联。未开放商机写入的环境仅可记录客户与沟通。查重失败禁止保存。结果未知先查原回执 |
| 历史、任务与后续处理 | 客户跟进中的 crm_facts.kind、data，followup_tasks.kind、status，notification_jobs.state，crm_ai_extractions.status 及 portal_audit.action、data | 无首联任务不新增任务，无原文不排提取任务。录入本身不发客户消息 |

验收时核对权限显示、新客仅沟通、新客带商机、本人老客同级复用、跨负责人阻止，以及保存后保留列表、原始时间与来源。检查既有首次联系任务与对应待发提醒的影响。回退时恢复本环境前一版本的前后端，保留全部业务数据和操作记录，不改配置，不重放消息。

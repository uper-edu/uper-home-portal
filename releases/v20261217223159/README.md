# WhatsApp 首次获客

不改表结构、环境变量和凭证。各环境核对 config.md。应用启动和部署均不执行历史修正。

## 一次性历史复核

只处理切换前、缺少消息 Dataset 或 Page、从未尝试发送的 LeadSubmitted。正式环境仅处理 live，开发和测试仅处理 test_events。需要 MySQL 8 v20、WhatsApp、统一咨询、Meta 回传和现有 AI 配置。

1. 先核实数据库、切换时刻、原广告预填文案、当前消息 Dataset 和 Page。预填文案可重复传入，按完整消息比对。对历史开场来源有疑问的记录先留待人工确认。不要把今天的模板当作全部旧广告的模板。
2. 在对应版本源码目录运行下列命令。日期用实际切换时间的 UTC 值。默认只读，不调用 Meta，不发消息。除纯预填外，复核会把对话交给本环境已配置的 AI，有模型费用。仅在获准的数据范围内执行，可指定单个事件。

   ```sh
   node --import tsx scripts/whatsapp-lead-history.mts --env dev --database uper_local_crm --before <UTC时间Z> --prefill "Hi" --prefill "Hello! Can I get more info on this?"
   ```

3. 依据输出的事件、消息编号与原始对话核对。确认无咨询的 release 只移除错误的获客占位及未发事件，客户、原话、咨询历史保留。真实咨询按首次证据时间判断，expired 只留历史，queue 将按原事件编号和时间加入队列。protected、review、configuration 不生成 SQL。已合并、存在其他渠道获客、无法判定、非文字或长对话均保守跳过。
4. 单条生成时加 `--event <事件ID> --sql <新私有文件>`。再次核对该次 AI 结果和证据，生成文件内含审批对象与对应环境的手工 SQL，不提交 Git。备份相关事件和获客行。核对目标库和审批后，才可用独立 MySQL 客户端遇错即停执行该文件。不要单独运行无输入的模板。queue 提交后现有投递进程就可能发出，需先获得补报授权。
5. applied_event 为空表示条件变化或已处理，重新核对。检查 portal_audit 的 whatsapp.lead_history、获客行及事件状态。重复执行不应再产生变更。失败先 ROLLBACK 并断开连接。提交后回退需另行批准，核实无新获客及任何投递尝试后按备份仅恢复本条，已发送或结果未知不得重放。应用可独立回退。

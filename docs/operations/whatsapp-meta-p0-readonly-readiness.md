# WhatsApp / Chat 真实Meta归因：只读核查准备

本清单只准备核查，不执行事件发送、历史重放、资产关联或Token更新。开发测试Dataset为`1636263164937261`；当前实际App、WABA、Page和API版本从目标环境的集成配置只读取得，不能沿用聊天里的旧编号当作已核实状态。生产Dataset独立，不参与本轮。

## 要返回的结果

| 核查项 | 只读操作 | 返回内容 |
| --- | --- | --- |
| 环境及代码 | 读取`/api/version`与集成配置页面 | 环境、前后端buildId、源码指纹、是否一致；不得返回凭证明文 |
| 账号和号码 | 系统设置→集成配置→WhatsApp | App/WABA/Phone Number/Page/Dataset ID、显示号码、API版本、测试代码是否存在、发送模式及配置版本 |
| Token权限 | 在Meta已有工具中查看Token有效性、App归属和授权范围；不重新生成 | 是否有效、到期信息、是否具备对应资产及`whatsapp_business_management`、`whatsapp_business_manage_events`；不导出Token |
| WABA直接关系 | `GET /{WABA_ID}/dataset`，使用已配置API版本 | 返回Dataset ID、HTTP状态、Meta trace ID或脱敏错误码；对照现有测试Dataset |
| Page关系 | Events Manager与Business Settings中只读查看Page和Dataset关系 | Page关联ID及截图；Page关联正常不能代替WABA关系证据 |
| 消息回调 | 只读查看现有App订阅、目标URL和历史回调结果 | 是否订阅messages、回调域名属于哪个环境、已有接收成功/失败及时间；不切回调、不调用测试发送 |
| 真实广告入口 | 投放同事提供已有广告的预览和落地配置 | 广告/广告组/广告账户及号码是否一致、来源类型；此步不新建/改广告，不触发点击验收 |
| 现有事件样本 | CRM客户会话→诊断与回传，仅查看已有记录 | 原咨询到资格/订单/成交事实、event_id、原始时间、实际action_source、状态和脱敏原因 |
| 匹配快照 | 只读检查同主体字段是否存在及来历 | em/ph仅报告有无与规范化校验结果；ctwa_clid只报告有无和原referral引用，不导出值；不带员工IP/UA |
| Meta接收层次 | Events Manager已有样本与接口结果逐笔对照 | 已入队/模拟/接口接受/拒绝/结果未知/Processed/广告归因分别标记；查不到就标待验 |
| PageView去重 | 查看已有浏览器与服务器样本及去重面板 | 同事实的event_name/event_id能否配对、平台实际去重结果；无可见样本不能凭汇总数量下结论 |

接口只允许GET。**不得把`POST /{WABA_ID}/dataset`当检查接口**：官方说明该操作可能创建或返回关联Dataset。遇到关系空值、权限不足或目标不一致，只记录原因和建议，不自动创建、重绑或扩大权限。

## 待将来单独授权的真实闭环

1. 用受控真实广告产生一次新点击与新课程咨询，保留实际referral；合成ctwa不能替代。
2. 客服问候不回传有效Lead；新有效咨询按真实资格与匹配条件只产生一次获客事实。
3. 若实际回到网页报名，网站申请、订单和足额成交仍按真实website位置处理；不因有ctwa就镜像消息Purchase。后台直接建单/独立项目按实际other处理。
4. 把内部事实、请求、API接受、Meta Processed及广告报表分层对应。接口接受不是归因成功。
5. 部分款、凭证、重复核验、补联系方式和恢复订单均不能制造第二次获客或同一成交的第二个Purchase。结果未知不重发。

本轮没有执行这些真实发送步骤。后续执行前确认Dataset、测试代码、接收范围、事件数量与真实广告点击授权；不补发旧事实来补齐证据。

## 脱敏核查回执

```text
环境 / buildId / 读取时间：
App / WABA / Phone Number / Page / Dataset ID：
凭证有效性 / 权限 / 资产范围（不含Token）：
WABA GET dataset：HTTP状态 / Dataset ID / trace ID / 脱敏错误：
Page关系 / 回调所属环境：
样本内部ID / event_id / 原发生时间 / 实际成交位置：
ctwa有无及原referral引用 / 匹配字段有无及同主体核查：
CRM状态 / Meta接受 / Processed / 归因（逐层）：
PageView样本配对与实际去重证据：
缺项 / 原因 / 建议 / 仍需授权的动作：
确认本次：零配置修改、零新事件、零旧事件重放。
```

依据：[Meta Business Messaging CAPI接入说明](https://developers.facebook.com/documentation/ads-commerce/conversions-api/business-messaging)。官方示例版本不是改本系统API版本的授权；接口参数按当前配置版本核对。

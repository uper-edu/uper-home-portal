# 报名待验证客户与提交意向

实现核对基线为 `caeac593`；报名待验证实现已进入main，并完成公司test的定向验证。本次同步Bible及操作文档，不更新运行服务、不执行SQL、不发送事件。生产发布与配置由另行授权的流程执行，不能由本地或test状态推断。

## 业务边界

用户填写完整报名资料并主动提交才保存待验证客户及报名意向：通常是点击「验证邮箱并继续」，已有有效邮箱会话直接报名也经过同一保存步骤。浏览、输入和「我的报名」登录验证码不触发预登记。CRM 客户页统一展示待验证记录；底层独立保存，避免未验证资料进入原客户分配、销售 SLA、评级和有效新增客户统计。

待验证客户与报名意向是两层：完全相同的待验证联系方式仅作临时归组，同一客户可有多个班次意向。此归组不是身份核实。验证后沿用原有本人报名复用、代报名和身份冲突检查，关联已有客户或建立正式客户，不能凭单个邮箱或号码强行合并。旧客户的资料、归属、首次来源和历史 Lead 不被覆盖。

「邮箱待验证」与「身份待核对」分别记录。用户已批准：本轮只标记验证超时，不自动清理资料。验证码有效期与24小时观察窗不等于资料删除期限。

## 事件与事务

1. 预登记和 SubmitApplication 入队在同一事务提交。只有保存成功的意向才能产生事件；重发验证码不产生新意向或新事件。
2. 邮件发送在保存后执行，接受、明确拒绝、结果未知分别留痕，不以SMTP接受声明进入收件箱。
3. 验证结果必须绑定本次访客、地址、验证码挑战及报名意向。旧验证码不能验证修改后的地址。已有有效邮箱会话也必须经过同一服务端身份关联。
4. 首次满足邮箱验证且身份无冲突的正式客户产生一次Lead；先保存待验证记录不能让Lead漏报。咨询登记的现有Lead规则不因本版自动改变。
5. 建单仍沿用现有报名及身份保护规则，创建或复用商机，产生一次InitiateCheckout。身份待核对不擅自改变现有订单受理规则。Purchase保持首次足额财务核验口径。
6. SubmitApplication只带真实浏览器匹配资料和服务器读取的课程快照；不发送未验证的邮箱em、电话ph或由此生成的external_id，也不带金额value／currency。action_source为website。未配置Meta时不建立事件队列；有配置但缺少User agent或有效fbc／fbp／公网IP时留为未满足条件，不影响CRM保存。完整字段见[Bible说明](marketing-crm-playbook.md)及[Meta操作说明](../operations/meta-conversions.md)。
7. SubmitApplication使用 `intent:<意向ID>` 业务键，按环境、事件名和业务键生成稳定事件ID。同一访客同一请求或24小时内相同内容复用意向；换班、改资料或后续申请可能产生新意向，旧意向可标记已替换但不撤销历史事件。每项事件有自身稳定业务键和数据库唯一约束。未知投递不自动重放，保留现有发送诊断与环境隔离。

## 页面与分析

CRM → 客户 → 邮箱待验证（数量）。名单和详情展示资料、班次、来源证据、首次和最近提交、发送状态、重发次数、邮箱验证与身份结果、关联客户/商机/订单、对应Meta事件。仅显示当前账号权限内的数据；不提供员工代替客户完成邮箱验证的按钮。

经营看板 → 获客与转化 → 报名提交与邮箱验证，提供由CRM数据库事实驱动的报名提交队列与同批转化分析。意向次数、去重访客、客户人数、订单数分别计量；区分当期发生量和按首次提交日期追踪的后续转化。24小时观察窗尚未结束时不直接标记流失。看板支持来源、Campaign／Ad Set／Ad、课程级别／班型和邮箱服务商分组并下钻；名单另可按发送结果筛选。未知服务商或来源不猜测。

浏览GA报表与CRM事务事实不混为同一批漏斗；Meta接受、匹配、广告归因分别解释。正式实现复用管理端共享控件、颜色、记录侧栏及使用者当地时间显示。固定文案同步三语，实际页面验收范围为中文电脑端。

## 授权与验收

本次已批准临时3100与独立Unix socket MySQL、虚构资料及所有外发截获模拟；不复制真实发送凭证。保护原3000、4000、BCA改动、test和生产。隔离验证完毕删除临时环境。

本地3000已按单独授权完成备份、手工增量SQL和只读页面验收。公司test及生产的SQL执行仍须分别核对对象、备份及当次授权。SQL单独手动运行，无外键、无启动迁移、无历史回填或事件补发。交付dev/test/prod增量与完整SQL及回退说明。

验收覆盖重复点击/重发/刷新/多标签页并发、地址修正、旧挑战与跨访客隔离、已有客户与代报名、身份核对/合并、无重复Lead/订单/商机、发送失败/未知、事务回滚及看板权限/口径。模拟通过不宣称Meta真实接收或广告效果通过。Windows/Linux未实测时如实标注。

后续DEV/TEST实测已有一笔真实报名SubmitApplication逐笔显示Processed；先前“尚未确认”保留为历史阶段，不再作为当前结论。其他API接受但附测试会话警告的记录仍须分别核对，不能由这一笔推断全部事件、真实用户匹配或生产广告归因。连接诊断不能代替真实报名事件验收；本次文档修订没有重发旧事件或发送新事件。

## 排查邮箱验证卡点

1. 从同一提交日期范围的验证率与未验证意向开始，区分人数、访客数和意向次数；已替换意向不计当前漏斗。24小时内尚在观察，不直接判流失。
2. 按邮箱服务商分组并下钻名单，打开意向详情看进度。Rejected是明确拒绝；Unknown须先核对原发送结果；Accepted只说明服务商接受，不证明进入收件箱。
3. 对已接受但未验证的用户，销售可依现有权限人工核对邮箱地址，指导查看垃圾箱或由用户重发。邮箱已验证而身份未就绪时走原身份核对流程，不反复发验证码。
4. 发送方侧核对SPF、自有域名DKIM与DMARC，并用同一发件账号、同一收件服务商复测。不同服务商的一封认证通过邮件不能证明iCloud垃圾箱问题已经解决。

已有有效邮箱会话可直接继续，0次发送／Not requested可以正常出现。当前验证耗时中位数包含会话复用，未单列纯验证码等待。不要用Meta的SubmitApplication总量减Lead总量计算邮件流失。

名单支持人工查看和联系；自动销售分配、跟进任务／结果／下次联系时间、5／15／30分钟分层、P90、阈值预警与销售挽回率均未实现。本轮只标记超时，不自动清理资料。

### Internal Lark notification after verification

Successful enrollment email verification uses the shared CRM notification system. A first eligible customer gets one enriched `lead.created` card containing its verified enrollment intent. An existing customer or an identity-review case gets `enrollment.email_verified`, once per truly OTP-verified intent. An existing verified session and login-only OTP do not create that notice. Identity-review wording does not imply the customer has become valid or that a Meta Lead was emitted. The intent remains accessible through the card's authenticated CRM link. New orders and new proofs use separate `enrollment.order_created` / `enrollment.proof_received` milestones; see [Lark notice definitions](lark-notifications.md#enrollment-operational-notices). No historical notifications are replayed.

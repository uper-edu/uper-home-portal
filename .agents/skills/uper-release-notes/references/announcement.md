# UPER 三语发布通告与业务详情写作标准

## 同一批事实，三种阅读场景

先按代码差异整理业务事实。为每项变化记录受影响团队、原有行为、新行为、使用条件、入口、结果、异常处理及证据。先核实是否已在目标环境生效。对照明细和通告逐项打勾，合并同类变化时保留会改变判断的条件。技术重构只写有证据的用户影响。

1. 首页帮助快速查找版本。每个主题用一句话。
2. 工作群通告是可独立执行的发布说明。读者只收到其中一种语言也能开展工作。涉及金额、资格、权限或时限的规则就在动作旁边。只读变化说明如何解读结果，确实无需操作时说清谁会看到什么变化。
3. 详情页是工作参考。补充具体路径、操作顺序、业务场景、常见例外、排查方法和团队间的衔接。关键规则在通告和详情中都要出现。

## 群通告的成稿结构

每个 `announcement.<语言>.md` 从导语开始写到整体影响结束。标题、日期、末尾引导语和正式链接由生成器补齐。下方英文样稿展示完整阅读效果，写入正文时省掉第一行标题。三种语言各自完整，直接复制其中一段即可转发。

- 导语用一两句话点出本次解决的业务问题和最重要的变化，突出关键词。
- 用 `### 1. …` 连续编号。按业务任务分组，顺序体现优先级。章节数由真实变更决定。一个小修复可以只有一节，跨团队版本要覆盖每条有影响的业务路径。
- 每节使用短段落和项目符号。优先采用 `- **动作或结果** – 具体场景、操作和结果`。复杂变化写清入口、条件、例外和下一步，必要时给一个能帮助判断的对比例子。避免只有功能名、抽象好处或“详见链接”。
- 在最重要的章节后写出具体业务价值，解释哪个团队能据此作什么决定。用独立一行 `---` 分隔结尾，最后一段总结对各团队工作的整体影响。读者能在手机上分段扫读，群通告不用宽表格。
- 遇到长版本，先删套话、重复背景和内部实现，再合并相近主题。保留每项重要变化和必要条件。若目标渠道有字数限制，提供按语言或章节拆分的可转发稿，保留完整原稿。

## 英文通告范例

以下展示 12 月 18 日这一类更新的写法。每次按当版事实重写主题、例子和结论。涉及生产的措辞仅用于已核实的生产发布，测试稿标出测试环境和开放范围，单独交付。

```markdown
# UPER Production Release · December 18, 2026

This release makes it easier for Sales to **record customer conversations**, helps teams **identify genuine interest in a course**, and gives Marketing a clearer view of **which leads reach Meta**.

### 1. Customer Records and Sales Follow-Up

- **Capture a conversation in one place** – Open CRM → Customer follow-up → Record customer. After a call, save the customer’s details and what you discussed. If you know the course level, you can link the conversation to a sales opportunity in the same form.
- **Check for an existing record** – Confirm the customer’s name and ID before linking a match. If a parent is asking about a different child, select **No opportunity** and save the conversation first.
- **Keep response times accurate** – For a referral you haven’t contacted yet, choose **Profile or internal note only**. Only a real conversation counts as first contact. Conversations with an unknown date or a date before the profile was created are excluded from response-time calculations.

### 2. Which WhatsApp Inquiries Count as Leads?

- **Respond to greetings as usual** – A customer who sends only the ad’s prefilled “Hi” still gets help. Wait for a specific question before treating the inquiry as a qualified lead.
- **Recognize interest in the first message** – “How much is the HSK 2 evening class?” can qualify right away, even if you don’t know the student’s name yet.
- **Count each customer once** – Once the customer’s identity is confirmed, only the first qualifying inquiry across website chat and WhatsApp counts toward new customer acquisition. Records awaiting verification stay pending.

### 3. Tracking Conversions in Meta Ads

- **Match the wording in live ads** – When the prefilled message changes, ask an administrator to update the matching text in CRM under System management → Integrations → WhatsApp → Messaging conversions. Update the ad itself in Meta separately.
- **Check delivery separately** – A lead can qualify in CRM before Meta receives the event. Check Meta’s receipt before including the event in your delivery totals. Review older records individually before resubmitting them.

**Business value:** Marketing can tell whether a gap in reported conversions comes from how leads qualify or how events reach Meta. That distinction matters when comparing campaign costs.

### 4. Fewer Repeat Questions for Students

- **Keep track of existing requests** – When students resubmit the same request for an advisor, an appointment, or enrollment in website chat, they see its current status. If an advisor is already due to follow up, students can wait for that call or message.

---

**Overall business impact:** Sales can pick up a conversation without creating a second record. Managers can interpret first-contact times more accurately, and Marketing can compare qualified leads with the events Meta actually received.

```

## 详情页的业务说明结构

参考“从客户来源追踪到报名和首次付费”的写法。用一条业务路径串起多个功能，先交代为什么值得关注，再告诉团队怎么使用。

1. **标题与范围**。首行 `# UPER … 更新说明` 或本地化业务标题。下一行指出具体业务路径，列明本版日期、适用团队和实际环境。测试结果、模拟示例与生产事实分开标明。确认发布后才对外宣称上线。
2. **本次更新的核心价值**。从团队以往遇到的具体困难写起，说明现在可以做出的判断。为每个实际受影响的团队各写一项能执行的动作。证据只支持当前行为时直接描写当前行为。
3. **主要功能更新**。使用编号小节。写清谁有权限、从哪个菜单进入、选择什么、保存或筛选后看到什么、如何判断结果、遇到限制怎么办。每个重要功能都把业务价值落到下一步决定。操作标签取自当版各语言界面，链接只用已验证且适合公开的目标环境地址。
4. **从数据到行动**。涉及报表时，核对人次与人数、去重范围、时间窗口、分母、缺失数据、退款影响和金额可见权限。涉及流程时，核对状态、时间、费用、旧数据和重试。只写与当版有关的条件。可用“团队｜可以采取的行动”或“客户群体｜建议跟进”两列表格。
5. **现实场景与例外**。示例应能说明读者容易做错的决定。比如同一客户先通过官网询课、后到 WhatsApp 询价，说明销售如何继续接待、市场如何计数。模拟数字必须注明来源与性质。未经核实的路径、指标、生产开关和效果数字一律删去。

## 同一项变化在通告和详情中怎么写

以下用跨渠道询课示范信息密度。写作时用本次实际规则替换场景。

**群通告示例**

### 2. 同一客户从官网转到 WhatsApp，销售如何接待、市场如何计数？

- **销售继续跟进。** 客户在官网问过 HSK 2，随后在 WhatsApp 询问晚班学费。先核对客户身份和已有沟通记录，再接着回答费用问题。若家长这次替另一个孩子咨询，请先确认学员，再关联商机。
- **市场按首次有效询课计数。** 同一已确认客户跨渠道询课只计一次获客。身份待核实时暂缓计数。核对广告数据时，还需单独查看 Meta 是否收到转化事件。

**业务价值**　销售可以接着上次对话推荐课程，市场也能分清新增客户和已有客户的再次咨询。

**详情页进一步展开的示例**

假设一位家长周一在官网询问 HSK 2 晚班费用，周二点开广告，在 WhatsApp 发来预填的“Hi”，随后又询问开课日期。核对时，请分别看客户身份、实际需求和广告回传结果。

| 团队 | 如何判断和处理 |
| --- | --- |
| 销售 | 先正常回应问候。确认是上次咨询的学员后，直接回答开课日期。若涉及另一名孩子，先保存沟通，待核对后再关联商机。 |
| 市场 | 双方身份已匹配且周一已达到有效询课标准时，获客归入首次有效询课。周二的问候和追问均不重复计算新客户。 |
| 运营 | 若 CRM 已计入获客而 Meta 尚未确认接收，先核对回传条件和接收记录。历史事件逐条复核后再决定是否补发。 |

## 三语编辑与审稿

- **英文**。从事实表直接写给英语工作环境中的同事，采用清晰的美式商务英语。让实际执行者作主语，优先用 record a call、link an opportunity、verify a payment、compare campaign costs。写 “Sales can log a call and update the customer’s record in one form.”，避开 “Realize the optimization of customer information entry.”。使用 inquiry、enrollment、advisor 等一致拼写，引用界面时保留其原文。用自然动词替换名词堆叠，删掉空泛的 seamless、empower、comprehensively optimize。单独朗读英文，检查搭配、冠词、时态和代词指向。
- **印尼语**。按印尼本土职场习惯独立表达。可写 “Setelah menelepon pelanggan, catat hasil percakapan dan perbarui data pelanggan dalam satu formulir.”。使用 tim penjualan、biaya kursus、bukti pembayaran 等自然用语。日期如 18 Desember 2026，金额如 Rp150.000。按情境使用 Anda 或直接祈使句。
- **中文**。用具体入口和动作说明变化。例如“接完电话后，销售可以在同一张表里更新客户资料、记下沟通内容。意向级别明确后，再关联商机。”
- **交叉验收**。逐语遮住链接，模拟第一天值班的同事，回答“谁受影响、何时适用、从哪里开始、怎样处理、什么算成功、遇到例外怎么办”。再对照代码和另外两语检查否定、范围、数字、日期、权限、状态和收费条件。将预期收益表述为有依据的用途，只有实测数据支持时才宣称效果已实现。

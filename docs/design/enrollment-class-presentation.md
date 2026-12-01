# 班次名称与辅助信息

具体班次显示名统一由 `enrollmentClassTitle` 生成：级别、班型、首课月日。例如 `HSK1 · 标准班 · 12月3日` / `HSK1 · Standard · 3 Dec`。标题不含教师、时段类别、时钟或 Batch。课程名、模板名、班次 ID、内部 Batch 分配和业务规则保持原有含义。

短标题不随当前年份变化。完整年份、时间和班次时区在详情、订单、通知及选择项中呈现；同日多班使用 `enrollmentClassOptionLabel` 的完整日期时间配合课表选择，关联仍使用 ID，不能根据显示名去重。无首课日期的历史记录只显示已知级别和班型，不能编造日期或教师类型。通用班型报价使用 `enrollmentCourseTitle`，不带某个代表班次的日期。

公开选课与 Chat 卡片顺序：短标题及右侧的独立中国教师标识（不显示印尼教师类型）；完整周课表；课次与每节时长；人数与余位同一行；价格与操作同一行；原价与优惠同一行。中国外教 / Chinese Teacher 用蓝色标识；其他教师信息独立于标题。保留完整 Chinese Teacher，窄屏空间不足时允许标题自然折行；课表可自然折行。具体日期按班次时区呈现，普通 CRM 事件仍按使用者当地时间。

## 覆盖范围

| 链路 | 入口和实现 | 验证重点 |
| --- | --- | --- |
| 公开选课、预览和详情 | Enrollment / EnrollmentClassPreview | 三语、窄屏、余位状态、人数和费用、完整周课表 |
| 报名及协助报名 | EnrollmentApplication / EnrollmentAssistance / enrollmentApplication | 本人和代填、报价快照、缺字段、不改变建单和归因 |
| 付款与我的报名 | EnrollmentPayment / EnrollmentOrderResult / EnrollmentApplication | 待付、凭证、部分到账、成功、已截止班次保留班型 |
| 候补、需求匹配、转班与退款 | EnrollmentOrderAftercare / enrollmentInterests / enrollmentResolution | 同日多班、跨年、原班与目标班时区、权限与拒绝 |
| Chat 卡片、比较和文字引用 | ChatEnrollmentGuide / chatEnrollment / enrollmentCatalog | 总开关关闭时不泄露班次、保留历史 Batch 引用解析 |
| 教务与 CRM | CrmEnrollmentClasses / Management / Assistance / ContactLink / Opportunities | 标题、独立教师、搜索、选择项、报名截止排序和状态 |
| 财务、售后、通知详情 | CrmEnrollmentFinance / Resolution / NoticeTarget | 完整班次时间、班型、教师标识、原有权限与金额 |
| 看板与教师结算 | CrmOperationsDashboard / CrmTeacherSettlements / salesWallboard | 班次时区、日期、独立教师、结算规则不变 |
| 新通知 | enrollmentEmail / Notices / TransferOffers / enrollmentConsultationCopy | 原班与目标班、三语、HTML 转义、WhatsApp 预填、Lark 文本 |

不迁移、不回填历史数据，不重写已生成的邮件或通知，不重放外发。开发验证在本地 3000；截图区分真实页面与合成模板。完整自动化检查及相关系统流程验收分别报告，不能互相替代；没有实测的平台与范围明确标注。

报名详情的状态标签与字段值共用第二列并左对齐。付款页标题下的信息使用相同的字段名／值布局，完整首课时间和付款截止日期分别格式化，避免重复时钟。

班次详情的授课教师一行：第二列左侧显示教师姓名，姓名缺失显示「待确认」；教师类型作为独立标识放在同一行最右侧，不占用姓名位置。

目录卡片的中国教师标识紧接标题，右端保留进入详情的箭头；标题、标识与箭头属于同一个链接，避免重复键盘焦点。窄屏空间不足时标识完整换行，不省略文字。

「我的报名」列表同样把中国教师标识紧接班次标题并左对齐，链接箭头保留在右端，不显示印尼教师类型；学员姓名独立保留在信息行。报名、历史、候补、一对一约课与协助报名卡片使用相同标题标识样式，未知类型不推断。

「我的报名」的具体课程卡片在状态栏之后固定按四行组织：班次标题与独立中国教师标识、完整首课日期时间及班次时区、按付款状态显示的金额及适用付款截止、学员姓名。待核验、暂停付款等提示置于这四行之后。候补未建单时使用「参考学费」，缺少金额或首课时间明确待确认／待安排；尚未匹配的普通选课需求不编造课程信息。

列表金额：待付款用「应付金额 / Amount due」，部分到账用「剩余应付 / Balance due」，未核实金额保留「预计」或待确认；已付清用「已付清 / Paid」及本单已结清学费，历史终止单用「订单总额 / Order total」。付款期限与金额在第三行一起显示；部分到账的余款沿用原订单的同一个付款截止时间，不产生新期限；列表显示原截止，补款付款页使用同一倒计时，服务端在截止后停止新补款入口，已核实到账及已有付款凭证保留。过期原因仅在状态栏显示，列表不重复「付款凭证未按时提交」。

报名详情与付款凭证页的中国教师类型标识保留在独立「授课教师」字段，不放到课程标题旁；印尼教师类型不显示。具名授课教师仍作为姓名字段保留，待安排的约课不以教师类型冒充姓名。

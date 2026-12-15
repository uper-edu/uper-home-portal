# HSK 官网生产配置与验收

生产数据待核实。本批无需生产 DDL、初始化或回填 SQL。发布负责人在上线前记录目标提交、原镜像和以下核对结果。

## 页面与数据来源

| 页面 | 展示条件与数据来源 | 缺失时表现 |
| --- | --- | --- |
| 首页、HSK 介绍、教师团队、报名页课程背书 | PDF 定稿随代码发布。印尼文报名背书还提及部分班次由北语前教师授课，运营需核实实际安排 | 固定文案始终显示 |
| `/hsk/1` 至 `/hsk/4`、`/enrollment` | 印尼文名称由代码映射。标准班 `standard` 对应 Standar，小班 `small` 对应 Kelas Kecil，一对一 `one-on-one` 对应 Kelas privat。实际班次看 `enrollment_classes.data.format`，私教看预约课程入口 | 等级页保留班型说明，实际可选项取决于在售课程 |
| B6 报名列表、B7 班次详情 | 班次已发布且开放招生、未过截止时间，关联 `crm_courses.value.active=true`。`enrollment_classes.data.teacherId` 匹配 `portal_settings.id` 的 `faculty:profile:<教师ID>`。档案 `value` 中 `id` 须匹配、`revision` 有效、`active=true` | 班次未开放时无法从列表进入。档案缺失、停用或关联错误时隐藏北语标识与简介 |

## 教务与 CRM 管理员

1. 按生产排课核对教师姓名、班次关联、北语任教经历和允许公开的范围。记录原有设置以便回退。授权作用于此教师关联的所有班次和语言。
2. 在 CRM → 教师档案 → 北语经历与官网展示中按实际授权保存。`portal_settings.value.website.status` 控制以下展示。

| 授权状态 | B6 徽标与 B7 教师背景 | B7 关于老师 |
| --- | --- | --- |
| 缺失、`unknown`、`none`、`verified`（含已核实但未授权） | 隐藏 | 隐藏 |
| `badge` 已核实并授权公开任教经历 | 显示 | 隐藏 |
| `bio` 已核实并授权公开任教经历及简介 | 显示 | 以真实姓名和 `website.years` 生成三语简介。年限为 1–100 的整数，缺失时隐藏简介 |

## 发布验证与回退

- 发布前由教务确认授权名单。发布后只读检查 `/api/enrollment/classes?view=summary` 中的 `formerBlcu` 和 `/api/enrollment/classes?classId=<班次ID>` 中的 `teacher`、`formerBlcu`、`teacherIntro`。记录核验时间、班次数、授权展示数和待核实项。
- 切换中、英、印尼文，对照已授权和未授权班次。列表核对徽标，详情核对授课教师下方的背景行及「关于老师」。缺少已授权样本时将正向验收标为待验证。
- 展示有误时，CRM 管理员按最新授权恢复原设置或收回公开权限，刷新列表及详情复核。代码回退时恢复原镜像，并独立核对已保存的教师档案。

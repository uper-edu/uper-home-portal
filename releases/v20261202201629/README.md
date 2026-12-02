# v20261202201629：报名新建客户补记首次活动来源

分支：`fix/20261202201629-enrollment-first-touch`（基于 `origin/main` 62559c8）

## 变更摘要

- 问题：学员自助报名新建的 CRM 客户，没有写入首次获客来源。订单本身已核实来自某个推广链接，但活动「结果与客户」上半部分（按首次活动归因统计的已登记客户、报名、收款）和运营看板「按首次获客来源」都把这些客户算作 0 或「来源未确认」，与按订单来源统计的下半部分不一致。
- 代码：`recordEnrollmentAttribution` 记录报名来源后调用 `recordEnrollmentFirstTouch`。仅当该记录是客户的第一条报名记录、客户由报名新建（`entryPoint='enrollment'`）、未合并、还没有任何首次来源，且来源已核实并能解析到同一活动时，按官网问卷登记的同一组字段写入首次来源：`campaignId`、`campaign`、`rawPromotionLinkId`、`promotionLinkId`、`promotionLinkStatus='verified'`、`promotionSnapshot`、`placement`。客户入口仍为「报名」；已有来源、已合并或来源未核实的客户保持不变。
- 存量数据：一次性 DML `v20261202202613_enrollment_first_touch_backfill.sql`，按同一条件补写已存在的报名新建客户。

## 4 维核对

1. DDL：无。
2. DML：`{dev,test,prod}/sql/increments/v20261202202613_enrollment_first_touch_backfill.sql`（三端同一文件，`full.sql` 等于该增量）。只更新符合条件客户的 `portal_leads.profile` 七个来源字段，并为每个客户写一条 `portal_audit`（`lead.first_touch_backfill`）。
3. 环境变量 / 容器：无。
4. 后台与外部配置：无。

## 执行顺序

1. 部署本版本代码（之后新建的报名客户自动写入首次来源）。代码与 SQL 互不依赖，先后均可；建议先发代码，避免补写后到发版之间又出现新的缺失客户。
2. 由获授权人员在目标库**手动**执行本环境的 `sql/full.sql`。不得挂到启动或发布步骤。

```sql
SET @uper_expected_database='<独立核对后的目标库名>';
SOURCE releases/v20261202201629/prod/sql/full.sql;
```

使用遇错即停的 MySQL 8 批处理客户端。

## 门禁

- `@uper_expected_database` 必须等于当前 `DATABASE()`；必须是 MySQL 8（非 MariaDB）。
- 结构门禁：`portal_leads`、`enrollment_customer_records`、`enrollment_record_attribution`、`campaign_promotion_index`、`trial_campaigns`、`portal_audit` 共 17 列存在，且 `trial_schema_versions` 中 version 20 为 `ready`。
- 任一门禁不满足即报错退出，不写任何数据。

## 预演与验证

- 2026-12-02 在生产库只读预演候选查询，命中 3 个客户：`20261202-001`、`20261202-003`、`20261202-004`，均来自活动 `camp-261126130053`（Test 123）的推广链接 `instagram-social-workshop-1-261126060138`。`20261202-002` 已合并到老客户 `20261126-001`，不在范围内（老客户保留自己的首次来源）。
- 执行后脚本末尾两条核对查询：
  - 核对 1 列出本文件更新的客户，应与预演名单一致；
  - 核对 2 剩余候选数，应为 0。
- 业务核对：活动「结果与客户」上半部分的已登记客户、已记录报名与下半部分按推广链接的结果一致；运营看板「按首次获客来源」不再把这些客户算作「来源未确认」。
- 可重复执行：再次执行时候选为 0，不更新、不新增审计。

## 回退

只撤销本文件写入的字段，按审计记录精确定位：

```sql
SET @uper_expected_database='<独立核对后的目标库名>';
DO CASE WHEN BINARY @uper_expected_database = BINARY DATABASE() THEN 0 ELSE JSON_EXTRACT('Verify the target database', '$') END;
START TRANSACTION;
UPDATE portal_leads l
JOIN portal_audit p ON p.action='lead.first_touch_backfill'
  AND p.data->>'$.sql'='v20261202202613_enrollment_first_touch_backfill.sql'
  AND p.data->>'$.leadId'=l.id
SET l.profile=JSON_REMOVE(l.profile,'$.campaignId','$.campaign','$.rawPromotionLinkId','$.promotionLinkId',
  '$.promotionLinkStatus','$.promotionSnapshot','$.placement')
WHERE l.profile->>'$.campaignId'=p.data->>'$.campaignId'
  AND l.profile->>'$.promotionLinkId'=p.data->>'$.promotionLinkId';
COMMIT;
```

审计记录保留，作为补写与回退的依据。代码回退即切回上一镜像；回退代码不会撤销已补写的数据。

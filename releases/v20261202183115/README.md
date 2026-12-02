# v20261202183115：报名服务开关迁出环境变量

分支：`fix/20261202183115-enrollment-service-db-switch`（基于 `origin/main` a69d692）

## 变更摘要

- 报名服务不再读取 `PORTAL_ENROLLMENT_SERVICE_ENABLED`（模板名 `UPER_PORTAL_ENROLLMENT_SERVICE_ENABLED`）。生产（`PORTAL_ENV=prod`、`PORTAL_DEPLOYMENT=production`）和公司测试（`test`、`company-trial`）按部署身份启用；本地 3000 规则不变。
- 是否接受新报名只由数据库中的业务配置决定：后台「开放课程报名」（`portal_settings.enrollment_rules.enrollmentEnabled`）、报名收款账户、招生发信就绪。关闭「开放课程报名」只停止新报名，已有订单仍可查单、付款、补交凭证和退课。
- 原因：生产 Secret 中没有该变量，报名服务在启动时整体关闭；后台已打开「开放课程报名」仍不能报名，WhatsApp 咨询也拿不到咨询编号（`POST /api/enrollment/consultation` 未注册）。按 `AGENTS.md`，业务开关不得使用环境变量，改动该功能时迁移到数据库配置。
- 生产启用后，候补空位通知和优先转班等后台维护任务随服务运行（此前因服务关闭未运行）。

## 4 维核对

1. DDL：无。
2. DML：无。使用已有的 `portal_settings.enrollment_rules`，不需要初始化或回填。
3. 环境变量 / 容器：废弃 `UPER_PORTAL_ENROLLMENT_SERVICE_ENABLED`，已从 `.env.prod.example`、`.env.test.example` 删除（`.env.dev.example` 原本没有）。无新增变量。删除说明见各环境 `config.md`。
4. 后台与外部配置：上线前在后台核对「开放课程报名」、收款账户与招生发信的目标状态，见各环境 `config.md`。

## 发布与回退

- 无 SQL，无须手工执行任何数据库操作。
- 上线前记录当前镜像作为回退点；回退即把镜像切回上一版本，上一版本没有该变量时报名服务会重新关闭。
- 上线后核对：`/api/version` 为目标提交；`GET /api/enrollment/availability` 返回 `servicing:true`，`reasons` 只剩后台业务原因或为空；`POST /api/enrollment/consultation` 不再返回 404。

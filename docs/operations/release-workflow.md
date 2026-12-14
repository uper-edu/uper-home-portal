# UPER Home Portal 开发与三环境发布标准流程

> **核心原则**：严禁在主干直接开发；有 SQL 或配置变更的版本建固定交付目录，按 `dev / test / prod` 分目录放齐各自**增量配置 + 完整 SQL + 增量 SQL**（通过数据库客户端或 MySQL MCP 手动执行，严禁应用启动自动写库）。

---

## 1. 分支管理（2 条长期 + 3 类短期）

| 分支 | 定位 | 基于哪个分支创建 | 合入目标 | 规则 |
|---|---|---|---|---|
| `main`（受保护） | 主干 / **Test 环境** | — | 验收通过后合入 `release` | 禁止直接开发；始终包含 `release` 全部提交 |
| `release`（受保护） | **Prod 生产唯一发布源** | — | — | 禁止直接开发；生产永远只用 `release` 分支，不打 Git Tag；Jenkins 直接构建 `release` 最新提交并自动滚动更新 TKE |
| `feat/YYYYMMDDHHMMSS-<desc>` | 本地新功能开发（也可直接修本版本 Bug） | `origin/main` | `main` | `<desc>` 用英文短词；时间戳与版本目录 `vYYYYMMDDHHMMSS` 一致且全局唯一；合入 `main` 后保留原分支；**仅未上生产前可继续修本版 Bug，上生产封版后只读留档，新需求另切新分支** |
| `fix/YYYYMMDDHHMMSS-<desc>`（可选） | 独立日常 Bug 修复（可合批修多单） | `origin/main` | `main` | `<desc>` 用英文短词；可选，也可直接在未封版的对应 `feat/*` 分支修复；合入 `main` 发 Test 复验结单，合并后保留原分支 |
| `hotfix/YYYYMMDDHHMMSS-<desc>` | 生产紧急修复 | **`origin/release`** | **`release` + 当天回合 `main`** | `<desc>` 用英文短词；绝不从 `main` 切；时间戳与热修版本目录 `vYYYYMMDDHHMMSS` 一致；当天回合 `main` |

> **多版本并行规则**：多个版本在各自 `feat/*` 与 `releases/v*/` 并行开发，互不干扰；**谁先上线谁先合入 `main` → Test → `release`**，未到上线周期的版本留在各自 `feat/*` 中，待上一版上线后合并最新 `origin/main` 继续开发；线上急修走 `hotfix/*` 插队发 `release` 并当天回合 `main`。

---

## 2. 版本交付目录（SQL + 配置统一归口，按环境物理隔离）

### 2.1 固定目录结构（上生产后封版只读）

```text
releases/                                      # 【统一版本交付目录】
└── vYYYYMMDDHHMMSS/                           # 与分支 feat|fix|hotfix/YYYYMMDDHHMMSS-* 一一对应（例：v20261201103000）
    ├── README.md                              # 本版本发布单（变更摘要、目标 SHA、回退镜像、5 维核对）
    ├── dev/                                   # Dev 本地 3000 交付物
    │   ├── config.md                          # Dev 本版本增量配置（仅记本版新增/变更/废弃项，严禁明文密钥）
    │   └── sql/
    │       ├── full.sql                       # Dev 本版本完整升级 SQL（同目录 increments 按时间升序拼接）
    │       └── increments/                    # Dev 本版本增量 SQL（按时间戳，本地开发不断追加）
    │           └── v<YYYYMMDDHHMMSS>_<purpose>.sql
    ├── test/                                  # Test 交付物
    │   ├── config.md                          # Test 本版本增量配置（仅记本版新增/变更/废弃项，严禁明文密钥）
    │   └── sql/
    │       ├── full.sql                       # Test 本版本完整升级 SQL（同目录 increments 按时间升序拼接）
    │       └── increments/                    # Test 本版本增量 SQL（按时间戳，支持中途单补）
    │           └── v<YYYYMMDDHHMMSS>_<purpose>.sql
    └── prod/                                  # Prod 生产交付物
        ├── config.md                          # Prod 本版本增量配置（仅记本版新增/变更/废弃项，严禁明文密钥）
        └── sql/
            ├── full.sql                       # Prod 本版本完整升级 SQL（同目录 increments 按时间升序拼接）
            └── increments/                    # Prod 本版本增量 SQL（按时间戳，支持中途单补）
                └── v<YYYYMMDDHHMMSS>_<purpose>.sql
```

> - 纯代码改动（无 SQL 且无配置变更）**无需建空 `releases/` 目录**。
> - 既有历史 SQL（`sql/v20261105220918_...` 至 `sql/v20261127101113_...`）保留在 `sql/` 原位不动；新版本统一走 `releases/vYYYYMMDDHHMMSS/` 并在 `sql/README.md` 登记目录指向。

### 2.2 配置与 SQL 硬规则

1. **三端对称、防漏同步**：
   - **增量配置（`config.md`）**：只记录**本版本新增/修改/废弃**的配置项（环境变量须先按 `AGENTS.md` 获批并同步根目录 `.env.{dev,test,prod}.example`；另含 K8s/Nginx、后台开关/权限/收款账户、第三方回调 Lark/SMTP/COS/GA4），不重复抄录已有配置；无改动写“无”。**严禁写入任何明文密码、密钥、Token 或连接串。**
   - **命名规范（英文且全局唯一，禁止重复）**：增量 SQL 文件名严格使用 `v<YYYYMMDDHHMMSS>_<purpose>.sql`，`<purpose>` **必须为英文小写字母、数字和下划线**（禁止中文和空格）；时间戳取创建时刻，**禁止与仓库内已有文件重复或复用**（同一变更在同版本 `{dev,test,prod}/sql/increments/` 三端共用同一个文件名）。
   - **SQL 同步纪律**：每次新增 SQL 须配齐 `{dev,test,prod}/sql/increments/`，且 **`full.sql` 必须严格等于同目录 `increments/` 按时间戳升序完整拼接**；提交前核对三端 `increments/` 文件清单一致（生产个案 DML 除外），**表结构（DDL）三端严格一致，仅允许按环境区分配置值**。
   - **整批、补丁与多目录顺序**：首次整批升级跑对应环境的 `sql/full.sql`；开发或发布中途新增了 SQL，直接手动单跑 `sql/increments/v<时间戳>_*.sql`（并同步追加进同目录 `full.sql`）；若一次上线包含多个未封版目录，按 `vYYYYMMDDHHMMSS` **从早到晚依次执行**。
2. **MySQL 8 通用幂等写法（数据库客户端 / MySQL MCP 均适用）**：
   - 避免依赖仅命令行支持的 `DELIMITER`，统一用标准 MySQL 8 幂等语法：建表用 `CREATE TABLE IF NOT EXISTS`；**缺列/缺索引一律用动态 SQL（`SET @sql = IF(...); PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;`）**，禁止使用 MySQL 8 不支持的 `ADD COLUMN IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`；DML 用 `INSERT ... WHERE NOT EXISTS` 或幂等条件 `UPDATE`，保证重跑零变更；
   - 执行前必先执行 `SELECT DATABASE()` 核对目标库名，严禁跑错环境。
3. **复用 `portal_audit` 留痕，冻结 `trial_schema_versions`**：
   - 不新增迁移账本表；**后续新版本严禁再往 `trial_schema_versions` 插入 v21/v22**（保持 1–20 冻结，避免触发 `startup-database.mjs` 拒绝启动）；
   - SQL 执行后复用现有 `portal_audit`（`actor='manual-sql'`）记录文件名与环境，执行前查库结构或 `portal_audit` 即可核对是否已执行。
4. **前向兼容（支持秒级回退）**：
   - **禁止外键**（禁 `FOREIGN KEY` / `REFERENCES` / 级联）；
   - 结构变更只做向后兼容增量（新表、可空或带默认值列、索引），**禁止同批 `DROP` / `RENAME` 旧版仍在使用的列**；生产异常时可直接 TKE 秒切旧镜像，不动库不丢数据。

---

## 3. 三环境标准发布步骤

### ① 本地开发（Dev 3000）
1. 从 `origin/main` 切 `feat/YYYYMMDDHHMMSS-<desc>`（或可选 `fix/YYYYMMDDHHMMSS-<desc>`，未封版的本版本 Bug 也可直接在对应 `feat/*` 分支修）；有 SQL 或配置变更时建对应 `releases/vYYYYMMDDHHMMSS/`。
2. 涉及 DDL / DML 或配置时：同步更新 `{dev,test,prod}/sql/{increments,full.sql}` 与 `{dev,test,prod}/config.md`（新增环境变量先单独报批并更新 `.env.*.example`；需纳入启动强校验的新表/列同步更新 `cloud/mysql/startup-schema.json`）。
3. 手动（通过数据库客户端或 MySQL MCP）对本地库执行 `dev/sql/increments/` 新增 SQL（同事首次追齐跑 `dev/sql/full.sql`，重跑确认幂等）→ 按 `dev/config.md` 核对本地配置 → 本地 3000 定向验收。
4. 运行 `npm test`、`npm run lint`、`npm run build`、`git diff --check`，更新 `releases/<版本>/README.md` 5 维核对并核对三端 SQL 清单一致 → 申请合入 `main`。

### ② 测试环境（Test）
1. 将验收通过的分支合入 `main`（保留原分支不删除），推送 `origin/main`。
2. 如有对应 `releases/<版本>/test/`：
   - 按 `test/config.md` 与 `.env.test.example` 核对 Test 配置；
   - 如有待执行 SQL：手动（通过数据库客户端或 MySQL MCP）确认 `SELECT DATABASE()` 为 Test 库 → 执行 `test/sql/full.sql`（中途补丁单跑 `test/sql/increments/` 新增项）。
3. 更新部署 Test → 验证 `/api/health`、`/api/version` 及业务/禅道复验，锁定可发生产的精确提交 SHA。

### ③ 生产环境（Prod / `release`）
1. 获批后确认 `origin/release` 已完整回合过 `main`，将 Test 已验收的精确提交合入 `release` 并推送（确认远端 `release` 最新提交即本次获批版本）。
2. 备份生产库与配置；打开本次包含的 `releases/<版本>/prod/`（多个目录按时间戳从早到晚处理）：
   - 按 `prod/config.md` 与 `.env.prod.example` 逐项核对生产 K8s/环境变量、后台及外部平台配置（不导出密钥）；
   - 如有待执行 SQL：审批窗口内手动（通过数据库客户端或 MySQL MCP）确认 `SELECT DATABASE()` 为生产库 → 执行 `prod/sql/full.sql`（中途补丁单跑 `prod/sql/increments/` 新增项）。
3. 确认 SQL 与配置已全部就绪后，触发 Jenkins（无提交号参数，直接拉取 `release` 最新提交做类型检查、打包、推镜像并自动滚动更新 TKE；不再运行 `npm test`，测试以推送前本地对同一提交的全量检查为准）→ 核对 `/api/health`、`/api/version` 及核心只读冒烟 → 对应 `releases/vYYYYMMDDHHMMSS/` 与原分支封版只读。
4. **异常回退**：优先直接 TKE 秒切回上一版镜像（不动库、不丢数据）。

---

## 4. 生产现场修复与回流（防止下次发版冲掉修复）

| 现场修复类型 | 现场执行要求 | 强制回流动作 |
|---|---|---|
| **代码 Hotfix** | 从 `origin/release` 切 `hotfix/YYYYMMDDHHMMSS-<desc>` → 本地验证与质检 → 合 `release` 上生产 | **当天回合 `main`** 并同步 Test |
| **生产数据订正（DML）** | 禁手敲裸 SQL；在对应版本 `prod/sql/increments/` 写幂等 SQL（事务 + 先 `SELECT` 预览 + 精确主键）→ 备份 → 手动执行 | 生产个案仅放 `prod/` 留痕并修代码根因；通用缺陷同步补齐 `dev/`、`test/` 回流 `main` |
| **生产急加结构（DDL）** | 在独立 Hotfix 版本目录 `releases/vYYYYMMDDHHMMSS/prod/sql/` 写幂等 SQL（无外键、无 `DELIMITER`）→ 备份 → 手动执行 | **当天配齐同目录 `dev/`、`test/` 并合入 `release` 回合 `main`**，Dev/Test 同步补跑对齐 |
| **生产临时改配置** | 变更前备份原值并记录差异 | **当天补录到对应 `prod/config.md`、`.env.prod.example`（脱敏键名）与发布手册，并回合 `main`** |

---

## 5. 每次开发 5 维防漏核对（写入 `releases/<版本>/README.md`，无改动写“无”）

1. **DDL（结构）**：新表、列、索引是否三端一致落入 `releases/<版本>/{dev,test,prod}/sql/`（同步 `full.sql` 与 `sql/README.md`），且未动 `trial_schema_versions`？
2. **DML（数据/预设）**：通知策略、角色权限、常驻推广、CMS 集合、数据订正是否已按三端配置差异落 SQL？
3. **环境变量 / 容器**：新增或变更变量是否已单独获批，并同步 `.env.{dev,test,prod}.example` 与对应 `config.md`？
4. **后台与外部配置**：后台开关、收款账户、SMTP、Lark 回调/群、COS、GA4、密钥环是否已记入对应 `config.md`？
5. **页面展示的数据依赖**。即使无需 SQL，也要在对应环境的 `config.md` 登记新增或变更的页面、表和字段、关联条件、配置入口与负责人、缺失时的表现、验证和回退方法。生产发布前核对实际数据并记录状态，发布后分别验收满足条件和缺失数据的页面。[HSK 示例](../../releases/v20261214190436/prod/config.md)

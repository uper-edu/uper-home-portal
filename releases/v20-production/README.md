# 生产发布：v18（95eea57）→ v20

本目录集中存放这次生产发布的全部材料。正式发布和本地演练都按本文顺序执行，每一步完成并核对通过后再进入下一步。任何一步结果不符，就停下来，按[第 6 节](#6-回退)处理，不要跳步或临场改 SQL。

## 0. 概览

| 项目 | 现状（2026-11-29 只读核对） | 目标 |
| --- | --- | --- |
| 生产应用 | K8s `prod/uper-home-portal`，镜像 `…/uper-home-portal:20261108_112320_95eea57` | `release` 分支上获批提交的新镜像 |
| 生产库 | `prod_uper_trial_home`，MySQL 8.0.30-txsql，`server_uuid=cecde16e-75f0-11f1-8aad-e09d73efcef6`，结构版本 1–18 | 版本 1–20，经营配置和凭证就绪 |
| 数据来源 | 公司 test：`uper_trial_home_rebuild_20261127`（v20，运行 `95d347d`） | 只取获批的经营配置和凭证，不复制客户和流水 |

生产库已有真实业务数据，本次只补充、不覆盖。客户、线索、会话、消息、任务、账号、通知队列等表在整个过程中都不应变化（第 4.11 步核对）。

### 已确认的范围（2026-11-29）

- 课程：导入测试的 4 门 New Concept Chinese 课程；删除生产 8 门从未编辑、从未被引用的 `hsk_standard_v1` 预置课程，课程目录与测试完全一致（删除前快照保存在导入标记里，可反向恢复；每门课写一条 `course.delete` 审计）。
- 班次 39 个、班型 12 个、教师 18 人（含照片、简历和费率）、报名规则全部导入。收款账户不导入，由财务在生产后台录入。
- 新增 `academic_admin`（教务管理员）角色；`crm_leader` 补 `crm.dashboard.kpi.manage`。
- 首页热门课程（CMS `trendingPrograms`）换成测试版本；其余 CMS、通知规则、SLA、AI 主备、推广活动保留生产现有。
- ② 投递方式按生产旧配置：群 `live`、个人 `live`、招生邮件 `disabled`。
- 凭证从测试转移，用生产密钥环重新加密：AI（OpenAI、DeepSeek、Anthropic、MiniMax）、Lark 应用密钥、招生 SMTP 5 个账号。GA 和 Lark 群 Webhook 不转移（环境专用）。DeepSeek 和 Lark 应用密钥两边共用且测试密钥已外泄，**先在供应商处更换、在测试后台核验后再转移**。

### 目录内容

| 文件 | 用途 |
| --- | --- |
| [`scripts/run-sql-step.mjs`](scripts/run-sql-step.mjs) | 按步骤执行 SQL（默认只预览）、只读基线快照和前后对比 |
| [`scripts/business-import-collect.mjs`](scripts/business-import-collect.mjs) | 在来源应用容器内只读采集经营配置 |
| [`scripts/prepare-business-import.mts`](scripts/prepare-business-import.mts) | 校验采集结果，生成绑定目标库的私有输入 |
| [`scripts/credential-transfer.mjs`](scripts/credential-transfer.mjs) | 凭证转移：一次性密钥、来源导出、目标重新加密 |
| [`scripts/prepare-credential-targets.mts`](scripts/prepare-credential-targets.mts) | 计算目标环境的凭证目标摘要 |
| [`sql/v20261129111720_existing_v20_business_import.sql`](sql/v20261129111720_existing_v20_business_import.sql) | 经营配置导入（正向／反向） |
| [`sql/v20261129113110_integration_credential_import.sql`](sql/v20261129113110_integration_credential_import.sql) | 凭证导入（正向／反向） |

升级本身沿用 `sql/` 下已审查的 4 个文件：①结构 `v20261126182423_portal_v18_to_v20.sql`、②投递 `v20261126182717_reviewed_delivery_state.sql`、③系统预设 `v20261126192807_system_default_seeds.sql`、Threads 切换 `v20261127020339_threads_promotion_ids.sql`，回退为 `v20261127101113_rollback_v20_to_v18.sql`。细节见[手工数据库升级手册](../../docs/operations/manual-database-startup.md)。

### 需要单独授权的动作

以下每项各自需要明确授权，本文不构成授权：合并并推送 `release`；触发生产 Jenkins 构建；修改生产 K8s Secret、环境变量或挂载（新增环境变量还须按 `AGENTS.md` 逐项审批）；生产停写与缩容；在生产库执行任何 SQL；部署新镜像；开启报名服务；真实外发（邮件、Lark、GA）。

### 约定

- 私有文件（教师照片与费率、凭证密文、密钥环、一次性私钥、数据库连接）一律放在仓库外或 Git 忽略的 `.local-backups/`，权限 `0600`，目录 `0700`，不进聊天、日志或文档。
- 数据库连接写在仅本人可读的 MySQL 选项文件里（`--defaults-file`），不在命令行上写密码：

  ```ini
  [client]
  host=<主机>
  port=3306
  user=<账号>
  password=<密码>
  ```

- 下文 `<发布目录>` 指存放本次私有文件的目录，例如 `.local-backups/release-v20/`。命令均在仓库根目录执行，已执行 `npm ci --ignore-scripts`。
- `run-sql-step.mjs` 不加 `--execute` 时只打印将执行的文件和会话变量；加 `--execute --confirm-database <库名>` 才真正执行。成功的标志是退出码 0。

## 1. 发布前准备（窗口前数天）

1. **锁定发布提交。** 确定发布范围（建议为公司 test 已验收的 `95d347d` 或之后获批的提交），对该提交执行全量检查并记录结果：

   ```sh
   npm test
   npm run lint
   npm run build
   git diff --check
   npm run build:prod
   ```

   经授权后合入 `release` 并推送，记录完整 40 位提交号。

2. **处理已外泄的凭证和密码。**
   - 更换两台服务器的 root 密码，以及测试 MySQL 的 root 密码，各不相同。
   - 在 DeepSeek 和 Lark 开发者后台更换密钥；在测试后台「系统管理 → 集成配置」录入新密钥并「核验并保存」，确认测试正常。
   - 测试服务器的 MySQL 3306、Redis 6379 对公网开放，经授权后在安全组或防火墙收紧。

3. **准备生产密钥环。** 在生产 Jenkins 主机（43.157.207.46）生成生产专用密钥环，另做一份离线备份，与数据库备份分开保管：

   ```sh
   umask 077 && mkdir -p /root/uper-release-v20
   node -e 'process.stdout.write(JSON.stringify({environment:"prod",active:"v1",keys:{v1:require("crypto").randomBytes(32).toString("hex")}}))' \
     > /root/uper-release-v20/prod-keyring.json
   ```

4. **准备新版运行配置（经授权、按 `AGENTS.md` 审批新增变量后）。** 以现有 Secret `uper-home-portal-prod-env-20261126-lark-personal` 为基础新建一版，不改旧版，回退时直接切回：
   - 新增 `UPER_PORTAL_PUBLIC_ORIGIN=https://uperedu.com`（新版不再读取 `ACCESS_PUBLIC_ORIGIN`）。
   - 新增 `UPER_PORTAL_CREDENTIAL_KEYRING_FILE=/run/uper/prod-keyring.json`，并把密钥环做成独立 Secret，以只读方式挂载到该路径：

     ```sh
     kubectl -n prod create secret generic uper-home-portal-prod-keyring \
       --from-file=prod-keyring.json=/root/uper-release-v20/prod-keyring.json
     ```

   - 删除 `ACCESS_OPERATION_KEY`；`PORTAL_WORKER_ENABLED` 新版不再读取，可删除。
   - 保留 `UPER_PORTAL_ENROLLMENT_SERVICE_ENABLED` 缺省（关闭），签核后再开。
   - 逐项核对新版启动门禁要求的键：`PORTAL_ENV=prod`、`PORTAL_DEPLOYMENT=production`、`PORTAL_PRODUCTION_READY=true`、`NODE_ENV=production`、`APP_ENV=production`、`PLATFORM_MODE=local`、`TRIAL_DATASET=synthetic`、`APP_URL` 和 `UPER_PORTAL_PUBLIC_ORIGIN` 为 `https://uperedu.com`、`ACCESS_ALLOWED_ORIGINS`、`MYSQL_TLS_MODE=disabled`、`ACCESS_TRUSTED_PROXIES`。
   - 旧的 `DEEPSEEK_API_KEY`、`LARK_APP_SECRET`、`PORTAL_COS_*`、`LARK_GROUP_CRM`、`PORTAL_GA_*` 暂时保留作兜底；数据库托管后应用优先读数据库，上线验收后再逐项删除。

5. **确认生产库连接对象。** 截图里的 `10.105.0.30` 与应用实际连接的 `10.20.0.9` 不同，两者都能从 Jenkins 主机连通。用将要执行 SQL 的连接查询，`server_uuid` 必须是 `cecde16e-75f0-11f1-8aad-e09d73efcef6`、库名是 `prod_uper_trial_home`，否则停止：

   ```sql
   SELECT @@server_uuid, DATABASE(), VERSION();
   ```

6. **在能访问生产库的主机上准备 MySQL 客户端。** Jenkins 主机已有 `mysql:8.0.44` 镜像，可用 `docker run --rm -i --network host -v <目录>:<目录>:ro mysql:8.0.44 mysql --defaults-file=… …` 代替本机客户端；`run-sql-step.mjs` 用 `--mysql` 指定客户端路径。

## 2. 生成私有输入（窗口前一天，凭证更换之后）

### 2.1 经营配置

```sh
umask 077 && mkdir -p <发布目录>
# 在公司 test 容器内只读采集，数据库凭据不出容器
ssh root@43.173.36.233 'docker exec -i home-api node --input-type=module -' \
  < releases/v20-production/scripts/business-import-collect.mjs > <发布目录>/business-import.json
# 校验并生成绑定生产库的私有输入
node --import tsx releases/v20-production/scripts/prepare-business-import.mts \
  <发布目录>/business-import.json prod_uper_trial_home prod <发布目录>/business-import.private.sql
```

核对输出：`courses 4`、`classes 39`、`templates 12`、`teachers 18`、`batches 10`、`roles 2`、`mediaReferences 7`、`mailAccounts 5`、`mailPools 3`，记录 `digest`。数量不同说明测试数据已变化，先确认再继续。

### 2.2 凭证

转移清单（逗号分隔，不含 GA 和 Lark 群）：

```sh
ITEMS='ai/openai,ai/deepseek,ai/anthropic,ai/minimax,lark-app/default,smtp/admission@uperedu.com,smtp/admissions@uperedu.com,smtp/registra@uperedu.com,smtp/hui.risker@gmail.com,smtp/w20759@gmail.com'
```

1. **生产侧生成一次性密钥**（Jenkins 主机，与生产密钥环同一受控目录）：

   ```sh
   scp releases/v20-production/scripts/credential-transfer.mjs root@43.157.207.46:/root/uper-release-v20/
   ssh root@43.157.207.46 'node /root/uper-release-v20/credential-transfer.mjs keygen /root/uper-release-v20'
   ```

   记下输出中的 `publicKey`（公钥，可公开）。

2. **测试侧导出**（在测试容器内用测试密钥环解密，并立即用上一步的公钥加密；输出不含明文）：

   ```sh
   ssh root@43.173.36.233 "docker exec -i -e UPER_TRANSFER_MODE=export -e UPER_TRANSFER_TARGET_ENV=prod \
     -e UPER_TRANSFER_ITEMS='$ITEMS' -e UPER_TRANSFER_PUBLIC_KEY='<publicKey>' home-api node --input-type=module -" \
     < releases/v20-production/scripts/credential-transfer.mjs > <发布目录>/credential-envelope.json
   ```

3. **计算生产目标摘要**（本机，非机密）：

   ```sh
   node --import tsx releases/v20-production/scripts/prepare-credential-targets.mts --environment prod \
     --items "$ITEMS" --business-import <发布目录>/business-import.json > <发布目录>/credential-targets.json
   ```

4. **生产侧重新加密**（Jenkins 主机）：

   ```sh
   scp <发布目录>/credential-envelope.json <发布目录>/credential-targets.json root@43.157.207.46:/root/uper-release-v20/
   ssh root@43.157.207.46 'cd /root/uper-release-v20 && chmod 600 credential-envelope.json && \
     UPER_TRANSFER_MODE=seal UPER_TRANSFER_DATABASE=prod_uper_trial_home \
     UPER_TRANSFER_LARK_CALLBACK=https://uperedu.com/api/crm/lark/callback \
     UPER_TRANSFER_ENVELOPE=$PWD/credential-envelope.json UPER_TRANSFER_PRIVATE_KEY=$PWD/transfer-private.pem \
     UPER_TRANSFER_KEYRING=$PWD/prod-keyring.json UPER_TRANSFER_TARGETS=$PWD/credential-targets.json \
     UPER_TRANSFER_OUTPUT=$PWD/credential-import.private.sql node credential-transfer.mjs && \
     shred -u transfer-private.pem credential-envelope.json'
   ```

   核对输出的 10 个 `items`、`settings: ["lark_application:prod"]`、`keyId: v1`，记录 `digest`。一次性私钥和信封随即删除。生成的 `credential-import.private.sql` 只含生产密钥环加密后的密文。

   同时写入 `lark_application:prod`：App ID 和租户沿用测试（同一个 Lark 应用），回调为生产地址。上线前在 Lark 开发者后台确认已发布版本的回调白名单包含 `https://uperedu.com/api/crm/lark/callback`。

## 3. 本地演练（正式发布前，可重复）

演练用本地数据库的**副本**，不直接动拉下来的原库，也不连本地 3000 的库或任何正式服务。生产副本含真实客户数据，按生产数据保管；演练全程不启动连接副本的应用和 worker，避免任何外发。

1. **准备原库。** 把生产库和测试库完整拉到本地 MySQL 8（例如 `uper-crm-prod`、`uper-crm-test`），之后只作为只读来源，不在上面执行任何步骤。
2. **复制演练副本。** 每次演练取一个时间戳 `<TS>`（`YYYYMMDDHHMMSS`，两份副本共用；zsh 中写成 `${TS}`，避免 `$TS:` 被当作变量修饰符），生产副本命名为 `uper-crm-prod-<TS>`，测试副本命名为 `uper-crm-test-<TS>`。旧副本保留作对照，不再需要时再删除。库名含连字符，在 SQL 和 shell 里用反引号或引号括起来：

   ```sh
   TS=$(date +%Y%m%d%H%M%S)
   mysql --defaults-file=<本地选项文件> -e "CREATE DATABASE \`uper-crm-prod-${TS}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
   mysqldump --defaults-file=<本地选项文件> --single-transaction --routines --triggers --events --hex-blob \
     --set-gtid-purged=OFF --no-tablespaces uper-crm-prod | mysql --defaults-file=<本地选项文件> "uper-crm-prod-${TS}"
   ```

   测试副本同样从 `uper-crm-test` 复制为 `uper-crm-test-${TS}`。用 `S baseline` 分别给原库和副本保存基线，再用 `S compare` 确认「没有表发生变化」。

3. **生成演练私有输入。** 私有输入绑定目标库名，演练时把第 2 节命令里的 `prod_uper_trial_home` 换成 `uper-crm-prod-${TS}`；正式发布的输入另行生成，不能复用演练输入。
   - 经营配置：按第 2.1 节，把采集脚本的 `MYSQL_TRIAL_URL` 指向测试副本 `uper-crm-test-${TS}`、`PORTAL_ENV=test`，直接用 `node releases/v20-production/scripts/business-import-collect.mjs` 运行。输出的 `digest` 只取决于数据，测试副本与公司 test 一致时应与在 test 容器内采集的相同。
   - 凭证：本地另生成一个**演练专用**的 prod 密钥环（`active` 用 `r1` 之类，不要用正式密钥环），按第 2.2 节走一遍 keygen → export → seal，`UPER_TRANSFER_DATABASE` 填生产副本名。在容器外 export 时还要提供 `PORTAL_ENV=test`、指向测试副本的 `MYSQL_TRIAL_URL`、测试密钥环副本 `PORTAL_CREDENTIAL_KEYRING_FILE`，以及测试的 `LARK_APP_ID`、`LARK_TENANT_KEY`（测试库没有 `lark_application:test` 设置时从环境读取）。私有文件放在 Git 忽略的目录，演练后删除测试密钥环副本。

4. **执行第 4 节第 3–10 步**（不涉及 K8s 的部分），每步后核对。`S` 函数里的 `--database` 和每步的 `--confirm-database` 都换成 `uper-crm-prod-${TS}`。本机没有 MySQL 客户端时，用 `--mysql` 指向转发到 MySQL 容器的包装脚本（例如 `exec docker exec -i mysql mysql "$@"`），`--defaults-file` 写容器内的路径。
5. **重跑与撤销。** 经营配置和凭证各用同一输入重跑一次，确认零变更；再按第 6 节相反顺序撤销并回退，用 `S compare` 对比第 2 步的副本基线，除 `portal_audit` 新增审计外应无差异。
6. **独立 MySQL 集成测试**（可选，夹具要求见 `tests/helpers/mysql.mjs`）：

   ```sh
   MYSQL_NATIVE_TEST_ENV=/private/tmp/uper-mysql-native-cleanup.sock node --import tsx --test tests/businessImport.mysql.test.mjs
   ```

7. 记录每步耗时，作为正式窗口时长依据。

## 4. 正式发布（停写窗口）

先定义一个 shell 函数（bash 和 zsh 都可用），后续命令都用 `S` 简写；在 Jenkins 主机执行时在函数里加 `--mysql <客户端路径>`：

```sh
S() { node releases/v20-production/scripts/run-sql-step.mjs "$@" --database prod_uper_trial_home --defaults-file <绝对路径>/prod.cnf; }
```

1. **停写。** 记录当前副本数和镜像，经授权后缩容，确认没有 Pod 在运行：

   ```sh
   kubectl -n prod get deploy uper-home-portal -o jsonpath='{.spec.replicas} {.spec.template.spec.containers[0].image}'
   kubectl -n prod scale deploy/uper-home-portal --replicas=0
   kubectl -n prod get pods | grep uper-home-portal
   ```

2. **备份。** 由运维对 `prod_uper_trial_home` 做一致性备份并记录恢复点；运行配置（Secret）和旧镜像标签一并记录。

3. **确认连接与基线。** 执行第 1 节第 5 步的 `server_uuid` 查询，然后保存基线：

   ```sh
   S baseline --output <发布目录>/baseline-before.json
   ```

   预期：版本 1–18 全部 `ready`，42 张表；没有 `uper_` 开头的存储过程（见[执行前核对](../../docs/operations/manual-database-startup.md#1-执行前核对只读)）。

4. **① 结构：** `S schema`（预览）→ `S schema --execute --confirm-database prod_uper_trial_home`。核对：70 张表，版本 1–20 全部 `ready`，28 张新表为空。

5. **② 投递方式：**

   ```sh
   S delivery --environment prod --group-mode live --personal-mode live --mail-mode disabled --execute --confirm-database prod_uper_trial_home
   ```

   核对：`lark_personal_channel` 为 `{"mode":"live","revision":1}`；`enrollment_mail_configuration` 有 `prod` 一行，`revision=0`，投递方式 `disabled`。

6. **③ 系统预设：** `S seed --execute --confirm-database prod_uper_trial_home`。核对：`lead.assigned` 规则已启用；原「CRM Lark Bot」群改名为「Lark 群通知」并标记为系统群，模式仍为 `live`；`social-bio` 补齐报名入口。

7. **Threads 切换：** `S threads --direction forward --execute --confirm-database prod_uper_trial_home`。核对：`social-bio` 的 Threads 推广 ID 为 `bio-th`、`chat-th`，推广索引含这两个 ID，原短链仍可解析。

8. **经营配置导入：**

   ```sh
   S business --environment prod --direction forward --private <发布目录>/business-import.private.sql --execute --confirm-database prod_uper_trial_home
   ```

   核对：`portal_settings` 中 `business_import_v20_20261129111720` 的 `digest` 与第 2.1 节一致，`counts` 为课程 4、删除旧课程 8、班次 39、设置 77、媒体引用 7、`crmLeaderChanged=true`；以同一命令重跑应无变化。

9. **凭证导入：**

   ```sh
   S credentials --environment prod --direction forward --private <发布目录>/credential-import.private.sql --execute --confirm-database prod_uper_trial_home
   ```

   核对：`integration_credentials` 有 10 行（`prod` 环境），`credential_import_20261129113110` 的 `digest` 与第 2.2 节一致；`lark_application:prod` 已写入；重跑无变化。

10. **对比变化范围。**

    ```sh
    S baseline --output <发布目录>/baseline-after.json
    S compare <发布目录>/baseline-before.json <发布目录>/baseline-after.json
    ```

    只允许出现：28 张新表（`enrollment_*`、`crm_payment_analytics`、`integration_credentials`），以及 `trial_schema_versions`、`portal_audit`、`portal_settings`、`notification_channels`、`notification_rules`、`rule_versions`、`trial_campaigns`、`campaign_promotion_index`、`campaign_promotion_short_links`、`crm_courses`、`access_roles`、`cms_collections` 的变化。`portal_leads`、`conversations`、`messages`、`followup_tasks`、`crm_facts`、`crm_users`、`notification_jobs`、`notification_inbox`、`outbox`、`visitor_sessions`、`cms_media` 等任何其他表有变化就停止，按第 6 节处理。

11. **部署新版（经授权）。** Jenkins 生产 Job 填 `RELEASE_COMMIT`（完整 SHA）构建并推送镜像。切换到第 1 节准备的新 Secret 和密钥环挂载，更新镜像，恢复副本数：

    ```sh
    kubectl -n prod set image deploy/uper-home-portal uper-home-portal=zot.internal.uperedu.com/prod-uper/uper-home-portal:<新标签>
    kubectl -n prod scale deploy/uper-home-portal --replicas=1
    kubectl -n prod rollout status deploy/uper-home-portal
    ```

    新版启动只读核验数据库，不写库；核验失败会拒绝启动，此时保持停写并按日志处理。

## 5. 上线验收

1. `https://uperedu.com/api/health` 正常；`/api/version` 的前后端提交一致且为本次 `RELEASE_COMMIT`；日志没有启动错误。
2. 用现有系统管理员登录，确认原有账号、角色、客户归属、线索和会话可正常查看。
3. **系统管理 → 集成配置 → 环境就绪状态**：密钥环就绪。AI、Lark 应用、5 个 SMTP 账号显示「已配置」。在「AI 模型服务」用「测试当前配置」核对主备模型（主模型若仍是无凭证的旧模型，按需选择已核验模型后「测试并保存」）。
4. **Lark → 应用与员工绑定**：App ID、租户和回调为生产值，现有员工绑定可读；群通知渠道为「Lark 群通知」。
5. **教务管理**：课程列表只有 4 门新课程（与测试一致），旧的 8 门已删除；12 个班型、39 个班次、18 位教师可见。给负责教务的员工分配 `academic_admin`。
6. **官网首页**热门课程显示 HSK 4（不再有 4A、4B）。
7. **系统管理 → 邮件配置**：5 个发件账号和 3 个发信池存在，招生邮件投递方式为「停用」。
8. 财务在「财务管理 → 报名收款账户」录入并核对生产收款账户。
9. 报名服务（`UPER_PORTAL_ENROLLMENT_SERVICE_ENABLED`）保持关闭，按[生产发布手册](../../docs/production-release-runbook.md#enrollment-production-signoff)完成招生签核后再开，正式 SMTP 投递也在签核后于后台开启。

## 6. 回退

**新版尚未承接流量**（第 4 步任一步失败或核对不符）：保持停写，按**相反顺序**撤销已完成的步骤，每步用与正向相同的私有输入：

```sh
S credentials --environment prod --direction reverse --private <发布目录>/credential-import.private.sql --execute --confirm-database prod_uper_trial_home
S business --environment prod --direction reverse --private <发布目录>/business-import.private.sql --execute --confirm-database prod_uper_trial_home
S threads --direction reverse --execute --confirm-database prod_uper_trial_home
S rollback --execute --confirm-database prod_uper_trial_home
```

`rollback` 会删除 v20 新表，仅在新表为空且通过门禁时执行。完成后用第 4.3 步的基线对比，确认回到 v18，再把镜像和 Secret 切回旧值，恢复副本数。

**新版已承接流量后出现问题**：不要直接回退数据库。先判断能否向前修复；必须回退时，由回退决策人批准，先登记切换后的新业务（报名、付款等）和对账安排，再决定从第 4.2 步的备份恢复。

## 7. 上线后待办

- 两个个人 Gmail 发件账号（`hui.risker@gmail.com`、`w20759@gmail.com`）随本次迁移，之后替换为公司邮箱。
- 上线验收通过后，逐项删除生产环境变量里已由数据库托管的旧凭证；测试环境更换已外泄的测试密钥环（新增版本并轮换）。
- 清理生产中 2026-10-20 测试遗留的 10 条 `TEST_*` 通知规则和 2 个 `TEST_*` 通知渠道（另行评审）。
- 生产主 AI 模型 `gpt-6.1-sol` 此前没有 OpenAI 凭证，上线后核对主备是否正常。
- 私有文件（`<发布目录>`、Jenkins 主机 `/root/uper-release-v20/`）在验收和回退期结束后按保管要求归档或销毁；生产密钥环保留并单独备份。

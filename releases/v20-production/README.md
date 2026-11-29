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
- 凭证从测试转移，用生产密钥环重新加密：AI（OpenAI、DeepSeek、Anthropic、MiniMax）、Lark 应用密钥、招生 SMTP 5 个账号。GA 和 Lark 群 Webhook 不转移（环境专用）；Meta 广告凭证也不转移，在生产后台单独核验录入（见 7.1）。DeepSeek 和 Lark 应用密钥两边共用且测试密钥已外泄，**先在供应商处更换、在测试后台核验后再转移**。

### 目录内容

| 文件 | 用途 |
| --- | --- |
| [`scripts/run-sql-step.mjs`](scripts/run-sql-step.mjs) | 按步骤执行 SQL（默认只预览）、只读基线快照和前后对比 |
| [`scripts/business-import-collect.mjs`](scripts/business-import-collect.mjs) | 在来源应用容器内只读采集经营配置 |
| [`scripts/prepare-business-import.mts`](scripts/prepare-business-import.mts) | 校验采集结果，生成绑定目标库的私有输入 |
| [`scripts/credential-transfer.mjs`](scripts/credential-transfer.mjs) | 凭证转移：一次性密钥、来源导出、目标重新加密 |
| [`scripts/prepare-credential-targets.mts`](scripts/prepare-credential-targets.mts) | 计算目标环境的凭证目标摘要 |
| [`k8s/enrollment-funnel-cronjob.yaml`](k8s/enrollment-funnel-cronjob.yaml) | 生产报名漏斗同步定时任务模板（生产配置确认后使用） |
| [`sql/v20261129111720_existing_v20_business_import.sql`](sql/v20261129111720_existing_v20_business_import.sql) | 经营配置导入（正向／反向） |
| [`sql/v20261129113110_integration_credential_import.sql`](sql/v20261129113110_integration_credential_import.sql) | 凭证导入（正向／反向） |

升级本身沿用 `sql/` 下已审查的 4 个文件：①结构 `v20261126182423_portal_v18_to_v20.sql`、②投递 `v20261126182717_reviewed_delivery_state.sql`、③系统预设 `v20261126192807_system_default_seeds.sql`、Threads 切换 `v20261127020339_threads_promotion_ids.sql`，回退为 `v20261127101113_rollback_v20_to_v18.sql`。细节见[手工数据库升级手册](../../docs/operations/manual-database-startup.md)。

### 需要单独授权的动作

以下每项各自需要明确授权，本文不构成授权：合并并推送 `release`；触发生产 Jenkins 构建；修改生产 K8s Secret、环境变量或挂载（新增环境变量还须按 `AGENTS.md` 逐项审批）；生产停写与缩容；在生产库执行任何 SQL；部署新镜像；开启报名服务；真实外发（邮件、Lark、GA）。

### 约定

- **删除前必须本地备份。** 任何环境变量、K8s Secret 或部署配置，在删除、替换或切换到新版本之前，先按第 1 节第 4 步的命令完整导出到本地私有目录，核对每份 Secret 的键数与集群一致后才能继续。备份含明文凭证，按凭证保管：权限 `0600`、目录 `0700`、放在 Git 忽略的 `.local-backups/`，不进 Git、聊天或日志；回退期结束后按保管要求归档或销毁。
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
- **Lark 外发开关（数据库配置，不用环境变量）。** 每次发 Lark 前读取 `portal_settings` 中 `lark_delivery:<PORTAL_ENV>` 的 `{"enabled": true|false}`，覆盖 worker 的群通知和个人通知、员工绑定确认通知，以及后台「发送测试消息」。关闭时通知任务记为 `simulated`（结果 `Lark delivery is switched off for this environment`），测试消息记为模拟，都不发出请求；开启时仍要渠道本身为 `live` 才发送。
  - 没有这一行时，只有 `PORTAL_ENV=prod` 且 `PORTAL_DEPLOYMENT=production` 的生产部署真实发送；公司 test、本地 3000 和所有演练默认模拟。合成数据隔离运行始终模拟，不读这一行。
  - 键带环境名：生产库副本恢复到 test 或本地后，读的是 `lark_delivery:test`／`lark_delivery:dev`，不会沿用生产的开启状态。
  - 公司 test 部署含此开关的版本后，Lark 改为默认模拟。测试确需真实发送时，经授权写入 `lark_delivery:test` 为 `true`；演练期间不要写入，或写入 `false`。
  - 修改即时生效，无需重启。修改属于在对应库执行 SQL，需要授权，由数据库客户端手动执行：

    ```sql
    -- 关闭（例：生产临时停发）；开启把 false 改为 true；DELETE 这一行即恢复默认
    INSERT INTO portal_settings(id,value) VALUES('lark_delivery:prod',CAST('{"enabled":false}' AS JSON)) AS v
      ON DUPLICATE KEY UPDATE value=v.value;
    SELECT id,value FROM portal_settings WHERE LEFT(id,14)='lark_delivery:';
    ```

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

4. **准备新版运行配置（经授权、按 `AGENTS.md` 审批新增变量后）。** 以现有 Secret `uper-home-portal-prod-env-20261126-lark-personal` 为基础新建一版，不改旧版，回退时直接切回。

   **先做本地备份**（本机执行；只输出文件名和键数，不显示值）：

   ```sh
   umask 077
   B=.local-backups/release-v20/k8s-backup-$(date +%Y%m%d%H%M%S) && mkdir -p "$B"
   for s in $(ssh root@43.157.207.46 "kubectl -n prod get secret -o name | grep uper-home-portal"); do
     ssh root@43.157.207.46 "kubectl -n prod get $s -o yaml" > "$B/${s#secret/}.yaml"
   done
   ssh root@43.157.207.46 "kubectl -n prod get deploy uper-home-portal -o yaml" > "$B/deployment-uper-home-portal.yaml"
   ssh root@43.157.207.46 "kubectl -n prod get secret | grep uper-home-portal"   # 集群里每份 Secret 的 DATA 键数
   for f in "$B"/uper-home-portal*.yaml; do
     echo "$(basename "$f"): $(node -e 'const t=require("fs").readFileSync(process.argv[1],"utf8");const m=t.split(/\n(?=\S)/).find(b=>b.startsWith("data:"));console.log(m?m.split("\n").filter(l=>/^  \S/.test(l)).length:0)' "$f") 个键"
   done
   ```

   每份备份的键数必须与集群显示的 DATA 数一致。恢复时去掉备份文件 `metadata` 里的 `resourceVersion`、`uid`、`creationTimestamp` 后执行 `kubectl -n prod apply -f <文件>`。下表按 2026-11-29 生产 Pod 的实际变量逐项核对过新代码的读取情况：

   | 处理 | 变量 | 说明 |
   | --- | --- | --- |
   | **新增** | `UPER_PORTAL_PUBLIC_ORIGIN=https://uperedu.com` | 新版启动门禁必需，缺少则拒绝启动 |
   | **新增** | `UPER_PORTAL_CREDENTIAL_KEYRING_FILE=/run/uper/prod-keyring.json` | 生产密钥环路径，配合下方 Secret 只读挂载 |
   | 删除 | `ACCESS_OPERATION_KEY` | 已退役，新代码不引用 |
   | 删除 | `ACCESS_PUBLIC_ORIGIN` | 新代码不再读取，由 `UPER_PORTAL_PUBLIC_ORIGIN` 取代 |
   | 删除 | `PORTAL_WORKER_ENABLED` | 已退役，加载时被忽略；生产方式下 worker 随应用启动 |
   | 删除 | `LARK_TEST_GROUP` | 新代码不引用，是遗留的测试群 Webhook |
   | 删除 | `PORTAL_NOTIFICATION_MODE`、`LARK_PERSONAL_DELIVERY_ENABLED` | 只用于核定 ② 的投递方式；② 已把模式写入数据库，运行时不再读取 |
   | 删除 | `ACCESS_ALLOW_TEST_PASSWORDS` | 缺省即为 false；门禁只拒绝 `true` |
   | 删除 | `PORTAL_COS_BUCKET`、`PORTAL_COS_REGION`、`PORTAL_COS_PREFIX` | 值与代码内置目标一致，删除后行为不变 |
   | 验收后删除 | `DEEPSEEK_API_KEY`、`LARK_APP_ID`、`LARK_APP_SECRET` | 凭证导入后由数据库托管、Lark 应用设置写入 `lark_application:prod`；测试与生产 App ID 已核对一致。上线验收通过前保留作回退兜底 |
   | 迁移后删除 | `LARK_GROUP_CRM` | 「Lark 群通知」的 Webhook 仍来自此变量。先在「集成配置 → Lark → 群通知」核对并保存、确认群消息正常，再删除 |
   | 迁移后删除 | `PORTAL_COS_SECRET_ID`、`PORTAL_COS_SECRET_KEY` | 先在「集成配置 → 对象存储」走候选、核验、启用，并验证 CMS 新图片上传，再删除 |
   | 保留 | `APP_ENV`、`APP_URL`、`NODE_ENV`、`PLATFORM_MODE`、`PORT`、`PORTAL_ENV`、`PORTAL_DEPLOYMENT`、`PORTAL_PRODUCTION_READY`、`PORTAL_DATABASE_DRIVER`、`PORTAL_ENV_SOURCE`、`PORTAL_PACKAGE_ENV`、`TRIAL_DATASET`、`TRIAL_FRONTEND_DIRECTORY`、`MYSQL_TRIAL_URL`、`MYSQL_TLS_MODE`、`ACCESS_ALLOWED_ORIGINS`、`ACCESS_TRUSTED_PROXIES` | 新版必需 |

   密钥环做成独立 Secret，以只读方式挂载到 `/run/uper/prod-keyring.json`：

   ```sh
   kubectl -n prod create secret generic uper-home-portal-prod-keyring \
     --from-file=prod-keyring.json=/root/uper-release-v20/prod-keyring.json
   ```

   - `UPER_PORTAL_ENROLLMENT_SERVICE_ENABLED` 保持缺省（关闭），招生签核后再开。
   - 启动门禁核对值：`PORTAL_ENV=prod`、`PORTAL_DEPLOYMENT=production`、`PORTAL_PRODUCTION_READY=true`、`NODE_ENV=production`、`APP_ENV=production`、`PLATFORM_MODE=local`、`PORTAL_DATABASE_DRIVER=mysql`、`TRIAL_DATASET=synthetic`、`APP_URL` 和 `UPER_PORTAL_PUBLIC_ORIGIN` 均为 `https://uperedu.com`、`ACCESS_ALLOWED_ORIGINS` 只含三个获批域名、`MYSQL_TLS_MODE=disabled`、`ACCESS_TRUSTED_PROXIES` 为确切的私网代理地址。
   - `KUBERNETES_*`、`NACOS_*`、`UPER_*_SVC_*` 由 K8s 服务发现自动注入，应用不读取，不在 Secret 里处理。如需去掉，可在部署里设置 `enableServiceLinks: false`，先确认同命名空间的其他服务不依赖。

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

4. **执行第 4 节第 3–10 步**（不涉及 K8s 的部分），每步后核对。若要启动连接副本的应用做浏览器验收，`PORTAL_DEPLOYMENT` 不要设为 `production`，Lark 开关即默认关闭；必须按生产部署模式启动时，先在副本写入 `lark_delivery:prod` 为 `false`（见第 0 节「约定」），`S compare` 时把这一行算作预期差异。`S` 函数里的 `--database` 和每步的 `--confirm-database` 都换成 `uper-crm-prod-${TS}`。本机没有 MySQL 客户端时，用 `--mysql` 指向转发到 MySQL 容器的包装脚本（例如 `exec docker exec -i mysql mysql "$@"`），`--defaults-file` 写容器内的路径。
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
4. **Lark → 应用与员工绑定**：App ID、租户和回调为生产值，现有员工绑定可读；群通知渠道为「Lark 群通知」。生产库没有 `lark_delivery:prod` 行（或值为 `{"enabled":true}`），即真实发送；经授权用「发送测试消息」核对，回执不应标记为模拟。
5. **教务管理**：课程列表只有 4 门新课程（与测试一致），旧的 8 门已删除；12 个班型、39 个班次、18 位教师可见。给负责教务的员工分配 `academic_admin`。
6. **官网首页**热门课程显示 HSK 4（不再有 4A、4B）。**销售大屏** `https://uperedu.com/sales`：未登录时出现员工登录；「CRM 管理者 + 财务」账号登录后显示大屏，其他账号提示无权查看。
7. **系统管理 → 邮件配置**：5 个发件账号和 3 个发信池存在，招生邮件投递方式为「停用」。招生邮件「选用发信池」沿用测试配置，导入后是「Enrollment · Local」；开启正式 SMTP 前改为「Enrollment · Production」并保存（2026-11-29 本地浏览器验证发现）。
8. 财务在「财务管理 → 报名收款账户」录入并核对生产收款账户。报名服务开启前，「收款核验」页显示「暂时无法读取课程报名订单」属预期：订单与核款接口只在报名服务开启后挂载。
9. 报名服务（`UPER_PORTAL_ENROLLMENT_SERVICE_ENABLED`）保持关闭，按[生产发布手册](../../docs/production-release-runbook.md#enrollment-production-signoff)完成招生签核后再开，正式 SMTP 投递也在签核后于后台开启。

## 6. 回退

**新版尚未承接流量**（第 4 步任一步失败或核对不符）：保持停写，按**相反顺序**撤销已完成的步骤，每步用与正向相同的私有输入：

```sh
S credentials --environment prod --direction reverse --private <发布目录>/credential-import.private.sql --execute --confirm-database prod_uper_trial_home
S business --environment prod --direction reverse --private <发布目录>/business-import.private.sql --execute --confirm-database prod_uper_trial_home
S threads --direction reverse --execute --confirm-database prod_uper_trial_home
S rollback --execute --confirm-database prod_uper_trial_home
```

`rollback` 会删除 v20 新表，仅在新表为空且通过门禁时执行。完成后用第 4.3 步的基线对比，确认回到 v18，再把镜像和 Secret 切回旧值，恢复副本数。v18 不读取 `lark_delivery:*`，回退时这些行无需处理。

**新版已承接流量后出现问题**：不要直接回退数据库。先判断能否向前修复；必须回退时，由回退决策人批准，先登记切换后的新业务（报名、付款等）和对账安排，再决定从第 4.2 步的备份恢复。

## 7. 上线后待办

### 7.1 生产配置待办（功能与测试环境对齐所需，均需生产的正确配置）

生产部署与测试相同的完整代码，但以下功能要在生产配置正确后才与测试一致。每项由对应负责人提供生产值并在授权后配置，完成后在此打勾。

| 待办 | 测试现状 | 生产需要的正确配置 | 负责人 |
| --- | --- | --- | --- |
| [ ] 报名服务 | 已开启 | 招生签核后把 `UPER_PORTAL_ENROLLMENT_SERVICE_ENABLED` 设为 `true`（已有变量，非新增）；开启后学员报名、查单、补交凭证、财务核款和退款可用 | 运营、财务签核，运维配置 |
| [ ] 招生邮件 | 正式 SMTP | 「招生邮件 → 选用发信池」改为「Enrollment · Production」，核对发件账号额度后，获批再切到正式 SMTP | 系统管理员 |
| [ ] 收款账户 | 已配置 | 财务在「财务管理 → 报名收款账户」录入生产收款银行、账号和户名 | 财务 |
| [ ] GA 付款／退款事件外发 | 已配置衡量 ID 和 API Secret | 生产数据流 `G-SZCY9WLK8X` 的 Measurement Protocol API Secret 在「集成配置 → Google Analytics」配置；获批后再开启 CRM 事件外发 | 市场／运维 |
| [ ] 报名漏斗同步（GA4 → BigQuery） | 测试主机每 2 小时同步 | 代码已支持生产，但生产导出配置留空，未配置前同步会明确报错且不写库。需确认：生产 GA4 属性 `543450253` 已开启 BigQuery 导出、导出项目 ID、首个完整数据日（WIB），填入 `server/portal/operationsDashboardEnrollmentFunnelSync.ts` 的 `prod` 配置并随版本发布；只读服务账号 `uper-enrollment-funnel@<项目>.iam.gserviceaccount.com` 的 JSON 存为 Secret `uper-home-portal-bigquery`；按 [`k8s/enrollment-funnel-cronjob.yaml`](k8s/enrollment-funnel-cronjob.yaml) 建定时任务 | 市场／运维，开发填配置 |
| [ ] 销售大屏 `/sales` | 测试免登录可看 | 生产需员工登录，且账号能看全部财务、运营、营销和跟进数据（现有角色为「CRM 管理者 + 财务」）；其他账号显示无权查看。如需大屏常驻，为显示设备准备专用账号并妥善保管 | 销售负责人、系统管理员 |
| [ ] Meta 广告凭证 | 已配置（广告账户币种 IDR） | 在生产「集成配置 → Meta 广告 → 管理凭证」填写广告账户 ID 和只读 Access Token，「核验并保存」。凭证转移工具不含 Meta，不从测试复制密文；Token 不进聊天、工单或文档 | 系统管理员（Token 由市场提供） |
| [ ] Meta 实花定时同步 | 已启用，有 11-22 起的日报 | 代码已支持生产，默认未启用。凭证保存后在「Meta 广告 → 实花同步」先「立即同步」（取最近 7 个完整 WIB 日），核对「经营看板 → 获客与转化 → Meta 广告实花」逐日金额后再「启用定时同步」（每天 06:10、12:10、18:10、23:10 WIB） | 系统管理员、市场核对 |
| [ ] AI 主备模型 | 主 `claude-haiku-5-5`、备 `gpt-6.2-sol` | 如需与测试一致，在「集成配置 → AI 模型服务」选择后「测试并保存」 | 系统管理员 |
| [ ] 经营看板月度 KPI | 已设 11、12 月目标 | 负责人在生产设定当月起的目标 | CRM 管理者 |
| [ ] Lark 回调白名单 | 已配置测试回调 | Lark 开发者后台已发布版本包含 `https://uperedu.com/api/crm/lark/callback` | 系统管理员 |
| [ ] Lark 群 Webhook、COS 凭证迁入后台 | 已由后台托管 | 在后台保存后删除 `LARK_GROUP_CRM`、`PORTAL_COS_SECRET_*`（见第 1 节第 4 步） | 系统管理员 |
| [ ] 教务角色分配 | 已分配 | 给负责教务的员工分配 `academic_admin` | 系统管理员 |

### 7.2 其他待办


- **环境变量（第 1 节第 4 步表中「验收后」「迁移后」两类）：** 每一轮删除前都先按第 1 节第 4 步再做一次本地备份并核对键数。上线验收通过后删除 `DEEPSEEK_API_KEY`、`LARK_APP_ID`、`LARK_APP_SECRET`；Lark 群 Webhook 和 COS 凭证在后台迁移并验证后，删除 `LARK_GROUP_CRM`、`PORTAL_COS_SECRET_ID`、`PORTAL_COS_SECRET_KEY`。每次都新建一版 Secret，切换后核对 `/api/health` 和对应功能。
- **旧 Secret：** 删除前确认本地已有它们的完整备份且键数一致。回退期结束后删除 `uper-home-portal-prod-env`、`…-20261102-domains`、`…-20261126-lark`，以及保存初始密码的 `uper-home-portal-initial-passwords`；`…-20261126-lark-personal` 留到确认不再回退为止。
- **生产测试残留（另行评审后清理，不混入本次窗口）：** 10 条 `TEST_*` 通知规则（均已停用、无通知任务）和 2 个 `TEST_*` 通知渠道；推广活动「【线上回归测试】雅加达每月宣传日公开课」「Test 123」；5 条测试线索 `20261126-004`～`008` 及其会话、任务、事实、表单和站内通知（需列明编号的清理 SQL，先在演练副本验证）；停用 `Tester` 账号。
- 两个个人 Gmail 发件账号（`hui.risker@gmail.com`、`w20759@gmail.com`）随本次迁移，之后替换为公司邮箱。
- 测试环境更换已外泄的测试密钥环（新增版本并轮换）。
- 生产主 AI 模型 `gpt-6.1-sol` 此前没有 OpenAI 凭证，上线后核对主备是否正常。
- 私有文件（`<发布目录>`、Jenkins 主机 `/root/uper-release-v20/`）在验收和回退期结束后按保管要求归档或销毁；生产密钥环保留并单独备份。

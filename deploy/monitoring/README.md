# UPER TKE 监控告警（开源组件，单副本）

> 2026-12-05 起清单纳入 Git，用 `kubectl diff -k deploy/monitoring` 核对差异、`kubectl apply -k deploy/monitoring` 应用。
> 规则在 `prometheus/rules/`（测试用例在 `prometheus/tests/`），看板在 `grafana/dashboards/`，日志保留策略在 `elasticsearch/`。
> **访问 Grafana**：
> - 外网 https://grafana.uperedu.com （公网入口 43.173.2.69 → ingress-nginx → `prod/monitoring-grafana` Ingress 与 ExternalName 服务 → `monitoring/grafana`，证书复用 `prod/wildcard-uperedu-com`，见 `46-grafana-public-ingress.yaml`）。
> - VPN https://grafana.vpn.uperedu.com （跳板机 nginx-proxy → TKE 内网 ingress 10.20.0.2 → Ingress grafana → Service grafana，跳板机配置见 `jump-host/grafana-vpn.conf`）。
> 架构与规范见 [docs/operations/observability.md](../../docs/operations/observability.md)，指标见 [metrics-catalog.md](../../docs/operations/metrics-catalog.md)。

安装时间：2026-12-02。集群：TKE 生产（节点 10.20.0.12、10.20.0.23）。跳板机副本：`/root/uper-monitoring/`。

## 架构

```
节点/容器(cAdvisor) ─┐
K8s 对象(kube-state-metrics) ─┤
站点与证书(blackbox) ─┼─> Prometheus ──规则──> Alertmanager ──> 企业微信群机器人
应用业务指标(/metrics，以后) ─┘        │                ▲
                                      └─> Grafana 看图   │
应用日志(ES) ──> ElastAlert2（日志桥，过渡） ─────────────┘
```

| 组件 | 命名空间 | 副本 | 资源请求 / 上限 | 存储 |
|---|---|---|---|---|
| Prometheus v3.16.0 | monitoring | 1 | 100m·384Mi / 1核·1.5Gi | CBS 50Gi（可扩容），保留 30 天 |
| Alertmanager v0.35.1 + 企业微信转发 | monitoring | 1 | 15m·56Mi / 300m·192Mi | CBS 10Gi（静默与发送记录，重启不丢） |
| kube-state-metrics v2.20.0 | monitoring | 1 | 10m·48Mi / 200m·192Mi | 无 |
| blackbox-exporter v0.29.1 | monitoring | 1 | 10m·24Mi / 100m·64Mi | 无 |
| Grafana 13.3.2 | monitoring | 1 | 20m·96Mi / 500m·384Mi | CBS 10Gi |
| ElastAlert2 2.32.0 | middleware | 1 | 20m·96Mi / 300m·256Mi | 无（状态写 ES 的 `elastalert*` 索引） |

不使用腾讯云告警，没有对外暴露任何端口。

## 需要人工创建的 Secret（凭证不写进清单）

第三个 Secret 是 `grafana-mysql-readonly`（键为 `password`），即报表视图只读账号的密码，见 observability.md。它可以不建，Grafana 照常运行，只是 MySQL 数据源连不上。

在跳板机执行，输入内容不回显：

```bash
read -rsp '企业微信 Webhook 地址: ' U; echo; kubectl -n monitoring create secret generic wecom-webhook --from-literal=url="$U"; unset U
read -rsp 'Grafana admin 密码: ' P; echo; kubectl -n monitoring create secret generic grafana-admin --from-literal=password="$P"; unset P
```

- `wecom-webhook` 创建或更换后约 1 分钟自动生效，不用重启。
- `grafana-admin` 只在 Grafana 第一次初始化时使用。Secret 建好之前 Grafana 停在 ContainerCreating。之后改密码请在 Grafana 界面里改。

## 访问

```bash
kubectl -n monitoring port-forward svc/grafana 3000:3000        # http://localhost:3000  admin / 上面设的密码
kubectl -n monitoring port-forward svc/prometheus 9090:9090     # 告警规则、目标状态
kubectl -n monitoring port-forward svc/alertmanager 9093:9093   # 当前告警、静默
```

## 告警清单

- **系统**：
  - 节点：NotReady、资源压力、CPU>85%、内存>90%、磁盘>85%/93%；
  - 存储卷>85%；
  - 容器：崩溃循环、OOMKilled、重启、无法启动、内存接近上限；
  - Pod 长时间未运行；
  - Deployment 副本不足（prod/middleware/ingress-nginx 为严重，其他命名空间含 monitoring 为警告）；
  - DaemonSet 未就绪、CronJob 失败；
  - 监控自身：采集失败、规则失败、通知发送失败。
- **可用性**：
  - 站点不可访问（www、/api/health、admin、student、workbench、三个 API 域名的 TLS）；
  - 响应 > 5 秒；
  - 证书 < 14 天、< 3 天。
- **日志（ElastAlert2，共 9 条）**：
  - 业务：AI 对话所有模型失败、通知发送失败（Lark/邮件）、招生邮件收信轮询失败或发信账号等待、Meta 花费同步失败、AI 客户信息提取连续失败；
  - 系统：5 分钟 5 次以上 5xx、15 分钟 20 条以上 error、fatal、后台 worker 错误。
- **已知应用问题**：worker 记录通知失败时，日志的 `event` 被业务事件名覆盖（如 `lead.created`），所以通知失败按「error 级别且带 `jobId`」识别。应用修复后可以改回按事件名识别。

## 以后加业务指标

1. 应用暴露 `/metrics`，例如用 prom-client 计数报名、付款、通知失败、AI 失败等。
2. 在 Pod 模板上加注解：`prometheus.io/scrape: "true"`、`prometheus.io/port: "<端口>"`，可选 `prometheus.io/path`。Prometheus 会自动发现。
3. 业务规则写进 `10-prometheus.yaml` 的 `business.yml`，带上 `category: business`。然后执行：
   ```bash
   kubectl apply -f 10-prometheus.yaml
   kubectl -n monitoring exec deploy/prometheus -- wget -qO- --post-data= localhost:9090/-/reload
   ```
4. 某个日志事件改成指标后，删掉 `50-elastalert.yaml` 里对应的规则；全部改完后可以删掉整个 ElastAlert2。
5. 业务告警要发到另一个群时，在 `20-alertmanager.yaml` 加 receiver，并按 `category="business"` 分路由。

## 修改后生效

- Prometheus 配置和规则：apply 之后执行上面的 reload，或者等 Pod 重启。
- Alertmanager：apply 之后执行 `kubectl -n monitoring exec deploy/alertmanager -c alertmanager -- wget -qO- --post-data= localhost:9093/-/reload`。
- ElastAlert2：apply 之后执行 `kubectl -n middleware rollout restart deploy/elastalert`。

## TKE 安全模式的影响（已适配）

- 每个 Pod 都会被 Gatekeeper 注入以 root 运行的 `security-defense` 初始化容器，所以非 root 只设在各容器上，Pod 级只设 `fsGroup`。
- 策略禁止默认自动挂载服务账号令牌。Prometheus 和 kube-state-metrics 设了 `automountServiceAccountToken: false`，再显式挂载 1 小时有效的投射令牌，只有只读 RBAC。
- 集群禁止删除 Namespace 和 PV（`block-namespace-deletion-rule`、`block-pv-deletion-rule`），所以下面按资源逐个删除，并保留空的 `monitoring` 命名空间。

## 一键删除

```bash
kubectl -n monitoring delete deploy,svc,cm,secret,sa --all   # default SA 和 kube-root-ca.crt 会被系统自动重建
kubectl -n monitoring delete pvc prometheus-data grafana-data
kubectl delete clusterrole,clusterrolebinding -l app.kubernetes.io/part-of=uper-monitoring
kubectl -n middleware delete deploy,cm -l app=elastalert
```

- 删除 PVC 后，PV 会因为集群策略停在 Released 状态。对应的两块 CBS 云盘（20Gi、10Gi）需要在 TKE 控制台清理。
- 空命名空间 `monitoring` 要删除时，需要集群管理员先放行策略。
- ES 里的 `elastalert*` 状态索引另行删除，不删也不影响业务。

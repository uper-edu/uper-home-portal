import type { CrmLanguage } from "./crmLanguage";

export type LarkBusinessContext = { enabled: boolean; isolated: boolean; environment?:string };
export type LarkDeliveryReason =
  | "missing_channel"
  | "channel_simulation"
  | "environment_disabled"
  | "isolated_runtime"
  | "hourly_paused"
  | "missing_webhook"
  | "missing_signing_secret"
  | "missing_app";
export type LarkBusinessDelivery = {
  state: "ready" | "simulation" | "blocked" | "paused";
  reason?: LarkDeliveryReason;
  configurationIssues: LarkDeliveryReason[];
};
/** Mirrors the sender's ordering. Readiness is not proof of acceptance or recipient eligibility. */
export function larkBusinessDelivery(
  context: LarkBusinessContext,
  channel: { mode?: string; deleted?: boolean } | undefined,
  details: {
    personal?: boolean;
    webhookConfigured?: boolean;
    signingSecretConfigured?: boolean;
    appConfigured?: boolean;
    maxPerHour?: number;
  } = {},
): LarkBusinessDelivery {
  if (!channel || channel.deleted)
    return {
      state: "blocked",
      reason: "missing_channel",
      configurationIssues: ["missing_channel"],
    };
  const configurationIssues: LarkDeliveryReason[] = details.personal
    ? details.appConfigured === false
      ? ["missing_app"]
      : []
    : [
        ...(details.webhookConfigured === false
          ? ["missing_webhook" as const]
          : []),
        ...(details.signingSecretConfigured === false
          ? ["missing_signing_secret" as const]
          : []),
      ];
  if (details.maxPerHour === 0)
    return { state: "paused", reason: "hourly_paused", configurationIssues };
  if (channel.mode !== "live")
    return {
      state: "simulation",
      reason: "channel_simulation",
      configurationIssues,
    };
  if (context.isolated)
    return {
      state: "simulation",
      reason: "isolated_runtime",
      configurationIssues,
    };
  if (!context.enabled)
    return {
      state: "simulation",
      reason: "environment_disabled",
      configurationIssues,
    };
  if (configurationIssues.length)
    return {
      state: "blocked",
      reason: configurationIssues[0],
      configurationIssues,
    };
  return { state: "ready", configurationIssues };
}
const words: Record<LarkDeliveryReason, readonly [string, string, string]> = {
  missing_channel: [
    "群渠道不存在，需明确选择有效渠道；不会自动改投其他群",
    "Group channel missing; choose a valid channel explicitly. No automatic rerouting.",
    "Kanal grup tidak ada; pilih kanal valid secara eksplisit. Tidak dialihkan otomatis.",
  ],
  channel_simulation: [
    "渠道设置为模拟，不实际外发",
    "Channel is set to simulation; no external delivery.",
    "Kanal menggunakan simulasi; tidak ada pengiriman keluar.",
  ],
  environment_disabled: [
    "本环境业务实发未开启，仅记录模拟结果",
    "Business delivery is off in this environment; results are simulated.",
    "Pengiriman bisnis di lingkungan ini tidak aktif; hasil berupa simulasi.",
  ],
  isolated_runtime: [
    "隔离验收仅模拟，不实际外发",
    "Isolated acceptance uses simulation only.",
    "Penerimaan terisolasi hanya memakai simulasi.",
  ],
  hourly_paused: [
    "每小时上限为0，作业等待，不会发送",
    "Hourly limit is zero; jobs wait without sending.",
    "Batas per jam nol; pekerjaan menunggu tanpa pengiriman.",
  ],
  missing_webhook: [
    "群机器人连接未配置",
    "Group Webhook is not configured.",
    "Webhook grup belum dikonfigurasi.",
  ],
  missing_signing_secret: [
    "群签名凭证未配置",
    "Group signing credential is not configured.",
    "Kredensial tanda tangan grup belum dikonfigurasi.",
  ],
  missing_app: [
    "Lark应用凭证未配置",
    "Lark app credentials are not configured.",
    "Kredensial aplikasi Lark belum dikonfigurasi.",
  ],
};
export function larkDeliveryReason(
  reason: LarkDeliveryReason | undefined,
  lang: CrmLanguage,
) {
  return reason
    ? words[reason]?.[lang === "zh" ? 0 : lang === "id" ? 2 : 1] || reason
    : "";
}
export function larkBusinessDeliveryLabel(
  delivery: LarkBusinessDelivery | undefined,
  lang: CrmLanguage,
) {
  const labels =
    delivery?.state === "ready"
      ? [
          "具备业务实发条件",
          "Eligible for live business delivery",
          "Siap mengirim notifikasi bisnis",
        ]
      : delivery?.state === "simulation"
        ? [
            "仅模拟，不外发",
            "Simulation; no external delivery",
            "Simulasi; tidak dikirim keluar",
          ]
        : delivery?.state === "paused"
          ? [
              "等待：渠道限额暂停",
              "Waiting: channel limit paused",
              "Menunggu: batas kanal dihentikan",
            ]
          : delivery?.state === "blocked"
            ? ["配置阻断", "Configuration blocked", "Terblokir konfigurasi"]
            : [
                "发送状态未确认",
                "Delivery readiness unconfirmed",
                "Kesiapan pengiriman belum dikonfirmasi",
              ];
  return labels[lang === "zh" ? 0 : lang === "id" ? 2 : 1];
}

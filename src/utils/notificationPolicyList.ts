import {
  LARK_GROUP,
  LARK_PERSONAL,
  notificationGroupIds,
  policyDeliveryChannels,
} from "./notificationGroupTargets";
import type { CrmLanguage } from "./crmLanguage";
import type {
  LarkBusinessDelivery,
  LarkDeliveryReason,
} from "./larkDeliveryDiagnostics";
export type PolicyListRule = {
  event: string;
  channels: string[];
  group?: string;
  groupIds?: string[];
  timing: string;
  digestTime: string;
  delayMinutes: number;
  timezone: string;
  calendarMode?: string;
  sources: string[];
  tiers: string[];
  states: string[];
  dedupeMinutes: number;
  retries: number[];
  language: string;
  template: string;
  quiet?: { start: string; end: string };
  requiresRoutingReview?: boolean;
};
export type PolicyListRow = {
  id: string;
  version?: number;
  enabled?: boolean;
  config?: PolicyListRule;
};
export type PolicyListChannel = {
  id: string;
  systemManaged?: boolean;
  config?: {
    groupName?: string;
    mode?: string;
    appConfigured?: boolean;
    deleted?: boolean;
  };
  connection?: { status?: string };
  testDelivery?: { blocked?: string | null; simulated?: boolean };
  businessDelivery?: LarkBusinessDelivery;
};
export type PolicyDestination = {
  key: string;
  label: string;
  mode?:
    "live" | "simulation" | "missing" | "unavailable" | "unknown" | "paused";
  reason?: LarkDeliveryReason;
};
export type PolicyListView = {
  query: string;
  status: "all" | "enabled" | "inactive";
  expanded: string[];
  technical: string[];
};
export const initialPolicyListView: PolicyListView = {
  query: "",
  status: "all",
  expanded: [],
  technical: [],
};
const tr = (lang: CrmLanguage, zh: string, en: string, id: string) =>
  lang === "zh" ? zh : lang === "id" ? id : en;
function mode(
  channel: PolicyListChannel | undefined,
  personal = false,
): PolicyDestination["mode"] {
  if (!channel || channel.config?.deleted) return "missing";
  if (channel.businessDelivery)
    return channel.businessDelivery.state === "ready"
      ? "live"
      : channel.businessDelivery.state === "simulation"
        ? "simulation"
        : channel.businessDelivery.state === "paused"
          ? "paused"
          : "missing";
  if (channel.config?.mode === "simulation") return "simulation";
  if (channel.config?.mode !== "live") return "unknown";
  if (channel.testDelivery?.blocked === "live_unavailable")
    return "unavailable";
  if (channel.testDelivery?.simulated === true) return "simulation";
  // Personal test eligibility belongs to the signed-in administrator, not every policy recipient.
  const blocked = channel.testDelivery?.blocked;
  if (
    (blocked && !(personal && blocked === "missing_binding")) ||
    channel.config?.appConfigured === false ||
    (channel.connection?.status && channel.connection.status !== "configured")
  )
    return "missing";
  return "live";
}
/** Read-only description of saved channel settings, never a promise of delivery or recipient eligibility. */
export function policyDestinations(
  rule: PolicyListRule,
  channels: PolicyListChannel[],
  personal: PolicyListChannel | undefined,
  lang: CrmLanguage,
  groupName: (id: string) => string,
): PolicyDestination[] {
  const list: PolicyDestination[] = [],
    options = policyDeliveryChannels(rule),
    groups = notificationGroupIds(rule);
  if (options.includes(LARK_GROUP)) {
    for (const id of groups)
      list.push({
        key: "group:" + id,
        label: groupName(id),
        mode: mode(channels.find((c) => c.id === id)),
        reason:
          channels.find((c) => c.id === id)?.businessDelivery?.reason ||
          (!channels.some((c) => c.id === id) ? "missing_channel" : undefined),
      });
    if (!groups.length)
      list.push({
        key: "group:none",
        label: tr(
          lang,
          "Lark 群未选择",
          "No Lark group selected",
          "Grup Lark belum dipilih",
        ),
        mode: "missing",
      });
  }
  if (options.includes(LARK_PERSONAL)) {
    let state = mode(personal, true);
    let reason = personal?.businessDelivery?.reason;
    if (rule.channels.includes("lark")) {
      const groupMode = mode(channels.find((c) => c.id === groups[0]));
      // Untouched combined policies still depend on their original group configuration.
      if (
        groupMode === "missing" ||
        groupMode === "unknown" ||
        groupMode === "unavailable"
      ) {
        state = groupMode;
        reason =
          channels.find((c) => c.id === groups[0])?.businessDelivery?.reason ||
          "missing_channel";
      } else if (groupMode === "paused") {
        state = "paused";
        reason = "hourly_paused";
      } else if (groupMode === "simulation" || state === "simulation") {
        state = "simulation";
        if (groupMode === "simulation")
          reason = channels.find((c) => c.id === groups[0])?.businessDelivery
            ?.reason;
      }
    }
    list.push({
      key: "personal",
      label: tr(
        lang,
        "负责人 · Lark 私信",
        "Owner · Lark DM",
        "Penanggung jawab · Lark pribadi",
      ),
      mode: state,
      reason,
    });
  }
  if (options.includes("inapp"))
    list.push({
      key: "inapp",
      label:
        rule.event === "lead.assigned"
          ? tr(
              lang,
              "新负责人 · 站内",
              "New owner · In-app",
              "Penanggung jawab baru · Dalam aplikasi",
            )
          : rule.event.includes("failed") || rule.event === "daily.digest"
            ? tr(
                lang,
                "CRM 管理者 · 站内",
                "CRM Managers · In-app",
                "Manajer CRM · Dalam aplikasi",
              )
            : tr(
                lang,
                "负责人 · 站内",
                "Owner · In-app",
                "Penanggung jawab · Dalam aplikasi",
              ),
    });
  return list;
}
export function policyModeLabel(
  mode: PolicyDestination["mode"],
  lang: CrmLanguage,
) {
  return mode === "live"
    ? tr(lang, "具备实发条件", "Live eligible", "Siap mengirim")
    : mode === "simulation"
      ? tr(lang, "仅模拟", "Simulation only", "Hanya simulasi")
      : mode === "missing"
        ? tr(lang, "未配置", "Not configured", "Belum dikonfigurasi")
        : mode === "unavailable"
          ? tr(
              lang,
              "当前不可实发",
              "Live unavailable",
              "Pengiriman langsung tidak tersedia",
            )
          : mode === "paused"
            ? tr(lang, "限额暂停", "Limit paused", "Batas dihentikan")
            : mode === "unknown"
              ? tr(
                  lang,
                  "模式未确认",
                  "Mode unverified",
                  "Mode belum diverifikasi",
                )
              : "";
}
export function policySchedule(
  rule: PolicyListRule,
  lang: CrmLanguage,
  globalZone?: string,
) {
  const options = policyDeliveryChannels(rule),
    timed =
      options.includes(LARK_GROUP) ||
      options.includes(LARK_PERSONAL) ||
      rule.event === "daily.digest";
  const kind = !timed
    ? "immediate"
    : rule.event === "daily.digest"
      ? "summary"
      : rule.timing;
  const label =
    kind === "summary"
      ? tr(
          lang,
          `每日 ${rule.digestTime} 汇总`,
          `Daily summary ${rule.digestTime}`,
          `Ringkasan harian ${rule.digestTime}`,
        )
      : kind === "digest"
        ? tr(
            lang,
            `${rule.digestTime} 逐条发送`,
            `Individual sends ${rule.digestTime}`,
            `Kirim satu per satu ${rule.digestTime}`,
          )
        : kind === "delay"
          ? tr(
              lang,
              `${rule.delayMinutes} 分钟后`,
              `After ${rule.delayMinutes} min`,
              `Setelah ${rule.delayMinutes} menit`,
            )
          : tr(lang, "立即", "Immediate", "Segera");
  return {
    label,
    quiet:
      !!rule.quiet &&
      options.some((c) => c === LARK_GROUP || c === LARK_PERSONAL),
    zone:
      kind === "digest" || kind === "summary"
        ? rule.calendarMode === "inherit"
          ? globalZone || rule.timezone
          : rule.timezone
        : undefined,
  };
}
export function filterPolicyRows<T extends PolicyListRow>(
  rows: T[],
  view: PolicyListView,
  title: (event: string) => string,
  destinations: (row: T) => PolicyDestination[],
) {
  const query = view.query.trim().toLocaleLowerCase();
  return rows.filter(
    (row) =>
      row.config &&
      (view.status === "all" ||
        (view.status === "enabled" ? row.enabled : !row.enabled)) &&
      (!query ||
        [
          row.id,
          title(row.config.event),
          ...destinations(row).map((d) => d.label),
        ]
          .join(" ")
          .toLocaleLowerCase()
          .includes(query)),
  );
}

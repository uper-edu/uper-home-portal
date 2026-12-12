import { useId } from "react";
import {
  LARK_GROUP,
  LARK_PERSONAL,
  policyDeliveryChannels,
} from "../utils/notificationGroupTargets";
import { ChevronRight } from "lucide-react";
import { AdminSearchField } from "./admin/AdminSearchField";
import { AdminSingleSelect } from "./admin/AdminSingleSelect";
import { AdminSecondaryActions } from "./admin/AdminRecordActions";
import { AdminRowAction } from "./admin/AdminListControl";
import { AdminDisclosure } from "./admin/AdminDisclosure";
import { AdminListState } from "./admin/AdminList";
import { AdminStatus } from "./AdminStatus";
import {
  filterPolicyRows,
  policyDestinations,
  policyModeLabel,
  policySchedule,
  type PolicyListRow,
  type PolicyListChannel,
  type PolicyListView,
} from "../utils/notificationPolicyList";
import type { CrmLanguage } from "../utils/crmLanguage";
import { crmValue } from "../utils/crmLanguage";
import {
  larkNotificationPreview,
  standardLarkKinds,
  type LarkKind,
} from "../utils/larkNotificationPresentation";
import { larkNotificationSample } from "../utils/larkNotificationSamples";
import { dailyDigestPreview } from "../utils/larkDailyDigest";
import { larkNotificationColor } from "../utils/larkNotificationColors";
import {
  isEnrollmentNotification,
  isEnrollmentOwnerNotice,
  enrollmentNotificationHelp,
} from "../utils/enrollmentNotification";
import { larkDeliveryReason } from "../utils/larkDeliveryDiagnostics";
import "./admin/admin-search-field.css";
import "./admin/admin-record-actions.css";
import "./notification-policy-list.css";

type Props<T extends PolicyListRow> = {
  rows: T[];
  channels: PolicyListChannel[];
  personal?: PolicyListChannel;
  view: PolicyListView;
  onViewChange: (view: PolicyListView) => void;
  lang: CrmLanguage;
  isLight: boolean;
  canEdit: boolean;
  busy: boolean;
  eventLabel: (event: string) => string;
  groupName: (id: string) => string;
  globalZone?: string;
  onEdit: (row: T) => void;
  onDelete: (row: T) => void;
  editorId: (id: string) => string;
};
export function NotificationPolicyList<T extends PolicyListRow>({
  rows,
  channels,
  personal,
  view,
  onViewChange,
  lang,
  isLight,
  canEdit,
  busy,
  eventLabel,
  groupName,
  globalZone,
  onEdit,
  onDelete,
  editorId,
}: Props<T>) {
  const prefix = useId(),
    t = (zh: string, en: string, id: string) =>
      lang === "zh" ? zh : lang === "id" ? id : en;
  const routes = (row: T) =>
    policyDestinations(row.config!, channels, personal, lang, groupName);
  const visible = filterPolicyRows(rows, view, eventLabel, routes);
  const toggle = (id: string) =>
    onViewChange({
      ...view,
      expanded: view.expanded.includes(id)
        ? view.expanded.filter((v) => v !== id)
        : [...view.expanded, id],
    });
  const technical = (id: string) => {
    onViewChange({
      ...view,
      expanded: [...new Set([...view.expanded, id])],
      technical: [...new Set([...view.technical, id])],
    });
    requestAnimationFrame(() =>
      document
        .getElementById(prefix + "-technical-" + id)
        ?.querySelector("summary")
        ?.focus({ preventScroll: true }),
    );
  };
  return (
    <div className="notification-policy-collection">
      <div className="notification-policy-toolbar">
        <AdminSearchField
          label={t(
            "搜索事件或接收对象",
            "Search events or recipients",
            "Cari peristiwa atau penerima",
          )}
          placeholder={t(
            "搜索事件或接收对象",
            "Search events or recipients",
            "Cari peristiwa atau penerima",
          )}
          value={view.query}
          onChange={(query) => onViewChange({ ...view, query })}
        />
        <AdminSingleSelect
          className="notification-policy-status-filter"
          label={t(
            "策略启停筛选",
            "Policy status filter",
            "Filter status kebijakan",
          )}
          value={view.status} filterBaseline="all"
          options={[
            {
              value: "all",
              label: t("全部策略", "All policies", "Semua kebijakan"),
            },
            { value: "enabled", label: t("已启用", "Enabled", "Aktif") },
            {
              value: "inactive",
              label: t("停用／草稿", "Inactive / draft", "Nonaktif / draf"),
            },
          ]}
          onChange={(status) =>
            onViewChange({
              ...view,
              status: status as PolicyListView["status"],
            })
          }
          lang={lang}
          isLight={isLight}
        />
        <span className="notification-policy-count">
          {t(
            `${visible.length} 条策略`,
            `${visible.length} policies`,
            `${visible.length} kebijakan`,
          )}
        </span>
      </div>
      {!!visible.length && (
        <div
          className="notification-policy-compact-list"
          aria-label={t(
            "通知策略列表",
            "Notification policies",
            "Daftar kebijakan notifikasi",
          )}
        >
          <div className="notification-policy-columns" aria-hidden="true">
            <span>
              {t("通知事件", "Notification event", "Peristiwa notifikasi")}
            </span>
            <span>
              {t(
                "接收对象与实际发送",
                "Recipients and effective delivery",
                "Penerima dan pengiriman efektif",
              )}
            </span>
            <span>{t("发送安排", "Schedule", "Jadwal")}</span>
            <span>{t("策略状态", "Policy status", "Status kebijakan")}</span>
            <span>{t("操作", "Actions", "Tindakan")}</span>
          </div>
          {visible.map((row) => {
            const r = row.config!,
              expanded = view.expanded.includes(row.id),
              destinations = routes(row),
              schedule = policySchedule(r, lang, globalZone),
              filters = [
                { label: t("来源", "Source", "Sumber"), values: r.sources },
                { label: t("等级", "Tier", "Kelompok"), values: r.tiers },
                { label: t("阶段", "Stage", "Tahap"), values: r.states },
              ].filter((f) => f.values?.length);
            const hasLark = policyDeliveryChannels(r).some(
              (c) => c === LARK_GROUP || c === LARK_PERSONAL,
            );
            const title = eventLabel(r.event),
              id = prefix + "-detail-" + row.id,
              techId = prefix + "-technical-" + row.id;
            const enrollment = isEnrollmentNotification(r.event);
            // Order and proof notices describe each saved owner route; other enrollment records stay group-only.
            const ownerRoutes = isEnrollmentOwnerNotice(r.event) ? policyDeliveryChannels(r) : [];
            const recipient = enrollment
              ? ownerRoutes.some((route) => route !== LARK_GROUP)
                ? [
                    ...(ownerRoutes.includes(LARK_GROUP)
                      ? [t("所选 Lark 群", "Selected Lark groups", "Grup Lark yang dipilih")]
                      : []),
                    ...(ownerRoutes.includes("inapp")
                      ? [t("负责人站内通知", "Owner in-app notice", "Notifikasi penanggung jawab dalam aplikasi")]
                      : []),
                    ...(ownerRoutes.includes(LARK_PERSONAL)
                      ? [t("负责人 Lark 私信（需已绑定账号）", "Owner Lark personal message (linked account required)", "Pesan pribadi Lark penanggung jawab (akun tertaut)")]
                      : []),
                  ].join(" + ") +
                  t(
                    "。查看记录仍需原有权限。",
                    ". Linked records retain existing permissions.",
                    ". Catatan terkait tetap memakai izin yang ada.",
                  )
                : t(
                  "仅所选 Lark 群；不发个人私信。查看记录仍需原有权限。",
                  "Selected Lark groups only; no personal messages. Linked records retain existing permissions.",
                  "Hanya grup Lark yang dipilih; tanpa pesan pribadi. Catatan terkait tetap memakai izin yang ada.",
                )
              : r.event === "lead.assigned"
                ? t(
                    "仅新负责人；仍须满足账号绑定与权限条件。",
                    "New owner only; binding and permission checks still apply.",
                    "Hanya penanggung jawab baru; pengikatan akun dan izin tetap berlaku.",
                  )
                : r.event.includes("failed") || r.event === "daily.digest"
                  ? t(
                      "按原规则通知有权限的 CRM 管理者。",
                      "Authorized CRM Managers, following the existing rule.",
                      "Manajer CRM berizin, sesuai aturan yang ada.",
                    )
                  : t(
                      "有效负责人；无有效负责人时按原规则路由至 CRM 管理者。私信仍须有有效绑定与权限。",
                      "Valid owner; otherwise existing CRM Manager routing. Direct messages still require eligible bindings and permissions.",
                      "Penanggung jawab valid; jika tidak ada, gunakan rute Manajer CRM yang ada. Pesan pribadi tetap memerlukan akun tertaut dan izin.",
                    );
            const language = ["zh", "en", "id"].includes(r.language)
              ? (r.language as CrmLanguage)
              : "en";
            const preview =
              r.event === "daily.digest"
                ? dailyDigestPreview({
                    language,
                    date: "2030-01-06",
                    timezone: r.timezone,
                    counts: [
                      { stage: "progress:unreached", count: 8 },
                      { stage: "progress:discovery", count: 3 },
                    ],
                    filtered: !!filters.length,
                  })
                : standardLarkKinds.includes(r.event as LarkKind)
                  ? larkNotificationPreview(
                      larkNotificationSample(r.event as LarkKind, language),
                    )
                  : null;
            const color = larkNotificationColor(r.event);
            return (
              <article
                key={row.id}
                className="notification-policy-compact-item"
                data-policy={row.id}
                data-expanded={expanded || undefined}
              >
                <div className="notification-policy-compact-row">
                  <div>
                    <h4>{title}</h4>
                    {r.requiresRoutingReview && (
                      <p className="notification-policy-alert">
                        {t(
                          "历史范围待复核",
                          "Historical scope needs review",
                          "Cakupan lama perlu ditinjau",
                        )}
                      </p>
                    )}
                    {filters.length > 0 && (
                      <p className="notification-policy-filter-summary">
                        {filters
                          .map(
                            (f) =>
                              f.label +
                              " · " +
                              f.values.map((v) => crmValue(v, lang)).join("、"),
                          )
                          .join("；")}
                      </p>
                    )}
                  </div>
                  <div className="notification-policy-destinations">
                    {destinations.map((d) => (
                      <div
                        key={d.key}
                        className="notification-policy-destination"
                      >
                        <span>{d.label}</span>
                        {d.mode && (
                          <span
                            className="notification-policy-mode"
                            data-mode={d.mode}
                            title={
                              larkDeliveryReason(d.reason, lang) || undefined
                            }
                          >
                            {policyModeLabel(d.mode, lang)}
                          </span>
                        )}
                      </div>
                    ))}
                    {!destinations.length && (
                      <span className="notification-policy-alert">
                        {t(
                          "未选择通知渠道",
                          "No delivery channel selected",
                          "Saluran notifikasi belum dipilih",
                        )}
                      </span>
                    )}
                  </div>
                  <div className="notification-policy-schedule">
                    <span>{schedule.label}</span>
                    {schedule.zone && <small>{schedule.zone}</small>}
                    {schedule.quiet && (
                      <small>
                        {t(
                          "有静默时段",
                          "Quiet hours apply",
                          "Jam tenang berlaku",
                        )}
                      </small>
                    )}
                  </div>
                  <div className="notification-policy-enabled">
                    <AdminStatus active={!!row.enabled}>
                      {row.enabled
                        ? t("已启用", "Enabled", "Aktif")
                        : t(
                            "停用／草稿",
                            "Inactive / draft",
                            "Nonaktif / draf",
                          )}
                    </AdminStatus>
                  </div>
                  <div className="notification-policy-row-actions">
                    <AdminRowAction
                      className="notification-policy-toggle"
                      aria-expanded={expanded}
                      aria-controls={id}
                      aria-label={t(
                        `${expanded ? "收起" : "展开"}${title}详情`,
                        `${expanded ? "Collapse" : "Expand"} ${title} details`,
                        `${expanded ? "Tutup" : "Buka"} detail ${title}`,
                      )}
                      onClick={() => toggle(row.id)}
                    >
                      {expanded
                        ? t("收起", "Collapse", "Tutup")
                        : t("详情", "Details", "Detail")}
                      <ChevronRight size={13} aria-hidden="true" />
                    </AdminRowAction>
                    {canEdit && (
                      <AdminRowAction
                        id={editorId(row.id)}
                        disabled={busy}
                        onClick={() => onEdit(row)}
                      >
                        {t("调整", "Edit", "Edit")}
                      </AdminRowAction>
                    )}
                    <AdminSecondaryActions
                      alwaysMenu
                      label={t(
                        `${title}更多操作`,
                        `${title} more actions`,
                        `Tindakan lain ${title}`,
                      )}
                      disabled={busy}
                    >
                      <AdminRowAction onClick={() => technical(row.id)}>
                        {t(
                          "查看技术信息",
                          "View technical details",
                          "Lihat detail teknis",
                        )}
                      </AdminRowAction>
                      {canEdit && typeof row.version === "number" && (
                        <AdminRowAction
                          data-action-tone="danger"
                          onClick={() => onDelete(row)}
                        >
                          {t("删除策略", "Delete policy", "Hapus kebijakan")}
                        </AdminRowAction>
                      )}
                    </AdminSecondaryActions>
                  </div>
                </div>
                {expanded && (
                  <div className="notification-policy-expanded" id={id}>
                    <div className="notification-policy-detail-grid">
                      <section>
                        <h5>
                          {t(
                            "触发与范围",
                            "Trigger and scope",
                            "Pemicu dan cakupan",
                          )}
                        </h5>
                        <dl>
                          <dt>
                            {t(
                              "业务事件",
                              "Business event",
                              "Peristiwa bisnis",
                            )}
                          </dt>
                          <dd>
                            {title}
                            {enrollment && (
                              <p className="notification-policy-filter-summary">
                                {enrollmentNotificationHelp(
                                  r.event as Parameters<
                                    typeof enrollmentNotificationHelp
                                  >[0],
                                  lang,
                                )}
                              </p>
                            )}
                          </dd>
                          <dt>
                            {t("适用范围", "Applies to", "Berlaku untuk")}
                          </dt>
                          <dd>
                            {enrollment
                              ? t(
                                  "对应的验证、订单或凭证记录",
                                  "Matching verification, order or proof",
                                  "Catatan verifikasi, pesanan atau bukti terkait",
                                )
                              : filters.length
                                ? filters.map((f) => (
                                    <div key={f.label}>
                                      {f.label} ·{" "}
                                      {f.values
                                        .map((v) => crmValue(v, lang))
                                        .join("、")}
                                    </div>
                                  ))
                                : t(
                                    "沿用现有策略范围",
                                    "Existing policy scope",
                                    "Cakupan kebijakan yang ada",
                                  )}
                          </dd>
                          <dt>
                            {t(
                              "接收规则",
                              "Recipient routing",
                              "Rute penerima",
                            )}
                          </dt>
                          <dd>{recipient}</dd>
                        </dl>
                      </section>
                      <section>
                        <h5>
                          {t("投递规则", "Delivery rules", "Aturan pengiriman")}
                        </h5>
                        <dl>
                          <dt>{t("通知语言", "Language", "Bahasa")}</dt>
                          <dd>
                            {
                              {
                                zh: "中文",
                                en: "English",
                                id: "Bahasa Indonesia",
                              }[language]
                            }
                          </dd>
                          <dt>
                            {t("重复抑制", "Deduplication", "Deduplikasi")}
                          </dt>
                          <dd>
                            {enrollment
                              ? t(
                                  "按业务记录去重，不合并不同订单或凭证",
                                  "Per business record; distinct orders or proofs are not merged",
                                  "Per catatan bisnis; pesanan atau bukti berbeda tidak digabung",
                                )
                              : !hasLark
                                ? t(
                                    "不适用（仅站内消息）",
                                    "Not applicable (in-app only)",
                                    "Tidak berlaku (hanya dalam aplikasi)",
                                  )
                                : r.dedupeMinutes
                                  ? t(
                                      `${r.dedupeMinutes} 分钟；沿用原去重条件`,
                                      `${r.dedupeMinutes} min; existing deduplication rules`,
                                      `${r.dedupeMinutes} menit; aturan deduplikasi yang ada`,
                                    )
                                  : t(
                                      "无时间窗口抑制；业务记录去重仍按原规则",
                                      "No time-window suppression; existing record deduplication still applies",
                                      "Tanpa penekanan berdasarkan waktu; deduplikasi catatan yang ada tetap berlaku",
                                    )}
                          </dd>
                          <dt>
                            {t(
                              "暂时失败重试",
                              "Transient retries",
                              "Ulangi kegagalan sementara",
                            )}
                          </dt>
                          <dd>
                            {!hasLark
                              ? t(
                                  "不适用（仅站内消息）",
                                  "Not applicable (in-app only)",
                                  "Tidak berlaku (hanya dalam aplikasi)",
                                )
                              : r.retries?.length
                                ? t(
                                    `${r.retries.join("、")} 分钟`,
                                    `${r.retries.join(", ")} min`,
                                    `${r.retries.join(", ")} menit`,
                                  )
                                : t(
                                    "不自动重试",
                                    "No automatic retries",
                                    "Tidak dicoba ulang otomatis",
                                  )}
                          </dd>
                          {schedule.quiet && r.quiet && (
                            <>
                              <dt>
                                {t("静默时段", "Quiet hours", "Jam tenang")}
                              </dt>
                              <dd>
                                {r.quiet.start}–{r.quiet.end} ·{" "}
                                {r.calendarMode === "inherit"
                                  ? globalZone || r.timezone
                                  : r.timezone}
                              </dd>
                            </>
                          )}
                          <dt>
                            {t(
                              "结果未知",
                              "Unknown result",
                              "Hasil belum pasti",
                            )}
                          </dt>
                          <dd>
                            {t(
                              "先核对，不自动重发",
                              "Check first; no automatic replay",
                              "Periksa dahulu; tidak dikirim ulang otomatis",
                            )}
                          </dd>
                        </dl>
                      </section>
                      <section>
                        <h5>
                          {t("消息预览", "Message preview", "Pratinjau pesan")}
                        </h5>
                        <div className="notification-policy-preview">
                          <div
                            className="notification-policy-preview-heading"
                            style={{
                              color: color.foreground,
                              background: color.background,
                            }}
                          >
                            {preview?.title || title}
                          </div>
                          <div className="notification-policy-preview-body">
                            {preview ? (
                              preview.rows.map((p, i) => (
                                <p key={i}>
                                  <strong>{p.label}</strong> · {p.value}
                                </p>
                              ))
                            ) : (
                              <p>
                                {r.template.replace(
                                  /\{\{(event|name|owner|due|action)\}\}/g,
                                  (_, k) =>
                                    ({
                                      event: title,
                                      name: "Maya Putri",
                                      owner: "Sample advisor",
                                      due: "2030-01-06 18:00",
                                      action: "Sample follow-up",
                                    })[k as string] || "",
                                )}
                              </p>
                            )}
                            <p className="notification-policy-preview-note">
                              {t(
                                "虚构内容预览，不发送消息。",
                                "Synthetic preview only; no delivery.",
                                "Pratinjau fiktif; tidak ada pengiriman.",
                              )}
                            </p>
                          </div>
                        </div>
                      </section>
                    </div>
                    <AdminDisclosure
                      id={techId}
                      heading={t(
                        "技术信息",
                        "Technical details",
                        "Detail teknis",
                      )}
                      density="compact"
                      open={view.technical.includes(row.id)}
                      onToggle={(e) => {
                        const open = e.currentTarget.open;
                        if (open !== view.technical.includes(row.id))
                          onViewChange({
                            ...view,
                            technical: open
                              ? [...view.technical, row.id]
                              : view.technical.filter((v) => v !== row.id),
                          });
                      }}
                    >
                      <dl className="notification-policy-technical">
                        <dt>{t("策略标识", "Policy ID", "ID kebijakan")}</dt>
                        <dd>
                          <code>{row.id}</code>
                        </dd>
                        <dt>{t("版本", "Version", "Versi")}</dt>
                        <dd>v{row.version}</dd>
                        <dt>{t("时区", "Timezone", "Zona waktu")}</dt>
                        <dd>
                          {r.calendarMode === "inherit"
                            ? globalZone || r.timezone
                            : r.timezone}
                        </dd>
                      </dl>
                    </AdminDisclosure>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      {!visible.length && <AdminListState lang={lang} state="empty" compact />}
      <p className="notification-policy-list-note">
        {t(
          "策略启停、渠道模式与发送结果分别显示。实际结果请查看“发送记录”。",
          "Policy status, channel mode and delivery outcome are separate. Check Delivery records for actual results.",
          "Status kebijakan, mode saluran, dan hasil pengiriman ditampilkan terpisah. Periksa Catatan pengiriman untuk hasil sebenarnya.",
        )}
      </p>
    </div>
  );
}

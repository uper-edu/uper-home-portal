import { AdminDisclosure } from "./admin/AdminDisclosure";
import { AdminRowAction } from "./admin/AdminListControl";
import type { CrmLanguage } from "../utils/crmLanguage";
import type { LarkBusinessContext } from "../utils/larkDeliveryDiagnostics";
export type NotificationDeliveryDiagnostics = {
  businessContext: LarkBusinessContext;
  missingReferences: { id: string; channel: string; enabled: boolean }[];
};
export function NotificationDeliverySummary({
  data,
  lang,
  eventLabel,
  canConfigure=false,
}: {
  data: NotificationDeliveryDiagnostics | undefined;
  lang: CrmLanguage;
  eventLabel: (id: string) => string;
  canConfigure?:boolean;
}) {
  const t = (zh: string, en: string, id: string) =>
    lang === "zh" ? zh : lang === "id" ? id : en;
  if (!data) return null;
  const affected = new Set(
    data.missingReferences.filter((r) => r.enabled).map((r) => r.id),
  ).size;
  const paused = !data.businessContext.enabled || data.businessContext.isolated;
  return (
    <section
      className="notification-delivery-summary"
      aria-label={t(
        "业务发送诊断",
        "Business delivery diagnostics",
        "Diagnostik pengiriman bisnis",
      )}
    >
      <div className="notification-delivery-heading">
      <p
        className="notification-delivery-effective"
        data-paused={paused || undefined}
      >
        <strong>{t('Lark 业务通知','Lark business notifications','Notifikasi bisnis Lark')} · {paused?t('仅模拟','Simulation only','Hanya simulasi'):t('允许实发','Live permitted','Pengiriman nyata diizinkan')}</strong>
        <span>{paused
          ? t(
              "当前业务实发未开启，不向 Lark 发送业务通知",
              "Live business delivery is off; no business notifications are sent to Lark",
              "Pengiriman bisnis nyata tidak aktif; notifikasi bisnis tidak dikirim ke Lark",
            )
          : t(
              "本环境允许业务实发，仍需渠道、凭证及接收条件全部满足",
              "This environment permits live business delivery; channel, credentials and recipient checks still apply",
              "Lingkungan ini mengizinkan pengiriman bisnis nyata; kanal, kredensial dan penerima tetap diperiksa",
            )}</span>
      </p>
      {canConfigure&&<AdminRowAction href="/system?tab=credentials&credentialTopic=lark">{t('前往 Lark 配置','Open Lark settings','Buka pengaturan Lark')}</AdminRowAction>}
      </div>
      <AdminDisclosure
        density="compact"
        heading={t(
          `发送条件与群／个人路由${affected ? " · " + affected + "条启用策略缺少群渠道" : ""}`,
          `Delivery conditions and group / personal routing${affected ? " · " + affected + " enabled policies lack a group channel" : ""}`,
          `Syarat pengiriman dan rute grup / pribadi${affected ? " · " + affected + " kebijakan aktif tanpa kanal grup" : ""}`,
        )}
      >
        <p>
          {t(
            "策略启用、渠道保存模式、实际发送和投递结果是不同状态。群消息发往所选群；个人消息还需有效负责人、账号绑定、偏好及权限。",
            "Policy status, saved channel mode, effective delivery and outcomes are separate. Groups use selected destinations; personal messages also require a valid owner, binding, preferences and permissions.",
            "Status kebijakan, mode tersimpan, pengiriman efektif dan hasil adalah hal berbeda. Grup memakai tujuan terpilih; pesan pribadi juga memerlukan penanggung jawab valid, akun tertaut, preferensi dan izin.",
          )}
        </p>
        <p>
          {t(
            "邮箱验证、新订单及付款凭证的独立通知仅发所选群；新客户验证合入原“新客户”通知，沿用该策略的群／个人选择。客户分配仅通知新负责人；日汇总和投递告警不发个人私信。",
            "Separate email-verification, new-order and proof notices use selected groups only; new-customer verification enriches New lead and retains its saved group / personal selection. Assignment goes only to the new owner; daily summaries and delivery alerts have no personal messages.",
            "Notifikasi terpisah untuk verifikasi email, pesanan baru dan bukti hanya ke grup terpilih; verifikasi pelanggan baru memperkaya Pelanggan baru dan mengikuti pilihan grup / pribadi yang tersimpan. Penugasan hanya ke penanggung jawab baru; ringkasan harian dan peringatan pengiriman tanpa pesan pribadi.",
          )}
        </p>
        {data.missingReferences.length > 0 && (
          <>
            <p className="notification-policy-alert">
              {t(
                "以下群引用不存在，保留原配置，不自动改投或重放历史通知。请选择对应策略核对。",
                "These group references are missing. Existing settings remain unchanged; no automatic rerouting or replay. Open a policy to review.",
                "Referensi grup berikut tidak ada. Pengaturan dipertahankan; tanpa pengalihan atau pengiriman ulang otomatis. Buka kebijakan untuk meninjau.",
              )}
            </p>
            <ul className="notification-delivery-missing">
              {data.missingReferences.map((r) => (
                <li key={r.id + ":" + r.channel}>
                  <span>
                    {eventLabel(r.id)} · <code>{r.channel}</code> ·{" "}
                    {r.enabled
                      ? t("已启用", "Enabled", "Aktif")
                      : t("已停用", "Inactive", "Nonaktif")}
                  </span>
                  <AdminRowAction
                    href={
                      "/crm?" +
                      new URLSearchParams({
                        tab: "policy",
                        policyTopic: "notification-rules",
                        notificationRule: r.id,
                      })
                    }
                  >
                    {t("查看策略", "View policy", "Lihat kebijakan")}
                  </AdminRowAction>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="notification-policy-list-note">
          {t(
            "手动测试消息与业务暂停分开控制，会按测试弹窗确认的模式执行。接口接受不代表群内实收、员工已读或业务已处理。",
            "Manual test messages are separate from the business pause and use the mode confirmed in their dialog. API acceptance does not prove group receipt, reading or business completion.",
            "Pesan uji manual terpisah dari jeda bisnis dan memakai mode yang dikonfirmasi di dialognya. Penerimaan API bukan bukti diterima grup, dibaca, atau pekerjaan selesai.",
          )}
        </p>
      </AdminDisclosure>
    </section>
  );
}

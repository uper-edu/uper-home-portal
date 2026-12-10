import type {EnrollmentClassIdentity} from './enrollmentCatalog.ts';
export const enrollmentNotificationKinds = ['enrollment.email_verified', 'enrollment.order_created', 'enrollment.proof_received','enrollment.application_needs_help'] as const;
export type EnrollmentNotificationKind = typeof enrollmentNotificationKinds[number];
export const isEnrollmentNotification = (event: string): event is EnrollmentNotificationKind => enrollmentNotificationKinds.some(kind => kind === event);
/** Order milestones that also reach the customer's owner: an in-app notice and an eligible Lark personal message. */
export const enrollmentOwnerNoticeKinds = ['enrollment.order_created', 'enrollment.proof_received'] as const satisfies readonly EnrollmentNotificationKind[];
export type EnrollmentOwnerNoticeKind = typeof enrollmentOwnerNoticeKinds[number];
export const isEnrollmentOwnerNotice = (event: string): event is EnrollmentOwnerNoticeKind => enrollmentOwnerNoticeKinds.some(kind => kind === event);
export function enrollmentNotificationTitle(event: EnrollmentNotificationKind, language: string) {
  const labels: Record<EnrollmentNotificationKind, readonly [string, string, string]> = {
    'enrollment.application_needs_help': ['报名建单需协助','Application needs assistance','Pengajuan perlu bantuan'],
    'enrollment.email_verified': ['报名邮箱已验证', 'Enrollment email verified', 'Email pendaftaran terverifikasi'],
    'enrollment.order_created': ['报名订单已创建', 'Enrollment order created', 'Pesanan pendaftaran dibuat'],
    'enrollment.proof_received': ['付款凭证已提交', 'Payment proof submitted', 'Bukti pembayaran dikirim'],
  };
  return labels[event][language === 'zh' ? 0 : language === 'id' ? 2 : 1];
}
export function enrollmentNotificationHelp(event: EnrollmentNotificationKind, language: string) {
  const labels: Record<EnrollmentNotificationKind, readonly [string, string, string]> = {
    'enrollment.application_needs_help': ['报名资料已保存但尚未确认建单；按意向去重。结果未知先查询，不直接重试。不自动创建策略、启用发送或补发历史消息。','Details are saved but an order is not confirmed. Deduplicated per intent. Check unknown outcomes before retrying. No rule is created or enabled and no historical replay occurs.','Data tersimpan tetapi pesanan belum terkonfirmasi. Deduplikasi per minat. Periksa hasil tidak diketahui sebelum mencoba lagi. Tidak membuat atau mengaktifkan aturan maupun mengirim ulang riwayat.'],
    'enrollment.email_verified': ['新有效客户合并在“新客户”通知中；本项通知已有客户或身份待核对的报名邮箱验证。不包括复用验证会话和仅登录的验证码。', 'New eligible customers use the enriched New lead notice. This notice covers existing customers or identity-review cases after enrollment email verification, excluding reused sessions and login codes.', 'Pelanggan baru yang valid memakai notifikasi Pelanggan baru. Notifikasi ini untuk pelanggan lama atau tinjauan identitas setelah verifikasi email pendaftaran, bukan sesi yang masih valid atau kode masuk.'],
    'enrollment.order_created': ['有效报名订单创建后通知，不表示已经付款。运营通知发往所选 Lark 群；订单客户的负责人同时收到站内通知和已绑定账号的 Lark 私信，可打开关联商机。', 'Notifies after a valid enrollment order is created; this does not confirm payment. Selected Lark groups receive the operational card. The customer\'s owner also gets an in-app notice and an eligible Lark personal message that opens the linked opportunity.', 'Dikirim setelah pesanan pendaftaran yang valid dibuat; bukan konfirmasi pembayaran. Grup Lark terpilih menerima kartu operasional. Penanggung jawab pelanggan juga menerima notifikasi dalam aplikasi dan pesan pribadi Lark yang memenuhi syarat untuk membuka peluang terkait.'],
    'enrollment.proof_received': ['新付款凭证提交后通知。同一订单的同一凭证不重复发送；实际到账以财务核验为准。负责人通知让销售看到「凭证待财务核实」，可据此答复客户进度。', 'Notifies when a new payment proof is submitted. Repeated copies of the same order proof do not repeat; Finance verifies actual receipts. The owner notice shows that verification is pending, so Sales can answer progress questions.', 'Dikirim saat bukti pembayaran baru diajukan. Bukti yang sama pada pesanan yang sama tidak dikirim ulang; Keuangan memverifikasi dana masuk. Notifikasi penanggung jawab menunjukkan verifikasi masih tertunda, sehingga Penjualan dapat menjawab pertanyaan progres.'],
  };
  return labels[event][language === 'zh' ? 0 : language === 'id' ? 2 : 1];
}
/** Server-resolved facts, never an arbitrary client-provided card or destination. */
export type EnrollmentNotificationSource = {
  kind: EnrollmentNotificationKind; name: string; classTitle: string; occurredAt: string;
  classIdentity?: EnrollmentClassIdentity;
  intentId?: string; assistanceId?: string; orderId?: string; opportunityId?: string; leadId?: string;
  price?: number; received?: number; reportedAmount?: number; state?: string;
  identityPending?: boolean; ownerId?: string; orderOutcome?: 'unknown'|'not_created';
};
export function enrollmentNotificationPath(source: EnrollmentNotificationSource) {
  if(source.kind==='enrollment.application_needs_help')return '/crm?'+new URLSearchParams({tab:'leads',customerArea:'applications',intent:source.intentId!,intentStage:'all'});
  if(source.kind==='enrollment.email_verified'&&source.assistanceId)return '/crm?'+new URLSearchParams({tab:'opportunities',opportunity:source.opportunityId!});
  if (source.kind === 'enrollment.email_verified') return '/crm?' + new URLSearchParams({tab: 'leads', customerArea: 'applications', intentStage: 'all', intent: source.intentId!});
  if (source.kind === 'enrollment.proof_received') return '/finance?' + new URLSearchParams({enrollmentOrder: source.orderId!});
  // Finance opens the exact order. Eligible sales staff have a separate linked-opportunity action.
  return '/finance?' + new URLSearchParams({enrollmentOrder: source.orderId!});
}
/** The owner works in CRM: the linked opportunity when present, otherwise the customer record. */
export function enrollmentOwnerPath(target: {opportunityId?: unknown; leadId?: unknown; orderId?: string}) {
  if (typeof target.opportunityId === 'string' && target.opportunityId)
    return '/crm?' + new URLSearchParams({tab: 'opportunities', opportunity: target.opportunityId});
  if (typeof target.leadId === 'string' && target.leadId)
    return '/crm?' + new URLSearchParams({tab: 'leads', lead: target.leadId});
  if (target.orderId) return '/finance?' + new URLSearchParams({enrollmentOrder: target.orderId});
  return undefined;
}

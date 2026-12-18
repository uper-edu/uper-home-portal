import { readAdminLanguage } from "./adminLanguagePreference";
import {targetUnavailable} from './crmNotificationTarget';
import {isSalesProgressStage,progressLabel} from './crmSalesProgress';
import {outreachText} from './crmOutreach';
import {trustError} from "./crmTrustLanguage";
import {accessError} from "./accessLanguage";
import { crmId } from "./crmIndonesian";
import { useEffect, useState } from "react";
import { safeStorage } from "./safeStorage";
export type CrmLanguage = "en" | "zh" | "id";
export const crmLocale = (lang: CrmLanguage) =>
  lang === "id" ? "id-ID" : lang === "zh" ? "zh-CN" : "en-GB";
export function useCrmLanguage() {
  const [lang, setState] = useState<CrmLanguage>(readAdminLanguage);
  const setLang = (value: CrmLanguage) => {
    setState(value);
    safeStorage.setItem("uper_admin_lang", value);
    // Keep the existing CRM preference key for callers outside the workspaces.
    safeStorage.setItem("uper_crm_lang", value);
    window.dispatchEvent(new Event("uper-admin-preferences"));
  };
  useEffect(() => {
    const update = () => setState(readAdminLanguage());
    window.addEventListener("storage", update);
    window.addEventListener("uper-admin-preferences", update);
    return () => { window.removeEventListener("storage", update); window.removeEventListener("uper-admin-preferences", update); };
  }, []);

  return [lang, setLang] as const;
}
const values: Record<string, [string, string]> = {
  inapp: ["In-app notification", "站内通知"],
  lark: ["Lark", "Lark"],
  sms: ["SMS", "短信"],
  minutes: ["minutes", "分钟"],
  hours: ["hours", "小时"],
  days: ["days", "天"],
  homepage_widget: ["Homepage assistant", "主页助手"],
  homepage_floating_chatbot: ["Homepage assistant", "主页助手"],
  standalone_chat: ["Consultation page", "独立咨询页"],
  legacy_unknown: ["Historical source unknown", "历史来源未知"],
  mbti_test: ["Personality assessment", "性格测评"],
  download_guide: ["Guide download", "资料下载"],
  campus_career_talk: ["Campus career talk", "校园职业讲座"],
  school_talk: ["School talk", "学校讲座"],
  paid_social: ["Paid social ads", "社交平台广告"],
  organic_dm: ["Direct social message", "社交平台私信"],
  website: ["Website", "官网"],
  expo: ["Exhibition", "展会"],
  "Advisor requested": ["Advisor requested", "请求顾问联系"],
  "Assessment interest": ["Assessment interest", "测评意向"],
  "Asked price": ["Asked price", "咨询价格"],
  "Asked schedule": ["Asked schedule", "询问开班时间"],
  "Asked payment": ["Asked payment", "咨询付款方案"],
  "Ready to enroll": ["Ready to enroll", "准备报名"],
  "Ready to enrol": ["Ready to enrol", "准备报名"],
  Hot: ["Hot", "高意向"],
  "Warm-Offline": ["Warm · On campus", "中意向 · 线下"],
  "Warm-Online": ["Warm · Online", "中意向 · 线上"],
  School: ["School", "院校合作"],
  "Cold-Nurture": ["Cold nurture", "培育池"],
  Unqualified: ["Unqualified", "待评估"],
  New: ["New", "待初访"],
  Contacted: ["Contacted", "已建联"],
  "Assessment Booked": ["Assessment booked", "已约测评"],
  "Assessment Done": ["Assessment done", "测评完成"],
  "Trial Booked": ["Trial booked", "已约试听"],
  "Trial Attended": ["Trial attended", "试听出席"],
  Enrolled: ["Enrolled", "已报名"],
  Lost: ["Lost", "已流失"],
  Connected: ["Connected / replied", "已接通／已回复"],
  "No Response": ["No answer / no reply", "未接通／未回复"],
  "Wrong Number": ["Invalid contact information", "联系方式无效"],
  Interested: ["Interested", "有意向"],
  WhatsApp: ["WhatsApp", "WhatsApp"],
  "Phone Call": ["Phone call", "电话"],
  "Campus Visit": ["Campus visit", "校区面谈"],
  Email: ["Email", "电子邮件"],
  Other: ["Other", "其他"],
  "Working professional": ["Working professional", "在职人士"],
  "Fresh graduate": ["Fresh graduate", "应届毕业生"],
  "University student": ["University student", "大学生"],
  "High school student": ["High school student", "高中生"],
  "Teacher or school staff": ["Teacher or school staff", "教师或学校职员"],
  "Complete beginner": ["Complete beginner", "零基础"],
  Beginner: ["Beginner", "初学者"],
  "Beginner / Zero-base": ["Beginner", "零基础"],
  "Not sure": ["Not sure", "不确定"],
  "Beginner / Not sure": ["Beginner / Not sure", "初学或等级不确定"],
  ZERO: ["Beginner", "零基础"],
  PARTIAL: ["Needs assessment", "待测评"],
  KNOWN: ["Level reported", "已自报等级"],
  ZERO_BASE: ["Beginner", "零基础"],
  Offline: ["On campus", "线下面授"],
  Online: ["Online", "线上直播"],
  "Flexible / Pending": ["Flexible / Pending", "灵活安排／待确认"],
  Unknown: ["Unknown", "未知"],
  "Skip Assessment": ["Skip assessment", "无需测评"],
  "Assessment Needed": ["Assessment needed", "需要测评"],
  consultation: ["Consultation", "咨询跟进"],
  handoff: ["Advisor follow-up", "顾问跟进"],
  booking: ["Booking", "预约跟进"],
  enrollment: ["Enrollment", "报名跟进"],
  new_lead: ["New lead", "新客户跟进"],
  legacy: ["Historical follow-up", "历史跟进"],
  open: ["Open", "待跟进"],
  overdue: ["Overdue", "已逾期"],
  migration_hold: ["Historical task awaiting confirmation", "历史待办待确认"],
  completed: ["Completed", "已完成"],
  "None yet": ["None yet", "暂无"],
  None: ["None", "无"],
  Ready: ["Ready", "已就绪"],
  "Work in China": ["Work in China", "赴华工作"],
  "Study in China or scholarship": [
    "Study in China or scholarship",
    "赴华留学或申请奖学金",
  ],
  "Prepare for HSK certification": [
    "Prepare for HSK certification",
    "准备汉语水平考试",
  ],
  "Improve my Mandarin skills": ["Improve my Mandarin skills", "提升中文能力"],
  "Work at a Chinese or China-Indonesia joint venture company in Indonesia": [
    "Work at a Chinese or China-Indonesia joint venture company in Indonesia",
    "在印尼中资或合资企业工作",
  ],
  campus_offline: ["Campus event", "校园活动"],
  enterprise_offline: ["Enterprise event", "企业活动"],
  edufair: ["Education fair", "教育展会"],
  cpc: ["Paid clicks", "按点击付费"],
  social: ["Social media", "社交媒体"],
  qr_poster: ["QR poster", "二维码海报"],
  flyer: ["Flyer", "传单"],
  email: ["Email", "电子邮件"],
  referral: ["Referral", "转介绍"],
  hsk_assessment: ["HSK assessment", "汉语水平测评"],
  trial_class: ["Trial class", "试听体验课"],
  scholarship_materials: ["Scholarship materials", "奖学金资料"],
  webinar: ["Webinar", "在线讲座"],
  ingestion: ["Ingestion", "来源"],
  profile: ["Profile", "客户画像"],
  academic: ["Assessment", "测评定级"],
  cadence: ["Follow-up rules", "跟进规则"],
  touch: ["Logs and outcomes", "跟进与转化"],
};
// Only call this for system enums/labels, never names or customer free text.
export function crmValue(value: string | null | undefined, lang: CrmLanguage) {
  if(isSalesProgressStage(value))return progressLabel(value,lang);
  if(value==='sales_manual')return lang==='zh'?'销售手工录入':lang==='id'?'Dicatat oleh sales':'Entered by sales';
  if(value==='contact_form')return lang==='zh'?'联系表单':lang==='id'?'Formulir kontak':'Contact form';
  if (!value) return "—";
  const found = values[value];
  return found
    ? lang === "id"
      ? crmId(found[0])
      : found[lang === "zh" ? 1 : 0]
    : value;
}
/** Current-state display only; historical milestone labels keep their original meaning. */
export function crmStageValue(value:any,lang:CrmLanguage){return value&&!isSalesProgressStage(value)?(lang==='zh'?'阶段待确认（原：'+crmValue(value,lang)+'）':lang==='id'?'Tahap perlu dikonfirmasi (lama: '+crmValue(value,lang)+')':'Stage needs confirmation (previous: '+crmValue(value,lang)+')'):crmValue(value,lang);}
export function crmError(message: string, lang: CrmLanguage) {
  if(message==='NOTIFICATION_TARGET_UNAVAILABLE')return targetUnavailable(lang);
  if(/^(IDENTITY_|CONTACT_|SELF_CLAIM_DISABLED|OWNER_MANAGER_REQUIRED|CLAIM_BEFORE_CONTACT)/.test(message))return outreachText(message,lang);
  const campaignErrors: Record<string, [string, string, string]> = {
    enrollment_notification_policy: ['Enrollment notices require Lark group delivery, per-record deduplication and no customer filters.', 'Notifikasi pendaftaran memerlukan grup Lark, deduplikasi per catatan, dan tanpa filter pelanggan.', '报名通知须使用 Lark 群、按业务记录去重，不按客户等级或阶段筛选。'],
    "Confirm the test destination first.": ["Confirm the test destination first.", "Konfirmasi tujuan uji terlebih dahulu.", "请先确认测试目标群。"],
    "Confirm the live test first.": ["Confirm the live test first.", "Konfirmasi uji pengiriman nyata terlebih dahulu.", "请先明确确认真实测试。"],
    "Live test is unavailable.": ["Live testing requires a live channel and a supported runtime.", "Uji nyata memerlukan kanal aktif dan lingkungan yang mendukung.", "真实测试需要实发渠道及允许真实测试的运行环境。"],
    "Notification channel not found.": ["Notification channel not found.", "Kanal notifikasi tidak ditemukan.", "未找到该通知渠道。"],
    "Channel settings changed. Refresh before testing.": ["Channel settings changed. Refresh before testing.", "Pengaturan kanal berubah. Muat ulang sebelum menguji.", "渠道配置已变更，请刷新后再测试。"],
    "Channel is not ready for a test message.": ["Channel is not ready for a test message.", "Kanal belum siap menerima pesan uji.", "此渠道尚未满足发送测试的条件。"],
    "Wait one minute between tests for this channel.": ["Wait one minute between tests for this channel.", "Tunggu satu menit sebelum menguji kanal ini lagi.", "同一渠道两次测试至少间隔一分钟。"],
    "Test result not found.": ["Test result not found.", "Hasil uji tidak ditemukan.", "未查到这次测试的结果。"],
    "This test cannot be confirmed as received.": ["This test cannot be confirmed as received.", "Penerimaan untuk uji ini tidak dapat dikonfirmasi.", "这次测试无法确认群内实收。"],
    "Enter a channel name.": ["Enter a channel name.", "Masukkan nama kanal.", "请填写渠道名称。"],
    "Paste the Lark group bot Webhook address.": ["Paste the Lark group bot Webhook address.", "Tempel alamat Webhook bot grup Lark.", "请粘贴 Lark 群机器人的 Webhook 地址。"],
    "Save a Webhook before enabling live delivery.": ["Save a Webhook before enabling live delivery.", "Simpan Webhook sebelum mengaktifkan pengiriman langsung.", "启用真实发送前，请先保存 Webhook。"],
    "Signing requires a secret reference": ["Signing requires a secret reference.", "Verifikasi tanda tangan memerlukan referensi rahasia.", "开启签名验证后需填写签名密钥引用。"],
    "Enter a valid Lark group Webhook address": ["Enter a valid Lark group Webhook address.", "Masukkan alamat Webhook grup Lark yang valid.", "请填写有效的 Lark 群 Webhook 地址。"],
    "Webhook configuration changed. Reopen the channel and try again.": ["Webhook configuration changed. Reopen the channel and try again.", "Konfigurasi Webhook berubah. Buka kembali kanal lalu coba lagi.", "Webhook 配置已变更，请重新打开渠道后再操作。"],
    "Ask a system administrator to configure Webhook encryption.": ["Ask a system administrator to configure Webhook encryption.", "Minta administrator sistem menyiapkan enkripsi Webhook.", "请联系系统管理员完成 Webhook 安全配置。"],
    "Invalid channel config": ["Check the channel settings.", "Periksa pengaturan kanal.", "请检查渠道设置。"],
    campaign_name_required: ["Enter a campaign name.", "Masukkan nama kampanye.", "请输入活动名称。"],
    campaign_budget_invalid: ["Enter a budget of 0 or more. Negative amounts are not allowed.", "Masukkan anggaran 0 atau lebih. Nilai negatif tidak diperbolehkan.", "请输入大于或等于0的预算，不允许负数。"],
    campaign_link_pending: ["Save the campaign before copying materials that contain its link.", "Simpan kampanye sebelum menyalin materi yang memuat tautannya.", "请先保存活动，再复制包含专属链接的物料。"],
    campaign_code_generated: ["Campaign codes are generated automatically. Refresh this page before creating a campaign.", "Kode kampanye dibuat otomatis. Muat ulang halaman sebelum membuat kampanye.", "活动码由系统自动生成，请刷新页面后创建活动。"],
    campaign_request_required: ["Refresh this page before creating a campaign. Your entries are still in this form.", "Muat ulang halaman sebelum membuat kampanye. Isian Anda masih ada di formulir ini.", "请刷新页面后创建活动，当前填写内容仍保留在表单中。"],
    campaign_request_conflict: ["This creation request was already used with different details. Review the previously created campaign.", "Permintaan ini sudah digunakan dengan rincian berbeda. Periksa kampanye yang sebelumnya dibuat.", "该创建请求已用于不同内容，请先核对之前创建的活动。"],
    campaign_type_required: ["Select a campaign type.", "Pilih jenis kampanye.", "请选择活动类型。"],
    campaign_medium_required: ["Select a delivery medium.", "Pilih bentuk penyelenggaraan.", "请选择举办媒介形态。"],
    campaign_create_unknown: ["The save result is not confirmed. Retrying checks the original creation request.", "Hasil penyimpanan belum terkonfirmasi. Coba lagi untuk memeriksa permintaan awal.", "保存结果尚未确认，重试会核对原创建请求。"],
    campaign_code_conflict: ["This campaign code already exists. Choose another code.", "Kode kampanye ini sudah digunakan. Pilih kode lain.", "活动识别码已存在，请更换。"],
    campaign_code_readonly: ["The campaign code cannot be changed. Its existing links are preserved.", "Kode kampanye tidak dapat diubah agar tautan yang ada tetap berlaku.", "活动识别码不可修改，已有链接保持不变。"],
    campaign_not_found: ["This campaign no longer exists. Your entries have been kept.", "Kampanye ini sudah tidak ada. Isian Anda tetap tersimpan di formulir.", "活动已不存在，本次填写内容已保留。"],
    campaign_save_failed: ["The campaign could not be saved. Your entries have been kept. Please try again.", "Kampanye belum berhasil disimpan. Isian Anda tetap tersimpan di formulir. Silakan coba lagi.", "活动保存失败，填写内容已保留，请重试。"],
    "Invalid campaign ID": ["Enter a valid campaign code of up to 100 characters.", "Masukkan kode kampanye yang valid, maksimal 100 karakter.", "请输入有效的活动识别码，最多100个字符。"],
  };
  if (campaignErrors[message]) return campaignErrors[message][lang === "en" ? 0 : lang === "id" ? 1 : 2];
  if(["Stage change reason required","Stage changed; refresh and review"].includes(message))return trustError(message,lang);
  if(message==="Record-only cannot complete tasks or change contact arrangements")return lang==='zh'?'仅记录模式不能完成任务或修改联系安排':lang==='id'?'Mode catat saja tidak dapat menyelesaikan tugas atau mengubah pengaturan kontak':message;
  if(message.startsWith("access_"))return accessError(message,lang);
  const known: Record<string, [string, string]> = {
    "Confirm routing review before enabling": ["Confirm routing review before enabling", "请先确认历史通知范围复核，再启用策略"],
    "Use letters, numbers, dots, hyphens and underscores for the ID": ["Use letters, numbers, dots, hyphens and underscores for the ID", "标识只能包含字母、数字、点、横线和下划线。"],
    "Select at least one channel": ["Select at least one channel", "请至少选择一个通知渠道。"],
    "The selected Lark delivery options are not valid for this policy.": ["The selected Lark delivery options are not valid for this policy.", "此策略不支持所选的 Lark 通知方式。"],
    "Configure the selected Lark channel first": ["Configure the selected Lark channel first", "请先配置所选的 Lark 群渠道。"],
    "Select at least one Lark group channel.": ["Select at least one Lark group channel.", "请至少选择一个 Lark 群渠道。"],
    "Select up to 20 distinct Lark group channels.": ["Select up to 20 distinct Lark group channels.", "最多选择 20 个不同的 Lark 群渠道。"],
    "One or more Lark group channels are no longer available.": ["One or more Lark group channels are no longer available.", "有群渠道已不可用，请重新选择。"],
    "Channel settings changed. Refresh before deleting.": ["Channel settings changed. Refresh before deleting.", "渠道设置已更新，请刷新后再删除。"],
    "System channels cannot be deleted.": ["System channels cannot be deleted.", "系统渠道不能删除。"],
    "The system Lark group name cannot be changed.": ["The system Lark group name cannot be changed.", "Lark 群通知的系统渠道名称不能修改。"],
    "Live personal delivery is unavailable.": ["Live personal delivery is unavailable.", "个人渠道暂不能真实发送，请检查 Lark 应用配置。"],
    "Channel settings changed. Refresh before saving.": ["Channel settings changed. Refresh before saving.", "渠道设置已更新，请刷新后再保存。"],
    "Channel save outcome is unknown. Refresh to check the current mode.": ["Channel save outcome is unknown. Refresh to check the current mode.", "暂无法确认渠道是否保存，请刷新核对发送模式。"],
    "Policy changed. Refresh before deleting.": ["Policy changed. Refresh before deleting.", "策略已更新，请刷新后再删除。"],
    "Policy deletion outcome is unknown. Refresh the list to check.": ["Policy deletion outcome is unknown. Refresh the list to check.", "删除结果待确认，请刷新策略列表核对。"],
    "This policy has been deleted. Use a new configuration ID.": ["This policy has been deleted. Use a new configuration ID.", "此策略已删除，请使用新的配置标识。"],
    "Remove this channel from its notification policies before deleting it.": ["Remove this channel from its notification policies before deleting it.", "请先从关联的通知策略中移除此渠道。"],
    "This channel has notifications still being sent or waiting to send.": ["This channel has notifications still being sent or waiting to send.", "此渠道还有待发或发送中的通知，请处理后再删除。"],
    "Notification channel has been deleted.": ["Notification channel has been deleted.", "此通知渠道已删除。"],
    "Deletion outcome could not be confirmed. Refresh the channel list to check.": ["Deletion outcome could not be confirmed. Refresh the channel list to check.", "删除结果待确认，请刷新渠道列表核对。"],
    "Assignment notifications are only for the new owner": ["Assignment notifications are only for the new owner", "客户分配通知只发送给新负责人。"],
    "Retired team filters require explicit review": ["Retired team filters require explicit review", "历史团队过滤条件须先明确复核"],
    "Choose a valid campaign": ["Choose a valid campaign", "请选择有效活动"],
    "Choose participation mode": ["Choose participation mode", "请选择参与方式"],
    "Invalid participation reason": ["Invalid participation reason", "参与记录说明格式不正确"],
    "Source campaign changed. Reopen the customer before recording participation.": ["Source campaign changed. Reopen the customer before recording participation.", "来源活动已变化，请重新打开客户核对后记录参与。"],
    "The source campaign does not support participation records": ["The source campaign does not support participation records", "当前来源活动不支持参与确认。"],
    "No participation confirmation to withdraw": ["No participation confirmation to withdraw", "没有可撤销的参与确认。"],
    "Choose participation mode and enter evidence": ["Choose participation mode and enter evidence", "请选择参与方式并填写确认依据"],
    "Attendance request conflict": ["Attendance request conflict", "该提交已被使用，请核对参与记录后重新提交"],
    "Follow-up summary required": ["Enter follow-up notes", "请填写沟通或处理记录"],
 "Save outcome unknown; retry unchanged draft":["Save outcome unknown; retry unchanged draft","保存结果尚未确认，请保留原内容重试"],
 "Contact arrangement reason required":["Contact arrangement reason required","请填写联系安排原因"],
 "Contact arrangement changed; refresh and review":["Contact arrangement changed; refresh and review","联系安排已变化，请刷新核对"],
 "Future review time required":["Future review time required","请选择未来复查时间"],
 "Choose a contact arrangement":["Choose a contact arrangement","请选择等待、培育或停止联系安排"],
 "Invalid communication language":["Invalid communication language","沟通语言无效"],
    "Sales operations configuration required":["Sales operations configuration required","请提供销售运营配置"],
    "Follow-up service unavailable":["Follow-up service unavailable","跟进保存服务暂不可用，请重试"],
    "Invalid buying signal":["Invalid buying signal","购买信号无效"],
    "Owner cannot access and follow up this customer":["Owner cannot access and follow up this customer","该负责人无法在授权范围内查看及跟进此客户"],
    "Invalid sales stage":["Invalid sales stage","销售阶段无效"],
    "Invalid contact channel":["Invalid contact channel","联系渠道无效"],
    "Refresh CRM and use the updated follow-up form": ["Refresh CRM and use the updated follow-up form", "请刷新 CRM 并使用新版跟进表单"],
    "Invalid task selection": ["Invalid task selection", "任务选择无效"],
    "Choose a contact channel": ["Choose a contact channel", "请选择沟通方式"],
    "Choose a task outcome": ["Choose a task outcome", "请选择此任务处理结果"],
    "Task outcome does not match completion": ["Task outcome does not match completion", "任务处理结果与完成项不一致，请重新选择"],
    "Contact sequence changed; refresh and review": ["Contact sequence changed; refresh and review", "联系序列已变化，请刷新后核对"],
    "Choose a contact result": ["Choose a contact result", "请选择联系结果"],
    "Choose the next arrangement": ["Choose the next arrangement", "请选择后续安排"],
    "Explain why no next step is planned": ["Explain why no next step is planned", "请说明暂不安排的原因"],
    "Enter an action, purpose and future time with timezone": ["Enter an action, purpose and future time with timezone", "请填写动作、依据和未来时间"],
    "Follow-up request conflict": ["Follow-up request conflict", "该提交已被使用，请刷新核对"],
    "Selected task changed; refresh and review": ["Selected task changed; refresh and review", "任务状态已变化，请刷新核对"],
    "Only a closed customer can omit the next arrangement": ["Only a closed customer can omit the next arrangement", "仅已成交或关闭客户可省略后续安排"],
    "Keep at least one valid task": ["Keep at least one valid task", "须保留至少一个有效任务"],
    "Existing follow-up task must be retained or completed first": ["Existing follow-up task must be retained or completed first", "请先保留或明确完成已有跟进任务"],
    "Source message unavailable": ["Source message unavailable", "关联消息不可用"],
    "Login required": ["Please sign in.", "请先登录。"],
    "Education platform authentication required": [
      "Please sign in.",
      "请先登录。",
    ],
    "Invalid login ID, email or password": ["Invalid login ID, email or password", "登录ID、邮箱或密码不正确"],
  "Invalid login ID or password": [
      "Invalid login ID or password.",
      "登录账号或密码错误。",
    ],
    "Too many failed attempts; retry later": [
      "Too many failed attempts. Please try later.",
      "失败次数过多，请稍后重试。",
    ],
    "Current password is incorrect": [
      "Current password is incorrect.",
      "当前密码错误。",
    ],
    "New password must contain 8–200 characters": [
      "New password must contain 8–200 characters.",
      "新密码须为 8 至 200 个字符。",
    ],
    "Authentication service unavailable": [
      "Authentication service unavailable. Please try later.",
      "登录服务暂不可用，请稍后重试。",
    ],
    "Permission denied": [
      "You do not have permission for this action.",
      "你没有执行此操作的权限。",
    ],
    "Lead not found": [
      "This lead is unavailable. Refresh the list.",
      "此客户不可访问，请刷新列表。",
    ],
    "Lead has already been assigned; refresh the list": [
      "This lead has already been assigned. Refresh the list.",
      "此客户已被认领或分配，请刷新列表。",
    ],
    "Failed to fetch": [
      "Connection failed. Please retry.",
      "连接失败，请重试。",
    ],
  };
  const found = known[message];
  if (found)
    return lang === "id" ? crmId(found[0]) : found[lang === "zh" ? 1 : 0];
  return lang === "id"
    ? "Permintaan gagal. Silakan coba lagi atau hubungi administrator."
    : lang === "zh"
      ? "操作未成功，请重试或联系管理员。"
      : /[\u4e00-\u9fff]/.test(message)
        ? "The request failed. Please retry or contact an administrator."
        : message;
}
export function crmDeliveryResult(
  result: string,
  state: string,
  lang: CrmLanguage,
) {
  const diagnostic:Record<string,readonly[string,string,string]>={
    'Lark delivery is switched off for this environment':['Business delivery is paused in this environment; simulated only.','Pengiriman bisnis dijeda di lingkungan ini; hanya simulasi.','本环境业务实发未开启，本条仅模拟，未向Lark外发。'],
    'Lark business event predates current activation':['This event predates the current live period; simulated only.','Peristiwa ini mendahului periode aktif saat ini; hanya simulasi.','本条发生在本次开启实发之前，仅模拟，不补发旧消息。'],
    'Lark business delivery stopped before sending':['Business delivery stopped before the request; simulated only.','Pengiriman bisnis dihentikan sebelum permintaan; hanya simulasi.','发送请求前业务实发已停止，本条仅模拟。'],
    'No live channel configured':['The channel uses simulation; no external delivery.','Kanal memakai simulasi; tidak dikirim keluar.','渠道采用模拟模式，本条未实际外发。'],
    'Missing notification channel':['The saved group channel is missing. Review its policy; no automatic rerouting.','Kanal grup tersimpan tidak ada. Tinjau kebijakan; tidak dialihkan otomatis.','策略所选群渠道不存在，请核对对应策略；未自动改投其他群。'],
    'Merged within dedupe window':['Duplicate notice suppressed; the business record is retained.','Notifikasi duplikat ditekan; catatan bisnis dipertahankan.','重复通知已抑制，业务记录仍保留，并未合并消息内容。'],
  };
  if(diagnostic[result])return diagnostic[result][lang==='en'?0:lang==='id'?1:2];
  if(result==='Enrollment source missing or unverified')return {
    en:'The enrollment source is missing or unverified; notification cancelled.',
    id:'Sumber pendaftaran tidak ditemukan atau belum terverifikasi; notifikasi dibatalkan.',
    zh:'报名来源记录不存在或尚未验证，已取消通知。',
  }[lang];
  if (/^HTTP \d+; code 11232(?:;|$)/.test(result)) {
    const text = state === 'pending'
      ? ['Lark rate limit reached; waiting for the configured retry.','Batas Lark tercapai; menunggu percobaan ulang sesuai pengaturan.','Lark 限流，等待按配置重试。']
      : state === 'failed' && result.endsWith('; retry limit reached')
        ? ['Lark rate limit persists; retry limit reached. Delivery failed.','Batas Lark masih berlaku; batas percobaan ulang tercapai. Pengiriman gagal.','Lark 持续限流，已达到重试上限，发送失败。']
        : null;
    if(text)return text[lang==='en'?0:lang==='id'?1:2];
  }
  const known: Record<string, [string, string]> = {
    "Confirm routing review before enabling": ["Confirm routing review before enabling", "请先确认历史通知范围复核，再启用策略"],
    "Retired team filters require explicit review": ["Retired team filters require explicit review", "历史团队过滤条件须先明确复核"],
 "Contact arrangement reason required":["Contact arrangement reason required","请填写联系安排原因"],
 "Contact arrangement changed; refresh and review":["Contact arrangement changed; refresh and review","联系安排已变化，请刷新核对"],
 "Future review time required":["Future review time required","请选择未来复查时间"],
 "Choose a contact arrangement":["Choose a contact arrangement","请选择等待、培育或停止联系安排"],
 "Invalid communication language":["Invalid communication language","沟通语言无效"],
    "Follow-up service unavailable":["Follow-up service unavailable","跟进保存服务暂不可用，请重试"],
    "Invalid buying signal":["Invalid buying signal","购买信号无效"],
    "Invalid sales stage":["Invalid sales stage","销售阶段无效"],
    "Invalid contact channel":["Invalid contact channel","联系渠道无效"],
    "Refresh CRM and use the updated follow-up form": ["Refresh CRM and use the updated follow-up form", "请刷新 CRM 并使用新版跟进表单"],
    "Invalid task selection": ["Invalid task selection", "任务选择无效"],
    "Choose a contact channel": ["Choose a contact channel", "请选择沟通方式"],
    "Choose a task outcome": ["Choose a task outcome", "请选择此任务处理结果"],
    "Task outcome does not match completion": ["Task outcome does not match completion", "任务处理结果与完成项不一致，请重新选择"],
    "Contact sequence changed; refresh and review": ["Contact sequence changed; refresh and review", "联系序列已变化，请刷新后核对"],
    "Choose a contact result": ["Choose a contact result", "请选择联系结果"],
    "Choose the next arrangement": ["Choose the next arrangement", "请选择后续安排"],
    "Explain why no next step is planned": ["Explain why no next step is planned", "请说明暂不安排的原因"],
    "Enter an action, purpose and future time with timezone": ["Enter an action, purpose and future time with timezone", "请填写动作、依据和未来时间"],
    "Follow-up request conflict": ["Follow-up request conflict", "该提交已被使用，请刷新核对"],
    "Selected task changed; refresh and review": ["Selected task changed; refresh and review", "任务状态已变化，请刷新核对"],
    "Only a closed customer can omit the next arrangement": ["Only a closed customer can omit the next arrangement", "仅已成交或关闭客户可省略后续安排"],
    "Keep at least one valid task": ["Keep at least one valid task", "须保留至少一个有效任务"],
    "Existing follow-up task must be retained or completed first": ["Existing follow-up task must be retained or completed first", "请先保留或明确完成已有跟进任务"],
    "Source message unavailable": ["Source message unavailable", "关联消息不可用"],
    "Personal hourly limit reached": [
      "Personal hourly limit reached; delivery deferred.",
      "达到个人每小时发送上限，已顺延。",
    ],
    "Group hourly limit reached": [
      "Group hourly limit reached; delivery deferred.",
      "达到群每小时发送上限，已顺延。",
    ],
    "Recipient changed or no longer authorized": [
      "Recipient changed or no longer authorized.",
      "接收人已变更或失去访问权限。",
    ],
    "Task cancelled": ["Task cancelled.", "任务已取消。"],
    "Task unavailable": ["Task unavailable.", "任务已不存在。"],
    "Task arrangement changed": ["Task arrangement changed.", "任务安排已变更。"],
    "Task completed": ["Follow-up task completed.", "跟进任务已完成。"],
    "Lease expired": ["Task lease expired.", "任务领取租约已过期。"],
    "Missing notification channel":["Missing notification channel","通知渠道不存在，请修复配置"],
    "No live channel configured": [
      "No live channel configured; delivery simulated.",
      "没有启用真实发送渠道，本次为模拟发送。",
    ],
  };
  const summaries: Record<string, [string, string]> = {
    accepted: [
      "API accepted; this does not mean read or followed up.",
      "接口已接受；不代表员工已读或已跟进。",
    ],
    simulated: [
      "Simulation completed; no message sent.",
      "模拟完成，未实际发送。",
    ],
    failed: [
      "Delivery failed; original receipt recorded.",
      "发送失败，原始回执已记录。",
    ],
    unknown: [
      "Delivery outcome unknown; manual review required.",
      "结果未知，需要人工核查。",
    ],
    cancelled: ["Notification cancelled.", "本次通知已取消。"],
    pending: [
      "Awaiting delivery; execution details recorded.",
      "等待发送，执行详情已记录。",
    ],
    sending: ["Sending.", "正在发送。"],
  };
  // Vendor receipts can be in any language. Keep them in the explicitly labelled
  // original-receipt disclosure, rather than leaking them into system summaries.
  const text = known[result] ||
    summaries[state] || ["Delivery result recorded.", "执行结果已记录。"];
  return lang === "id" ? crmId(text[0]) : text[lang === "zh" ? 1 : 0];
}

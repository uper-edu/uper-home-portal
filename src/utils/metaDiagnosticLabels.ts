import type {CrmLanguage} from './crmLanguage';

// Diagnostics describe delivery facts, never claim that Meta matched a person or attributed an ad.
const labels:Record<string,[string,string,string]>={
  test_event_session_mismatch:['Meta received the event, but its test code or event source does not match an active Test Events session; it will not appear there.','Meta menerima peristiwa, tetapi kode uji atau sumbernya tidak cocok dengan sesi Test Events aktif; peristiwa tidak akan tampil di sana.','Meta 已接收，但测试代码或事件来源未匹配有效的 Test Events 会话；事件不会显示在该测试页面。'],
  provider_warning:['Meta returned a notice; check its processing result.','Meta mengembalikan pemberitahuan; periksa hasil pemrosesannya.','Meta 返回了提示，请继续核对处理结果。'],
  disabled:['Delivery is off','Pengiriman nonaktif','投递开关已关闭'],
  before_activation:['Occurred before activation','Terjadi sebelum diaktifkan','发生在本次开启前'],
  no_consent:['No valid permission','Tidak ada izin yang valid','没有有效授权'],
  consent_expired:['Permission expired','Izin kedaluwarsa','授权已过期'],
  before_consent:['Occurred before permission','Terjadi sebelum izin diberikan','发生在授权前'],
  policy_changed:['Permission must be renewed','Izin perlu diperbarui','需要重新确认授权'],
  no_contact:['No eligible contact for matching','Tidak ada kontak yang memenuhi syarat','没有可用于匹配的联系人'],
  matching_unavailable:['Matching data unavailable','Data pencocokan tidak tersedia','匹配资料不可用'],
  browser_context_missing:['Website browser context missing','Konteks browser situs tidak tersedia','缺少网站浏览器信息'],
  configuration_changed:['Configuration changed; cancelled','Konfigurasi berubah; dibatalkan','配置已变更，已取消'],
  consent_replaced:['Permission replaced; cancelled','Izin diganti; dibatalkan','授权已更新，已取消'],
  consent_withdrawn:['Permission withdrawn','Izin ditarik','授权已撤回'],
  provider_temporary_error:['Meta rejected temporarily; limited retries','Meta menolak sementara; percobaan ulang terbatas','Meta 暂时拒绝，有限重试'],
  token_rejected:['Credential rejected by Meta','Kredensial ditolak Meta','Meta 拒绝此凭证'],
  permission_denied:['Meta access denied','Akses Meta ditolak','Meta 权限不足'],
  provider_rejected:['Rejected by Meta','Ditolak oleh Meta','Meta 已拒绝'],
  provider_result_unknown:['Meta result unknown; no automatic replay','Hasil Meta belum pasti; tidak diulang otomatis','Meta 结果未知，不自动重放'],
  network_result_unknown:['Connection interrupted; result unknown','Koneksi terputus; hasil belum pasti','连接中断，结果未知'],
  interrupted_delivery:['Sender interrupted; result unknown','Pengirim terhenti; hasil belum pasti','发送进程中断，结果未知'],
  eligibility_changed:['Conditions changed; cancelled','Syarat berubah; dibatalkan','发送条件已变更，已取消'],
  credential_unavailable:['Credential unavailable','Kredensial tidak tersedia','凭证不可用'],
  payload_unavailable:['Event data unavailable','Data peristiwa tidak tersedia','事件资料不可用'],
  event_too_old:['Event exceeded delivery window','Peristiwa melewati batas pengiriman','事件已超过发送期限'],
  retry_window_closed:['Retry window closed','Batas percobaan ulang berakhir','重试期限已结束'],
  credential_conflict:['Configuration changed elsewhere. Recheck the version before saving your draft.','Konfigurasi diubah di tempat lain. Periksa versi sebelum menyimpan draf.','配置已被其他操作更新，请重新核对版本后保存草稿。'],
  credential_meta_settings_invalid:['Check the website ID, mode and test code.','Periksa ID situs, mode dan kode uji.','请核对网站 ID、发送模式和测试代码。'],
  credential_meta_live_production_only:['Live delivery is available only in production.','Pengiriman langsung hanya untuk produksi.','只有生产环境可使用实发模式。'],
  credential_meta_website_dataset_required:['Use a website Pixel, not the ad-report App.','Gunakan Pixel situs, bukan App laporan iklan.','请使用网站 Pixel，不能使用广告报表 App。'],
  credential_meta_target_required:['Website ID and test event code are required.','ID situs dan kode peristiwa uji wajib diisi.','请填写网站 ID 和测试事件代码。'],
  credential_meta_environment_target_conflict:['Test and production must use different datasets.','Pengujian dan produksi harus memakai dataset berbeda.','测试与生产必须使用不同数据源。'],
  credential_meta_key_required:['Verify a CAPI credential for this website ID first.','Verifikasi kredensial CAPI untuk ID situs ini terlebih dahulu.','请先核验与此网站 ID 对应的 CAPI 凭证。'],
  refresh_failed:['Could not read the saved configuration. Your draft is retained.','Konfigurasi tersimpan belum dapat dibaca. Draf dipertahankan.','无法读取已保存配置，草稿已保留。'],
};
export function metaDiagnosticLabel(code:unknown,lang:CrmLanguage){
  if(!code)return '—';
  const item=labels[String(code)]??['Unable to complete; check configuration and access.','Belum dapat diselesaikan; periksa konfigurasi dan akses.','未能完成，请核对配置及权限。'];
  return item[lang==='zh'?2:lang==='id'?1:0];
}

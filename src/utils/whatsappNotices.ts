import type {CrmLanguage} from './crmLanguage';
const replyCopy={
  templates:['仅限获批模板','Approved templates only','Hanya templat yang disetujui'],
  resume:['客户再来信后可回复','Available after the customer writes again','Bisa setelah pelanggan mengirim pesan lagi'],
  expired:['距客户上次来信已满 24 小时。现在只能发获批模板，客户再次来信后可恢复普通回复。','It has been at least 24 hours since the customer last messaged. Only approved templates can be sent until the customer writes again.','Sudah 24 jam atau lebih sejak pesan terakhir pelanggan. Hanya templat yang disetujui yang dapat dikirim hingga pelanggan mengirim pesan lagi.'],
  unknown:['无法确认客户上次来信时间。当前仅限获批模板，客户再次来信后可恢复普通回复。','The time of the last customer message is unknown. Only approved templates can be sent until the customer writes again.','Waktu pesan terakhir pelanggan belum diketahui. Hanya templat yang disetujui yang dapat dikirim hingga pelanggan mengirim pesan lagi.'],
  rule:['客户每次来信后，24 小时内可发普通回复。之后只能发获批模板，直到客户再次来信。','Each customer message allows free-form replies for 24 hours. After that, only approved templates can be sent until the customer writes again.','Setiap pesan pelanggan memungkinkan balasan biasa selama 24 jam. Setelah itu, hanya templat yang disetujui yang dapat dikirim hingga pelanggan mengirim pesan lagi.'],
} as const;
export function whatsappReplyText(lang:string,key:keyof typeof replyCopy){
  return replyCopy[key][lang==='zh'?0:lang==='id'?2:1];
}

const notices:Record<string,[string,string,string]>={
  whatsapp_ai_template_settings_invalid:['Choose On or Off for AI template sending.','Pilih Aktif atau Nonaktif untuk templat AI.','请选择开启或关闭AI模板自动发送。'],
  ai_template_sending_disabled:['AI template sending is off; this message was not sent. Manual templates remain available.','Pengiriman templat AI nonaktif; pesan ini tidak dikirim. Templat manual tetap tersedia.','AI模板自动发送已关闭，本条未发送；人工模板不受影响。'],
  whatsapp_test_recipients_invalid:['Check test recipients: use a country code without +, spaces or dashes, or a valid platform user ID; separate entries with commas or new lines. Up to 30 entries.','Periksa penerima uji: gunakan kode negara tanpa +, spasi, atau tanda hubung, atau ID pengguna platform yang valid. Pisahkan dengan koma atau baris baru, maksimal 30.','请核对测试收件人：手机号需带国家号，不加 +、空格或横线；也可填有效的平台用户 ID。用逗号或换行分隔，最多30项。'],
  whatsapp_enrollment_settings_invalid:['Check the enrollment update settings and template languages.','Periksa pengaturan pembaruan dan bahasa templat.','请核对报名通知设置及模板语言。'],
  whatsapp_enrollment_template_required:['Select a compatible approved Utility template before enabling enrollment updates.','Pilih templat Utility disetujui yang sesuai sebelum mengaktifkan notifikasi.','开启报名通知前，请先选择格式匹配的获批 Utility 模板。'],
  whatsapp_ad_prefill_invalid:['Enter a pre-filled message of 1–80 characters.','Masukkan pesan bawaan sepanjang 1–80 karakter.','请填写 1 至 80 个字符的广告预填消息。'],
  whatsapp_settings_invalid:['Check the IDs, API version and test recipient format.','Periksa ID, versi API, dan format penerima uji.','请核对各项编号、API版本和测试收件人格式。'],
  whatsapp_enrollment_origin_invalid:['Use the authorized enrollment website origin, without a page path.','Gunakan asal situs pendaftaran yang diizinkan, tanpa jalur halaman.','请填写获准的报名网站地址，不要附带页面路径。'],
  whatsapp_connection_incomplete:['Complete the account IDs and test recipient list first.','Lengkapi ID akun dan daftar penerima uji terlebih dahulu.','请先补齐账号编号和测试收件人名单。'],
  whatsapp_live_requires_production:['Production delivery is available only in production.','Pengiriman produksi hanya tersedia di lingkungan produksi.','仅生产环境可以选择正式发送。'],
  whatsapp_credential_required:['Save credentials for these account IDs first.','Simpan kredensial untuk ID akun ini terlebih dahulu.','请先保存与这些账号编号对应的凭证。'],
  whatsapp_phone_has_conversations:['This connection has conversations. Account IDs cannot be replaced here.','Koneksi ini memiliki percakapan. ID akun tidak dapat diganti di sini.','当前连接已有会话，不能在这里替换账号编号。'],

  whatsapp_revision_conflict:['This conversation changed. Refresh and review before trying again.','Percakapan berubah. Segarkan dan periksa sebelum mencoba lagi.','会话已更新，请刷新核对后再操作。'],
  whatsapp_owned_by_another:['Another employee has taken over this conversation.','Percakapan telah diambil alih staf lain.','其他员工已接管这段会话。'],
  whatsapp_claim_required:['Take over the conversation before sending a reply.','Ambil alih percakapan sebelum membalas.','请先接管会话，再回复客户。'],
  whatsapp_charge_confirmation_required:['Pricing changed. Refresh the conversation and check the charge before sending.','Biaya berubah. Muat ulang percakapan dan periksa biayanya sebelum mengirim.','计费状态已变化，请刷新会话并核对费用后再发送。'],
  whatsapp_template_required:['Only approved templates can be sent until the customer writes again.','Hanya templat yang disetujui yang dapat dikirim hingga pelanggan mengirim pesan lagi.','当前仅限获批模板。客户再次来信后可恢复普通回复。'],
  whatsapp_template_changed:['The approved template changed. Refresh and review the preview.','Templat berubah. Segarkan dan periksa pratinjau.','获批模板已变更，请刷新并重新核对预览。'],
  whatsapp_followup_permission_required:['Record the customer’s explicit follow-up permission first.','Catat izin tindak lanjut yang jelas dari pelanggan terlebih dahulu.','请先根据客户原话记录后续联系许可。'],
  whatsapp_control_forbidden:['You cannot change who handles this conversation.','Anda tidak dapat mengubah penanggung jawab percakapan ini.','当前账号不能调整这段会话的接待方式。'],
  whatsapp_reply_forbidden:['You do not have permission to reply to this customer.','Anda tidak berhak membalas pelanggan ini.','当前账号无权回复这位客户。'],
  whatsapp_conversation_unavailable:['The conversation is unavailable or outside your access.','Percakapan tidak tersedia atau di luar akses Anda.','会话不存在，或不在当前账号可见范围内。'],
  whatsapp_service_unavailable:['The service is temporarily unavailable. Your draft is kept.','Layanan sementara tidak tersedia. Draf tetap tersimpan.','服务暂时不可用，草稿已保留。'],
  customer_window_closed:['Free-form reply not sent. Only approved templates can be sent until the customer writes again.','Balasan biasa tidak terkirim. Hanya templat yang disetujui yang dapat dikirim hingga pelanggan mengirim pesan lagi.','普通回复未发出。客户再次来信前，只能发获批模板。'],
  control_changed:['Handling changed before dispatch; not sent.','Penanganan berubah sebelum pengiriman; tidak dikirim.','发送前接待方式已变更，未发送。'],
  settings_changed:['Connection settings changed; not sent.','Konfigurasi koneksi berubah; tidak dikirim.','发送前连接配置已变更，未发送。'],
  test_recipient_not_allowed:['This contact is outside the test recipient list.','Kontak ini tidak ada di daftar penerima uji.','这位联系人不在测试收件人名单内。'],
  credential_unavailable:['The connection credential is unavailable.','Kredensial koneksi tidak tersedia.','连接凭证不可用。'],
  transport_result_unknown:['The connection ended without a confirmed result. Do not resend blindly.','Koneksi terputus tanpa hasil pasti. Jangan kirim ulang tanpa pemeriksaan.','连接中断，发送结果未知，请勿盲目重发。'],
  interrupted_delivery:['Sending was interrupted. Check receipts before sending again.','Pengiriman terhenti. Periksa tanda terima sebelum mengirim ulang.','发送过程被中断，请先核对回执。'],
};
export function whatsappNotice(code:string,lang:CrmLanguage){return notices[code]?.[lang==='zh'?2:lang==='id'?1:0]??code;}

import type {CrmLanguage} from './crmLanguage';
const notices:Record<string,[string,string,string]>={
  whatsapp_settings_invalid:['Check the IDs, API version and test recipient format.','Periksa ID, versi API, dan format penerima uji.','请核对各项编号、API版本和测试收件人格式。'],
  whatsapp_enrollment_origin_invalid:['Use the authorized enrollment website origin, without a page path.','Gunakan asal situs pendaftaran yang diizinkan, tanpa jalur halaman.','请填写获准的报名网站地址，不要附带页面路径。'],
  whatsapp_connection_incomplete:['Complete the account IDs and test recipient list first.','Lengkapi ID akun dan daftar penerima uji terlebih dahulu.','请先补齐账号编号和测试收件人名单。'],
  whatsapp_live_requires_production:['Production delivery is available only in production.','Pengiriman produksi hanya tersedia di lingkungan produksi.','仅生产环境可以选择正式发送。'],
  whatsapp_credential_required:['Save credentials for these account IDs first.','Simpan kredensial untuk ID akun ini terlebih dahulu.','请先保存与这些账号编号对应的凭证。'],
  whatsapp_phone_has_conversations:['This connection has conversations. Account IDs cannot be replaced here.','Koneksi ini memiliki percakapan. ID akun tidak dapat diganti di sini.','当前连接已有会话，不能在这里替换账号编号。'],

  whatsapp_revision_conflict:['This conversation changed. Refresh and review before trying again.','Percakapan berubah. Segarkan dan periksa sebelum mencoba lagi.','会话已更新，请刷新核对后再操作。'],
  whatsapp_owned_by_another:['Another employee has taken over this conversation.','Percakapan telah diambil alih staf lain.','其他员工已接管这段会话。'],
  whatsapp_claim_required:['Take over the conversation before sending a reply.','Ambil alih percakapan sebelum membalas.','请先接管会话，再回复客户。'],
  whatsapp_template_required:['The 24-hour service window ended. Choose an approved template.','Jendela layanan 24 jam berakhir. Pilih templat yang disetujui.','24小时客服窗口已结束，请选择获批模板。'],
  whatsapp_template_changed:['The approved template changed. Refresh and review the preview.','Templat berubah. Segarkan dan periksa pratinjau.','获批模板已变更，请刷新并重新核对预览。'],
  whatsapp_followup_permission_required:['Record the customer’s explicit follow-up permission first.','Catat izin tindak lanjut yang jelas dari pelanggan terlebih dahulu.','请先根据客户原话记录后续联系许可。'],
  whatsapp_control_forbidden:['You cannot change who handles this conversation.','Anda tidak dapat mengubah penanggung jawab percakapan ini.','当前账号不能调整这段会话的接待方式。'],
  whatsapp_reply_forbidden:['You do not have permission to reply to this customer.','Anda tidak berhak membalas pelanggan ini.','当前账号无权回复这位客户。'],
  whatsapp_conversation_unavailable:['The conversation is unavailable or outside your access.','Percakapan tidak tersedia atau di luar akses Anda.','会话不存在，或不在当前账号可见范围内。'],
  whatsapp_service_unavailable:['The service is temporarily unavailable. Your draft is kept.','Layanan sementara tidak tersedia. Draf tetap tersimpan.','服务暂时不可用，草稿已保留。'],
  customer_window_closed:['The customer service window has closed.','Jendela layanan pelanggan telah berakhir.','客户的客服窗口已结束。'],
  control_changed:['Handling changed before dispatch; not sent.','Penanganan berubah sebelum pengiriman; tidak dikirim.','发送前接待方式已变更，未发送。'],
  settings_changed:['Connection settings changed; not sent.','Konfigurasi koneksi berubah; tidak dikirim.','发送前连接配置已变更，未发送。'],
  test_recipient_not_allowed:['This contact is outside the test recipient list.','Kontak ini tidak ada di daftar penerima uji.','这位联系人不在测试收件人名单内。'],
  credential_unavailable:['The connection credential is unavailable.','Kredensial koneksi tidak tersedia.','连接凭证不可用。'],
  transport_result_unknown:['The connection ended without a confirmed result. Do not resend blindly.','Koneksi terputus tanpa hasil pasti. Jangan kirim ulang tanpa pemeriksaan.','连接中断，发送结果未知，请勿盲目重发。'],
  interrupted_delivery:['Sending was interrupted. Check receipts before sending again.','Pengiriman terhenti. Periksa tanda terima sebelum mengirim ulang.','发送过程被中断，请先核对回执。'],
};
export function whatsappNotice(code:string,lang:CrmLanguage){return notices[code]?.[lang==='zh'?2:lang==='id'?1:0]??code;}

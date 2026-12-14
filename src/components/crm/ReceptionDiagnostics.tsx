import {AdminStatus} from '../AdminStatus';
import {AdminDisclosure} from '../admin/AdminDisclosure';
import {formatCrmEventTime} from '../../utils/crmOperatingTime';
import type {CrmLanguage} from '../../utils/crmLanguage';
export function receptionDeliveryLabel(state:string,lang:CrmLanguage){
 if(state==='reply_saved')return lang==='zh'?'回复已保存，待接收':lang==='id'?'Balasan tersimpan; menunggu penerimaan':'Reply saved; awaiting receipt';
 if(state==='superseded')return lang==='zh'?'条件已变更，选项已失效':lang==='id'?'Kondisi berubah; opsi tidak berlaku':'Conditions changed; option expired';
 const labels:Record<string,[string,string,string]>={pending:['待发送','Queued','Antrean'],sending:['发送中','Sending','Mengirim'],accepted:['接口已接受','API accepted','API menerima'],rejected:['平台拒绝','Rejected','Ditolak'],unknown:['接收结果未知','Acceptance unknown','Penerimaan belum pasti'],suppressed:['未满足发送条件','Not eligible to send','Belum memenuhi syarat'],failed:['发送失败','Failed','Gagal'],cancelled:['已取消发送','Cancelled','Dibatalkan'],expired:['已过期','Expired','Kedaluwarsa'],simulated:['仅模拟','Simulated','Simulasi'],sent:['已发送','Sent','Terkirim'],delivered:['已送达','Delivered','Sampai'],read:['已读','Read','Dibaca'],completed:['已生成','Generated','Dibuat'],saved:['已保存','Saved','Tersimpan'],processing:['生成中','Generating','Membuat'],deferred:['等待接待处理','Awaiting handling','Menunggu penanganan']};
 const service:Record<string,[string,string,string]>={offered:['已提供选项','Offered','Ditawarkan'],requested:['按请求跟进','Follow up as requested','Tindak lanjut sesuai permintaan'],confirm_pending:['待确认订阅','Awaiting subscription confirmation','Menunggu konfirmasi langganan'],confirmed:['已确认订阅','Subscription confirmed','Langganan dikonfirmasi'],declined:['暂时不用','Declined','Ditolak'],stopped:['已停止联系','Contact stopped','Kontak dihentikan']};
 return (labels[state]??service[state])?.[lang==='zh'?0:lang==='id'?2:1]??state;
}
const tone=(state:string)=>['rejected','failed'].includes(state)?'danger':state==='accepted'?'info':['unknown','suppressed','expired'].includes(state)?'warning':['accepted','delivered','read','sent','completed'].includes(state)?'success':'neutral';
export function receptionReasonLabel(code:string,lang:CrmLanguage){
 const matching:Record<string,[string,string,string]>={no_contact:['缺少可用的匹配资料','Usable matching details are missing','Data pencocokan yang dapat digunakan belum ada'],browser_context_missing:['缺少访问匹配资料','Browser matching details are missing','Data pencocokan kunjungan belum ada'],matching_expired:['匹配资料已过有效期','Matching details have expired','Data pencocokan kedaluwarsa'],identity_unconfirmed:['身份尚未确认','Identity is unconfirmed','Identitas belum dikonfirmasi'],identity_conflict:['身份资料需要核对','Identity details need review','Data identitas perlu diperiksa']};
 if(matching[code])return matching[code][lang==='zh'?0:lang==='id'?2:1];
 const labels:Record<string,[string,string,string]>={
 provider_result_unknown:['平台响应未确认接收','Platform response did not confirm acceptance','Respons belum memastikan penerimaan'],
 response_unreadable:['无法读取平台响应','Unreadable platform response','Respons platform tidak terbaca'],
 provider_delivery_failed:['平台确认未送达','Platform confirmed delivery failure','Platform memastikan pengiriman gagal'],
 human_requested:['客户要求人工','Customer requested staff','Pelanggan meminta staf'],ai_response_failed:['模型回复失败','Model reply failed','Balasan model gagal'],provider_rejected:['Meta明确拒绝','Meta rejected the event','Meta menolak peristiwa'],whatsapp_dataset_missing:['尚未配置消息Dataset','Messaging Dataset is missing','Dataset pesan belum diatur'],whatsapp_page_id_missing:['缺少Page ID匹配资料','Page ID matching is missing','Data pencocokan Page ID belum ada'],test_code_missing:['缺少测试代码','Test code is missing','Kode uji belum ada'],credential_unavailable:['发送凭证不可用','Sending credential unavailable','Kredensial kirim tidak tersedia'],interrupted_delivery:['发送中断，结果未知','Interrupted; acceptance unknown','Terputus; penerimaan belum pasti'],transport_result_unknown:['平台接收结果未知','Platform acceptance unknown','Penerimaan platform belum pasti'],ai_template_sending_disabled:['AI模板自动发送已关闭，未发送','AI template sending is off; not sent','Pengiriman templat AI nonaktif; tidak dikirim'],contact_stopped:['客户已停止联系','Contact stopped','Kontak dihentikan']};
 return labels[code]?.[lang==='zh'?0:lang==='id'?2:1]??code;
}
function Status({state,lang}:{state:string;lang:CrmLanguage}){return <AdminStatus tone={tone(state)} showDot={false}>{receptionDeliveryLabel(state,lang)}</AdminStatus>;}
export function ReceptionConversionSummary({conversions,thread,lang}:{conversions:any;thread:any;lang:CrmLanguage}){
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 const counts=new Map<string,number>(Object.entries(conversions?.counts??{}));
 return <section className="reception-context-section reception-conversions"><h3>{t('业务与回传','Business & CAPI','Bisnis & CAPI')}</h3><dl>
 <div><dt>{t('客户记录','Customer record','Catatan pelanggan')}</dt><dd>{thread.leadId?t('已建立','Saved','Tersimpan'):t('匿名会话','Anonymous','Anonim')}</dd></div>

 <div><dt>{t('Meta回传','Meta delivery','Pengiriman Meta')}</dt><dd>{counts.size?[...counts].map(([state,count])=><span key={state}><Status state={state} lang={lang}/> {count} </span>):t('暂无事件记录','No event record','Belum ada catatan peristiwa')}</dd></div>
 </dl><small>{t('Processed及广告归因需在Meta单独核验。','Verify Processed and ad attribution separately in Meta.','Periksa Processed dan atribusi iklan secara terpisah di Meta.')}</small></section>;
}
export function ReceptionDiagnostics({diagnostics,conversions,thread,consultation,lang}:{diagnostics:any;conversions:any;thread:any;consultation?:any;lang:CrmLanguage}){
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 const d=diagnostics,events=conversions?.events??[];
 const next=!d?.incoming?t('等待新来信。','Waiting for a new message.','Menunggu pesan baru.'):
 d.reply?.state==='unknown'||['delivery_unknown'].includes(thread?.automation?.paused?.kind)?t('发送结果未知：由管理员核对原回执，保留原消息，不重复发送。','Delivery is unknown. Ask an administrator to check the original receipt; keep the message without resending.','Pengiriman belum pasti. Minta administrator memeriksa tanda terima asli; simpan pesan tanpa mengirim ulang.'):
 thread?.automation?.paused?.kind==='contact_stopped'?t('客户已停止联系，保留限制。','The customer stopped contact; retain the restriction.','Pelanggan menghentikan kontak; pertahankan pembatasan.'):
 thread?.ownerId?t('由当前接待人处理待回复问题；查看会话不改变接待人。','The current handler should address pending questions. Viewing does not change the handler.','Petugas saat ini menangani pertanyaan tertunda. Melihat tidak mengubah petugas.'):
 !thread?.service?.canGenerate?t('按具体暂停原因核对后恢复，或由销售接手。不会补发旧回复。','Review the pause reason before resuming, or have staff take over. Old replies are not replayed.','Periksa alasan jeda sebelum melanjutkan, atau minta staf menangani. Balasan lama tidak dikirim ulang.'):
 d.jobs?.some((j:any)=>j.state==='processing')?t('模型任务正在处理；可核对下方开始时间。','A model job is processing; check its start time below.','Tugas model sedang diproses; periksa waktu mulai di bawah.'):
 d.pendingCount>0&&!d.jobs?.length&&!d.reply?t('消息已留存，但尚无对应回复或活动任务，请管理员核查。','The message is saved but has no linked reply or active job. Ask an administrator to investigate.','Pesan tersimpan tanpa balasan terkait atau tugas aktif. Minta administrator memeriksa.'):
 t('按当前队列与回执状态继续跟进。','Follow the current queue and delivery status.','Lanjutkan sesuai antrean dan status pengiriman.');
 return <div className="reception-diagnostic-content"><p className="reception-diagnostic-next" role="status">{next}</p><section><h3>{t('本轮消息','Current message','Pesan saat ini')}</h3>{!d?.incoming?<p>{t('暂无来信记录。','No inbound message recorded.','Belum ada pesan masuk.')}</p>:<dl>
 <div><dt>{t('来信已接收','Inbound received','Pesan diterima')}</dt><dd>{formatCrmEventTime(d.incoming.created_at)}</dd></div>
 <div><dt>{t('待处理消息','Pending messages','Pesan tertunda')}</dt><dd>{d.pendingCount}{d.oldestPendingAt?' · '+formatCrmEventTime(d.oldestPendingAt):''}</dd></div>
 <div><dt>{t('当前接待','Current handling','Penanganan saat ini')}</dt><dd>{thread?.service?.canGenerate?t('AI在岗','AI active','AI aktif'):thread?.ownerId?t('人工处理中','Staff handling','Ditangani staf'):t('自动回复已暂停','Replies paused','Balasan dijeda')}{thread?.service?.code?' · '+receptionReasonLabel(thread.service.code,lang):''}</dd></div>
 {d.jobs?.map((j:any)=><div key={j.state}><dt>{t('处理任务','Processing jobs','Tugas pemrosesan')}</dt><dd><Status state={j.state} lang={lang}/> {j.n}{j.claimedAt?' · '+formatCrmEventTime(j.claimedAt):''}</dd></div>)}
 <div><dt>{t('本条对应回复','Reply for this message','Balasan untuk pesan ini')}</dt><dd>{d.reply?<Status state={d.reply.state} lang={lang}/>:t('尚无关联回复记录','No linked reply recorded','Belum ada catatan balasan terkait')}</dd></div>
 {d.reply?.reason&&<div><dt>{t('原因','Reason','Alasan')}</dt><dd>{receptionReasonLabel(d.reply.reason,lang)}</dd></div>}
 </dl>}{d?.incoming?.handling?.code&&<p>{t('处理原因：','Handling reason: ','Alasan penanganan: ')}{receptionReasonLabel(d.incoming.handling.code,lang)}</p>}
 {d?.reply?.failures?.map((f:any,i:number)=><p key={i}>{t('模型诊断：','Model diagnostic: ','Diagnosis model: ')}{String(f.code??'provider_request_failed')}</p>)}</section>
 {consultation&&<section><h3>{t('咨询识别与资料请求','Enquiry recognition and information requests','Pengenalan konsultasi dan permintaan informasi')}</h3>
 <p className="admin-status" data-tone={(consultation.recognitionIssues??consultation.issues)?.length?'warning':'neutral'}>{(consultation.recognitionIssues??consultation.issues)?.length?t('本条需求整理未完成，需核对原消息；不代表AI没有回复。','This enquiry record is incomplete. Review the original message; the reply may still be available.','Catatan konsultasi ini belum lengkap. Periksa pesan asli; balasan mungkin tetap tersedia.'):t('咨询记录已整理；是否为有效咨询以客户表达为准。','The enquiry record is complete; qualification follows the customer’s actual request.','Catatan konsultasi lengkap; kualifikasi mengikuti permintaan pelanggan.')}</p>
 {consultation.serviceIssues?.length>0&&<p className="admin-status" data-tone="warning">{t('资料请求处理失败，正常回复已独立保留，后续消息可继续处理。','The information request failed. The normal reply is stored separately and later messages can continue.','Permintaan informasi gagal. Balasan biasa disimpan terpisah dan pesan berikutnya tetap dapat diproses.')}</p>}</section>}
 <section><h3>{t('Meta事件回传','Meta event delivery','Pengiriman peristiwa Meta')}</h3><p>{t('以下仅展示CRM记录及接口回执；Processed与广告归因仍需在Meta核验。','CRM records and API receipts are shown below. Verify Processed and ad attribution in Meta.','Berikut catatan CRM dan tanda terima API. Periksa Processed dan atribusi iklan di Meta.')}</p>
 {!events.length?<p>{t('暂无事件。建档本身不证明事件已经产生或发送。','No event recorded. Saving a customer alone does not establish an event or delivery.','Belum ada peristiwa. Penyimpanan pelanggan saja tidak membuktikan peristiwa atau pengiriman.')}</p>:events.map((e:any)=><AdminDisclosure key={e.id} heading={e.event_name+' · '+receptionDeliveryLabel(e.state,lang)} density="compact"><ReceptionConversionFacts event={e} lang={lang}/></AdminDisclosure>)}{conversions?.total>events.length&&<p>{t('显示最近','Showing latest','Menampilkan terbaru')} {events.length} / {conversions.total}</p>}</section></div>;
}

export function ReceptionConversionFacts({event:e,lang}:{event:any;lang:CrmLanguage}){
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 return <><dl>
 <div><dt>{t('发生时间','Occurred','Waktu kejadian')}</dt><dd>{formatCrmEventTime(e.occurred_at)}</dd></div><div><dt>{t('发送尝试','Send attempts','Percobaan kirim')}</dt><dd>{e.attempts}</dd></div><div><dt>Dataset</dt><dd>{e.dataset_id||'—'}</dd></div><div><dt>{t('模式','Mode','Mode')}</dt><dd>{e.mode}</dd></div>
 {e.reason&&<div><dt>{t('原因','Reason','Alasan')}</dt><dd>{receptionReasonLabel(e.reason,lang)}</dd></div>}{e.http_status&&<div><dt>HTTP</dt><dd>{e.http_status}</dd></div>}{e.receipt?.subcode&&<div><dt>{t('平台错误码','Meta error code','Kode kesalahan Meta')}</dt><dd>{e.receipt.code} / {e.receipt.subcode}</dd></div>}
 <div><dt>Event ID</dt><dd>{e.id}</dd></div>{e.receipt?.trace&&<div><dt>Trace ID</dt><dd>{e.receipt.trace}</dd></div>}
 </dl>{e.receipt?.subcode===2804132&&<p>{t('需管理员核对WABA与目标Dataset的关联。','An administrator must review the WABA association with the target Dataset.','Administrator perlu memeriksa hubungan WABA dengan Dataset tujuan.')}</p>}</>;
}

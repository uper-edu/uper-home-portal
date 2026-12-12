import type {EnrollmentBusinessProgress,EnrollmentWorklistState} from './crmEnrollmentProgress';
const offerLabels:Record<string,[string,string,string]>={course_update:['课程更新邮件','Course update email','Email informasi kelas'],comparison:['班次对比','Class comparison','Perbandingan kelas'],summary:['咨询摘要','Enquiry summary','Ringkasan konsultasi'],class_watch:['合适班次提醒','Suitable-class update','Informasi kelas sesuai'],answer:['问题核实','Answer verification','Pemeriksaan pertanyaan'],newsletter:['课程与活动订阅','Course updates subscription','Langganan informasi kursus']};
export const consultationOfferLabel=(kind:string,lang:string)=>offerLabels[kind]?.[lang==='zh'?0:lang==='id'?2:1]??kind;
const serviceStatuses:Partial<Record<string,[string,string,string]>>={
 requested:['请求已保存，待处理，尚未发送。','Request saved and pending. Nothing has been sent.','Permintaan tersimpan dan menunggu penanganan. Belum ada pengiriman.'],
 simulated:['请求已保存，仅模拟投递，未实际发送。','Request saved. Delivery was simulated; nothing was sent.','Permintaan tersimpan. Pengiriman hanya disimulasikan; tidak ada pesan yang dikirim.'],
 queued:['请求已保存，正在排队发送。','Request saved and queued for sending.','Permintaan tersimpan dan dalam antrean pengiriman.'],
 sending:['正在发送，尚未确认结果。','Sending. The result is not confirmed yet.','Sedang dikirim. Hasilnya belum dikonfirmasi.'],
 accepted:['投递服务已受理，尚未确认送达。','The delivery service accepted the message; receipt is not confirmed.','Layanan pengiriman menerima pesan; penerimaan belum dikonfirmasi.'],
 unknown:['无法确认发送结果，请不要重复提交。','The delivery result is unknown. Do not submit again.','Hasil pengiriman belum diketahui. Jangan kirim ulang.'],
 confirm_pending:['订阅等待确认，尚未启用。','Subscription is pending confirmation and not active.','Langganan menunggu konfirmasi dan belum aktif.'],
 confirmed:['订阅已确认。','Subscription confirmed.','Langganan telah dikonfirmasi.'],
 completed:['已保存在此对话，无需站外发送。','Saved in this chat. No external message was needed.','Tersimpan di chat ini. Tidak perlu mengirim pesan ke luar chat.'],
 reply_saved:['顾问回复已保存，尚未确认收到。','The advisor’s reply is saved; receipt is not confirmed yet.','Balasan konsultan tersimpan; penerimaan belum dikonfirmasi.'],
 delivered:['顾问已在此对话回复。','The advisor has replied in this chat.','Konsultan telah membalas di chat ini.'],
 failed:['发送失败。您仍可在这里继续咨询。','Sending failed. You can keep chatting here.','Pengiriman gagal. Anda tetap dapat melanjutkan konsultasi di sini.'],
 cancelled:['发送已取消。','Sending was cancelled.','Pengiriman dibatalkan.'],
};
export function consultationServiceStatusText(state:string,lang:string,offer?:{kind:string;channel?:string},justSubmitted=false){
 const index=lang==='zh'?0:lang==='id'?2:1;
 if(offer?.channel==='current'&&['answer','class_watch'].includes(offer.kind)){
  if(state==='requested')return justSubmitted?['已收到请求，顾问会在这里回复。','Request received. Your advisor will reply here.','Permintaan diterima. Konsultan akan membalas di sini.'][index]:undefined;
  if(state==='reply_saved'||state==='delivered')return undefined;
 }
 return Object.hasOwn(serviceStatuses,state)?serviceStatuses[state]?.[index]:undefined;
}
const nextLabels:Record<string,[string,string,string]>={continue:['继续了解需求','Clarify the needs','Pahami kebutuhan'],compare:['帮助比较班次','Help compare classes','Bantu bandingkan kelas'],confirm_answer:['核实具体问题后回复','Verify the question and reply','Periksa pertanyaan lalu balas'],watch_schedule:['按约定核对合适班次','Check suitable classes as requested','Periksa kelas sesuai permintaan'],send_summary:['提供本次咨询摘要','Provide this enquiry summary','Berikan ringkasan konsultasi'],wait_return:['等待用户继续咨询','Wait for the customer to return','Tunggu pelanggan kembali'],respect_stop:['尊重停止联系的要求','Respect the contact restriction','Hormati pembatasan kontak'],payment:['协助完成付款','Help complete payment','Bantu menyelesaikan pembayaran'],balance:['协助核对剩余款项','Help check the remaining payment','Bantu periksa sisa pembayaran'],receipt:['跟进财务核款结果','Follow up the payment review','Tindak lanjuti pemeriksaan pembayaran'],enrolled:['报名已确认，按当前问题提供后续支持','Enrolment confirmed; help with the current question','Pendaftaran dikonfirmasi; bantu pertanyaan saat ini'],refund:['跟进退款处理进展','Follow up the refund progress','Tindak lanjuti proses pengembalian dana'],cancelled:['协助核对原班及后续安排','Check the class and next arrangements','Periksa kelas dan pengaturan selanjutnya']};
/** Presentation only. Current payment work outranks an older generic enquiry
 * suggestion; paid history cannot hide another current unpaid order. No stage,
 * task, consent or order state is changed here.
 */
export function consultationNextStepText(value:any,progress:EnrollmentBusinessProgress|null|undefined,language:string){
 const lang=language==='zh'?0:language==='id'?2:1;
 let action=value?.nextAction;
 if(value?.invitation?.state==='stopped'||action==='respect_stop')action='respect_stop';
 else{
  const state=progress?.worklist?.current[0]?.state;
  const actions:Partial<Record<EnrollmentWorklistState,string>>={proof_review:'receipt',partial_review:'receipt',closed_review:'receipt',closed_balance:'receipt',partial:'balance',awaiting_payment:'payment',refunding:'refund',paid_cancelled:'cancelled'};
  if(state&&actions[state])action=actions[state];
  else if(!state&&(progress?.worklist?.confirmed??0)>0&&!['confirm_answer','watch_schedule'].includes(action))action='enrolled';
 }
 return nextLabels[action]?.[lang];
}
export function consultationFactText(field:string,value:any,language:string){
 const lang=language==='zh'?'zh':language==='id'?'id':'en',t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 const term=(v:string)=>({standard:t('标准班','Standard','Reguler'),small:t('小班','Small class','Kelas kecil'),'one-on-one':t('一对一','One-to-one','Privat'),weekday:t('工作日','Weekdays','Hari kerja'),weekend:t('周末','Weekends','Akhir pekan'),morning:t('上午','Morning','Pagi'),afternoon:t('下午','Afternoon','Siang'),evening:t('晚上','Evening','Malam')} as Record<string,string>)[v]??v;
 if(field==='budget'&&value&&typeof value==='object'){
  const n=(v:number)=>new Intl.NumberFormat(lang==='id'?'id-ID':lang==='zh'?'zh-CN':'en-US').format(v),min=typeof value.minimum==='number'?n(value.minimum):'',max=typeof value.maximum==='number'?n(value.maximum):'';
  const amount=min&&max?min+'–'+max:max?'≤ '+max:min?'≥ '+min:'';
  const units:Record<string,string>={course:t('全课程','whole course','seluruh kursus'),month:t('每月','per month','per bulan'),lesson:t('每课','per lesson','per pertemuan'),unspecified:t('单位未说明','unit unspecified','satuan belum disebut')};
  return [value.currency,amount,units[value.unit]??units.unspecified].filter(Boolean).join(' · ');
 }
 if(field==='schedule'&&value&&typeof value==='object'){
  const names=lang==='zh'?['周一','周二','周三','周四','周五','周六','周日']:lang==='id'?['Sen','Sel','Rab','Kam','Jum','Sab','Min']:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  return [value.days?.map((d:number)=>names[d-1]).filter(Boolean).join('/'),value.periods?.map(term).join(' · '),value.earliest&&(value.latestEnd?value.earliest+'–'+value.latestEnd:t('不早于 ','Not before ','Tidak sebelum ')+value.earliest),!value.earliest&&value.latestEnd&&t('不晚于 ','Until ','Hingga ')+value.latestEnd,value.timeZone,value.description].filter(Boolean).join(' · ');
 }
 return Array.isArray(value)?value.map(v=>term(String(v))).join(' · '):typeof value==='string'?term(value):String(value??'');
}

import {formatCurrency} from './currency.ts';
import {enrollmentInstant} from './enrollmentCatalog.ts';
export type EnrollmentNoticeLanguage='en'|'id'|'zh';
export const enrollmentWhatsAppKinds=['seat_reserved','proof_received','payment_confirmed','class_cancelled','transfer_invitation','refund_accepted','refund_recorded','subscription_confirmed'] as const;
export type EnrollmentWhatsAppKind=typeof enrollmentWhatsAppKinds[number];
export const isEnrollmentWhatsAppKind=(value:unknown):value is EnrollmentWhatsAppKind=>enrollmentWhatsAppKinds.some(kind=>kind===value);
export type EnrollmentWhatsAppSettings={enabled:boolean;templates:Record<EnrollmentNoticeLanguage,{name:string;language:string}>};
export const enrollmentWhatsAppDefaults=():EnrollmentWhatsAppSettings=>({enabled:false,templates:{en:{name:'uper_enrollment_update_v1',language:'en_US'},id:{name:'uper_enrollment_update_v1',language:'id'},zh:{name:'uper_enrollment_update_v1',language:'zh_CN'}}});
export function enrollmentWhatsAppSettings(value:unknown):EnrollmentWhatsAppSettings{
 if(value===undefined)return enrollmentWhatsAppDefaults();
 const x=value as EnrollmentWhatsAppSettings;
 if(!x||typeof x.enabled!=='boolean'||Object.keys(x).some(k=>!['enabled','templates'].includes(k))||!x.templates||Object.keys(x.templates).length!==3)throw Error('whatsapp_enrollment_settings_invalid');
 for(const key of ['en','id','zh'] as const){const t=x.templates[key];if(!t||Object.keys(t).some(k=>!['name','language'].includes(k))||typeof t.name!=='string'||!/^([a-z0-9_]{1,100})?$/.test(t.name)||!['en_US','en_GB','en','id','zh_CN','zh_TW','zh_HK'].includes(t.language)||!t.language.startsWith(key==='zh'?'zh':key))throw Error('whatsapp_enrollment_settings_invalid');}
 return {enabled:x.enabled,templates:structuredClone(x.templates)};
}
type Copy=readonly [string,string,string];
export const enrollmentNoticeCopy=(lang:EnrollmentNoticeLanguage,copy:Copy)=>copy[lang==='zh'?0:lang==='id'?2:1];
export const enrollmentNoticeTemplateBody:Record<EnrollmentNoticeLanguage,string>={
 en:'UPER enrollment update\nOrder: {{1}}\nClass: {{2}}\nStatus: {{3}}\n{{4}}\nUse the button below to view this enrollment.',
 id:'Pembaruan pendaftaran UPER\nPesanan: {{1}}\nKelas: {{2}}\nStatus: {{3}}\n{{4}}\nGunakan tombol di bawah untuk melihat pendaftaran ini.',
 zh:'UPER 报名进展\n报名编号：{{1}}\n班次：{{2}}\n状态：{{3}}\n{{4}}\n请点击下方按钮查看这笔报名。',
};
export const enrollmentNoticeButton=(lang:EnrollmentNoticeLanguage)=>enrollmentNoticeCopy(lang,['查看报名','View enrollment','Lihat pendaftaran']);
/** Fixed transaction-only contract. Dynamic URLs are restricted to our single-order relay. */
export function enrollmentNoticeTemplateValid(data:any,origin:string,lang:EnrollmentNoticeLanguage){
 if(!Array.isArray(data?.components)||data.components.length!==2)return false;
 const body=data.components.find((c:any)=>c.type==='BODY'),buttons=data.components.find((c:any)=>c.type==='BUTTONS');
 return body?.text===enrollmentNoticeTemplateBody[lang]&&Array.isArray(buttons?.buttons)&&buttons.buttons.length===1&&buttons.buttons[0].type==='URL'&&buttons.buttons[0].text===enrollmentNoticeButton(lang)&&buttons.buttons[0].url===origin+'/go/enrollment/notice/{{1}}';
}
const permissionWords={en:'UPER: I agree to receive updates about this enrollment on WhatsApp.',id:'UPER: Saya setuju menerima pembaruan pendaftaran ini melalui WhatsApp.',zh:'UPER：我同意通过 WhatsApp 接收这笔报名的进展通知。'};
export const enrollmentNoticePermissionText=(nonce:string,lang:EnrollmentNoticeLanguage)=>permissionWords[lang]+'\n[UPER-ORDER-UPDATES:'+nonce+']';
/** Product-generated envelope only; ordinary consent or withdrawal language remains model-interpreted. */
export function parseEnrollmentNoticePermission(text:unknown){
 if(typeof text!=='string')return;const lines=text.split('\n');if(lines.length!==2||!Object.values(permissionWords).includes(lines[0]))return;
 return /^\[UPER-ORDER-UPDATES:([A-Za-z0-9_-]{32})\]$/.exec(lines[1])?.[1];
}
export const enrollmentNoticeLinkPattern=/^([a-f0-9]{64})\.([A-Za-z0-9_-]{43})$/;
export function enrollmentNoticeUrl(origin:string,value:unknown){
 if(typeof value!=='string')return false;try{const u=new URL(value);return u.origin===origin&&!u.search&&!u.hash&&u.pathname.startsWith('/go/enrollment/notice/')&&enrollmentNoticeLinkPattern.test(u.pathname.slice('/go/enrollment/notice/'.length));}catch{return false;}
}
export function enrollmentNoticeTransport(origin:string,message:any){
 const action=message.data?.enrollmentNotice,template=message.data?.template;
 if(!action||!enrollmentNoticeUrl(origin,action.actionUrl)||typeof action.button!=='string'||!action.button.trim()||[...action.button].length>25||typeof message.body!=='string'||!message.body.trim()||[...message.body].length>1024)return;
 if(template){
  if(typeof template.name!=='string'||!/^[a-z0-9_]{1,100}$/.test(template.name)||typeof template.language!=='string'||!Array.isArray(template.parameters)||template.parameters.length!==4||template.parameters.some((s:unknown)=>typeof s!=='string'||!s.trim()||s.length>500)||!enrollmentNoticeLinkPattern.test(template.buttonValue??'')||action.actionUrl!==origin+'/go/enrollment/notice/'+template.buttonValue)return;
  return {type:'template',template:{name:template.name,language:{code:template.language},components:[{type:'body',parameters:template.parameters.map((text:string)=>({type:'text',text}))},{type:'button',sub_type:'url',index:'0',parameters:[{type:'text',text:template.buttonValue}]}]}};
 }
 return {type:'interactive',interactive:{type:'cta_url',body:{text:message.body},action:{name:'cta_url',parameters:{display_text:action.button,url:action.actionUrl}}}};
}
export type EnrollmentNoticeFacts={orderCode:string;className:string;price?:number;received?:number;deadline?:string;firstLesson?:string;timeZone?:string;replyBy?:string;installment?:number;expected?:number;orderState?:string};
export function enrollmentNoticeMessage(kind:EnrollmentWhatsAppKind,facts:EnrollmentNoticeFacts,lang:EnrollmentNoticeLanguage):{body:string;parameters:string[];status:string;button:string}{
 if(kind==='subscription_confirmed'&&facts.orderState==='awaiting_payment')return enrollmentNoticeMessage('seat_reserved',facts,lang);
 const t=(copy:Copy)=>enrollmentNoticeCopy(lang,copy),money=(n:number|undefined)=>n===undefined?'':formatCurrency(n,lang);
 const time=(s:string|undefined)=>{if(!s)return '';const d=enrollmentInstant(s,(facts.timeZone??'Asia/Jakarta') as any);return d?new Intl.DateTimeFormat(lang==='zh'?'zh-CN':lang==='id'?'id-ID':'en-GB',{dateStyle:'medium',timeStyle:'short',hourCycle:'h23',timeZone:facts.timeZone??'Asia/Jakarta'}).format(d)+' '+(facts.timeZone??'Asia/Jakarta'):'';};
 const status:Record<EnrollmentWhatsAppKind,Copy>={seat_reserved:['待付款','Awaiting payment','Menunggu pembayaran'],proof_received:['凭证已收到，待核款','Proof received; awaiting verification','Bukti diterima; menunggu verifikasi'],payment_confirmed:['报名成功','Enrollment confirmed','Pendaftaran dikonfirmasi'],class_cancelled:['班次无法如期开课','Class schedule disrupted','Kelas tidak dapat dimulai sesuai jadwal'],transfer_invitation:['请查看转班邀请','Class transfer invitation','Undangan pindah kelas'],refund_accepted:['退款申请已审核','Refund request reviewed','Permintaan pengembalian dana ditinjau'],refund_recorded:['退款进展已更新','Refund progress updated','Progres pengembalian dana diperbarui'],subscription_confirmed:['已开启报名进展通知','Enrollment updates enabled','Pembaruan pendaftaran diaktifkan']};
 const info:Record<EnrollmentWhatsAppKind,Copy>={
  seat_reserved:[`待付 ${money(facts.price)}。${facts.deadline?'请在 '+time(facts.deadline)+' 前付款并提交凭证。':'请查看付款方式及截止时间。'}`,`Amount due: ${money(facts.price)}. ${facts.deadline?'Pay and submit proof by '+time(facts.deadline)+'.':'Check payment details and the deadline.'}`,`Sisa pembayaran: ${money(facts.price)}. ${facts.deadline?'Bayar dan kirim bukti sebelum '+time(facts.deadline)+'.':'Periksa cara pembayaran dan batas waktunya.'}`],
  proof_received:['凭证已留存，财务正在核对；这不代表已确认到账。','Your proof is saved for finance review. Payment has not yet been confirmed.','Bukti tersimpan untuk ditinjau tim keuangan. Pembayaran belum dikonfirmasi.'],
  payment_confirmed:[`财务已核实足额到账。${facts.firstLesson?'首课：'+time(facts.firstLesson)+'。':''}`,`Finance verified full payment. ${facts.firstLesson?'First class: '+time(facts.firstLesson)+'.':''}`,`Tim keuangan telah memverifikasi pembayaran penuh. ${facts.firstLesson?'Kelas pertama: '+time(facts.firstLesson)+'.':''}`],
  class_cancelled:['请查看班次安排和可选处理方式。','Review the class change and your available options.','Periksa perubahan kelas dan pilihan penanganannya.'],
  transfer_invitation:[`请核对新班课表并答复。${facts.replyBy?'答复截止：'+time(facts.replyBy)+'。':''}`,`Review the proposed schedule and respond. ${facts.replyBy?'Reply by '+time(facts.replyBy)+'.':''}`,`Periksa jadwal kelas pengganti dan berikan jawaban. ${facts.replyBy?'Batas jawaban: '+time(facts.replyBy)+'.':''}`],
  refund_accepted:[facts.expected===0?'审核后的退款金额为零，请查看处理详情。':`已审核退款申请${facts.expected===undefined?'':'，核定金额 '+money(facts.expected)}。这不代表退款已到账。`,facts.expected===0?'The reviewed refund amount is zero. Check the details.':`Your refund request was reviewed${facts.expected===undefined?'':'; approved amount: '+money(facts.expected)}. This does not confirm receipt of the refund.`,facts.expected===0?'Jumlah pengembalian dana yang disetujui adalah nol. Periksa rinciannya.':`Permintaan pengembalian dana ditinjau${facts.expected===undefined?'':'; jumlah disetujui: '+money(facts.expected)}. Dana belum dinyatakan diterima.`],
  refund_recorded:[`已登记本次退款发出${facts.installment===undefined?'':' '+money(facts.installment)}，请查看进展；到账以银行为准。`,`A refund payment${facts.installment===undefined?'':' of '+money(facts.installment)} was recorded as sent. Check progress; bank receipt is not confirmed.`,`Pengiriman pengembalian dana${facts.installment===undefined?'':' sebesar '+money(facts.installment)} telah dicatat. Periksa progres; penerimaan di bank belum dikonfirmasi.`],
  subscription_confirmed:['以后这笔报名的重要进展会发到这里。你仍可直接在报名页付款，并可随时停止通知。','Important updates for this enrollment will arrive here. You can pay on the enrollment page and stop these updates at any time.','Pembaruan penting pendaftaran ini akan dikirim di sini. Anda tetap dapat membayar di halaman pendaftaran dan menghentikan notifikasi kapan saja.'],
 };
 const parameters=[facts.orderCode,facts.className,t(status[kind]),t(info[kind])];
 if(parameters.some(p=>!p||p.length>500))throw Error('whatsapp_enrollment_content_invalid');
 const body=enrollmentNoticeTemplateBody[lang].replace(/\{\{([1-4])\}\}/g,(_,n)=>parameters[Number(n)-1]);
 if([...body].length>1024)throw Error('whatsapp_enrollment_content_invalid');
 return {body,parameters,status:t(status[kind]),button:kind==='seat_reserved'?t(['查看付款方式','View payment details','Lihat cara pembayaran']):enrollmentNoticeButton(lang)};
}
export const enrollmentNoticeReason=(reason:string|undefined,lang:EnrollmentNoticeLanguage)=>{
 const words:Record<string,Copy>={disabled:['报名通知未开启','Enrollment updates are off','Pembaruan pendaftaran nonaktif'],permission_missing:['未开启这笔报名的通知','Updates not enabled for this enrollment','Notifikasi pendaftaran ini belum diaktifkan'],permission_revoked:['已停止通知','Updates stopped','Notifikasi dihentikan'],contact_stopped:['联系人已停止接收','Contact stopped messages','Kontak menghentikan pesan'],contact_changed:['联系人资料已变更','Contact details changed','Detail kontak berubah'],template_unavailable:['该语言的获批模板不可用','Approved template unavailable for this language','Templat disetujui untuk bahasa ini tidak tersedia'],superseded:['已由更新进展替代','Replaced by a newer update','Digantikan pembaruan terbaru'],settings_changed:['配置变更，未发送','Settings changed; not sent','Konfigurasi berubah; tidak dikirim'],transport_result_unknown:['发送结果未知，请勿重发','Delivery unknown; do not resend','Hasil pengiriman belum diketahui; jangan kirim ulang'],payload_unavailable:['通知内容不可读取','Notice content unavailable','Isi notifikasi tidak tersedia'],test_recipient_not_allowed:['收件人不在测试名单','Recipient not in test list','Penerima tidak ada dalam daftar uji'],credential_unavailable:['发送凭证不可用','Sending credential unavailable','Kredensial pengiriman tidak tersedia'],link_expired:['订单链接已过期','Order link expired','Tautan pesanan kedaluwarsa']};
 return reason?words[reason]?enrollmentNoticeCopy(lang,words[reason]):enrollmentNoticeCopy(lang,['请联系顾问核查通知记录','Ask support to check the notice','Minta tim memeriksa notifikasi']):'';
};

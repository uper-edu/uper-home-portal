import {consultationFactText} from '../../src/utils/consultationPresentation.ts';
import {renderBrandEmail,type MailBrand,type MailLanguage} from '../../src/utils/mailBrand.ts';
import {whatsAppClassSummary} from '../../src/utils/classMessageSummary.ts';
export function consultationMaterial(record:any,language:string){
 const t=(zh:string,en:string,id:string)=>language==='zh'?zh:language==='en'?en:id;
 const labels:any={level:t('级别','Level','Level'),format:t('班型','Class format','Jenis kelas'),schedule:t('时段偏好','Schedule preferences','Preferensi jadwal'),budget:t('预算及单位','Budget and unit','Anggaran dan satuan'),start:t('开始计划','Start plans','Rencana mulai'),goal:t('学习目标','Learning goals','Tujuan belajar'),concern:t('待解决事项','Open concerns','Kendala')};
 return [t('本次咨询中，您提到：','In this enquiry, you told us:','Dalam konsultasi ini, Anda menyampaikan:'),...Object.entries(record.data?.facts?.current??{}).map(([key,item]:any)=>`${labels[key]??key}: ${consultationFactText(key,item.fact.value,language)}`),
  t('班次时间、价格与余位请以课程页面的最新信息为准。','Please check current schedules, prices and seats on the course page.','Silakan periksa jadwal, harga dan kursi terbaru pada halaman kursus.')].join('\n');
}
export function renderConsultationEmail(input:{kind:string;record:any;language:MailLanguage;brand:MailBrand;origin:string;classes?:any[];
 confirmUrl?:string;unsubscribeUrl?:string;preferencesUrl?:string;catalogueUrl?:string}){
 const {kind,record,language,origin,brand}=input;
 const t=(zh:string,en:string,id:string)=>language==='zh'?zh:language==='en'?en:id;
 const catalogue=input.catalogueUrl??origin+'/enrollment?lang='+language;
 let subject=t('UPER · 本次课程咨询摘要','UPER · Your course enquiry summary','UPER · Ringkasan konsultasi kursus Anda');
 let intro=t('这是您希望保存的本次咨询结果，方便稍后查看或转发。','Here is the enquiry summary you requested, ready to keep or share.','Berikut ringkasan konsultasi yang Anda minta, untuk disimpan atau dibagikan.');
 let paragraphs=[consultationMaterial(record,language)],primary={label:t('查看课程','Browse classes','Lihat kelas'),url:catalogue};
 const footerActions:{label:string;url:string}[]=[];
 let reason=t('您收到此邮件，是因为您请求了本次咨询资料。','You received this email because you requested this enquiry information.','Anda menerima email ini karena meminta informasi konsultasi ini.');
 if(kind==='comparison'||kind==='course_update'){
  if(!input.classes?.length)throw Error('consultation_classes_required');
  subject=kind==='comparison'?t('UPER · 您比较的课程安排','UPER · Your course comparison','UPER · Perbandingan kelas Anda'):t('UPER · 您订阅的课程更新','UPER · Course updates for you','UPER · Informasi kelas untuk Anda');
  intro=kind==='comparison'?t('这是您希望保存或转发的班次比较结果。','Here are the class options you asked to keep or share.','Berikut pilihan kelas yang Anda minta untuk disimpan atau dibagikan.'):t('您订阅了UPER课程更新。以下是当前可查看的课程选择。','You subscribed to UPER course updates. Here are current class options to explore.','Anda berlangganan informasi kelas UPER. Berikut pilihan kelas yang dapat Anda lihat.');
  paragraphs=[...(kind==='comparison'?[consultationMaterial(record,language)]:[]),...input.classes.map(row=>whatsAppClassSummary(row,language)),t('具体时间、价格与余位以课程页面的最新信息为准。','Check the course page for current schedules, prices and availability.','Periksa halaman kelas untuk jadwal, harga, dan ketersediaan terbaru.')];
 }
 if(kind==='newsletter'){
  if(!input.confirmUrl||!input.unsubscribeUrl)throw Error('consultation_confirmation_required');
  subject=t('UPER · 确认课程信息订阅','UPER · Confirm your course updates subscription','UPER · Konfirmasikan langganan informasi kelas');
  intro=t('您申请了UPER课程与活动信息，请确认希望接收这些邮件。','You requested UPER course and promotional updates. Please confirm that you want these emails.','Anda meminta informasi kelas dan promosi UPER. Konfirmasikan bahwa Anda ingin menerima email ini.');
  paragraphs=[t('确认链接24小时内有效。确认前不会开启营销订阅。','The confirmation link is valid for 24 hours. Marketing emails remain off until you confirm.','Tautan konfirmasi berlaku selama 24 jam. Email pemasaran belum diaktifkan sebelum konfirmasi.')];
  primary={label:t('确认订阅','Confirm subscription','Konfirmasikan langganan'),url:input.confirmUrl};
  footerActions.push({label:t('取消这次申请','Cancel this request','Batalkan permintaan ini'),url:input.unsubscribeUrl});
  reason=t('您收到此邮件，是因为此地址提交了课程信息订阅申请。若非本人申请，可以忽略或取消。','You received this email because course updates were requested for this address. If this was not you, ignore it or cancel the request.','Anda menerima email ini karena ada permintaan langganan informasi kelas untuk alamat ini. Jika bukan Anda, abaikan atau batalkan permintaan tersebut.');
 }
 if(kind==='course_update'){
  if(!input.unsubscribeUrl||!input.preferencesUrl)throw Error('consultation_subscription_controls_required');
  footerActions.push({label:t('管理订阅','Manage preferences','Kelola langganan'),url:input.preferencesUrl},{label:t('退订','Unsubscribe','Berhenti berlangganan'),url:input.unsubscribeUrl});
  reason=t('您收到此邮件，是因为您确认订阅了UPER课程更新。您可以随时调整或退订。','You received this email because you confirmed your UPER course updates subscription. You can change your preferences or unsubscribe at any time.','Anda menerima email ini karena telah mengonfirmasi langganan informasi kelas UPER. Anda dapat mengubah preferensi atau berhenti kapan saja.');
 }
 return renderBrandEmail({subject,intro,paragraphs,primary,language,origin,brand,footerActions,reason});
}

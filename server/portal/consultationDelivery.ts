import {consultationFactText} from '../../src/utils/consultationPresentation.ts';
import {waEnvironment} from './whatsappSettings.ts';
import {readConsultationSettings,scopedConsultationInvitation,type ConsultationDb} from './consultationRecords.ts';
import {dispatchEnrollmentMail,enrollmentMailDelivery} from './enrollmentMail.ts';
import {portalPublicOrigin} from './enrollmentEmail.ts';
import {openMetaData} from './metaConversions.ts';
type Transaction=<T>(fn:(db:any)=>Promise<T>)=>Promise<T>;
const escape=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
/** Facts only, no invented commitments or copied transcript. Prices/availability
 * are deliberately left to the live catalogue behind the link.
 */
export function consultationMaterial(record:any,language:string){
 const t=(zh:string,en:string,id:string)=>language==='zh'?zh:language==='en'?en:id;
 const labels:any={level:t('级别','Level','Level'),format:t('班型','Class format','Jenis kelas'),schedule:t('时段偏好','Schedule preferences','Preferensi jadwal'),budget:t('预算及单位','Budget and unit','Anggaran dan satuan'),start:t('开始计划','Start plans','Rencana mulai'),goal:t('学习目标','Learning goals','Tujuan belajar'),concern:t('待解决事项','Open concerns','Kendala')};
 return [t('本次咨询中，您提到：','In this enquiry, you told us:','Dalam konsultasi ini, Anda menyampaikan:'),...Object.entries(record.data?.facts?.current??{}).map(([key,item]:any)=>`${labels[key]??key}: ${consultationFactText(key,item.fact.value,language)}`),
  t('班次时间、价格与余位请以课程页面的最新信息为准。','Please check current schedules, prices and seats on the course page.','Silakan periksa jadwal, harga dan kursi terbaru pada halaman kursus.')].join('\n');
}
/** Only new explicit customer requests enter this queue. Unknown is terminal for
 * automatic delivery; neither a view nor a restart creates a send request.
 */
export async function dispatchConsultationServices({transaction,clock=new Date(),deliver=dispatchEnrollmentMail}:{transaction:Transaction;clock?:Date;deliver?:typeof dispatchEnrollmentMail}){
 const env=waEnvironment();
 await transaction(db=>db.query("UPDATE consultation_service_requests SET state='unknown',updated_at=:p2 WHERE environment=:p1 AND state='sending' AND attempted_at<:p3",[env,clock,new Date(clock.getTime()-120000)]));
 const claim:any=await transaction(async db=>{
  const candidate=(await db.query("SELECT id,record_id FROM consultation_service_requests WHERE environment=:p1 AND (state='queued' OR state='confirm_pending') AND delivery_channel='email' AND attempted_at IS NULL ORDER BY requested_at,id LIMIT 1",[env])).rows[0];if(!candidate)return;
  const record=(await db.query('SELECT * FROM consultation_records WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,candidate.record_id])).rows[0];
  const row=(await db.query('SELECT * FROM consultation_service_requests WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,candidate.id])).rows[0];
  if(!row||!['queued','confirm_pending'].includes(row.state)||row.attempted_at)return;
  const settings=await readConsultationSettings(db),mail=await enrollmentMailDelivery(db);
  let state:string|undefined;
  if(!record||(await scopedConsultationInvitation(db,record)).state==='stopped'||row.data?.permission?.purpose!==row.kind)state='stopped';
  else if(row.kind==='class_watch'||row.kind==='answer')state='requested';
  else if(settings.deliveryMode==='simulation'||row.data?.deliveryMode!=='configured')state='simulated';
  else if(!row.data.mailDelivery||JSON.stringify(row.data.mailDelivery)!==JSON.stringify(mail)||mail.mode==='disabled')state='cancelled';
  if(state){await db.query('UPDATE consultation_service_requests SET state=:p3,updated_at=:p4 WHERE environment=:p1 AND id=:p2',[env,row.id,state,clock]);return;}
  await db.query("UPDATE consultation_service_requests SET state='sending',attempted_at=:p3,updated_at=:p3 WHERE environment=:p1 AND id=:p2",[env,row.id,clock]);return {...row,record};
 });if(!claim)return;
 const origin=portalPublicOrigin();let state='failed',reason='public_origin_unavailable';
 if(origin){
  const language=claim.data.language??'id',t=(zh:string,en:string,id:string)=>language==='zh'?zh:language==='en'?en:id;
  let subject=t('UPER · 本次课程咨询摘要','UPER · Your course enquiry summary','UPER · Ringkasan konsultasi kursus Anda'),text=consultationMaterial(claim.record,language)+'\n\n'+origin+'/enrollment',html='';
  if(claim.kind==='comparison'){
   const {readPublicEnrollmentClasses}=await import('./enrollmentCatalog.ts'),{whatsAppClassSummary}=await import('./whatsappClassMessages.ts');
   const ids=claim.data?.proposal?.classIds??[],classes=await transaction(db=>readPublicEnrollmentClasses(db,{classIds:ids,summaryOnly:true}));
   if(!ids.length||ids.some((id:string)=>!classes.some(row=>row.id===id))){
    await transaction(db=>db.query("UPDATE consultation_service_requests SET state='requested',data=JSON_SET(data,'$.deliveryReason','classes_changed'),updated_at=:p3 WHERE environment=:p1 AND id=:p2 AND state='sending'",[env,claim.id,clock]));return {id:claim.id,state:'requested'};
   }
   subject=t('UPER · 您比较的课程安排','UPER · Your course comparison','UPER · Perbandingan kelas Anda');
   text=consultationMaterial(claim.record,language)+'\n\n'+classes.map(row=>whatsAppClassSummary(row,language==='zh'?'zh':language==='en'?'en':'id')+'\n'+origin+'/enrollment/'+encodeURIComponent(row.id)).join('\n\n');
  }
  if(claim.kind==='newsletter'){
   const sealed=openMetaData(env,claim.id,claim.data.confirmationPayload);
   subject=t('UPER · 确认课程信息订阅','UPER · Confirm course updates','UPER · Konfirmasi langganan informasi kursus');
   text=t('请确认您希望接收UPER课程与活动信息。未确认前不会开启营销订阅。','Please confirm that you want UPER course and promotional updates. Marketing stays off until you confirm.','Konfirmasikan bahwa Anda ingin informasi kursus dan promosi UPER. Pemasaran belum diaktifkan sebelum konfirmasi.')+'\n\n'+origin+'/consultation/subscription/confirm/'+sealed.confirmation+'?lang='+language+'\n\n'+t('随时退订：','Unsubscribe anytime: ','Berhenti berlangganan kapan saja: ')+origin+'/consultation/subscription/unsubscribe/'+sealed.unsubscribe+'?lang='+language;
  }
  html='<main style="font-family:Arial,sans-serif;max-width:600px;margin:auto;line-height:1.6"><h1>'+escape(subject)+'</h1><p>'+escape(text).replace(/\n/g,'<br/>')+'</p></main>';
  try{
   // Serialize the last permission check with withdrawal. The mail pool's own
   // generation/recipient/limit guards still run immediately before SMTP.
   const result:any=await transaction(async db=>{
    const record=(await db.query('SELECT * FROM consultation_records WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,claim.record_id])).rows[0];
    const current=(await db.query('SELECT * FROM consultation_service_requests WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,claim.id])).rows[0];
    const settings=await readConsultationSettings(db);
    if(current?.state!=='sending'||!record||(await scopedConsultationInvitation(db,record)).state==='stopped'||settings.deliveryMode!=='configured')return {state:'cancelled',reason:'permission_changed'};
    return deliver('consultation:'+env+':'+claim.id,claim.recipient,{subject,text,html,language},{deliveryId:'consultation:'+claim.id,expected:claim.data.mailDelivery});
   });state=result.state==='waiting'?'requested':result.state==='rejected'?'failed':result.state;reason=result.reason??'';
  }catch{state='unknown';reason='delivery_result_unknown';}
 }
 await transaction(async db=>{const row=(await db.query('SELECT state FROM consultation_service_requests WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,claim.id])).rows[0];if(row?.state!=='sending')return;await db.query('UPDATE consultation_service_requests SET state=:p3,data=JSON_SET(data,\'$.deliveryReason\',:p4),updated_at=:p5 WHERE environment=:p1 AND id=:p2',[env,claim.id,state,reason,clock]);});
 return {id:claim.id,state};
}

import {wakeTemplates,renewedTemplateMatches,contactScopes,renewedSubscription,contactPurposes,contactRequest,contactScopeLabel,contactStops,readContactAdvice,type ContactScope,type ContactTopic,type ContactRequest,type ContactEvidence} from './contactPreferences';
import type {CrmLanguage} from './crmLanguage';

export {wakeTemplates} from './contactPreferences';
export type ContactEvent={recordedAt:string;confirmed?:boolean;reviewer?:string;stop?:string;followup?:string;evidence:ContactEvidence};
export type Basis={confirmed?:boolean;recordedAt?:string;reviewer?:string;scope?:ContactScope;request?:ContactRequest;evidence:ContactEvidence};
type State='stop'|'review'|'missing'|'request'|'scoped'|'limited';
type Thread={channel:string;id:string;profile?:unknown;contactReviewRequired?:boolean;contactReviewPending?:boolean};
export type ContactSummary=ReturnType<typeof contactSummary>;
const timeOf=(item:Basis)=>Date.parse(item.evidence.at)||0;
export function contactSummary(thread:Thread){
 const channel=thread.channel==='web'?'web':'whatsapp';
 const stops=contactStops(thread.profile,channel,true);
 const requests:Basis[]=contactPurposes.flatMap(p=>{
  const r=contactRequest(thread.profile,p,channel);
  return r?[{request:r,evidence:r}]:[];
 }).sort((a,b)=>timeOf(b)-timeOf(a));
 const marketing=requests.find(x=>x.request?.purpose==='marketing');
 const service=requests.find(x=>!x.request?.fulfilledBy&&!x.request?.claimedBy&&x.request?.purpose!=='marketing');
 const pending=!!(thread.contactReviewRequired||thread.contactReviewPending);
 const record=marketing?.request;
 const renewed=channel==='whatsapp'&&renewedSubscription(record,stops,thread.id);
 const basis:Basis|undefined=renewed?marketing:stops[0]??marketing??service;
 const contextMatches=(e:ContactEvidence)=>e.conversationId===thread.id&&e.channel===channel;
 const complete=!!record&&contextMatches(record)&&record.actor==='ai'&&!!record.messageId&&!!record.quote?.trim()&&Number.isFinite(Date.parse(record.at))&&!record.fulfilledBy&&!record.claimedBy;
 const advice=complete?readContactAdvice(record.advice):undefined;
 let state:State='missing';
 if(stops.length&&!renewed)state='stop';
 else if(pending)state='review';
 else if(record)state=!advice?'review':advice.frequency==='ongoing'?'scoped':'limited';
 else if(service)state='request';
 return {threadId:thread.id,channel,state,basis,renewed,advice,pending,contextMatches,records:[...stops,...requests].sort((a,b)=>timeOf(b)-timeOf(a))};
}
// The timeline has no role in granting access. Merge snapshots only with the
// corresponding event, never merge different customers by quote or display time.
export function permissionHistory(summary:ContactSummary,events:ContactEvent[]=[]){
 const entries=new Map<string,Basis>();
 function keep(item:Basis){
  const e=item.evidence;
  const key=JSON.stringify([e.channel,e.conversationId,e.messageId,e.actor,e.at,item.scope,item.request?.purpose,item.confirmed||false]);
  const existing=entries.get(key);
  entries.set(key,{...existing,...item,request:item.request&&{...existing?.request,...item.request,id:item.request.id||existing?.request?.id||''},evidence:{...existing?.evidence,...e}});
 }
 summary.records.forEach(keep);
 for(const event of events.slice(0,200)){
  const e=event?.evidence;
  if(!e||typeof e.at!=='string'||typeof e.quote!=='string'||!summary.contextMatches(e)&&!(event.reviewer&&e.actor!=='ai'&&!e.messageId&&e.conversationId===summary.threadId))continue;
  const info={evidence:e,recordedAt:event.recordedAt,reviewer:event.reviewer};
  if(event.confirmed&&e.actor!=='ai')keep({...info,confirmed:true});
  const scope=contactScopes.find(x=>x===event.stop);
  if(scope)keep({...info,scope});
  const purpose=contactPurposes.find(x=>x===event.followup);
  if(purpose)keep({...info,request:{...e,id:'',purpose}});
 }
 return Array.from(entries.values()).sort((a,b)=>timeOf(b)-timeOf(a)||((Date.parse(b.recordedAt??'')||0)-(Date.parse(a.recordedAt??'')||0)));
}
export const permissionText=(lang:CrmLanguage)=>{
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 const topics:Record<ContactTopic,string>={
  trial:t('免费试课邀请','Free trial invitation','Undangan kelas uji coba'),
  business_video:t('商务中文视频','Business Mandarin video','Video Mandarin bisnis'),
  timetable:t('本月课程表','Monthly timetable','Jadwal bulan ini'),
  interest_check:t('学习意向回访','Interest follow-up','Tindak lanjut minat')
 };
 const requests={
  answer:t('答复本次咨询','Reply to this enquiry','Jawab pertanyaan ini'),
  schedule:t('按请求通知班次','Requested class notice','Pemberitahuan kelas yang diminta'),
  price:t('按请求提供报价','Requested price quote','Penawaran harga yang diminta'),
  marketing:t('课程更新订阅','Course updates','Langganan info kursus')
 };
 const label=(b:Basis)=>b.scope?contactScopeLabel(b.scope,lang):requests[b.request!.purpose];
 return {t,topics,label,
  states:{
   stop:t('已限制联系','Contact restricted','Kontak dibatasi'),
   review:t('范围待核实','Scope unclear','Cakupan perlu dicek'),
   missing:t('未见营销许可','No marketing permission found','Izin promosi belum tercatat'),
   request:t('仅本次请求','Specific request only','Hanya permintaan khusus'),
   scoped:t('有订阅记录','Subscription recorded','Langganan tercatat'),
   limited:t('有条件限制','Limited scope','Cakupan terbatas')
  },
  frequency:{once:t('仅一次','Once only','Satu kali'),limited:t('有条件，请核对原话','Check limits in original','Periksa batas pada pesan asli'),ongoing:t('持续接收','Ongoing','Berkelanjutan')},
  kinds:{match:t('可考虑发送','Consider sending','Pertimbangkan'),check:t('先核实','Review first','Periksa dulu'),avoid:t('不建议发送','Not recommended','Tidak disarankan'),stop:t('已要求停发','Opted out','Berhenti promosi')}
 };
};
export function marketingRestriction(reason:string|undefined,lang:CrmLanguage){
 const {t}=permissionText(lang);
 if(reason==='marketing_topic_stopped')return t('此模板不在客户已确认的重新订阅范围内，不能发送。请查看客户原话。','This template is outside the verified resubscription. Sending is blocked. Check the original message.','Templat ini di luar cakupan langganan ulang yang terverifikasi. Pengiriman diblokir. Periksa pesan asli.');
 if(reason==='marketing_purpose_required')return t('此主题已重新订阅。请将联系用途选为「课程营销跟进」。','This topic was requested again. Select “Course marketing follow-up”.','Pelanggan berlangganan topik ini lagi. Pilih “Tindak lanjut promosi kursus”.');
}
export function contactTemplateAdvice(summary:ContactSummary,row:any,lang:CrmLanguage){
 if(summary.channel!=='whatsapp'||row?.language!=='id'||row?.category!=='MARKETING'||row?.status!=='APPROVED')return;
 const index=wakeTemplates.findIndex(v=>v.name===row.name);
 if(index<0)return;
 const {t,topics,kinds}=permissionText(lang),topic=wakeTemplates[index].topic;
 const name=topics[topic],number='0'+(index+1);
 const result=(kind:keyof typeof kinds,reason:string)=>({kind,name,number,reason,label:kinds[kind]});
 if(summary.state==='stop')return result('stop',t('客户已要求停止此类联系，重新问价不会恢复订阅。','A new enquiry does not undo this restriction.','Pertanyaan baru tidak mencabut batasan ini.'));
 if(summary.renewed&&!renewedTemplateMatches(summary.basis?.request,row)){
  if(row.adviceVerified&&summary.advice)return result('stop',t('重新订阅未包含此主题，原拒收要求仍适用。','This topic is outside the renewed subscription. The opt-out still applies.','Topik ini tidak termasuk langganan baru. Penolakan sebelumnya tetap berlaku.'));
  return result('stop',t('无法核实此模板在重新订阅范围内，仍需停发。','Cannot verify this template against the renewed topics. Sending remains blocked.','Topik templat belum terverifikasi dalam langganan baru. Pengiriman tetap diblokir.'));
 }
 if(row.adviceVerified!==true)return result('check',t('模板内容与已核对版本不一致。','Template content needs a new review.','Isi templat perlu diperiksa lagi.'));
 if(summary.pending)return result('check',t('新来信的联系要求尚未核实。','Latest contact request not verified.','Permintaan terbaru belum diverifikasi.'));
 if(summary.state==='review')return result('check',t('有订阅记录，缺少可核对的主题或原话。','Subscription lacks verified scope or evidence.','Cakupan atau bukti langganan belum jelas.'));
 if(summary.advice&&!summary.advice.topics.includes(topic))return result('avoid',t('现有订阅未涵盖此主题。','Outside the recorded topics.','Di luar topik langganan.'));
 if(summary.state==='limited')return result('check',t('先核对原话中的时间、次数和适用班次。','Check dates, frequency and classes.','Periksa waktu, frekuensi dan kelas.'));
 if(summary.advice)return result('match',({
  trial:t('已订阅试课邀请，请核实免费名额和级别。','Trial invites requested. Verify free places and levels.','Undangan diminta. Cek kuota gratis dan level.'),
  business_video:t('已订阅商务中文视频，请核实视频可用。','Business videos requested. Check the video link.','Video bisnis diminta. Cek tautan video.'),
  timetable:t('已订阅班表，请核实本月排期。','Timetables requested. Check this month’s dates.','Jadwal diminta. Cek tanggal bulan ini.'),
  interest_check:t('已同意回访，请核对约定时间。','Follow-up requested. Check the agreed time.','Tindak lanjut diminta. Cek waktu yang disepakati.')
 })[topic]);
 if(topic==='timetable'&&summary.basis?.request?.purpose==='schedule')return result('avoid',t('仅有指定班次请求，本模板推广多个级别。','This covers multiple levels, beyond a specific class request.','Templat ini mencakup beberapa level, melebihi permintaan kelas tertentu.'));
 return result('avoid',({
  trial:t('未见接收试课邀请的许可。','No trial invitation request.','Belum ada izin undangan kelas uji coba.'),
  business_video:t('未见订阅学习视频的记录。','No subscription to learning videos.','Tidak ada langganan video belajar.'),
  timetable:t('未见订阅整月班表的记录。','No monthly timetable subscription.','Tidak ada langganan jadwal bulanan.'),
  interest_check:t('未见回访许可，不宜用本条索取许可。','No follow-up consent. Do not seek it via this template.','Jangan meminta izin lewat templat ini.')
 })[topic]);
}

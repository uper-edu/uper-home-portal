import {useState} from 'react';
import {readContactAdvice} from '../../utils/contactPreferences';
import {Ban,CheckCircle2,CircleHelp,LocateFixed,MinusCircle,Quote,ArrowLeft,ChevronRight} from 'lucide-react';
import {AdminStatus} from '../AdminStatus';
import {CrmOperationLayer} from './CrmOperationLayer';
import {formatCrmEventTime} from '../../utils/crmOperatingTime';
import {contactTemplateAdvice,permissionText,permissionHistory,type ContactEvent,type ContactSummary} from '../../utils/receptionContactPermission';
import type {CrmLanguage} from '../../utils/crmLanguage';
import {whatsappTemplateDefinition} from '../../utils/whatsappTemplate';
import {supportedTemplate} from '../../utils/receptionTemplateComposer';

type Props={summary:ContactSummary;lang:CrmLanguage};
type Advice=NonNullable<ReturnType<typeof contactTemplateAdvice>>;
const tones={match:'success',check:'warning',avoid:'neutral',stop:'danger'} as const;
function AdviceLabel({advice}:{advice:Advice}){
 const Icon={match:CheckCircle2,check:CircleHelp,avoid:MinusCircle,stop:Ban}[advice.kind];
 return <AdminStatus tone={tones[advice.kind]} showDot={false}><Icon size={14}/>{advice.label}</AdminStatus>;
}
export function PermissionStatus({summary,lang}:Props){
 const {states,t}=permissionText(lang);
 const tone=({scoped:'success',limited:'warning',request:'info',missing:'neutral',stop:'danger',review:'warning'} as const)[summary.state];
 return <AdminStatus tone={tone} showDot={false}>{tone==='danger'&&<Ban size={14}/>}{summary.state==='stop'&&['marketing','whatsapp_marketing','web_marketing'].includes(summary.basis?.scope??'')?t('已拒收营销','Marketing opt-out','Menolak promosi'):summary.pending&&tone!=='danger'?t('待核对','Review pending','Perlu verifikasi'):summary.renewed&&summary.state==='scoped'?t('已重新订阅','Resubscribed','Berlangganan kembali'):states[summary.state]}</AdminStatus>;
}
function date(value:string,lang:CrmLanguage){
 return Number.isFinite(Date.parse(value))?formatCrmEventTime(value):permissionText(lang).t('时间未知','Time unknown','Waktu tidak diketahui');
}
export function PermissionOverview({summary,lang,onOpen}:Props&{onOpen:()=>void}){
 const {basis,advice,pending}=summary,{t,label,frequency,topics}=permissionText(lang);
 const channel=summary.channel==='whatsapp'?'WhatsApp':t('官网 Chat','Web Chat','Chat situs');
 return <>
  <dl>
   <div className="reception-customer-row"><dt>{t('适用渠道','Channel','Kanal')}</dt><dd>{channel}</dd></div>
   {basis&&<div className="reception-customer-row"><dt>{t('联系范围','Scope','Cakupan')}</dt><dd>{advice&&summary.state!=='stop'&&!pending?advice.topics.map(x=>topics[x]).join(' · '):label(basis)}</dd></div>}
   {advice&&summary.state!=='stop'&&!pending&&<div className="reception-customer-row"><dt>{t('接收频次','Frequency','Frekuensi')}</dt><dd>{frequency[advice.frequency]}</dd></div>}
   {basis&&<div className="reception-customer-row"><dt>{!basis.evidence.messageId||basis.evidence.actor!=='ai'?t('记录时间','Recorded','Dicatat'):basis.scope?t('停联时间','Stopped','Dihentikan'):basis.request?.purpose==='marketing'?t('订阅时间','Subscribed','Berlangganan'):t('请求时间','Requested','Diminta')}</dt><dd>{date(basis.evidence.at,lang)}</dd></div>}
  </dl>
  {summary.renewed&&<p className="reception-customer-note">{t('客户曾要求停联。只核对本次重新提出的范围，其他限制保留。','A previous stop remains outside the new request. Check the renewed scope.','Batasan lama tetap berlaku di luar permintaan baru. Periksa cakupannya.')}</p>}
  {(pending||summary.state==='review'||summary.state==='missing'||summary.state==='request')&&<p className="reception-customer-note">{pending?t('有新来信待核对，请先查看联系要求。','Review the latest contact request.','Periksa permintaan kontak terbaru.'):summary.state==='review'?t('订阅范围尚不明确，请核对原话。','Verify the subscription scope.','Periksa cakupan langganan.'):t('主动咨询或点击广告不代表同意接收营销消息。','An enquiry or ad click does not establish marketing consent.','Bertanya atau mengeklik iklan tidak berarti setuju menerima promosi.')}</p>}
  <button type="button" className="reception-customer-action" onClick={onOpen}><Quote size={14}/>{basis?.evidence.messageId&&summary.contextMatches(basis.evidence)?t('查看客户原话','View evidence','Lihat pesan asli'):t('查看联系记录','Contact records','Catatan kontak')}</button>
 </>;
}
export function PermissionRecords({summary,lang,onLocate,onBack,events,pending}:Props&{onLocate:(id:string)=>void;onBack:()=>void;events?:ContactEvent[];pending?:boolean}){
 const {t,label,topics,frequency}=permissionText(lang);
 const timeline=permissionHistory(summary,events);
 const [limit,setLimit]=useState(8);
 return <div className="reception-permission-records">
 <button type="button" className="reception-customer-action" onClick={onBack}><ArrowLeft size={14}/>{t('返回概览','Back to overview','Kembali ke ringkasan')}</button>
 <h4>{t('许可变更记录','Permission history','Riwayat izin')}</h4>
 {pending&&<p className="reception-customer-note">{t('历史记录加载完成前仅显示当前依据。','Only current evidence is shown until history loads.','Hanya bukti saat ini ditampilkan hingga riwayat dimuat.')}</p>}
 {!timeline.length&&!pending&&<p className="reception-customer-note">{t('此渠道暂无联系许可或停联记录。','No permission or opt-out recorded for this channel.','Belum ada izin atau larangan untuk kanal ini.')}</p>}
 {timeline.slice(0,limit).map((b,index)=>{
  const e=b.evidence,local=summary.contextMatches(e),staff=e.actor!=='ai'&&e.actor!=='legacy';
  const original=!!e.messageId&&local&&(!staff||b.confirmed),note=staff&&!b.confirmed&&e.conversationId===summary.threadId;
  const advice=b.request?.purpose==='marketing'?readContactAdvice(e.advice):undefined;
  return <article key={index}>
   <strong>{b.confirmed?t('人工确认 · 仅继续本次咨询','Staff confirmed this enquiry only','Staf mengonfirmasi konsultasi ini saja'):<>{b.scope?t('已停止 · ','Stopped · ','Dihentikan · '):''}{label(b)}</>}</strong>
   <div className="reception-customer-note">{date(e.at,lang)} · {e.actor==='ai'?t('AI 判断','AI interpretation','Analisis AI'):e.actor==='legacy'?t('历史记录','Legacy','Riwayat'):b.confirmed?t('人工复核','Staff review','Tinjauan staf'):t('人工记录','Staff record','Catatan staf')}{b.reviewer?' · '+b.reviewer:''}</div>
   {advice&&<div className="reception-customer-note">{advice.topics.map(topic=>topics[topic]).join(' · ')} · {frequency[advice.frequency]}</div>}
   {b.recordedAt&&date(b.recordedAt,lang)!==date(e.at,lang)&&<div className="reception-customer-note">{t('记录于 ','Recorded ','Dicatat ')}{date(b.recordedAt,lang)}</div>}
   {(b.request?.fulfilledBy||b.request?.claimedBy)&&<AdminStatus showDot={false}>{b.request.fulfilledBy?t('已处理','Fulfilled','Selesai'):t('处理中','In progress','Diproses')}</AdminStatus>}
   {(local||note)&&e.quote&&<blockquote><strong>{original?t('客户原话 · ','Customer · ','Pelanggan · '):t('记录说明 · ','Note · ','Catatan · ')}</strong>{e.quote}</blockquote>}
   {original?<button className="reception-customer-action" type="button" onClick={()=>onLocate(e.messageId!)}><LocateFixed size={14}/>{t('定位原话','Locate message','Cari pesan asli')}</button>:<p className="reception-customer-note">{local||note?t('未关联原消息。','No source message linked.','Pesan asli tidak tertaut.'):t('依据来自其他会话或历史记录，无法在此定位。','Evidence belongs to another thread or a legacy record.','Bukti berasal dari percakapan lain atau riwayat.')}</p>}
  </article>
 })}
 {limit<timeline.length&&<button type="button" className="reception-customer-action" onClick={()=>setLimit(v=>v+8)}>{t('查看更多记录','Show more','Lihat lainnya')}</button>}
 {(events?.length??0)>200&&<p className="reception-customer-note">{t('仅显示最近 200 条变更。','Only the latest 200 changes are shown.','Hanya 200 perubahan terakhir.')}</p>}
 </div>;
}
export function TemplateAdviceLine({summary,lang,template,onOpen}:Props&{template:any;onOpen?:()=>void}){
 const advice=contactTemplateAdvice(summary,template,lang),{t}=permissionText(lang);
 if(!advice)return null;
 return <div className="reception-advice-line" role="status"><strong>{t('内容建议','Content fit','Kesesuaian')}</strong><AdviceLabel advice={advice}/><span>{advice.reason}</span>
  {onOpen&&<button type="button" className="reception-customer-action" onClick={onOpen}>{t('查看依据','View evidence','Lihat bukti')}</button>}</div>;
}
export type TemplatePicker=(value:string)=>boolean;
export function TemplateAdviceList({summary,lang,templates,selected,isLight,onPick}:Props&{templates:any[];selected:string;isLight:boolean;onPick?:TemplatePicker}){
 const [preview,setPreview]=useState('');
 const {t}=permissionText(lang);
 const items=templates.filter(supportedTemplate).flatMap(template=>{
  const advice=contactTemplateAdvice(summary,template,lang);
  return advice?[{template,advice,key:template.name+'|'+template.language}]:[];
 }).sort((a,b)=>a.advice.number.localeCompare(b.advice.number));
 const current=items.find(item=>item.key===preview);
 if(!items.length)return null;
 return <>
  <div className="reception-permission-list">
   {items.map(({advice,key})=><button type="button" key={key} aria-pressed={selected===key} onClick={()=>{if(!onPick?.(key))setPreview(key);}}>
    <span className="reception-permission-heading"><span>{advice.number}</span><strong>{advice.name}</strong><AdviceLabel advice={advice}/></span>
    <span>{advice.reason}</span>
   </button>)}
  </div>
  <p className="reception-customer-note">{t('按联系记录提供建议。点选预览，发送时另行校验。','Guidance based on contact records. Select to preview. Sending is checked separately.','Saran dari catatan kontak. Pilih untuk pratinjau. Pengiriman diperiksa terpisah.')}</p>
  {current&&<CrmOperationLayer customerContext={false} title={current.advice.name} context={current.template.name+' · '+current.template.language} lang={lang} isLight={isLight} onClose={()=>setPreview('')}>
   <TemplateAdviceLine summary={summary} lang={lang} template={current.template}/>
   <p className="reception-permission-preview" lang={current.template.language}>{whatsappTemplateDefinition(current.template.data)?.body}</p>
   <p className="reception-customer-note">{t('仅预览原模板，未更改草稿。请在模板发送区选择并填写变量。','Preview only. Your draft is unchanged. Fill in the variables in the template composer.','Hanya pratinjau. Draf tidak diubah. Isi variabel di bagian templat.')}</p>
  </CrmOperationLayer>}
 </>;
}

import {useEffect,useState} from 'react';
import type {CrmLanguage} from '../../utils/crmLanguage';
import {formatCrmEventTime} from '../../utils/crmOperatingTime';
import {journeySource,receptionEntry,type JourneySource,type JourneyView,type JourneyEvent} from '../../utils/customerJourney';
import {CrmOperationLayer} from './CrmOperationLayer';
import {AdminDisclosure} from '../admin/AdminDisclosure';

type Locale={lang:CrmLanguage;isLight:boolean};
export const journeyT=(lang:CrmLanguage)=>(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
type Translate=ReturnType<typeof journeyT>;
function sourceLabel(s:JourneySource,t:Translate){
  if(s.kind==='post')return t('Meta 帖文','Meta post','Postingan Meta');
  if(s.kind==='ad')return [t('Meta 广告','Meta ad','Iklan Meta'),s.headline||s.adName||s.adId].filter(Boolean).join(' · ');
  return [s.channel,s.promotion,s.landing].filter(Boolean).join(' · ')||t('来源未确认','Source unknown','Sumber belum diketahui');
}
function Evidence({s,t}:{s:JourneySource;t:Translate}){
  const placement=[s.site,s.placement?.replace(/^(instagram|facebook)_/,v=>s.site?'':v).replaceAll('_',' ').replace(/\b[a-z]/g,c=>c.toUpperCase())].filter(Boolean).join(' · ');
  return <div className="journey-evidence">
    {s.status==='conflict'?<strong className="journey-warning">{t('来源冲突，待核对','Conflicting evidence','Bukti bertentangan')}</strong>:<>
      {s.kind==='ad'&&<span>{s.status==='matched'?t('已匹配广告账户','Matched to account','Cocok dengan akun'):t('广告待核实','Ad unverified','Iklan belum diverifikasi')}</span>}
      {placement?<span>{t('到站参数','URL parameters','Parameter tautan')} · {placement}</span>:s.kind==='ad'&&<span>{t('平台及版位未提供','Platform and placement unavailable','Platform dan penempatan tidak tersedia')}</span>}
    </>}
  </div>
}
function Asset({s,t,full=false}:{s:JourneySource;t:Translate;full?:boolean}){
  const [failed,setFailed]=useState(false);
  if(failed)return <span className="journey-muted">{t('素材暂不可用','Media unavailable','Media tidak tersedia')}</span>;
  if(full&&s.video)return <video controls preload="none" poster={s.preview} src={s.video} onError={()=>setFailed(true)}/>;
  if(s.preview)return <img loading="lazy" src={s.preview} alt={s.headline||t('广告素材','Ad media','Materi iklan')} onError={()=>setFailed(true)}/>;
  return null;
}
export function AdEvidence({s,lang,isLight,compact=false}:{s:JourneySource;compact?:boolean}&Locale){
  const [open,setOpen]=useState(false),t=journeyT(lang);
  const label=sourceLabel(s,t);
  if(s.kind!=='ad'&&s.kind!=='post')return <div className="journey-source">{label}<Evidence s={s} t={t}/></div>;
  return <div className="journey-source">
    <button type="button" className="journey-ad" aria-haspopup="dialog" onClick={()=>setOpen(true)}>
      {!compact&&<Asset key={s.preview} s={s} t={t}/>}
      <span><b>{label}</b>{!compact&&s.copy&&<span className="journey-copy">{s.copy}</span>}
        <span className="journey-link">{s.media==='video'?t('视频','Video','Video'):s.media==='image'?t('图片','Image','Gambar'):''} {t('查看原文与依据','View source','Lihat bukti')} ↗</span>
      </span>
    </button>
    {!compact&&<Evidence s={s} t={t}/>}
    {open&&<CrmOperationLayer title={label} customerContext={false} lang={lang} isLight={isLight} onClose={()=>setOpen(false)}>
      <article className="journey-detail">
        <Asset key={s.video||s.preview} s={s} t={t} full/>
        {!s.preview&&!s.video&&<p>{t('没有可用的历史素材','No historic media available','Materi historis tidak tersedia')}</p>}
        {s.copy&&<p dir="auto">{s.copy}</p>}
        <Evidence s={s} t={t}/>
        {['Campaign','Ad Set','Ad'].map((key,i)=>{
          const values=[[s.campaignName,s.campaignId],[s.adsetName,s.adsetId],[s.adName,s.adId]][i].filter(Boolean);
          return values.length?<div key={key}><b>{key}</b> · {values.join(' · ')}</div>:null;
        })}
        <p className="journey-muted">{t('素材仅作接待参考，报价和余位请查当前课表。','Check current prices and availability before replying.','Periksa harga dan kuota terbaru sebelum membalas.')}</p>
      </article>
    </CrmOperationLayer>}
  </div>
}
function eventName(kind:JourneyEvent['kind'],t:Translate){
  return {registered:t('客户登记','Customer registered','Pelanggan terdaftar'),visit:t('网站入口','Website entry','Kunjungan situs'),
    whatsapp:t('WhatsApp 来信','WhatsApp message','Pesan WhatsApp'),web:t('官网 Chat 来信','Website chat','Chat situs'),
    qualified:t('有效咨询','Qualified enquiry','Konsultasi valid'),opportunity:t('建立商机','Opportunity created','Peluang dibuat'),
    order:t('提交报名','Registration submitted','Pendaftaran diajukan'),paid:t('首次足额核款','Full payment verified','Pelunasan diverifikasi'),
    refund:t('退款支付','Refund paid','Pengembalian dana dibayar'),followup:t('销售跟进','Sales follow-up','Tindak lanjut'),
    response:t('首次回复','First response','Balasan pertama')}[kind];
}
export function JourneyTimeline({data,lang,isLight}:{data:JourneyView}&Locale){
  const t=journeyT(lang);
  return <div className="journey-detail">
    {data.first&&<div><b>{t('首次来源','First source','Sumber pertama')}</b> · {sourceLabel(data.first,t)}{data.first.status==='conflict'&&<Evidence s={data.first} t={t}/>}</div>}
    {data.limited&&<p className="journey-warning">{t('仅展示部分已关联记录','Only a subset of linked records is shown','Hanya sebagian catatan tertaut ditampilkan')}</p>}
    {!data.events.length&&<p>{t('暂无可用记录','No records available','Belum ada catatan')}</p>}
    <ol className="journey-list">{data.events.map((event,i)=><li key={i}>
      <time>{event.at?formatCrmEventTime(event.at):t('时间未知','Time unknown','Waktu tidak diketahui')}</time>
      <b>{eventName(event.kind,t)}</b>
      {event.order&&<small> · {event.order}</small>}
      {event.via&&<div>{({sales_link:t('销售链接','Sales link','Tautan penjualan'),assisted:t('销售协助','Staff assisted','Dibantu staf'),web:'Chat',whatsapp:'WhatsApp'} as Record<string,string>)[event.via]}</div>}
      {event.source&&<AdEvidence s={event.source} lang={lang} isLight={isLight}/>}
      {event.thread&&<a className="journey-link" target="_blank" rel="noopener noreferrer" href={'/inbox?thread='+encodeURIComponent((event.kind==='web'?'web':'whatsapp')+'/'+event.thread)}>{t('打开会话','Open conversation','Buka percakapan')} ↗</a>}
    </li>)}</ol>
  </div>
}
export function JourneyBody({leadId,lang,isLight}:{leadId:string}&Locale){
  const t=journeyT(lang);
  const [result,setResult]=useState<{id:string;data?:JourneyView;error?:number}>();
  const [version,retry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setResult(undefined);
    fetch('/api/crm/leads/'+encodeURIComponent(leadId)+'/journey',{signal:controller.signal,cache:'no-store'})
      .then(async r=>{if(!r.ok)throw r.status;const data=await r.json();if(!controller.signal.aborted)setResult({id:leadId,data});})
      .catch(e=>{if(!controller.signal.aborted)setResult({id:leadId,error:Number(e)||500})});
    return ()=>controller.abort();
  },[leadId,version]);
  if(result?.id!==leadId)return <p role="status">{t('正在读取路径…','Loading journey…','Memuat perjalanan…')}</p>;
  if(result.data)return <JourneyTimeline data={result.data} lang={lang} isLight={isLight}/>;
  return <p role="alert">{[401,403,404].includes(result.error??0)?t('无权查看或记录不存在','No access or missing record','Tidak ada akses atau catatan'):t('路径读取失败','Unable to load journey','Gagal memuat perjalanan')} <button type="button" className="journey-link" onClick={()=>retry(n=>n+1)}>{t('重试','Retry','Coba lagi')}</button></p>
}
export function JourneyButton({leadId,lang,isLight}:{leadId:string}&Locale){
  const [open,setOpen]=useState(''),title=journeyT(lang)('查看客户路径','View customer journey','Lihat perjalanan pelanggan');
  return leadId?<><button className="journey-link" type="button" aria-haspopup="dialog" onClick={()=>setOpen(leadId)}>{title} →</button>
    {open===leadId&&<CrmOperationLayer title={title} customerContext={false} lang={lang} isLight={isLight} onClose={()=>setOpen('')}>
      <JourneyBody leadId={leadId} lang={lang} isLight={isLight}/>
    </CrmOperationLayer>}</>:null
}
export function ReceptionJourney({detail,lang,isLight,onLocate}:{detail:any;onLocate:(id:string)=>void}&Locale){
  const {thread,messages,customerId}=detail,t=journeyT(lang);
  const {source,message,previous}=receptionEntry(thread,messages);
  const first=journeySource(thread.source?.first);
  return <section className="journey-card">
    <b>{thread.channel==='web'?t('官网 Chat 入口','Web chat entry','Sumber chat web'):t('最新来信来源','Latest inbound source','Sumber pesan terbaru')}</b>
    <AdEvidence key={message??thread.id} s={source} lang={lang} isLight={isLight}/>
    {previous&&<div className="journey-muted">{t('历史入口','Prior entry','Sumber sebelumnya')} · {formatCrmEventTime(previous.at)} · {sourceLabel(previous.source,t)}
      <button type="button" className="journey-link" onClick={()=>onLocate(previous.message)}>{t('定位','Locate','Temukan')}</button></div>}
    {first.kind!=='unknown'&&sourceLabel(first,t)!==sourceLabel(source,t)&&<div className="journey-muted">{t('本会话首次来源','First thread source','Sumber awal percakapan')} · {sourceLabel(first,t)}</div>}
    <div className="journey-actions">{message&&<button className="journey-link" type="button" onClick={()=>onLocate(message)}>{t('定位来信','Locate message','Temukan pesan')}</button>}
      {customerId&&<JourneyButton {...{leadId:customerId,lang,isLight}}/>}</div>
  </section>
}
export function JourneyDisclosure({leadId,lang,isLight}:{leadId:string}&Locale){
  const [opened,setOpened]=useState(false);
  return <AdminDisclosure density="compact" heading={journeyT(lang)('来源与路径','Source and journey','Sumber dan perjalanan')} onToggle={e=>setOpened(e.currentTarget.open)}>
    {opened&&<JourneyBody {...{leadId,lang,isLight}}/>}
  </AdminDisclosure>
}

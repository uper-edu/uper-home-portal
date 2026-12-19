import {AdminDetailTabs} from '../admin/AdminDetailTabs';
import {BadgeCheck,BriefcaseBusiness,ChevronRight,CircleCheck,CircleHelp,ClipboardList,Compass,ExternalLink,Film,Globe2,Image as ImageIcon,LocateFixed,Megaphone,MessageCircle,MessagesSquare,PhoneCall,Route,Undo2,UserRoundPlus} from 'lucide-react';
import {useEffect,useId,useState} from 'react';
import type {CrmLanguage} from '../../utils/crmLanguage';
import {formatCrmEventTime,viewerTimeZone} from '../../utils/crmOperatingTime';
import {journeySource,receptionEntry,type JourneySource,type JourneyView,type JourneyEvent} from '../../utils/customerJourney';
import {CrmOperationLayer} from './CrmOperationLayer';
import {AdminDisclosure} from '../admin/AdminDisclosure';

type Locale={lang:CrmLanguage;isLight:boolean};
export const journeyT=(lang:CrmLanguage)=>(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
type Translate=ReturnType<typeof journeyT>;
function sourceLabel(s:JourneySource,t:Translate){
  if(s.channel==='sales_manual'&&s.kind==='link')return t('销售手工录入','Entered by sales','Dicatat oleh sales');
  if(s.kind==='post')return t('Meta 帖文','Meta post','Postingan Meta');
  if(s.kind==='ad')return [t('Meta 广告','Meta ad','Iklan Meta'),s.headline||s.adName].filter(Boolean).join(' · ');
  const platform=s.site||(/^(ig|instagram)$/i.test(s.channel??'')?'Instagram':/^(fb|facebook)$/i.test(s.channel??'')?'Facebook':s.channel);
  const landing=s.landing==='/enrollment'?t('报名页','Registration page','Halaman pendaftaran'):
    s.landing==='/chat'?t('在线咨询','Live chat','Chat online'):s.landing;
  return [platform||s.promotion,landing].filter(Boolean).join(' · ')||t('来源未确认','Source unknown','Sumber belum diketahui');
}
function placementText(s:JourneySource){
  const position=s.placement?.replace(/^(instagram|facebook)_/,prefix=>s.site?'':prefix)
    .replaceAll('_',' ').replace(/\b[a-z]/g,c=>c.toUpperCase());
  return [s.site,position].filter(Boolean).join(' · ');
}
function Evidence({s,t}:{s:JourneySource;t:Translate}){
  if(s.status==='conflict')return <strong className="journey-warning">{t('来源冲突，待核对','Conflicting evidence','Bukti bertentangan')}</strong>;
  const placement=placementText(s);
  if(s.kind!=='ad'&&!s.placement)return null;
  return <span className="journey-evidence">
    {s.kind==='ad'&&<span className="journey-flag" data-tone={s.status==='matched'?'success':'pending'}>
      {s.status==='matched'?<BadgeCheck size={14}/>:<CircleHelp size={14}/>}
      {s.status==='matched'?t('已匹配广告','Ad matched','Iklan cocok'):t('广告待核实','Ad unverified','Iklan belum diverifikasi')}
    </span>}
    {placement?<span>{t('链接记录','URL parameters','Parameter tautan')} · {placement}</span>:<span>{t('平台及版位未提供','No platform or placement','Platform dan penempatan tidak tersedia')}</span>}
  </span>
}
function Asset({s,t,full=false}:{s:JourneySource;t:Translate;full?:boolean}){
  const [failed,setFailed]=useState(false);
  if(!failed&&full&&s.video)return <video controls preload="none" poster={s.preview} src={s.video} onError={()=>setFailed(true)}/>;
  if(!failed&&s.preview)return <img loading="lazy" src={s.preview} alt={s.headline||t('广告素材','Ad media','Materi iklan')} onError={()=>setFailed(true)}/>;
  const Icon=s.media==='video'?Film:s.media==='image'?ImageIcon:Megaphone;
  return <span className="journey-noasset"><Icon size={22}/>{full&&(failed?t('素材暂不可用','Media unavailable','Media tidak tersedia'):t('没有可用的历史素材','No historic media available','Materi historis tidak tersedia'))}</span>;
}
export function AdEvidence({s,lang,isLight,compact=false}:{s:JourneySource;compact?:boolean}&Locale){
  const [open,setOpen]=useState(false),t=journeyT(lang);
  const label=sourceLabel(s,t);
  if(s.kind!=='ad'&&s.kind!=='post')return <div className="journey-source">{label}<Evidence s={s} t={t}/></div>;
  const media=s.media==='video'?t('视频','Video','Video'):s.media==='image'?t('图片','Image','Gambar'):'';
  const type=s.kind==='post'?t('Meta 帖文','Meta post','Postingan Meta'):t('Meta 广告','Meta ad','Iklan Meta');
  const title=s.headline||s.adName||t('查看来源详情','View source details','Lihat detail sumber');
  const hierarchy=[['Campaign',s.campaignName,s.campaignId],['Ad Set',s.adsetName,s.adsetId],['Ad',s.adName,s.adId]];
  return <div className="journey-source" data-compact={compact||undefined}>
    <button type="button" className="journey-ad" aria-haspopup="dialog" aria-label={t('查看原文与依据','View source','Lihat bukti')+' · '+label} onClick={()=>setOpen(true)}>
      <Asset key={s.preview} s={s} t={t}/>
      <span className="journey-title">
        <small>{[type,media].filter(Boolean).join(' · ')}</small>
        <b dir="auto">{title}</b>
        {!compact&&s.copy&&<span dir="auto" className="journey-copy">{s.copy}</span>}
      </span>
      <ChevronRight aria-hidden="true" size={17}/>
    </button>
    {(!compact||s.status==='conflict')&&<Evidence s={s} t={t}/>}
    {open&&<CrmOperationLayer title={type+' · '+t('原文与依据','Content and evidence','Konten dan bukti')} customerContext={false} lang={lang} isLight={isLight} onClose={()=>setOpen(false)}>
      <article className="journey-detail">
        <div className="journey-creative">
          <div className="journey-visual"><Asset key={s.video||s.preview} s={s} t={t} full/></div>
          <div className="journey-description">
            <small>{[t('来信附带信息','Inbound evidence','Bukti pesan'),media].filter(Boolean).join(' · ')}</small>
            <h3 dir="auto">{title}</h3>
            {s.copy&&<p dir="auto">{s.copy}</p>}
            <Evidence s={s} t={t}/>
          </div>
        </div>
        {hierarchy.some(([,name,id])=>name||id)&&<dl className="journey-ids">{hierarchy.map(([key,name,id])=>
          name||id?<div key={key}><dt>{key}</dt><dd><b>{name||'—'}</b>{id&&<code>{id}</code>}</dd></div>:null)}</dl>}
        <p className="journey-muted">{t('素材仅作接待参考，报价和余位请查当前课表。','Check current prices and availability before replying.','Periksa harga dan kuota terbaru sebelum membalas.')}</p>
      </article>
    </CrmOperationLayer>}
  </div>
}
function eventName(kind:JourneyEvent['kind'],t:Translate){
  return {registered:t('客户登记','Customer registered','Pelanggan terdaftar'),visit:t('网站入口','Website entry','Kunjungan situs'),
    whatsapp:t('WhatsApp 来信','WhatsApp message','Pesan WhatsApp'),web:t('官网 Chat 来信','Website chat','Chat situs'),
    qualified:t('有效咨询','Qualified enquiry','Konsultasi valid'),opportunity:t('建立商机','Opportunity created','Peluang dibuat'),
    order:t('提交报名','Registration submitted','Pendaftaran diajukan'),paid:t('订单已付清','Full payment verified','Pelunasan diverifikasi'),
    refund:t('退款支付','Refund paid','Pengembalian dana dibayar'),followup:t('销售跟进','Sales follow-up','Tindak lanjut'),
    response:t('首次回复','First response','Balasan pertama')}[kind];
}
const eventIcons={visit:Globe2,registered:UserRoundPlus,web:MessagesSquare,whatsapp:MessageCircle,qualified:BadgeCheck,opportunity:BriefcaseBusiness,
  followup:PhoneCall,response:MessageCircle,order:ClipboardList,paid:CircleCheck,refund:Undo2};
function groupFor(kind:JourneyEvent['kind']){
  if(kind==='order'||kind==='paid'||kind==='refund')return 'order';
  if(kind==='visit'||kind==='whatsapp'||kind==='web')return 'entry';
  return 'sales';
}
function EventRow({event,lang,isLight}:{event:JourneyEvent}&Locale){
  const t=journeyT(lang),Icon=eventIcons[event.kind],s=event.source;
  const localTime=formatCrmEventTime(event.at);
  const via=({sales_link:t('销售链接','Sales link','Tautan penjualan'),assisted:t('销售协助','Staff assisted','Dibantu staf'),web:'Chat',whatsapp:'WhatsApp'} as Record<string,string>)[event.via??''];
  return <li data-event={event.kind}>
    <time dateTime={event.at||undefined} title={localTime}>{localTime.split(' ')[1]?.slice(0,5)||'—'}</time>
    <span className="journey-node"><Icon aria-hidden="true" size={15}/></span>
    <div className="journey-event">
      <div className="journey-line"><b>{eventName(event.kind,t)}</b>{via&&<small>{via}</small>}
        {event.order&&<code>{event.order}</code>}
        {event.thread&&<a className="journey-link" target="_blank" rel="noopener noreferrer" href={'/inbox?thread='+encodeURIComponent((event.kind==='web'?'web':'whatsapp')+'/'+event.thread)}>{t('打开会话','Open conversation','Buka percakapan')} <ExternalLink size={13}/></a>}
      </div>
      {s&&<AdEvidence s={s} lang={lang} isLight={isLight}/>}
    </div>
  </li>
}
export function JourneyTimeline({data,lang,isLight}:{data:JourneyView}&Locale){
  const t=journeyT(lang),id=useId();
  const [filter,choose]=useState('all');
  const long=data.events.length>10,selected=long?filter:'all';
  const groups=[
    ['all',t('全部','All','Semua')],['entry',t('渠道触点','Channels','Kanal')],
    ['sales',t('客户与跟进','Sales','Penjualan')],['order',t('报名与付款','Orders','Pesanan')]
  ];
  const tabs=groups.map(([key,name])=>({id:key,label:name+' '+data.events.filter(e=>key==='all'||groupFor(e.kind)===key).length}));
  const days=new Map<string,JourneyEvent[]>();
  for(const event of data.events){
    if(selected!=='all'&&selected!==groupFor(event.kind))continue;
    const day=formatCrmEventTime(event.at).split(' ')[0]||t('时间未知','Time unknown','Waktu tidak diketahui');
    if(!days.has(day))days.set(day,[]);
    days.get(day)!.push(event);
  }
  const recent=[...data.events].reverse().find(e=>groupFor(e.kind)==='entry'&&e.at);
  const latestOrder=[...data.events].reverse().find(e=>groupFor(e.kind)==='order'&&e.at);
  const start=data.events.find(e=>e.at);
  const end=data.events.find(e=>e.at&&e.kind==='paid');
  const elapsed=start&&end&&!data.limited?Math.floor((Date.parse(end.at)-Date.parse(start.at))/60000):0;
  const duration=elapsed>=1440?Math.floor(elapsed/1440)+t(' 天 ','d ',' hari ')+Math.floor(elapsed%1440/60)+t(' 小时','h',' jam'):
    elapsed>=60?Math.floor(elapsed/60)+t(' 小时 ','h ',' jam ')+elapsed%60+t(' 分钟','m',' menit'):elapsed+t(' 分钟','m',' menit');
  const summarySource=(s?:JourneySource)=>s?.status==='conflict'?t('来源冲突，待核对','Conflicting evidence','Bukti bertentangan'):s?sourceLabel(s,t):'—';
  return <div className="journey-timeline">
    {data.limited&&<p className="journey-warning">{t('仅展示部分已关联记录','Only a subset of linked records is shown','Hanya sebagian catatan tertaut ditampilkan')}</p>}
    <div className="journey-summary">
      <div><small><Compass size={15}/>{t('首次来源','First source','Sumber pertama')}</small><b>{summarySource(data.first)}</b></div>
      <div><small><MessagesSquare size={15}/>{t('最近入口','Latest entry','Kanal terbaru')}</small><b>{recent?eventName(recent.kind,t):'—'}</b>{recent?.source&&<span>{summarySource(recent.source)}</span>}</div>
      <div><small><ClipboardList size={15}/>{t('最近订单动态','Latest order event','Aktivitas pesanan')}</small><b>{latestOrder?eventName(latestOrder.kind,t):'—'}</b>{latestOrder&&<span>{formatCrmEventTime(latestOrder.at).slice(0,16)}</span>}</div>
    </div>
    <div className="journey-clock journey-muted">{elapsed>0&&<b>{t('从最早记录到首次付清','First record to first full payment','Catatan awal hingga pelunasan pertama')} · {duration}</b>}<span>{viewerTimeZone()}</span></div>
    {long&&<AdminDetailTabs id={id} contentId={id+'-events'} value={selected} tabs={tabs} label={t('客户路径筛选','Journey filters','Filter perjalanan')} onChange={choose}/>}
    <div id={id+'-events'} role={long?'tabpanel':undefined} aria-labelledby={long?id+'-tab-'+selected:undefined}>
      {!days.size&&<p className="journey-muted">{t('暂无可用记录','No records available','Belum ada catatan')}</p>}
      {[...days].map(([day,events])=><div className="journey-day" key={day}><h4>{day}</h4>
        <ol className="journey-list">{events.map((event,i)=><EventRow key={[event.kind,event.at,event.message,i].join('/')} {...{event,lang,isLight}}/>)}</ol>
      </div>)}
    </div>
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
export function JourneyButton({leadId,lang,isLight,customerLabel}:{leadId:string;customerLabel?:string}&Locale){
  const [open,setOpen]=useState(''),title=journeyT(lang)('查看客户路径','View customer journey','Lihat perjalanan pelanggan');
  return leadId?<><button className="journey-link journey-path" type="button" aria-haspopup="dialog" onClick={()=>setOpen(leadId)}><Route aria-hidden="true" size={15}/>{title}<ChevronRight size={14}/></button>
    {open===leadId&&<CrmOperationLayer title={customerLabel?customerLabel+' · '+title:title} customerContext={false} lang={lang} isLight={isLight} onClose={()=>setOpen('')}>
      <JourneyBody leadId={leadId} lang={lang} isLight={isLight}/>
    </CrmOperationLayer>}</>:null
}
export function ReceptionJourney({detail,lang,isLight,onLocate}:{detail:any;onLocate:(id:string)=>void}&Locale){
  const {thread,messages,customerId}=detail,t=journeyT(lang);
  const {source,message,previous}=receptionEntry(thread,messages);
  const first=journeySource(thread.source?.first);
  return <section className="journey-card">
    <div className="journey-line"><b>{thread.channel==='web'?t('官网 Chat 入口','Web chat entry','Sumber chat web'):t('最新来信来源','Latest inbound source','Sumber pesan terbaru')}</b>
      {message&&<button className="journey-link" type="button" onClick={()=>onLocate(message)}><LocateFixed size={14}/>{t('定位来信','Locate message','Temukan pesan')}</button>}
    </div>
    <AdEvidence key={message??thread.id} s={source} lang={lang} isLight={isLight}/>
    {previous&&<div className="journey-history">
      <div className="journey-line"><b>{t('历史入口','Prior entry','Sumber sebelumnya')}</b>
        <button type="button" className="journey-link" onClick={()=>onLocate(previous.message)}><LocateFixed size={14}/>{t('定位','Locate','Temukan')}</button></div>
      <time>{formatCrmEventTime(previous.at).slice(0,16)}</time>
      <AdEvidence s={previous.source} {...{lang,isLight}} compact/>
    </div>}
    {first.kind!=='unknown'&&sourceLabel(first,t)!==sourceLabel(source,t)&&(!previous||sourceLabel(previous.source,t)!==sourceLabel(first,t))&&
      <div className="journey-muted">{t('本会话首次来源','First thread source','Sumber awal percakapan')} · {sourceLabel(first,t)}</div>}
    <div className="journey-actions">
      {customerId&&<JourneyButton {...{leadId:customerId,lang,isLight}}/>}</div>
  </section>
}
export function JourneyDisclosure({leadId,lang,isLight}:{leadId:string}&Locale){
  const [opened,setOpened]=useState(false);
  return <AdminDisclosure density="compact" heading={journeyT(lang)('来源与路径','Source and journey','Sumber dan perjalanan')} onToggle={e=>setOpened(e.currentTarget.open)}>
    {opened&&<JourneyBody {...{leadId,lang,isLight}}/>}
  </AdminDisclosure>
}

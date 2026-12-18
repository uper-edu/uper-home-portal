import {ChartNoAxesColumn,Images,ScanSearch,TrendingUp} from 'lucide-react';
import {AdminCountRate,adminCountRate} from '../admin/AdminCountRate';
import {AdminDetailTabs} from '../admin/AdminDetailTabs';
import {useState,useEffect,useId,type ReactNode} from 'react';
import {reviewStages,type ReviewStage,type ReviewReport,type JourneyReport,type JourneySegment,type AdBreakdown,type CreativeVersion} from '../../utils/journeyReport';
import {metaPerformanceMoney,type MetaPerformanceView} from '../../utils/metaAdsPerformance';
import {formatCurrency} from '../../utils/currency';
import {formatCrmOperatingTime} from '../../utils/crmOperatingTime';
import type {CrmLanguage} from '../../utils/crmLanguage';
import {AdminSingleSelect} from '../admin/AdminSingleSelect';
import {AdminDisclosure} from '../admin/AdminDisclosure';
import {CrmOperationLayer} from './CrmOperationLayer';
import {JourneyButton,journeyT} from './CustomerJourney';

const wib=(value:string)=>formatCrmOperatingTime(value,'Asia/Jakarta').slice(0,16);
type Props={data:MetaPerformanceView;rows:MetaPerformanceView['rows'];lang:CrmLanguage;isLight:boolean};
type Detail={ad:string;mode:'crm'|'placements'|'creative';segment?:JourneySegment;page:number};
function Read<T>({query,children,lang,review=false}:{query:string;review?:boolean;children:(value:T)=>ReactNode;lang:CrmLanguage}){
  const [result,set]=useState<{query:string;value?:T;error?:number}>();
  const [attempt,retry]=useState(0),t=journeyT(lang);
  useEffect(()=>{
    const controller=new AbortController();
    set(undefined);
    fetch('/api/crm/operations-dashboard/journey'+(review?'-review?':'?')+query,{signal:controller.signal,cache:'no-store'})
      .then(async r=>{if(!r.ok)throw r.status;const value=await r.json();if(!controller.signal.aborted)set({query,value})})
      .catch(e=>{if(!controller.signal.aborted)set({query,error:Number(e)||500})});
    return ()=>controller.abort();
  },[query,attempt,review]);
  if(result?.query!==query)return <p role="status">{t('正在读取…','Loading…','Memuat…')}</p>;
  if(result.value!==undefined)return <>{children(result.value)}</>;
  return <p role="alert">{result.error===413?t('数据过多，请缩短日期范围','Select a shorter date range','Pilih rentang lebih pendek'):
    result.error===403?t('无查看权限','Access denied','Akses ditolak'):t('数据暂不可用','Data unavailable','Data tidak tersedia')}
    {' '}<button className="journey-link" type="button" onClick={()=>retry(n=>n+1)}>{t('重试','Retry','Coba lagi')}</button></p>
}
function CurrentPreview({query,creative,lang}:{query:string;creative:CreativeVersion;lang:CrmLanguage}){
  const t=journeyT(lang),[failed,fail]=useState(false);
  const params=new URLSearchParams(query);params.set('mode','preview');params.set('creative',creative.creativeId);
  if(!creative.hasPreview||failed)return <p className="journey-muted">{t('当前预览不可用','Preview unavailable','Pratinjau tidak tersedia')}</p>;
  return <img alt={t('当前创意预览','Current creative preview','Pratinjau terkini')} onError={()=>fail(true)} src={'/api/crm/operations-dashboard/journey?'+params}/>;
}
function labels(lang:CrmLanguage){
  const t=journeyT(lang);
  return {acquired:t('新客','New','Baru'),returning:t('回访','Returning','Kembali'),qualified:t('有效咨询','Qualified','Valid'),
    registered:t('报名','Registered','Mendaftar'),buyers:t('首购','First buyers','Pembeli pertama'),linkedOrders:t('关联下单客户','Linked customers','Pemesan terkait'),
    consultedOnly:t('咨询未报名','No registration','Belum mendaftar'),orderedOnly:t('报名未首购','No first purchase','Belum membeli'),
    placements:t('版位汇总','Placements','Penempatan'),creative:t('当前创意','Current creative','Materi terkini')};
}
type Row=Props['rows'][number];
type Match=JourneyReport['ads'][number];
type SelectDetail=(d:Detail)=>void;
const percent=(value:number,base:number)=>base?(100*value/base).toFixed(1)+'%':'—';
// Registration and purchase can bypass consultation, so these are independent shares of new customers.
const rateBase={
  qualified:'acquired',registered:'acquired',buyers:'acquired',consultedOnly:'qualified',orderedOnly:'registered'
} as const;
type RateStage=keyof typeof rateBase;
function stageHeading(key:JourneySegment,lang:CrmLanguage){
  const t=journeyT(lang),names=labels(lang);
  const basis={acquired:t('占新客','of new','dari pelanggan baru'),qualified:t('占有效咨询','of qualified','dari konsultasi valid'),
    registered:t('占报名','of registered','dari pendaftar')};
  return <th key={key} scope="col" data-segment={key}>{names[key]}
    {key in rateBase&&<small className="journey-basis">{basis[rateBase[key as RateStage]]}</small>}
  </th>
}
function stageValue(row:Record<ReviewStage,number>,key:JourneySegment,count:ReactNode){
  if(!(key in rateBase))return count;
  const stage=key as RateStage,base=row[rateBase[stage]];
  return <AdminCountRate count={row[stage]} base={base}>{count}</AdminCountRate>
}
function linkedCount(row:Row,ad:Match,key:JourneySegment,lang:CrmLanguage,onSelect:SelectDetail){
  return ad[key]?<button className="journey-count" type="button" aria-haspopup="dialog"
    aria-label={[row.adName,labels(lang)[key],ad[key]].join(' ')}
    onClick={()=>onSelect({ad:row.adId,mode:'crm',segment:key,page:0})}>{ad[key]}</button>:0;
}
function adCell(row:Row,ad:Match,lang:CrmLanguage,onSelect?:SelectDetail){
  const t=journeyT(lang);
  return <th scope="row" className="journey-adkey">
    {!onSelect?<strong>{row.adName||row.adId}</strong>:<AdminDisclosure density="compact" heading={<strong>{row.adName||row.adId}</strong>}>
      {adActions(row,lang,onSelect)}
      <div>{t('按订单来源，含老客','By order source, incl. returning','Sumber pesanan termasuk pelanggan lama')}</div>
      <div>{labels(lang).linkedOrders} {linkedCount(row,ad,'linkedOrders',lang,onSelect)} · {t('已付单','Paid orders','Pesanan lunas')} {ad.linkedPaid}</div>
      <code>{row.adId}</code>
      {ad.headlines.length>0&&<b>{t('来信广告标题','Inbound headlines','Judul iklan masuk')}</b>}
      {ad.headlines.map(h=><div key={h} dir="auto">{h}</div>)}
    </AdminDisclosure>}
  </th>
}
function adActions(row:Row,lang:CrmLanguage,onSelect:SelectDetail){
  return <div className="journey-tools">{(['creative','placements'] as const).map(mode=>
    <button key={mode} className="journey-link" type="button" aria-haspopup="dialog" onClick={()=>onSelect({ad:row.adId,mode,page:0})}>
      {mode==='creative'?<Images size={14}/>:<ChartNoAxesColumn size={14}/>}{labels(lang)[mode]}
    </button>)}</div>
}
function JourneyCoverage({report,rows,lang,onSelect}:Props&{report:JourneyReport;onSelect:SelectDetail}){
  const t=journeyT(lang),e=report.evidence;
  const total=e.matched+e.unknown+e.unmatched+e.conflicts;
  const categories=[
    {label:t('已匹配','Matched','Cocok'),count:e.matched,tone:'matched'},
    {label:t('缺少广告 ID','No ad ID','Tanpa ID iklan'),count:e.unknown,tone:'unknown'},
    {label:t('账户中未匹配','Unmatched','Belum cocok'),count:e.unmatched,tone:'unmatched'},
    {label:t('证据冲突','Conflicts','Konflik'),count:e.conflicts,tone:'conflict'},
  ];
  const byId=new Map(report.ads.map(ad=>[ad.adId,ad]));
  return <>
    <div className="journey-coverage">
      <div>
        <h4>{t('全部入口记录','All captured entries','Semua entri')} · {total}</h4>
        <div className="journey-bar" aria-hidden="true">{categories.map(c=><span key={c.tone} data-slice={c.tone} style={{width:percent(c.count,total)}}/>)}</div>
        <div className="journey-legend">{categories.map(c=><span key={c.tone}><i data-slice={c.tone}/>{c.label} <b>{c.count}</b></span>)}</div>
      </div>
      <div>
        <h4>{t('已匹配入口的证据','Matched entry evidence','Bukti entri cocok')}</h4>
        {[[t('有素材类型','Media type','Jenis media'),e.withMedia],[t('有个人版位参数','Placement parameter','Parameter penempatan'),e.withPlacement]].map(([label,value])=>
          <div key={label} className="journey-quality"><span>{label}</span><b>{value} / {e.matched}</b><strong>{percent(Number(value),e.matched)}</strong></div>)}
      </div>
    </div>
    <p className="journey-muted">{t('上方按全账户已采集的入口次数统计，含非广告来源。下表按当前广告筛选。素材类型不能证明原图仍可打开。','Totals include non-ad entries across the account. Filters apply to the table. Media type does not guarantee availability.','Total akun mencakup entri noniklan. Filter berlaku pada tabel. Jenis media tidak menjamin ketersediaan.')}</p>
    <div className="journey-scroll" tabIndex={0}><table className="journey-grid">
      <thead><tr><th>{t('广告','Ad','Iklan')}</th><th>{t('匹配次数','Matches','Cocok')}</th><th>{t('有版位','Known placement','Ada penempatan')}</th>
        <th>{t('缺版位','No placement','Tanpa penempatan')}</th><th>{t('版位覆盖率','Coverage','Cakupan')}</th><th>Meta</th></tr></thead>
      <tbody>{rows.map(row=>{
        const ad=byId.get(row.adId);if(!ad)return null;
        return <tr key={row.adId}>{adCell(row,ad,lang)}<td>{ad.matches}</td><td>{ad.placementKnown}</td><td>{ad.matches-ad.placementKnown}</td>
          <td><span className="journey-rate"><meter min="0" max={ad.matches||1} value={ad.placementKnown} aria-label={row.adName}/>{percent(ad.placementKnown,ad.matches)}</span></td>
          <td>{adActions(row,lang,onSelect)}</td></tr>
      })}</tbody>
    </table></div>
    {!rows.length&&<p>{t('当前筛选下没有广告','No matching ads','Tidak ada iklan')}</p>}
  </>
}
export function JourneyTable({report,data,rows,lang,onSelect,followUp=false}:Props&{report:JourneyReport;onSelect:SelectDetail;followUp?:boolean}){
  const t=journeyT(lang),names=labels(lang);
  const byId=new Map(report.ads.map(a=>[a.adId,a]));
  const synced=!data.partial&&!data.unsynced;
  const ready=report.mature&&synced;
  const selected=rows.flatMap(r=>byId.has(r.adId)?[byId.get(r.adId)!]:[]);
  const finance=selected.length>0&&selected.every(a=>a.net!=null);
  const sum=(key:JourneySegment)=>selected.reduce((total,a)=>total+a[key],0);
  const cost=(spend:number|null,buyers:number)=>ready&&spend!=null&&buyers?
    formatCurrency(Number((spend/buyers).toFixed(data.currency==='IDR'?0:2)),lang,data.currency):'—';
  const totalSpend=synced&&rows.every(r=>r.spend!=null)?rows.reduce((v,r)=>v+r.spend!,0)/metaPerformanceMoney:null;
  const costName=t('首购成本','Cost per buyer','Biaya per pembeli');
  const spendName=t('花费','Spend','Biaya');
  const metric=(key:RateStage)=>[names[key],sum(key),adminCountRate(sum(key),sum(rateBase[key]))];
  const metrics=followUp?[
    metric('qualified'),metric('consultedOnly'),metric('registered'),metric('orderedOnly')
  ]:[
    [spendName,totalSpend==null?'—':formatCurrency(totalSpend,lang,data.currency)],
    [names.acquired,sum('acquired')],metric('buyers'),
    [costName,cost(totalSpend,sum('buyers'))]
  ];
  const columns:readonly JourneySegment[]=followUp?reviewStages:['acquired','returning','qualified','registered','buyers'];
  const pending=(id:string)=>(byId.get(id)?.consultedOnly??0)+(byId.get(id)?.orderedOnly??0);
  const maxSpend=rows.reduce((max,r)=>Math.max(max,r.spend??0),0);
  const sorted=[...rows].sort((a,b)=>followUp?pending(b.adId)-pending(a.adId):(b.spend??-1)-(a.spend??-1));
  return <>
    {selected.length===rows.length&&!!rows.length&&<div className="journey-kpis">
      {metrics.map(([name,value,rate])=><div key={name} data-gap={name===names.consultedOnly||name===names.orderedOnly||undefined}>
        <span>{name}</span><strong>{value}</strong>{rate&&<small>{rate}</small>}
      </div>)}
    </div>}
    {!followUp&&!ready&&<p className="journey-warning">{t('观察期未满或花费未同步，暂不计算 CAC 和 ROAS。','Window open or spend not synced. CAC and ROAS withheld.','Periode belum selesai atau biaya belum sinkron. CAC dan ROAS belum tersedia.')}</p>}
    <p className="journey-muted">{followUp?
      t('按待核对人数排序。两列高亮名单已排除后续完成对应步骤的新客，联系前请核对进展与许可。','Sorted by customers to review. New customers only. Later progress clears each list. Check status and consent before contact.','Diurutkan berdasarkan jumlah yang perlu ditinjau. Khusus pelanggan baru. Periksa progres dan izin sebelum menghubungi.'):
      t('按花费排序。点击人数查看客户路径。','Sorted by spend. Open counts for journeys.','Urut menurut biaya. Klik jumlah untuk melihat perjalanan.')}</p>
    <div className="journey-scroll" tabIndex={0}><table className="journey-grid">
      <thead><tr><th>{t('广告','Ad','Iklan')}</th>{!followUp&&<th>{spendName}</th>}
        {columns.map(k=>stageHeading(k,lang))}
        {!followUp&&<><th>{costName}</th>{finance&&<><th>{t('净实收','Net receipts','Bersih')} · IDR</th><th>ROAS</th></>}</>}
      </tr></thead>
      <tbody>{sorted.map(row=>{
        const ad=byId.get(row.adId),spend=row.spend==null?null:row.spend/metaPerformanceMoney;
        if(!ad)return <tr key={row.adId}><td>{row.adName}</td><td colSpan={columns.length+(followUp?0:finance?4:2)}>{t('快照已更新，请重新查询','Refresh snapshot','Muat ulang data')}</td></tr>;
        return <tr key={row.adId}>{adCell(row,ad,lang,followUp?undefined:onSelect)}
          {!followUp&&<td>{spend==null?'—':formatCurrency(spend,lang,data.currency)}
            {maxSpend>0&&row.spend!=null&&<span className="journey-spend" aria-hidden="true"><i style={{width:percent(row.spend,maxSpend)}}/></span>}</td>}
          {columns.map(k=><td key={k} data-segment={k}>{stageValue(ad,k,linkedCount(row,ad,k,lang,onSelect))}</td>)}
          {!followUp&&<><td>{cost(spend,ad.buyers)}</td>
            {finance&&<><td>{formatCurrency(ad.net!,lang,'IDR')}</td>
              <td>{ready&&data.currency==='IDR'&&spend&&ad.acquired?(ad.net!/spend).toFixed(2)+'×':'—'}</td></>}</>}
        </tr>
      })}</tbody>
    </table></div>
    {!rows.length&&<p>{t('当前筛选下没有广告','No matching ads','Tidak ada iklan')}</p>}
    {!followUp&&!finance&&!!rows.length&&<p className="journey-muted">{t('净实收和 ROAS 需要财务查看权限。','Finance access required for net receipts and ROAS.','Penerimaan bersih dan ROAS memerlukan akses keuangan.')}</p>}
    <AdminDisclosure density="compact" heading={t('统计口径','How we count','Cara penghitungan')}>
      <p>{t('回访按广告去重。有效咨询、报名和首次付清均从新客进入起独立统计，观察天数','Returns are unique per ad. Each stage is counted independently. Days since acquisition','Kembali dihitung unik per iklan. Tiap tahap dihitung terpisah. Hari sejak masuk')} · {report.days}</p>
      {followUp?<p>{t('咨询未报名指观察期内有效咨询、至今无报名记录。报名未首购指观察期内报名、至今无首购记录，可能含取消订单。','Qualified in the window with no registration to date, or registered in the window with no purchase to date. May include cancellations.','Konsultasi valid selama periode tanpa pendaftaran hingga kini, atau pendaftaran tanpa pembelian hingga kini. Termasuk kemungkinan pembatalan.')}</p>:
        <p>{t('首购成本为花费除以首购人数。净实收取观察期内创建的订单，扣除查询时的净退款。ROAS 仅在同为印尼盾时计算。','Cost per buyer uses first buyers. Net receipts include orders created in the window less net refunds to date. ROAS requires IDR.','Biaya per pembeli berdasarkan pembeli pertama. Penerimaan bersih dari pesanan dalam periode setelah pengembalian. ROAS hanya untuk IDR.')}</p>}
    </AdminDisclosure>
  </>
}
function PlacementList({parts,lang,data}:{parts:AdBreakdown[];lang:CrmLanguage;data:MetaPerformanceView}){
  const t=journeyT(lang);
  const total=parts.reduce((acc,p)=>acc+p.spend,0);
  return <div className="journey-detail">
    <div className="journey-intro"><span>{data.from} – {data.to} · WIB</span><strong>{formatCurrency(total/metaPerformanceMoney,lang,data.currency)}</strong></div>
    <p className="journey-muted">{t('Meta 区间汇总，无法确认某位客户看到的版位。','Meta totals cannot identify a person’s placement.','Total Meta tidak menunjukkan penempatan per orang.')}</p>
    {!parts.length&&<p>{t('暂无版位数据','No placement data','Belum ada data')}</p>}
    {[...parts].sort((a,b)=>b.spend-a.spend).map((p,i)=><div className="journey-placement" key={i}>
      <div><b>{p.publisher} · {p.position}</b><strong>{formatCurrency(p.spend/metaPerformanceMoney,lang,data.currency)}</strong></div>
      <div className="journey-bar" aria-hidden="true"><span data-slice="matched" style={{width:percent(p.spend,total)}}/></div>
      <div className="journey-muted"><span>{p.impressions.toLocaleString(lang)} {t('展示','impressions','tayangan')} · {p.clicks.toLocaleString(lang)} {t('链接点击','link clicks','klik tautan')}</span>
        <span>{t('花费占比','Spend share','Porsi biaya')} {percent(p.spend,total)}</span></div>
    </div>)}
  </div>
}
export function JourneyMembers({report,detail,select,lang,isLight}:{report:JourneyReport|ReviewReport;detail:Detail;select:SelectDetail;lang:CrmLanguage;isLight:boolean}){
  const t=journeyT(lang),names=labels(lang),total=report.total??0;
  const first=detail.page*30;
  const review=detail.segment==='consultedOnly'||detail.segment==='orderedOnly';
  const stage=detail.segment==='orderedOnly'?t('最近报名','Latest registration','Pendaftaran terakhir'):
    detail.segment==='consultedOnly'?t('首次有效咨询','First qualified enquiry','Konsultasi valid pertama'):
    detail.segment==='linkedOrders'?t('下单时间','Order time','Waktu pemesanan'):t('进入时间','Entry time','Waktu masuk');
  function age(at:string){
    const hours=Math.floor((Date.parse(report.asOf)-Date.parse(at))/3600000);
    if(!Number.isFinite(hours)||hours<0)return '—';
    if(hours<1)return t('不足 1 小时','Under 1 hour','Kurang dari 1 jam');
    return hours<24?hours+t(' 小时前','h ago',' jam lalu'):Math.floor(hours/24)+t(' 天前','d ago',' hari lalu');
  }
  return <div className="journey-detail">
    <div className="journey-intro"><strong>{total} {t('位客户','customers','pelanggan')}</strong>
      <span>{report.from} – {report.to} · WIB · {report.days}{t(' 天内',' days',' hari')}</span></div>
    <div className="journey-muted">{stage} · WIB{review&&t(' · 时间最早的排在前面，请先核对会话记录',' · Oldest first. Check conversation history.',' · Terlama dahulu. Cek riwayat percakapan.')}</div>
    <ol className="journey-members" start={first+1}>{report.members?.map((m,index)=><li key={m.id}>
      <span className="journey-index">{String(first+index+1).padStart(2,'0')}</span>
      <div><bdi>{m.businessNumber||m.id}</bdi><time dateTime={m.at}>{wib(m.at)}</time>{review&&<strong className="journey-age">{age(m.at)}</strong>}
        <div className="journey-tags">{!review&&m.segments?.filter(s=>s!==detail.segment&&s!=='consultedOnly'&&s!=='orderedOnly'&&s!=='linkedOrders'&&s!=='acquired').map(s=>
          <span className="journey-flag" data-tone={s==='buyers'?'success':'info'} key={s}>{names[s]}</span>)}</div>
      </div>
      <JourneyButton lang={lang} isLight={isLight} leadId={m.id}/>
    </li>)}</ol>
    {!report.members?.length&&<p>{t('此页暂无客户','No customers on this page','Tidak ada pelanggan di halaman ini')}</p>}
    <div className="journey-actions">{detail.page>0&&<button type="button" className="journey-link" onClick={()=>select({...detail,page:detail.page-1})}>{t('上一页','Previous','Sebelumnya')}</button>}
      {total>30&&<small>{detail.page+1} / {Math.ceil(total/30)}</small>}
      {first+30<total&&<button type="button" className="journey-link" onClick={()=>select({...detail,page:detail.page+1})}>{t('下一页','Next','Berikutnya')}</button>}</div>
  </div>
}
export function JourneyReportPanel(props:Props&{children:ReactNode}){
  const {data,lang,isLight,rows}=props,t=journeyT(lang),names=labels(lang);
  const [days,change]=useState('7'),[detail,select]=useState<Detail>();
  const id=useId(),[tab,switchTab]=useState('conversion');
  const title=t('CRM 获客与转化','CRM acquisition and conversion','Akuisisi dan konversi CRM');
  const tabs=[{id:'conversion',label:t('广告成效','Performance','Kinerja'),icon:TrendingUp},
    {id:'followUp',label:t('转化跟进','Follow-up','Tindak lanjut'),icon:ScanSearch},
    {id:'meta',label:t('Meta 对账','Meta reconciliation','Rekonsiliasi Meta'),icon:ChartNoAxesColumn}];
  const params=new URLSearchParams({from:data.from,to:data.to,account:data.accountId,digest:data.digest??'',days});
  const ad=rows.find(a=>a.adId===detail?.ad);
  const selection=rows.map(row=>row.adId).join(',');
  useEffect(()=>{select(undefined)},[data.accountId,data.from,data.to,data.digest,selection]);
  const detailQuery=detail?new URLSearchParams({...Object.fromEntries(params),ad:detail.ad,mode:detail.mode,page:String(detail.page),...(detail.segment?{segment:detail.segment}:{})}).toString():'';
  return <div className="journey-report">
      <div className="journey-switch">
        <AdminDetailTabs id={id} label={title} tabs={tabs} value={tab} contentId={id+'-body'} onChange={switchTab}/>
        {tab!=='meta'&&<AdminSingleSelect label={t('观察期','Window','Periode')} lang={lang} isLight={isLight} value={days} options={['7','30'].map(value=>({label:value+t(' 天内',' days',' hari'),value}))} onChange={v=>{change(v);select(undefined)}}/>}
      </div>
      <div role="tabpanel" id={id+'-body'} aria-labelledby={id+'-tab-'+tab}>
        <div hidden={tab!=='meta'}>{props.children}</div>
        {tab!=='meta'&&<Read<JourneyReport> lang={lang} query={params.toString()}>{report=><>
          <JourneyTable key={tab} {...props} report={report} followUp={tab==='followUp'} onSelect={select}/>
          {tab==='followUp'&&<AdminDisclosure density="compact" heading={t('来源核对','Check sources','Periksa sumber')+' · '+t('未匹配','Unmatched','Belum cocok')+' '+report.evidence.unmatched+' · '+t('冲突','Conflicts','Konflik')+' '+report.evidence.conflicts}>
            <JourneyCoverage {...props} report={report} onSelect={select}/>
          </AdminDisclosure>}
          <div className="journey-asof">{data.from} – {data.to} · WIB　{t('查询于','As of','Diperbarui')} {wib(report.asOf)} WIB</div>
        </>}</Read>}
      </div>
      {detail&&ad&&<CrmOperationLayer title={ad.adName+' · '+names[detail.segment??(detail.mode==='placements'?'placements':'creative')]} customerContext={false} lang={lang} isLight={isLight} onClose={()=>select(undefined)}>
        {detail.mode==='crm'?<Read<JourneyReport> lang={lang} query={detailQuery}>{report=><JourneyMembers {...{report,detail,lang,isLight,select}}/>}</Read>
          :detail.mode==='placements'?<Read<AdBreakdown[]> lang={lang} query={detailQuery}>{parts=><PlacementList {...{parts,lang,data}}/>}</Read>
          :<Read<CreativeVersion> lang={lang} query={detailQuery}>{creative=><div className="journey-detail">
          <p>{t('当前配置，历史实际展示可能不同。','Current configuration. Past delivery may differ.','Konfigurasi terkini. Tampilan sebelumnya mungkin berbeda.')}</p>
          <b>Creative ID · {creative.creativeId} {creative.multiple?t('多素材','Multiple assets','Banyak aset'):creative.video?t('视频','Video','Video'):''}</b>
          <CurrentPreview query={detailQuery} creative={creative} lang={lang}/>
          <p dir="auto">{creative.title}</p><p dir="auto">{creative.body}</p>
        </div>}</Read>}
      </CrmOperationLayer>}
  </div>
}

export function ChannelReview({lang,isLight,from,to}:Pick<Props,'lang'|'isLight'>&{from:string;to:string}){
  const [days,change]=useState('7'),[detail,select]=useState<Detail>();
  const t=journeyT(lang),names=labels(lang);
  const channelName=(value:string)=>value==='whatsapp'?'WhatsApp':t('网站','Website','Situs web');
  const query=new URLSearchParams({from,to,days}).toString();
  const title=t('新客转化跟进','New customer follow-up','Tindak lanjut pelanggan baru');
  return <section className="ops-dash-panel journey-report" aria-label={title}>
    <header><h2>{title}</h2><span>{from} – {to} · WIB</span></header>
    <div className="journey-switch">
      <span className="journey-muted">{t('按首次进入渠道统计已关联的新客，含所有级别和班型。点击人数，先核对进展与联系许可。','Linked new customers by first channel, all levels and formats. Check progress and consent before contact.','Pelanggan baru tertaut per kanal awal, semua level dan jenis kelas. Periksa progres dan izin sebelum menghubungi.')}</span>
      <AdminSingleSelect label={t('观察期','Window','Periode')} lang={lang} isLight={isLight} value={days} options={['7','30'].map(value=>({label:value+t(' 天内',' days',' hari'),value}))} onChange={v=>{change(v);select(undefined)}}/>
    </div>
    <Read<ReviewReport> review lang={lang} query={query}>{report=>{
      const counts=(key:ReviewStage)=>report.channels.reduce((n,r)=>n+r[key],0);
      const rows=[...report.channels].sort((a,b)=>(b.orderedOnly+b.consultedOnly)-(a.orderedOnly+a.consultedOnly));
      return <>
        <div className="journey-kpis journey-review">
          {(['consultedOnly','orderedOnly'] as const).map(k=><div key={k} data-gap>
            <span>{names[k]}</span><strong>{counts(k)}</strong><small>{adminCountRate(counts(k),counts(rateBase[k]))}</small>
            <small>{k==='consultedOnly'?t('核对课程需求和可选时段','Check needs and availability','Cek kebutuhan dan jadwal'):
              t('核对付款、取消和退款记录','Check payments, cancellations and refunds','Cek pembayaran, pembatalan dan pengembalian dana')}</small>
          </div>)}
        </div>
        <div className="journey-scroll" tabIndex={0}><table className="journey-grid">
          <thead><tr><th>{t('首次渠道','First channel','Kanal awal')}</th>{reviewStages.map(k=>stageHeading(k,lang))}</tr></thead>
          <tbody>{rows.map(row=><tr key={row.channel}><th scope="row">{channelName(row.channel)}</th>
            {reviewStages.map(k=><td key={k} data-segment={k}>{stageValue(row,k,row[k]?
              <button type="button" className="journey-count" aria-haspopup="dialog" aria-label={[channelName(row.channel),names[k],row[k]].join(' ')}
                onClick={()=>select({ad:row.channel,segment:k,mode:'crm',page:0})}>{row[k]}</button>:0)}</td>)}
          </tr>)}</tbody>
        </table></div>
        <div className="journey-muted">{t('各阶段按新客进入后所选天数统计。待核对名单排除后来已报名或首购的人。','Stages use the selected window after entry. Later progress clears the review lists.','Tahap dihitung sejak masuk dalam periode pilihan. Progres lanjutan menghapus pelanggan dari daftar terkait.')} · {wib(report.asOf)} WIB</div>
      </>
    }}</Read>
    {detail?.segment&&<CrmOperationLayer title={channelName(detail.ad)+' · '+names[detail.segment]} customerContext={false} lang={lang} isLight={isLight} onClose={()=>select(undefined)}>
      <Read<ReviewReport> review query={query+'&'+new URLSearchParams({channel:detail.ad,segment:detail.segment,page:String(detail.page)})} lang={lang}>
        {report=><JourneyMembers {...{report,detail,select,lang,isLight}}/>}
      </Read>
    </CrmOperationLayer>}
  </section>
}

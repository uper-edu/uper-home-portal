import {AdminDisclosure} from '../admin/AdminDisclosure';
import {JourneyReportPanel} from './JourneyReport';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {AdminDateField} from '../admin/AdminDateField';
import {AdminSingleSelect} from '../admin/AdminSingleSelect';
import {formatCurrency} from '../../utils/currency';
import {dashboardDate} from '../../utils/crmOperationsDashboard';
import {metaPerformanceMoney,metaPerformanceSelection,type MetaPerformanceView} from '../../utils/metaAdsPerformance';
import type {CrmLanguage} from '../../utils/crmLanguage';

const missing='—';
const day=86_400_000;
type MetaPeriod='custom'|'7';

function lastSeven(today:string){
  const start=Date.parse(today+'T00:00:00+07:00');
  return {from:dashboardDate(start-6*day),to:today};
}
function selectionValid(from:string,to:string,today:string){
  try{
    const selection=metaPerformanceSelection(from,to,Date.parse(today+'T12:00:00+07:00'));
    return selection.from===from&&selection.to===to;
  }catch{return false;}
}

export function MetaAdsPerformanceDashboard({data,lang,isLight,today,onRange,rangeApplied=false,querying=false,queryFailed=false}:{rangeApplied?:boolean;data:MetaPerformanceView;lang:CrmLanguage;isLight:boolean;today?:string;onRange?:(from:string,to:string)=>void;querying?:boolean;queryFailed?:boolean}){
  const t=(en:string,id:string,zh:string)=>lang==='zh'?zh:lang==='id'?id:en;
  const [campaign,setCampaign]=useState(''),[adset,setAdset]=useState('');
  const [period,setPeriod]=useState<MetaPeriod>('custom');
  const [draft,setDraft]=useState({from:data.from,to:data.to});
  const filled=useRef(Boolean(data.from));
  const campaigns=[...new Map(data.rows.map(row=>[row.campaignId,row.campaignName])).entries()];
  const sets=[...new Map(data.rows.filter(row=>!campaign||row.campaignId===campaign).map(row=>[row.adsetId,row.adsetName])).entries()];
  const activeCampaign=campaigns.some(([id])=>id===campaign)?campaign:'';
  const activeSet=sets.some(([id])=>id===adset)?adset:'';
  const rows=data.rows.filter(row=>(!activeCampaign||row.campaignId===activeCampaign)&&(!activeSet||row.adsetId===activeSet));
  useEffect(()=>{
    if(filled.current||!data.from)return;
    filled.current=true;
    setDraft({from:data.from,to:data.to});
  },[data.from,data.to]);
  const money=(value:number|null)=>value==null?missing:formatCurrency(value/metaPerformanceMoney,lang,data.currency||'IDR');
  const num=(value:number|null)=>value==null?missing:String(value);
  const pair=(meta:number|null,ours:number)=>`${num(meta)} / ${ours}`;
  const todayOnly=data.partial&&data.from===data.to;
  const choosePeriod=(value:string)=>{
    if(value==='7'&&today){
      setPeriod('7');
      setDraft(lastSeven(today));
      return;
    }
    setPeriod('custom');
  };
  const editDraft=(next:{from:string;to:string})=>{
    setPeriod('custom');
    setDraft(next);
  };
  const applyRange=(event:FormEvent)=>{
    event.preventDefault();
    if(!today||!onRange||querying||!selectionValid(draft.from,draft.to,today))return;
    onRange(draft.from,draft.to);
  };
  const rangeLabel=data.from?data.from===data.to?data.from:`${data.from} – ${data.to}`:'';
  return <section className="ops-dash-panel ops-dash-meta-spend" aria-label={t('Meta ad report','Laporan iklan Meta','Meta 广告对照')} aria-busy={querying}>
    <header><h2>{todayOnly?t('Meta ad report today','Laporan iklan Meta hari ini','Meta 广告对照 · 今天'):t('Meta ad report','Laporan iklan Meta','Meta 广告对照')}</h2><span>{data.available?`${rangeLabel} · WIB${data.partial?t(' · still open',' · belum selesai',' · 今天尚未结束'):''}`:t('Not synchronized','Belum disinkronkan','未同步')}</span></header>
    {today&&onRange&&<form className="ops-dash-meta-query" onSubmit={applyRange}>
      <AdminSingleSelect label={t('Period','Periode','期间')} value={period} lang={lang} isLight={isLight}
        activeFilter={rangeApplied && !querying && !queryFailed && draft.from===data.from && draft.to===data.to}
        options={[{value:'custom',label:t('Custom range','Rentang khusus','自定义')},{value:'7',label:t('Last 7 days','7 hari terakhir','最近 7 天')}]}
        onChange={choosePeriod}/>
      <AdminDateField label={t('Start date','Tanggal mulai','开始日期')} value={draft.from} lang={lang} latest={today} onChange={from=>editDraft({...draft,from})}/>
      <AdminDateField label={t('End date','Tanggal akhir','结束日期')} value={draft.to} lang={lang} latest={today} onChange={to=>editDraft({...draft,to})}/>
      <button type="submit" className="ops-dash-query" disabled={querying||!selectionValid(draft.from,draft.to,today)}>{querying?t('Querying','Mencari','查询中'):t('Query','Cari','查询')}</button>
    </form>}
    {queryFailed&&<p className="ops-dash-caption" role="alert">{t('This query did not finish. The table still shows the previous result.','Pencarian ini belum selesai. Tabel masih menampilkan hasil sebelumnya.','这次查询没有完成，表里仍是上次的结果。')}</p>}
    {data.available&&<div className="ops-dash-filters">
      <AdminSingleSelect label="Campaign" value={activeCampaign} filterBaseline="" lang={lang} isLight={isLight} searchable searchByValue
        options={[{value:'',label:t('All campaigns','Semua kampanye','全部 Campaign')},...campaigns.map(([value,label])=>({value,label,description:value}))]}
        onChange={setCampaign}/>
      <AdminSingleSelect label="Ad Set" value={activeSet} filterBaseline="" lang={lang} isLight={isLight} searchable searchByValue
        options={[{value:'',label:t('All ad sets','Semua ad set','全部广告组')},...sets.map(([value,label])=>({value,label,description:value}))]}
        onChange={setAdset}/>
    </div>}
    {!data.available?<p>{todayOnly?t('Today has no saved Meta snapshot yet.','Hari ini belum memiliki snapshot Meta.','今天还没有已保存的 Meta 快照。'):t('This date range has no saved Meta snapshot.','Rentang tanggal ini belum memiliki snapshot Meta.','这个日期区间还没有已保存的 Meta 快照。')}</p>:<>
    {data.unsynced&&<p className="ops-dash-caption">{t('Meta could not be synchronized this time. The table still shows the last saved figures.','Meta tidak dapat disinkronkan saat ini. Tabel masih menampilkan angka yang terakhir disimpan.','这次没有从 Meta 同步成功，表里仍是上次保存的数字。')}</p>}
    <JourneyReportPanel key={data.accountId} data={data} rows={rows} lang={lang} isLight={isLight}>
    <AdminDisclosure density="compact" className="journey-definitions" heading={t('Meta and reported events · Definitions','Meta dan pelaporan · Definisi','Meta 与回传事件 · 指标说明')}>
    {today&&onRange&&<p className="ops-dash-caption">{t('The dates stay in place. Query updates only this table. Last 7 days is the built-in range and includes today.','Tanggal tetap di tempatnya. Cari hanya memperbarui tabel ini. 7 hari terakhir adalah rentang bawaan dan mencakup hari ini.','日期条件会留在这里。查询只更新这张表。最近 7 天是内置区间，包含今天。')}</p>}
    <p className="ops-dash-caption">{todayOnly?t('Today is still open, so these figures can change. This total is kept separate from the completed date range.','Hari ini belum selesai, jadi angka ini masih dapat berubah. Total ini dipisah dari rentang tanggal yang sudah selesai.','今天尚未结束，这些数字还会变化。这份当天合计不并入已结束日期的账户总花费。'):data.partial?t('This range includes today, so the figures can still change. The total is Meta’s own result for the whole range, not the completed days added to today.','Rentang ini mencakup hari ini, jadi angkanya masih dapat berubah. Total ini adalah hasil Meta untuk seluruh rentang, bukan hari yang sudah selesai ditambah hari ini.','这个区间包含今天，所以数字还会变化。合计是 Meta 对整段返回的原值，不是把已结束日期和今天相加。'):t('Account totals stay as Meta returned them for this completed range and are not recalculated from the visible rows. Landing page views, content views, leads and checkouts use the Ads Manager columns. Purchases count only the Purchase event and are 0 when it is absent. Messaging conversations are new chats started from the ad, not purchases and not events we report. Leads, checkouts and purchases are shown as Meta / ours.','Total akun tetap sesuai hasil Meta untuk rentang yang sudah selesai dan tidak dihitung ulang dari baris yang terlihat. Tayangan halaman arahan, tayangan konten, prospek, dan checkout memakai kolom Ads Manager. Pembelian hanya menghitung peristiwa Purchase dan menjadi 0 jika tidak ada. Percakapan pesan adalah chat baru dari iklan, bukan pembelian dan bukan peristiwa yang kami laporkan. Prospek, checkout, dan pembelian ditampilkan sebagai Meta / kami.','合计是 Meta 对这个已结束区间返回的账户原值，不按可见行重算。落地页浏览、内容浏览、线索、发起结账用广告后台同名指标。购买只计 Purchase 事件，没有就是 0。消息会话是广告带来的 WhatsApp 等新会话，不是 Purchase，也不计入我们上报。线索、发起结账、购买显示为 Meta / 我们上报。')}</p>
    </AdminDisclosure>
    <div className="ops-dash-table-scroll"><table>
      <thead><tr>
        <th scope="col">{t('Delivery','Status','投放状态')}</th><th scope="col">Ad</th><th scope="col">Ad Set</th>
        <th scope="col">{t('Amount spent','Jumlah dibelanjakan','花费')}</th><th scope="col">{t('Budget','Anggaran','预算')}</th>
        <th scope="col">{t('Impressions','Impresi','展示')}</th><th scope="col">CPM</th>
        <th scope="col">{t('Link clicks','Klik tautan','链接点击')}</th><th scope="col">CTR</th><th scope="col">CPC</th>
        <th scope="col">{t('Landing page views','Tayangan halaman arahan','落地页浏览')}</th>
        <th scope="col">{t('Content views','Tayangan konten','内容浏览')}</th>
        <th scope="col">{t('Leads','Prospek','线索')}</th>
        <th scope="col">{t('Checkouts initiated','Checkout dimulai','发起结账')}</th>
        <th scope="col">{t('Messaging conversations','Percakapan pesan','消息会话')}</th>
        <th scope="col">{t('Purchase','Pembelian','购买')}</th>
      </tr></thead>
      <tbody>{rows.map(row=><tr key={row.adId}>
        <td>{row.delivery}</td>
        <td>{row.adName}<small className="ops-dash-subvalue">{row.adId}</small></td>
        <td>{row.adsetName}<small className="ops-dash-subvalue">{row.adsetId}</small></td>
        <td>{money(row.spend)}</td>
        <td>{row.budget==null?missing:`${money(row.budget)}${row.budgetPeriod==='daily'?t(' daily',' harian',' 每日'):row.budgetPeriod==='lifetime'?t(' lifetime',' seumur hidup',' 总预算'):''}`}</td>
        <td>{num(row.impressions)}</td><td>{row.cpm??missing}</td><td>{num(row.linkClicks)}</td><td>{row.ctr??missing}</td><td>{row.cpc??missing}</td>
        <td>{num(row.landingPageViews)}</td><td>{num(row.contentViews)}</td>
        <td>{pair(row.leads,row.our.leads)}</td><td>{pair(row.checkouts,row.our.checkouts)}</td><td>{num(row.messagingConversations)}</td><td>{pair(row.purchases,row.our.purchases)}</td>
      </tr>)}</tbody>
      <tfoot><tr>
        <th scope="row" colSpan={3}>{t('Account total','Total akun','账户合计')}</th>
        <td>{money(data.totals.spend)}</td><td>{missing}</td><td>{num(data.totals.impressions)}</td><td>{data.totals.cpm??missing}</td>
        <td>{num(data.totals.linkClicks)}</td><td>{data.totals.ctr??missing}</td><td>{data.totals.cpc??missing}</td>
        <td>{num(data.totals.landingPageViews)}</td><td>{num(data.totals.contentViews)}</td>
        <td>{pair(data.totals.leads,data.ourTotals.leads)}</td><td>{pair(data.totals.checkouts,data.ourTotals.checkouts)}</td><td>{num(data.totals.messagingConversations)}</td><td>{pair(data.totals.purchases,data.ourTotals.purchases)}</td>
      </tr></tfoot>
    </table></div>
    <p>{t('Not assigned to an ad','Tidak ditetapkan ke iklan','未归到广告')}：{t('Leads','Prospek','线索')} {data.unassigned.leads} · {t('Checkouts','Checkout','发起结账')} {data.unassigned.checkouts} · {t('Purchases','Pembelian','购买')} {data.unassigned.purchases}</p>
    </JourneyReportPanel>
    </>}
  </section>;
}

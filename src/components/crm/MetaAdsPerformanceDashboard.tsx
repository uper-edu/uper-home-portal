import {useEffect,useState,type FormEvent} from 'react';
import {AdminDateField} from '../admin/AdminDateField';
import {AdminSingleSelect} from '../admin/AdminSingleSelect';
import {formatCurrency} from '../../utils/currency';
import {dashboardDate} from '../../utils/crmOperationsDashboard';
import {metaPerformanceMoney,metaPerformanceSelection,type MetaPerformanceView} from '../../utils/metaAdsPerformance';
import type {CrmLanguage} from '../../utils/crmLanguage';

const missing='—';
const day=86_400_000;
type Choice={value:string;from:string;to:string;label:string};

function selectionChoices(today:string,t:(en:string,id:string,zh:string)=>string):Choice[]{
  const start=Date.parse(today+'T00:00:00+07:00');
  const shift=(days:number)=>dashboardDate(start-days*day);
  const yesterday=shift(1);
  const monthStart=today.slice(0,7)+'-01';
  const choices:Choice[]=[];
  if(monthStart<=yesterday)choices.push({value:'closed-month',from:monthStart,to:yesterday,label:t('This month, completed','Bulan ini, selesai','本月已结束')});
  choices.push(
    {value:'month',from:monthStart,to:today,label:t('This month to date','Bulan ini sampai hari ini','本月至今')},
    {value:'7',from:shift(6),to:today,label:t('Last 7 days','7 hari terakhir','近 7 天')},
    {value:'30',from:shift(29),to:today,label:t('Last 30 days','30 hari terakhir','近 30 天')},
    {value:'today',from:today,to:today,label:t('Today','Hari ini','今天')},
    {value:'custom',from:'',to:'',label:t('Custom range','Rentang khusus','自定义')},
  );
  return choices;
}
function selectionValid(from:string,to:string,today:string){
  try{
    const selection=metaPerformanceSelection(from,to,Date.parse(today+'T12:00:00+07:00'));
    return selection.from===from&&selection.to===to;
  }catch{return false;}
}

export function MetaAdsPerformanceDashboard({data,lang,isLight,today,onRange}:{data:MetaPerformanceView;lang:CrmLanguage;isLight:boolean;today?:string;onRange?:(from:string,to:string)=>void}){
  const t=(en:string,id:string,zh:string)=>lang==='zh'?zh:lang==='id'?id:en;
  const [campaign,setCampaign]=useState(''),[adset,setAdset]=useState('');
  const [custom,setCustom]=useState(false);
  const [draft,setDraft]=useState({from:data.from,to:data.to});
  const campaigns=[...new Map(data.rows.map(row=>[row.campaignId,row.campaignName])).entries()];
  const sets=[...new Map(data.rows.filter(row=>!campaign||row.campaignId===campaign).map(row=>[row.adsetId,row.adsetName])).entries()];
  const activeCampaign=campaigns.some(([id])=>id===campaign)?campaign:'';
  const activeSet=sets.some(([id])=>id===adset)?adset:'';
  const rows=data.rows.filter(row=>(!activeCampaign||row.campaignId===activeCampaign)&&(!activeSet||row.adsetId===activeSet));
  const choices=today?selectionChoices(today,t):[];
  const matched=choices.find(choice=>choice.value!=='custom'&&choice.from===data.from&&choice.to===data.to);
  const period=custom?'custom':matched?.value??(data.from?'custom':'month');
  useEffect(()=>{setCampaign('');setAdset('');},[data.from,data.to]);
  useEffect(()=>{setCustom(false);setDraft({from:data.from,to:data.to});},[data.from,data.to]);
  const money=(value:number|null)=>value==null?missing:formatCurrency(value/metaPerformanceMoney,lang,data.currency||'IDR');
  const num=(value:number|null)=>value==null?missing:String(value);
  const pair=(meta:number|null,ours:number)=>`${num(meta)} / ${ours}`;
  const todayOnly=data.partial&&data.from===data.to;
  const choosePeriod=(value:string)=>{
    if(!onRange)return;
    if(value==='custom'){setCustom(true);return;}
    const choice=choices.find(item=>item.value===value);
    if(choice?.from)onRange(choice.from,choice.to);
  };
  const applyRange=(event:FormEvent)=>{
    event.preventDefault();
    if(!today||!onRange||!selectionValid(draft.from,draft.to,today))return;
    onRange(draft.from,draft.to);
  };
  const rangeLabel=data.from?data.from===data.to?data.from:`${data.from} – ${data.to}`:'';
  return <section className="ops-dash-panel ops-dash-meta-spend" aria-label={t('Meta ad report','Laporan iklan Meta','Meta 广告对照')}>
    <header><h2>{todayOnly?t('Meta ad report today','Laporan iklan Meta hari ini','Meta 广告对照 · 今天'):t('Meta ad report','Laporan iklan Meta','Meta 广告对照')}</h2><span>{data.available?`${rangeLabel} · WIB${data.partial?t(' · still open',' · belum selesai',' · 今天尚未结束'):''}`:t('Not synchronized','Belum disinkronkan','未同步')}</span></header>
    {today&&onRange&&<div className="ops-dash-filters">
      <AdminSingleSelect label={t('Period','Periode','期间')} value={choices.some(choice=>choice.value===period)?period:'custom'} lang={lang} isLight={isLight}
        options={choices.map(choice=>({value:choice.value,label:choice.label}))} onChange={choosePeriod}/>
      {period==='custom'&&<form onSubmit={applyRange}>
        <AdminDateField label={t('Start date','Tanggal mulai','开始日期')} value={draft.from} lang={lang} latest={today} onChange={from=>setDraft(current=>({...current,from}))}/>
        <AdminDateField label={t('End date','Tanggal akhir','结束日期')} value={draft.to} lang={lang} latest={today} onChange={to=>setDraft(current=>({...current,to}))}/>
        <button type="submit" className="crm-work-button" disabled={!selectionValid(draft.from,draft.to,today)}>{t('Apply','Terapkan','应用')}</button>
      </form>}
    </div>}
    {data.available&&<div className="ops-dash-filters">
      <AdminSingleSelect label="Campaign" value={activeCampaign} lang={lang} isLight={isLight} searchable searchByValue
        options={[{value:'',label:t('All campaigns','Semua kampanye','全部 Campaign')},...campaigns.map(([value,label])=>({value,label,description:value}))]}
        onChange={setCampaign}/>
      <AdminSingleSelect label="Ad Set" value={activeSet} lang={lang} isLight={isLight} searchable searchByValue
        options={[{value:'',label:t('All ad sets','Semua ad set','全部广告组')},...sets.map(([value,label])=>({value,label,description:value}))]}
        onChange={setAdset}/>
    </div>}
    {!data.available?<p>{todayOnly?t('Today has no saved Meta snapshot yet.','Hari ini belum memiliki snapshot Meta.','今天还没有已保存的 Meta 快照。'):t('This date range has no saved Meta snapshot.','Rentang tanggal ini belum memiliki snapshot Meta.','这个日期区间还没有已保存的 Meta 快照。')}</p>:<>
    {today&&onRange&&<p className="ops-dash-caption">{t('Choose Jakarta dates. A completed range is read once from Meta and saved. A range that includes today can still change, refreshes about every 15 minutes, and is not added to a completed total.','Pilih tanggal Jakarta. Rentang yang sudah selesai dibaca sekali dari Meta dan disimpan. Rentang yang mencakup hari ini masih dapat berubah, diperbarui sekitar setiap 15 menit, dan tidak ditambahkan ke total yang sudah selesai.','选择雅加达日期。已结束的区间只向 Meta 读取一次并保存。包含今天的区间还会变化，大约每 15 分钟更新，也不会加进另一份已结束合计。')}</p>}
    <p className="ops-dash-caption">{todayOnly?t('Today is still open, so these figures can change. This total is kept separate from the completed date range.','Hari ini belum selesai, jadi angka ini masih dapat berubah. Total ini dipisah dari rentang tanggal yang sudah selesai.','今天尚未结束，这些数字还会变化。这份当天合计不并入已结束日期的账户总花费。'):data.partial?t('This range includes today, so the figures can still change. The total is Meta’s own result for the whole range, not the completed days added to today.','Rentang ini mencakup hari ini, jadi angkanya masih dapat berubah. Total ini adalah hasil Meta untuk seluruh rentang, bukan hari yang sudah selesai ditambah hari ini.','这个区间包含今天，所以数字还会变化。合计是 Meta 对整段返回的原值，不是把已结束日期和今天相加。'):t('Account totals stay as Meta returned them for this completed range and are not recalculated from the visible rows. Landing page views, content views, leads, checkouts initiated and purchases use the Ads Manager totals. Leads, checkouts and purchases are shown as Meta / ours.','Total akun tetap sesuai hasil Meta untuk rentang yang sudah selesai dan tidak dihitung ulang dari baris yang terlihat. Tayangan halaman arahan, tayangan konten, prospek, checkout dimulai, dan pembelian memakai total Ads Manager. Prospek, checkout, dan pembelian ditampilkan sebagai Meta / kami.','合计是 Meta 对这个已结束区间返回的账户原值，不按可见行重算。落地页浏览、内容浏览、线索、发起结账、购买与广告后台同名合计一致。线索、发起结账、购买显示为 Meta / 我们上报。')}</p>
    {data.unsynced&&<p className="ops-dash-caption">{t('Meta could not be synchronized this time. The table still shows the last saved figures.','Meta tidak dapat disinkronkan saat ini. Tabel masih menampilkan angka yang terakhir disimpan.','这次没有从 Meta 同步成功，表里仍是上次保存的数字。')}</p>}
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
        <td>{pair(row.leads,row.our.leads)}</td><td>{pair(row.checkouts,row.our.checkouts)}</td><td>{pair(row.purchases,row.our.purchases)}</td>
      </tr>)}</tbody>
      <tfoot><tr>
        <th scope="row" colSpan={3}>{t('Account total','Total akun','账户合计')}</th>
        <td>{money(data.totals.spend)}</td><td>{missing}</td><td>{num(data.totals.impressions)}</td><td>{data.totals.cpm??missing}</td>
        <td>{num(data.totals.linkClicks)}</td><td>{data.totals.ctr??missing}</td><td>{data.totals.cpc??missing}</td>
        <td>{num(data.totals.landingPageViews)}</td><td>{num(data.totals.contentViews)}</td>
        <td>{pair(data.totals.leads,data.ourTotals.leads)}</td><td>{pair(data.totals.checkouts,data.ourTotals.checkouts)}</td><td>{pair(data.totals.purchases,data.ourTotals.purchases)}</td>
      </tr></tfoot>
    </table></div>
    <p>{t('Not assigned to an ad','Tidak ditetapkan ke iklan','未归到广告')}：{t('Leads','Prospek','线索')} {data.unassigned.leads} · {t('Checkouts','Checkout','发起结账')} {data.unassigned.checkouts} · {t('Purchases','Pembelian','购买')} {data.unassigned.purchases}</p>
    </>}
  </section>;
}

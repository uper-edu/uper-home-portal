import {useEffect,useState} from 'react';
import {AdminSingleSelect} from '../admin/AdminSingleSelect';
import {formatCurrency} from '../../utils/currency';
import {metaPerformanceMoney,type MetaPerformanceView} from '../../utils/metaAdsPerformance';
import type {CrmLanguage} from '../../utils/crmLanguage';

const missing='—';
export function MetaAdsPerformanceDashboard({data,lang,isLight}:{data:MetaPerformanceView;lang:CrmLanguage;isLight:boolean}){
  const t=(en:string,id:string,zh:string)=>lang==='zh'?zh:lang==='id'?id:en;
  const [campaign,setCampaign]=useState(''),[adset,setAdset]=useState('');
  const campaigns=[...new Map(data.rows.map(row=>[row.campaignId,row.campaignName])).entries()];
  const sets=[...new Map(data.rows.filter(row=>!campaign||row.campaignId===campaign).map(row=>[row.adsetId,row.adsetName])).entries()];
  const activeCampaign=campaigns.some(([id])=>id===campaign)?campaign:'';
  const activeSet=sets.some(([id])=>id===adset)?adset:'';
  const rows=data.rows.filter(row=>(!activeCampaign||row.campaignId===activeCampaign)&&(!activeSet||row.adsetId===activeSet));
  useEffect(()=>{setCampaign('');setAdset('');},[data.from,data.to]);
  const money=(value:number|null)=>value==null?missing:formatCurrency(value/metaPerformanceMoney,lang,data.currency||'IDR');
  const num=(value:number|null)=>value==null?missing:String(value);
  const pair=(meta:number|null,ours:number)=>`${num(meta)} / ${ours}`;
  return <section className="ops-dash-panel ops-dash-meta-spend" aria-label={t('Meta ad report','Laporan iklan Meta','Meta 广告对照')}>
    <header><h2>{data.partial?t('Meta ad report today','Laporan iklan Meta hari ini','Meta 广告对照 · 今天'):t('Meta ad report','Laporan iklan Meta','Meta 广告对照')}</h2><span>{data.available?`${data.partial?data.from:`${data.from} – ${data.to}`} · WIB${data.partial?t(' · still open',' · belum selesai',' · 今天尚未结束'):''}`:t('Not synchronized','Belum disinkronkan','未同步')}</span></header>
    {data.available&&<div className="ops-dash-filters">
      <AdminSingleSelect label="Campaign" value={activeCampaign} lang={lang} isLight={isLight} searchable searchByValue
        options={[{value:'',label:t('All campaigns','Semua kampanye','全部 Campaign')},...campaigns.map(([value,label])=>({value,label,description:value}))]}
        onChange={setCampaign}/>
      <AdminSingleSelect label="Ad Set" value={activeSet} lang={lang} isLight={isLight} searchable searchByValue
        options={[{value:'',label:t('All ad sets','Semua ad set','全部广告组')},...sets.map(([value,label])=>({value,label,description:value}))]}
        onChange={setAdset}/>
    </div>}
    {!data.available?<p>{data.partial?t('Today has no saved Meta snapshot yet.','Hari ini belum memiliki snapshot Meta.','今天还没有已保存的 Meta 快照。'):t('This date range has no saved Meta snapshot.','Rentang tanggal ini belum memiliki snapshot Meta.','这个日期区间还没有已保存的 Meta 快照。')}</p>:<>
    <p className="ops-dash-caption">{data.partial?t('Today is still open, so these figures can change. This total is kept separate from the completed date range.','Hari ini belum selesai, jadi angka ini masih dapat berubah. Total ini dipisah dari rentang tanggal yang sudah selesai.','今天尚未结束，这些数字还会变化。这份当天合计不并入已结束日期的账户总花费。'):t('Account totals stay as Meta returned them and are not recalculated from the visible rows. Conversion columns stay blank until the action mapping is confirmed.','Total akun tetap sesuai hasil Meta dan tidak dihitung ulang dari baris yang terlihat. Kolom konversi tetap kosong sampai pemetaan tindakan dikonfirmasi.','合计保持 Meta 返回的账户原值，不按可见行重算。转化列在字段映射核对完成前保持空白。')}</p>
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

import {useEffect,useState} from 'react';
import {AdminSingleSelect} from '../admin/AdminSingleSelect';
import {AdminListPagination} from '../admin/AdminList';
import {AdminStatus} from '../AdminStatus';
import {formatCurrency} from '../../utils/currency';
import {formatCrmEventTime} from '../../utils/crmOperatingTime';
import {dashboardAdSpendScale,dashboardReportingDates} from '../../utils/crmOperationsDashboard';
import {groupMetaSpend,type MetaSpendDashboard,type MetaSpendLevel} from '../../utils/metaAdsSpend';
import type {CrmLanguage} from '../../utils/crmLanguage';

export function MetaAdsSpendDashboard({data,lang,isLight}:{data:MetaSpendDashboard;lang:CrmLanguage;isLight:boolean}){
  const t=(en:string,id:string,zh:string)=>lang==='zh'?zh:lang==='id'?id:en;
  const [level,setLevel]=useState<MetaSpendLevel>('campaign'),[campaign,setCampaign]=useState(''),[page,setPage]=useState(1);
  const campaigns=[...new Map(data.days.flatMap(day=>day.ads).map(ad=>[ad.campaignId,ad.campaignName])).entries()]
    .sort((a,b)=>a[1].localeCompare(b[1])||a[0].localeCompare(b[0]));
  const activeCampaign=campaigns.some(([id])=>id===campaign)?campaign:'';
  const grouped=groupMetaSpend(data.days,level).filter(row=>!activeCampaign||row.campaignId===activeCampaign);
  const dates=data.from<=data.to?dashboardReportingDates(data.from,data.to):[];
  const covered=new Map(data.days.map(day=>[day.date,day]));
  const rows=dates.slice().reverse().flatMap(date=>{
    const actual=grouped.filter(row=>row.date===date);
    return actual.length?actual:[{date,currency:covered.get(date)?.currency??'',accountId:covered.get(date)?.accountId??'',
      campaignId:'',campaignName:'',adsetId:'',adsetName:'',adId:'',adName:'',amount:covered.has(date)?0:null}];
  });
  const count=Math.max(1,Math.ceil(rows.length/50)),currentPage=Math.min(page,count);
  useEffect(()=>setPage(1),[level,activeCampaign,data.from,data.to]);
  const totals=new Map<string,number>();
  for(const row of grouped)totals.set(row.currency,(totals.get(row.currency)??0)+row.amount);
  if(!totals.size)for(const day of data.days)totals.set(day.currency,0);
  const money=(amount:number,currency:string)=>formatCurrency(amount/dashboardAdSpendScale,lang,currency);
  const labels={campaign:'Campaign',adset:'Ad Set',ad:'Ad'};
  const cell=(label:string,id:string)=><>{label||'—'}{id&&<small className="ops-dash-subvalue">{id}</small>}</>;
  return <section className="ops-dash-panel ops-dash-meta-spend" aria-label={t('Meta ad spend','Belanja iklan Meta','Meta 广告实花')}>
    <header><h2>{t('Meta ad spend','Belanja iklan Meta','Meta 广告实花')}</h2>
      <span>{data.from} – {data.to} · WIB</span></header>
    <div className="ops-dash-filters">
      <AdminSingleSelect label={t('Advertising level','Tingkat iklan','广告层级')} value={level} lang={lang} isLight={isLight}
        options={(['campaign','adset','ad'] as const).map(value=>({value,label:labels[value]}))} onChange={value=>setLevel(value as MetaSpendLevel)}/>
      <AdminSingleSelect label="Campaign" value={activeCampaign} filterBaseline="" lang={lang} isLight={isLight} searchable searchByValue
        options={[{value:'',label:t('All campaigns','Semua kampanye','全部 Campaign')},...campaigns.map(([value,label])=>({value,label,description:value}))]}
        onChange={setCampaign}/>
    </div>
    <p><strong>{t('Synced spend','Belanja tersinkron','已同步实花')}：{[...totals].map(([currency,value])=>money(value,currency)).join(' · ')||'—'}</strong>
      {' · '+t('Covered days','Hari tercakup','已覆盖日期')+' '+data.days.length+' / '+dates.length}</p>
    <p className="ops-dash-caption">{t('Reports through','Laporan sampai','数据截至')}：{data.status.through??'—'} WIB
      {' · '+t('Last successful sync','Sinkronisasi terakhir berhasil','最近成功同步')+' '+(data.status.lastSuccessAt?formatCrmEventTime(data.status.lastSuccessAt):'—')}
      {' · '}<AdminStatus tone={data.status.state==='failed'?'danger':data.settings.enabled?'success':'neutral'}>
        {data.status.state==='failed'?t('Sync failed; saved data retained','Sinkronisasi gagal; data tersimpan dipertahankan','同步失败，保留原数据'):
          data.settings.enabled?t('Scheduled sync enabled','Sinkronisasi terjadwal aktif','定时同步已启用'):t('Scheduled sync paused','Sinkronisasi terjadwal dijeda','定时同步未启用')}</AdminStatus>
    </p>
    <div className="ops-dash-table-scroll"><table>
      <thead><tr><th scope="col">{t('Date (WIB)','Tanggal (WIB)','日期（WIB）')}</th><th scope="col">Campaign</th>
        {level!=='campaign'&&<th scope="col">Ad Set</th>}{level==='ad'&&<th scope="col">Ad</th>}
        <th scope="col">{t('Actual spend','Belanja aktual','实花')}</th></tr></thead>
      <tbody>{rows.slice((currentPage-1)*50,currentPage*50).map(row=><tr key={JSON.stringify([row.date,row.campaignId,level==='campaign'?'':row.adsetId,level==='ad'?row.adId:''])}>
        <th scope="row">{row.date}</th><td>{row.amount===null?t('Not synchronized','Belum disinkronkan','未同步'):cell(row.campaignName,row.campaignId)}</td>
        {level!=='campaign'&&<td>{cell(row.adsetName,level==='adset'||level==='ad'?row.adsetId:'')}</td>}
        {level==='ad'&&<td>{cell(row.adName,row.adId)}</td>}
        <td>{row.amount===null?'—':money(row.amount,row.currency)}</td>
      </tr>)}</tbody>
    </table></div>
    <AdminListPagination lang={lang} page={currentPage} pageCount={count} onPageChange={setPage}/>
    <p className="ops-dash-caption">{t('Missing dates are unavailable, not zero. HSK and class-type filters do not change ad-account spend.',
      'Tanggal yang belum tersedia bukan nol. Filter HSK dan jenis kelas tidak mengubah belanja akun iklan.',
      '未同步日期显示缺数，不按 0 计算。HSK 级别和班型筛选不改变广告账户实花。')}</p>
    <p className="ops-dash-caption">{t('Real conversion cost: unavailable. CRM contains test data; no orders or payments are used as a real conversion denominator.',
      'Biaya konversi nyata: belum tersedia. CRM berisi data uji; pesanan dan pembayaran tidak dipakai sebagai penyebut konversi nyata.',
      '真实转化成本：不可计算。CRM 为测试数据，报名和付款均不作为真实转化分母。')}</p>
  </section>;
}

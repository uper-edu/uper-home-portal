import {useState,useEffect,type ReactNode} from 'react';
import {journeySegments,type JourneyReport,type JourneySegment,type AdBreakdown,type CreativeVersion} from '../../utils/journeyReport';
import {metaPerformanceMoney,type MetaPerformanceView} from '../../utils/metaAdsPerformance';
import {formatCurrency} from '../../utils/currency';
import {formatCrmEventTime} from '../../utils/crmOperatingTime';
import type {CrmLanguage} from '../../utils/crmLanguage';
import {AdminSingleSelect} from '../admin/AdminSingleSelect';
import {AdminDisclosure} from '../admin/AdminDisclosure';
import {CrmOperationLayer} from './CrmOperationLayer';
import {JourneyButton,journeyT} from './CustomerJourney';

type Props={data:MetaPerformanceView;rows:MetaPerformanceView['rows'];lang:CrmLanguage;isLight:boolean};
type Detail={ad:string;mode:'crm'|'placements'|'creative';segment?:JourneySegment;page:number};
function Read<T>({query,children,lang}:{query:string;children:(value:T)=>ReactNode;lang:CrmLanguage}){
  const [result,set]=useState<{query:string;value?:T;error?:number}>();
  const [attempt,retry]=useState(0),t=journeyT(lang);
  useEffect(()=>{
    const controller=new AbortController();
    set(undefined);
    fetch('/api/crm/operations-dashboard/journey?'+query,{signal:controller.signal,cache:'no-store'})
      .then(async r=>{if(!r.ok)throw r.status;const value=await r.json();if(!controller.signal.aborted)set({query,value})})
      .catch(e=>{if(!controller.signal.aborted)set({query,error:Number(e)||500})});
    return ()=>controller.abort();
  },[query,attempt]);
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
    placements:t('版位汇总','Placements','Penempatan'),creative:t('当前创意','Current creative','Materi terkini')};
}
export function JourneyTable({report,data,rows,lang,onSelect}:Props&{report:JourneyReport;onSelect:(d:Detail)=>void}){
  const t=journeyT(lang),names=labels(lang),e=report.evidence;
  const byId=new Map(report.ads.map(a=>[a.adId,a]));
  const ready=report.mature&&!data.partial&&!data.unsynced;
  return <>
    <p className="journey-muted">{t('本期已采集的入口记录（全账户）','Captured entries across the account','Catatan masuk akun yang tersimpan')} · {t('匹配','Matched','Cocok')} {e.matched} · {t('含素材类型','Media type','Jenis media')} {e.withMedia} · {t('有版位','Placement known','Ada penempatan')} {e.withPlacement} · {t('未匹配','Unmatched','Belum cocok')} {e.unmatched} · {t('冲突','Conflicts','Konflik')} {e.conflicts} · {t('无广告 ID','No ad ID','Tanpa ID iklan')} {e.unknown}</p>
    <p className="journey-muted">{t('查询时间','As of','Waktu kueri')} · {formatCrmEventTime(report.asOf)}</p>
    <p>{t('按广告去重。有效咨询、报名、首购按新客进入后','Unique per ad. New customer outcomes within','Unik per iklan. Hasil pelanggan baru dalam')} {report.days} {t('天统计。净实收按窗内创建的订单扣除截至查询时的净退款。关联下单另按区间内的订单入口计，含老客。','days. Net receipts use orders created in the window less net refunds to date. Linked orders use the order source in the selected period and include returning customers.','hari. Penerimaan bersih untuk pesanan dalam jendela dikurangi pengembalian hingga kini. Pesanan terkait mengikuti sumber pesanan di periode terpilih, termasuk pelanggan lama.')}</p>
    {report.ads.some(a=>a.net===null)&&<p className="journey-muted">{t('净实收和 ROAS 需要财务查看权限。','Finance access is required for net receipts and ROAS.','Penerimaan bersih dan ROAS memerlukan akses keuangan.')}</p>}
    {!ready&&<p className="journey-warning">{t('观察期未满或花费未同步，暂不计算 CAC 和 ROAS。','Window open or spend not synced. CAC and ROAS withheld.','Periode belum selesai atau biaya belum sinkron. CAC dan ROAS belum tersedia.')}</p>}
    <div className="journey-scroll" tabIndex={0}><table>
      <thead><tr><th>Ad</th>{journeySegments.map(k=><th key={k}>{names[k]}</th>)}<th>{t('关联已付单','Linked paid orders','Pesanan terkait lunas')}</th>
        <th>{t('净实收','Net receipts','Bersih')} · IDR</th><th>{t('花费','Spend','Biaya')}</th><th>CAC</th><th>ROAS</th><th>Meta</th></tr></thead>
      <tbody>{rows.map(row=>{
        const ad=byId.get(row.adId),spend=row.spend==null?null:row.spend/metaPerformanceMoney;
        if(!ad)return <tr key={row.adId}><td>{row.adName}</td><td colSpan={12}>{t('快照已更新，请重新查询','Refresh snapshot','Muat ulang data')}</td></tr>;
        return <tr key={row.adId}><th scope="row">{row.adName}<br/><small>{row.adId}</small>
            {ad.headlines.length>0&&<AdminDisclosure density="compact" heading={t('来信广告标题','Inbound headlines','Judul iklan masuk')}>{ad.headlines.map(h=><div key={h} dir="auto">{h}</div>)}</AdminDisclosure>}</th>
          {journeySegments.map(k=><td key={k}>{ad[k]?<button className="journey-link" type="button" aria-label={[row.adName,names[k],ad[k]].join(' ')} onClick={()=>onSelect({ad:row.adId,mode:'crm',segment:k,page:0})}>{ad[k]}</button>:0}</td>)}
          <td>{ad.linkedPaid}</td><td>{ad.net==null?'—':formatCurrency(ad.net,lang,'IDR')}</td>
          <td>{spend==null?'—':formatCurrency(spend,lang,data.currency)}</td>
          <td>{ready&&spend!=null&&ad.buyers?formatCurrency(Number((spend/ad.buyers).toFixed(data.currency==='IDR'?0:2)),lang,data.currency):'—'}</td>
          <td>{ready&&ad.net!=null&&data.currency==='IDR'&&spend&&ad.acquired?(ad.net/spend).toFixed(2)+'×':'—'}</td>
          <td>{(['creative','placements'] as const).map(mode=><button key={mode} className="journey-link" type="button" onClick={()=>onSelect({ad:row.adId,mode,page:0})}>{names[mode]}</button>)}</td></tr>
      })}</tbody>
    </table></div>
    {!rows.length&&<p>{t('当前筛选下没有广告','No matching ads','Tidak ada iklan')}</p>}
  </>
}
export function JourneyReportPanel(props:Props){
  const {data,lang,isLight,rows}=props,t=journeyT(lang),names=labels(lang);
  const [open,toggle]=useState(false),[days,change]=useState('7'),[detail,select]=useState<Detail>();
  const params=new URLSearchParams({from:data.from,to:data.to,account:data.accountId,digest:data.digest??'',days});
  const ad=rows.find(a=>a.adId===detail?.ad);
  const detailQuery=detail?new URLSearchParams({...Object.fromEntries(params),ad:detail.ad,mode:detail.mode,page:String(detail.page),...(detail.segment?{segment:detail.segment}:{})}).toString():'';
  return <AdminDisclosure className="journey-report" heading={t('CRM 获客与转化','CRM acquisition and conversion','Akuisisi dan konversi CRM')} onToggle={e=>{if(e.target===e.currentTarget){toggle(e.currentTarget.open);select(undefined)}}}>
    {open&&<>
      <div className="journey-actions"><AdminSingleSelect label={t('观察期','Window','Periode')} lang={lang} isLight={isLight} value={days} options={['7','30'].map(value=>({label:'D'+value,value}))} onChange={v=>{change(v);select(undefined)}}/>
        <span>{data.from} – {data.to} · WIB</span></div>
      <Read<JourneyReport> lang={lang} query={params.toString()}>{report=><JourneyTable {...props} report={report} onSelect={select}/>}</Read>
      {detail&&ad&&<CrmOperationLayer title={ad.adName+' · '+names[detail.segment??(detail.mode==='placements'?'placements':'creative')]} customerContext={false} lang={lang} isLight={isLight} onClose={()=>select(undefined)}>
        {detail.mode==='crm'?<Read<JourneyReport> lang={lang} query={detailQuery}>{report=><div className="journey-detail">
          <p>{report.total} {t('位客户 · 入口或订单时间','customers · entry or order time','pelanggan · waktu masuk atau pesan')} · {formatCrmEventTime(report.asOf)}</p>
          {report.members?.map(m=><div className="journey-actions" key={m.id}><code>{m.id}</code><time>{formatCrmEventTime(m.at)}</time><JourneyButton lang={lang} isLight={isLight} leadId={m.id}/></div>)}
          <div className="journey-actions">{detail.page>0&&<button type="button" className="journey-link" onClick={()=>select({...detail,page:detail.page-1})}>{t('上一页','Previous','Sebelumnya')}</button>}
            {(detail.page+1)*30<(report.total??0)&&<button type="button" className="journey-link" onClick={()=>select({...detail,page:detail.page+1})}>{t('下一页','Next','Berikutnya')}</button>}</div>
        </div>}</Read>:detail.mode==='placements'?<Read<AdBreakdown[]> lang={lang} query={detailQuery}>{parts=><div className="journey-detail">
          <p>{t('Meta 区间汇总，无法确认某位客户看到的版位。','Meta totals cannot identify a person’s placement.','Total Meta tidak menunjukkan penempatan per orang.')}</p>
          {!parts.length&&<p>{t('暂无版位数据','No placement data','Belum ada data')}</p>}
          {parts.map((p,i)=><div key={i}><b>{p.publisher} · {p.position}</b><br/>{formatCurrency(p.spend/metaPerformanceMoney,lang,data.currency)} · {p.impressions} {t('展示','impressions','tayangan')} · {p.clicks} {t('链接点击','link clicks','klik tautan')}</div>)}
        </div>}</Read>:<Read<CreativeVersion> lang={lang} query={detailQuery}>{creative=><div className="journey-detail">
          <p>{t('当前配置，历史实际展示可能不同。','Current configuration. Past delivery may differ.','Konfigurasi terkini. Tampilan sebelumnya mungkin berbeda.')}</p>
          <b>Creative ID · {creative.creativeId} {creative.multiple?t('多素材','Multiple assets','Banyak aset'):creative.video?t('视频','Video','Video'):''}</b>
          <CurrentPreview query={detailQuery} creative={creative} lang={lang}/>
          <p dir="auto">{creative.title}</p><p dir="auto">{creative.body}</p>
        </div>}</Read>}
      </CrmOperationLayer>}
    </>}
  </AdminDisclosure>
}

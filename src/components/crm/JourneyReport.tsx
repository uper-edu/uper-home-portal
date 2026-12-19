import {ChartNoAxesColumn,Images,ChevronLeft,ChevronRight} from 'lucide-react';
import {AdminCountRate,adminCountRate} from '../admin/AdminCountRate';
import {JourneyMap,JourneySelection,pathLabels} from './JourneyMap';
import {pathCombination,pathPopulations,matchesSlice,adPopulations,reviewPopulations,sumPopulation,populationLinks,isAdDimension,type Population,type PopulationRow} from '../../utils/journeyFlow';
import {consultationFactText} from '../../utils/consultationPresentation';
import {useState,useEffect,type CSSProperties,type ReactNode} from 'react';
import {journeyFacets,type JourneySlice,reviewDimensions,type JourneyDimension,type ReviewStage,type ReviewReport,type JourneyReport,type JourneySegment,type AdBreakdown,type CreativeVersion} from '../../utils/journeyReport';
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
type Detail={ad:string;slice?:JourneySlice;name?:string;campaign?:string;adset?:string;rollup?:boolean;mode:'crm'|'placements'|'creative';segment?:JourneySegment;page:number};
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
function adActions(row:Row,lang:CrmLanguage,onSelect:SelectDetail){
  return <div className="journey-tools">{(['creative','placements'] as const).map(mode=>
    <button key={mode} className="journey-link" type="button" aria-haspopup="dialog" onClick={()=>onSelect({ad:row.adId,mode,page:0})}>
      {mode==='creative'?<Images size={14}/>:<ChartNoAxesColumn size={14}/>}{labels(lang)[mode]}
    </button>)}</div>
}
function JourneyCoverage({report,lang}:{report:JourneyReport;lang:CrmLanguage}){
  const t=journeyT(lang),e=report.evidence;
  const total=e.matched+e.unknown+e.unmatched+e.conflicts;
  const categories=[
    {label:t('已匹配','Matched','Cocok'),count:e.matched,tone:'matched'},
    {label:t('缺少广告 ID','No ad ID','Tanpa ID iklan'),count:e.unknown,tone:'unknown'},
    {label:t('账户中未匹配','Unmatched','Belum cocok'),count:e.unmatched,tone:'unmatched'},
    {label:t('证据冲突','Conflicts','Konflik'),count:e.conflicts,tone:'conflict'},
  ];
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
    <p className="journey-muted">{t('按全账户采集的入口次数统计，含非广告来源。素材类型不能证明原图仍可打开。','Account-wide entries include non-ad sources. Media type does not guarantee availability.','Total akun mencakup entri noniklan. Jenis media tidak menjamin ketersediaan.')}</p>
  </>
}
export function SelectedAd({row,match,lang,onSelect}:{row:Row;match:Match;lang:CrmLanguage;onSelect:SelectDetail}){
  const t=journeyT(lang),names=labels(lang);
  return <div className="conversion-ad">
    {adActions(row,lang,onSelect)}
    <span>{names.returning} {linkedCount(row,match,'returning',lang,onSelect)}</span>
    <span>{names.linkedOrders} {linkedCount(row,match,'linkedOrders',lang,onSelect)} · {t('已付单','Paid orders','Pesanan lunas')} {match.linkedPaid}</span>
    <AdminDisclosure density="compact" heading={t('有版位记录','Placement known','Penempatan diketahui')+' '+match.placementKnown+' / '+match.matches}>
      <span>{row.campaignName} · {row.adsetName} · {row.adId}</span>
      {match.headlines.map(h=><div key={h} dir="auto">{h}</div>)}
    </AdminDisclosure>
  </div>
}
const coreStages=['acquired','qualified','registered','buyers'] as const;
const gaps=['consultedOnly','orderedOnly'] as const;
function dimensionLabels(lang:CrmLanguage){
  const t=journeyT(lang);
  return {path:t('完整路径','Full paths','Alur lengkap'),channel:t('接待入口','Entry channel','Kanal masuk'),level:t('意向级别','Target level','Target level'),
    format:t('意向班型','Preferred format','Jenis kelas'),owner:t('当前负责人','Current owner','Penanggung jawab'),
    ad:t('广告','Ad','Iklan'),campaign:t('广告系列','Campaign','Kampanye'),adset:t('广告组','Ad set','Set iklan')};
}
function flowGraphic(row:Population,lang:CrmLanguage){
  const t=journeyT(lang),links=populationLinks(row);
  if(!links.length)return null;
  const n=row.acquired,unit=80/n,scale=(v:number,positive:boolean)=>v*unit+(positive?0:16);
  const x=(index:number)=>100+index*200;
  const text=[t('同时有咨询和报名记录','Qualified and registered','Konsultasi dan mendaftar')+' '+row.qualifiedRegistered,
    t('未记录有效咨询就报名','Registered without a recorded enquiry','Mendaftar tanpa konsultasi tercatat')+' '+(row.registered-row.qualifiedRegistered),
    t('同时有报名和首购记录','Registered and purchased','Mendaftar dan membeli')+' '+row.registeredBuyers].join(' · ');
  return <svg className="conversion-flow" viewBox="0 0 800 96" preserveAspectRatio="none" role="img" aria-label={text}>
    <title>{text}</title>
    {links.map(({step,from,to,count,start,end})=>{
      const a=x(step),b=x(step+1),c=(a+b)/2,y=scale(start,from),z=scale(end,to),h=count*unit;
      return <path key={[step,from,to].join('-')} data-met={to}
        d={`M${a} ${y} C${c} ${y} ${c} ${z} ${b} ${z} v${h} C${c} ${z+h} ${c} ${y+h} ${a} ${y+h}Z`}><title>{count} · {adminCountRate(count,n)}</title></path>
    })}
    {coreStages.map((stage,i)=><g key={stage}>
      <rect x={x(i)-4} y={0} width="8" height={row[stage]*unit} rx="2" data-met="true"/>
      <rect x={x(i)-4} y={scale(row[stage],false)} width="8" height={(n-row[stage])*unit} rx="2" data-met="false"/>
    </g>)}
  </svg>
}
type MatrixProps=Pick<Props,'lang'|'isLight'>&{report:JourneyReport|ReviewReport;rows?:Row[];data?:MetaPerformanceView;
  dimension?:JourneyDimension;onSelect:SelectDetail;onDrill?:(row:PopulationRow)=>void};
export function JourneyTable({report,data,rows=[],dimension='ad',lang,isLight,onSelect,onDrill}:MatrixProps){
  const t=journeyT(lang),names=labels(lang),titles=dimensionLabels(lang);
  const [focus,setFocus]=useState(''),[page,setPage]=useState(0);
  const adMode='ads' in report;
  const [slice,setSlice]=useState<JourneySlice>({});
  const sliced=Object.keys(slice).length>0;
  const labelsForMap=pathLabels(lang,new Map(rows.map(r=>[r.adId,r.adName])));
  const complete=dimension==='path'&&!adMode&&Boolean(report.paths?.length);
  const sourceRows=adMode?adPopulations(report,rows,dimension):reviewPopulations(report,id=>{
    if(id==='unknown')return dimension==='owner'?t('未分配','Unassigned','Belum ditugaskan'):t('未记录','Not recorded','Belum tercatat');
    if(dimension==='format')return consultationFactText('format',id.split('+'),lang);
    if(dimension==='channel')return id==='web'?t('网站','Website','Situs web'):labelsForMap.name('origin',id);
    if(dimension==='level')return labelsForMap.name('level',id);
    return id.replaceAll('+',' / ').replace(/^owner:/,'');
  });
  const byAd=new Map(rows.map(r=>[r.adId,dimension==='campaign'?r.campaignId:dimension==='adset'?r.adsetId:r.adId]));
  const paths=report.paths?.flatMap(path=>{
    const group=complete?JSON.stringify(pathCombination(path)):adMode?byAd.get(path.group):path.group;
    return group&&matchesSlice(path,slice)?[{...path,group}]:[];
  })??[];
  const populations=pathPopulations(paths);
  const combinations=new Map<string,PopulationRow>();
  if(complete)for(const path of paths){
    if(combinations.has(path.group))continue;
    const combination=pathCombination(path);
    const name=journeyFacets.flatMap(key=>combination[key]?[labelsForMap.name(key,combination[key])]:[]).join(' · ');
    combinations.set(path.group,{...populations.get(path.group)!,id:path.group,name,combination});
  }
  const entries=complete?[...combinations.values()].sort((a,b)=>b.acquired-a.acquired||b.buyers-a.buyers||a.name.localeCompare(b.name)):
    sliced?sourceRows.flatMap(row=>{
      const subset=populations.get(row.id);
      return subset?[{...row,...subset}]:[];
    }):sourceRows;
  const showSpend=adMode&&!sliced;
  const stages:readonly ReviewStage[]=showSpend?coreStages:[...coreStages,...gaps];
  const total=sumPopulation(entries),chosen=entries.find(r=>r.id===focus);
  const chartPaths=chosen?paths.filter(p=>p.group===chosen.id):paths;
  const flow=chosen??total,baseName=chosen?.name??(sliced?t('所选路径','Selected paths','Alur terpilih'):adMode?t('Meta 广告','Meta ads','Iklan Meta'):t('全部新客','All new customers','Semua pelanggan baru'));
  const selectedLabels=journeyFacets.flatMap(k=>slice[k]?[labelsForMap.name(k,slice[k])]:[]);
  const scopeName=[baseName,...selectedLabels].join(' · ');
  const finance=showSpend&&entries.length>0&&entries.every(a=>a.net!=null);
  const synced=data&&!data.partial&&!data.unsynced;
  const ready=adMode&&report.mature&&synced;
  const cash=(v:number)=>formatCurrency(v,lang,data!.currency);
  const cost=(spend:number|null,buyers:number)=>ready&&spend!=null&&buyers?
    cash(Number((spend/buyers).toFixed(data!.currency==='IDR'?0:2))):'—';
  const spend=(a:PopulationRow)=>a.spend==null?null:a.spend/metaPerformanceMoney;
  const spent=chosen?spend(chosen):entries.length&&entries.every(r=>r.spend!=null)?entries.reduce((n,r)=>n+r.spend!,0)/metaPerformanceMoney:null;
  const costName=t('首购成本','Cost per buyer','Biaya per pembeli'),spendName=t('花费','Spend','Biaya');
  const review=(key:ReviewStage,row?:PopulationRow):Detail=>({
    ad:row?.combination?'all':row?.id??'all',
    name:row?.combination?row.name:row?[row.name,...selectedLabels].join(' · '):scopeName,
    slice:row?.combination??slice,mode:'crm',page:0,segment:key,rollup:adMode&&!row?.ad,campaign:row?.campaign,adset:row?.adset
  });
  const scopeLabel=adMode?t('仅计已匹配广告的新客','Matched new customers only','Hanya pelanggan baru yang cocok'):
    t('已关联新客，含非广告来源','Linked new customers, including non-ad sources','Pelanggan baru tertaut, termasuk noniklan');
  const available=adMode?new Set(report.ads.map(a=>a.adId)):null;
  if(available&&rows.some(r=>!available.has(r.adId)))return <p role="alert">{t('广告数据已更新，请刷新','Refresh ad data','Muat ulang data iklan')}</p>;
  if(!entries.length||(!adMode&&!total.acquired))return <p>{t('所选范围内暂无记录','No records in this selection','Belum ada data untuk pilihan ini')}</p>;
  const missing=[t('未记录有效咨询','No qualified enquiry','Tanpa konsultasi valid'),t('未报名','No registration','Belum mendaftar'),t('未首购','No first purchase','Belum membeli')];
  const size=complete?3:paths.length?4:5,last=Math.ceil(entries.length/size),current=Math.min(page,last-1);
  const visible=entries.slice(current*size,(current+1)*size);
  const changePage=(index:number)=>{setPage(index);setFocus('')};
  const updateSlice=(next:JourneySlice)=>{setSlice(next);setPage(0)};
  const inProgress=Date.parse(report.asOf)<Date.parse(report.to+'T00:00:00+07:00')+(report.days+1)*86400000;
  return <>
    {adMode&&report.evidence.matched===0&&<p role="status" className="journey-warning">
      {t('暂无可匹配的广告入口，无法据此判断广告是否带来成交。','No matched ad entries. Ad performance cannot be inferred.','Belum ada sumber iklan yang cocok. Hasil iklan belum dapat dinilai.')}
    </p>}
    {(!complete||chosen||sliced||inProgress)&&<div className="conversion-context" aria-live="polite">
      <div><b>{baseName}</b>
        <JourneySelection slice={slice} onChange={updateSlice} labels={labelsForMap} lang={lang}/>
        {(chosen||sliced)&&<button className="journey-link" type="button" onClick={()=>{setFocus('');updateSlice({})}}>{t('查看全部','Show all','Lihat semua')}</button>}
        {!sliced&&<span>{scopeLabel}</span>}
        {inProgress&&<span>{t('观察期未满','Window open','Periode berlangsung')}</span>}</div>
      {showSpend&&<div><span>{spendName}</span><b>{spent==null?'—':cash(spent)}</b><span>{costName}</span><b>{cost(spent,flow.buyers)}</b></div>}
    </div>}
    {!sliced&&chosen?.ad&&chosen.match&&<SelectedAd row={chosen.ad} match={chosen.match} lang={lang} onSelect={onSelect}/>}
    {chosen&&!chosen.ad&&showSpend&&onDrill&&<button type="button" className="journey-link" onClick={()=>onDrill(chosen)}>{t('展开广告','See ads','Lihat iklan')} <ChevronRight size={14}/></button>}
    {chartPaths.length>0?<div className="conversion-paths">
      <div className="journey-path-totals">
        {[...coreStages,...gaps].map(k=><button type="button" key={k} disabled={!flow[k]} aria-haspopup="dialog"
          aria-label={[scopeName,names[k],flow[k]].join(' ')} onClick={()=>onSelect(review(k,chosen))}>
          <span>{(k==='orderedOnly'||k==='consultedOnly')&&t('当前','Now · ','Kini · ')}{names[k]}{(k==='orderedOnly'||k==='consultedOnly')&&<ChevronRight size={14}/>}</span>
          <div><strong>{flow[k]}</strong>{k!=='acquired'&&<small>{adminCountRate(flow[k],flow[rateBase[k]])}</small>}</div>
        </button>)}
      </div>
      <JourneyMap paths={chartPaths} labels={labelsForMap} slice={slice} lang={lang} isLight={isLight} onChange={updateSlice}
        onOpen={key=>onSelect(review(key,chosen))}/>
    </div>:<div className="conversion-insight">
      <section className="conversion-map" aria-label={t('新客阶段分布','Stage distribution','Distribusi tahap')}>
        <div className="conversion-head">{coreStages.map(k=><div key={k}>
          <span>{names[k]}</span><strong>{flow[k]}</strong>{k!=='acquired'&&<small>{adminCountRate(flow[k],flow.acquired)}</small>}
        </div>)}</div>
        {flowGraphic(flow,lang)}
        <div className="conversion-foot">
          <span>{t('进入后 ','First ','Awal ')}{report.days}{t(' 天',' days',' hari')}{inProgress&&t(' · 观察中',' · ongoing',' · berlangsung')}</span>
          {coreStages.slice(1).map((key,i)=><span key={key}>{missing[i]} <b>{flow.acquired-flow[key]}</b></span>)}
        </div>
      </section>
      <aside className="conversion-next">
        <header><b>{t('现在待核对','Review now','Perlu diperiksa')}</b><span>{t('已排除后续转化','Later progress excluded','Progres lanjutan dikecualikan')}</span></header>
        {gaps.map(k=><button type="button" key={k} disabled={!flow[k]} aria-haspopup="dialog"
          aria-label={[scopeName,names[k],flow[k]].join(' ')} onClick={()=>onSelect(review(k,chosen))}>
          <div><b>{names[k]}</b><small>{k==='consultedOnly'?t('占有效咨询','of qualified','dari konsultasi valid'):t('占报名','of registered','dari pendaftar')}</small></div>
          <AdminCountRate count={flow[k]} base={flow[rateBase[k]]}><strong>{flow[k]}</strong></AdminCountRate><ChevronRight size={16}/>
        </button>)}
      </aside>
    </div>}
    {showSpend&&!ready&&<p className="journey-warning">{t('观察期未满或花费未同步，暂不计算首购成本和 ROAS。','Window open or spend not synced. Costs and ROAS withheld.','Periode belum selesai atau biaya belum sinkron. Biaya per pembeli dan ROAS belum tersedia.')}</p>}
    <div className="conversion-helper"><span>{!chartPaths.length&&flow.registered>flow.qualifiedRegistered&&<b>{t('报名但无有效咨询记录','Registered without a qualified enquiry','Pendaftar tanpa konsultasi valid')} {flow.registered-flow.qualifiedRegistered}　·　</b>}
      {chartPaths.length?t('咨询、报名、首购均占新客。当前待核对比例分别以有效咨询、报名为分母，已排除后续转化。','Enquiries, registrations and first payments use new customers. Outstanding shares use qualified enquiries and registrations respectively, excluding later progress.','Konsultasi, pendaftaran, dan pembelian dari pelanggan baru. Tindak lanjut dari konsultasi valid dan pendaftaran, di luar konversi lanjutan.'):t('咨询、报名和首购均占新客。点名称看路径，点人数看名单。','Enquiry, registration and purchase rates use new customers. Select a name for paths or counts for people.','Konsultasi, pendaftaran dan pembelian dihitung dari pelanggan baru. Klik nama untuk alur atau jumlah untuk daftar.')}</span>
      {last>1&&<div><button className="journey-link" type="button" disabled={!current} onClick={()=>changePage(current-1)} aria-label={t('上一页','Previous','Sebelumnya')}><ChevronLeft size={16}/></button>
        {current+1} / {last}<button className="journey-link" type="button" disabled={current+1>=last} onClick={()=>changePage(current+1)} aria-label={t('下一页','Next','Berikutnya')}><ChevronRight size={16}/></button></div>}
    </div>
    <div className="journey-scroll" tabIndex={0}><table className="journey-grid conversion-grid" data-complete={complete||undefined}>
      <thead><tr><th>{complete?t('来源与意向','Source and interests','Sumber dan minat'):titles[dimension]}</th>{showSpend&&<th>{spendName}</th>}
        {stages.map(k=><th key={k} scope="col" data-gap={k==='consultedOnly'||k==='orderedOnly'||undefined}>{names[k]}</th>)}
        {showSpend&&<><th>{costName}</th>{finance&&<th>ROAS · {t('净实收','Net','Bersih')}</th>}</>}
      </tr></thead>
      <tbody>{visible.map(row=>{
        const amount=spend(row),picked=chosen?.id===row.id;
        return <tr key={row.id} data-selected={picked}>
          <th scope="row"><button type="button" className="conversion-name" aria-pressed={picked} title={row.name}
            onClick={()=>row.combination?updateSlice(row.combination):setFocus(picked?'':row.id)}>
            {row.combination?<span>{row.name}</span>:<><ChartNoAxesColumn size={15}/>{row.name}</>}</button>
          </th>
          {showSpend&&<td>{amount==null?'—':cash(amount)}</td>}
          {stages.map(k=><td key={k} data-segment={k} data-gap={k==='consultedOnly'||k==='orderedOnly'||undefined}
            style={k!=='acquired'&&k!=='consultedOnly'&&k!=='orderedOnly'&&row.acquired?{'--conversion-share':percent(row[k],row.acquired)} as CSSProperties:undefined}>
            {stageValue(row,k,row[k]?<button className="journey-count" type="button" aria-haspopup="dialog" aria-label={[row.name,names[k],row[k]].join(' ')}
              onClick={()=>onSelect(review(k,row))}>{row[k]}</button>:0)}</td>)}
          {showSpend&&<><td>{cost(amount,row.buyers)}</td>
            {finance&&<td>{ready&&data?.currency==='IDR'&&amount&&row.acquired?(row.net!/amount).toFixed(2)+'×':'—'}
              <small>{formatCurrency(row.net!,lang,'IDR')}</small></td>}</>}
        </tr>
      })}</tbody>
    </table></div>
    <AdminDisclosure density="compact" heading={t('统计口径','How we count','Cara penghitungan')+(adMode?
      ' · '+t('全账户未匹配入口','Unmatched entries across account','Entri akun belum cocok')+' '+report.evidence.unmatched+' · '+t('冲突','Conflicts','Konflik')+' '+report.evidence.conflicts:'')+' · '+wib(report.asOf)+' WIB'}>
      {chartPaths.length>0&&<p>{t('优先显示有记录的平台，其次显示客户入口。意向取最近一次有记录的咨询，级别缺失时参考客户目标。仅有单一商机级别时标注“商机”，不代表客户已确认意向。多选组合计一人。报名和首购按新客统计，未核实是否购买了意向班型。选择意向后不拆分广告费。','Source uses the recorded platform or the entry channel. Interests use the latest recorded consultation, then the profile level. A single opportunity level is labelled separately. Multiple choices count once. Purchases may differ from the intended class. Spend is not split by interest.','Sumber dari platform tercatat atau kanal masuk. Minat mengikuti konsultasi terakhir, lalu level profil. Level peluang tunggal diberi label tersendiri. Pilihan ganda dihitung sekali. Kelas yang dibeli dapat berbeda. Biaya tidak dibagi berdasarkan minat.')}</p>}
      {adMode&&<JourneyCoverage report={report} lang={lang}/>}
      <p>{t('连线宽度表示相邻两项中同一批客户的人数。每项独立统计，可能跳过咨询直接报名。图中为观察期内记录，待核对名单按查询时的最新进展排除已转化客户，可能包含取消订单。联系前请核对进展和许可。','Bands count shared customers at adjacent stages, not a required sequence. Lists remove later conversions and may include cancellations. Check progress and consent first.','Pita menunjukkan pelanggan yang sama di dua tahap. Daftar mengecualikan konversi lanjutan dan mungkin mencakup pembatalan. Cek progres dan izin dahulu.')}</p>
      {adMode?<p>{t('回访按广告去重。关联下单按订单来源，包含老客。首购成本按首购人数分摊。ROAS 下方为印尼盾净实收，含观察期内创建的订单并扣除截至查询时的净退款。','Returns are unique per ad. Linked orders include returning customers. Cost uses first buyers. Net IDR below ROAS includes orders in the window less refunds to date.','Kembali dihitung per iklan. Pesanan terkait termasuk pelanggan lama. Biaya per pembeli pertama. Bersih IDR di bawah ROAS dikurangi pengembalian.')}</p>:
        !chartPaths.length&&<p>{t('级别和班型使用最近记录的咨询意向，级别缺失时使用客户目标，单一商机级别另作标注。多选按组合计一次。负责人为当前归属。','Latest stated interests, then profile level. A single opportunity level is labelled separately. Multiple preferences count once as a combination. Owner is current.','Minat terbaru, lalu level profil. Level peluang tunggal diberi label tersendiri. Gabungan pilihan dihitung sekali. Penanggung jawab saat ini.')}</p>}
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
        <div className="journey-tags">
          {m.ownerName!==undefined&&<span>{m.ownerName?t('负责人','Owner','Penanggung jawab')+' · '+m.ownerName:t('未分配','Unassigned','Belum ditugaskan')}</span>}
          {m.targetLevel&&<span>{t('目标','Target','Target')} · {m.targetLevel}</span>}
          {!review&&m.segments?.filter(s=>s!==detail.segment&&s!=='consultedOnly'&&s!=='orderedOnly'&&s!=='linkedOrders'&&s!=='acquired').map(s=>
          <span className="journey-flag" data-tone={s==='buyers'?'success':'info'} key={s}>{names[s]}</span>)}</div>
      </div>
      <JourneyButton lang={lang} isLight={isLight} leadId={m.id} customerLabel={m.businessNumber}/>
    </li>)}</ol>
    {!report.members?.length&&<p>{t('此页暂无客户','No customers on this page','Tidak ada pelanggan di halaman ini')}</p>}
    <div className="journey-actions">{detail.page>0&&<button type="button" className="journey-link" onClick={()=>select({...detail,page:detail.page-1})}>{t('上一页','Previous','Sebelumnya')}</button>}
      {total>30&&<small>{detail.page+1} / {Math.ceil(total/30)}</small>}
      {first+30<total&&<button type="button" className="journey-link" onClick={()=>select({...detail,page:detail.page+1})}>{t('下一页','Next','Berikutnya')}</button>}</div>
  </div>
}
type WorkspaceProps=Pick<Props,'lang'|'isLight'>&{data?:MetaPerformanceView;from:string;to:string;canReview:boolean;refresh?:string};
export function JourneyReportPanel({data,from,to,canReview,lang,isLight,refresh}:WorkspaceProps){
  const t=journeyT(lang),names=labels(lang),titles=dimensionLabels(lang);
  const dimensions:JourneyDimension[]=[...(canReview?['path' as const,...reviewDimensions]:[]),...(data?['ad','adset','campaign'] as const:[])];
  const [choice,choose]=useState<JourneyDimension>(canReview?'path':'ad');
  const dimension=dimensions.includes(choice)?choice:dimensions[0];
  const [days,change]=useState('7'),[detail,select]=useState<Detail>();
  const [campaign,setCampaign]=useState(''),[adset,setAdset]=useState('');
  const ads=isAdDimension(dimension);
  const campaigns=new Map(data?.rows.map(row=>[row.campaignId,row.campaignName]));
  const activeCampaign=campaigns.has(campaign)?campaign:'';
  const sets=new Map(data?.rows.filter(row=>!activeCampaign||row.campaignId===activeCampaign).map(row=>[row.adsetId,row.adsetName]));
  const activeSet=sets.has(adset)?adset:'';
  const rows=data?.rows.filter(r=>(!activeCampaign||r.campaignId===activeCampaign)&&(!activeSet||r.adsetId===activeSet))??[];
  const params=new URLSearchParams({from,to,days});
  if(data&&(ads||data.available&&data.accountId&&data.digest&&data.from===from&&data.to===to)){params.set('account',data.accountId);params.set('digest',data.digest??'')}
  if(!ads)params.set('dimension',dimension==='path'?'channel':dimension);
  const query=params.toString(),selection=[query,dimension,activeCampaign,activeSet,refresh].join('|');
  useEffect(()=>{select(undefined)},[selection]);
  if(!dimensions.length)return <p role="status">{t('这段时间没有可用的 Meta 数据。','No Meta data for these dates.','Data Meta belum tersedia untuk tanggal ini.')}</p>;
  const target=new URLSearchParams(params);
  if(detail){
    target.set('page',String(detail.page));
    if(detail.segment)target.set('segment',detail.segment);
    for(const key of journeyFacets)if(detail.slice?.[key])target.set('path_'+key,detail.slice[key]);
    if(!ads)target.set('channel',detail.ad);
    else if(detail.rollup){
      target.set('rollup','1');
      const campaignId=detail.campaign||activeCampaign,adsetId=detail.adset||activeSet;
      if(campaignId)target.set('campaign',campaignId);
      if(adsetId)target.set('adset',adsetId);
    }else{target.set('ad',detail.ad);target.set('mode',detail.mode)}
  }
  const detailQuery=target.toString(),ad=rows.find(a=>a.adId===detail?.ad);
  const drill=(row:PopulationRow)=>{
    if(row.campaign)setCampaign(row.campaign);
    if(row.adset)setAdset(row.adset);
    choose('ad');
  };
  const validData=!ads||data?.available&&data.from===from&&data.to===to;
  return <section className="ops-dash-panel journey-report conversion-workspace">
    <header>
      <div className="conversion-heading"><h2>{t('获客与转化','Acquisition & conversion','Akuisisi dan konversi')}</h2>
        <span>{from} – {to} · WIB</span></div>
      <div className="conversion-controls">
        <AdminSingleSelect label={t('对比方式','Compare by','Bandingkan')} value={dimension} lang={lang} isLight={isLight}
          options={dimensions.map(value=>({value,label:titles[value]}))} onChange={value=>{
            choose(value as JourneyDimension);setAdset('');setCampaign('');
          }}/>
        {ads&&validData&&dimension!=='campaign'&&(campaigns.size>1||activeCampaign)&&<AdminSingleSelect label="Campaign" value={activeCampaign} filterBaseline="" lang={lang} isLight={isLight} searchable searchByValue
          options={[{value:'',label:t('全部系列','All campaigns','Semua kampanye')},...[...campaigns].map(([value,label])=>({value,label,description:value}))]}
          onChange={value=>{setCampaign(value);setAdset('')}}/>}
        {ads&&validData&&dimension==='ad'&&(sets.size>1||activeSet)&&<AdminSingleSelect label="Ad Set" value={activeSet} filterBaseline="" lang={lang} isLight={isLight} searchable searchByValue
          options={[{value:'',label:t('全部广告组','All ad sets','Semua set iklan')},...[...sets].map(([value,label])=>({value,label,description:value}))]} onChange={setAdset}/>}
        <AdminSingleSelect label={t('观察期','Window','Periode')} lang={lang} isLight={isLight} value={days}
          options={['7','30'].map(value=>({label:t('进入后 ','First ','Awal ')+value+t(' 天',' days',' hari'),value}))} onChange={change}/>
      </div>
    </header>
    {data?.unsynced&&<p role="status" className="journey-warning">{t('Meta 暂未同步，沿用上次保存的数据。','Showing last saved Meta figures.','Menampilkan data Meta tersimpan.')}</p>}
    {!ads&&data&&(!data.available||!data.digest||data.from!==from||data.to!==to)&&<p role="status" className="journey-muted">
      {t('所选期间没有可核对的广告数据，保留渠道和课程意向。','Ad data is unavailable for these dates. Sources and interests remain visible.','Data iklan belum tersedia. Sumber dan minat tetap ditampilkan.')}
    </p>}
    {!validData?<p role="status">{t('这段时间没有可用的 Meta 数据。','No Meta data for these dates.','Data Meta belum tersedia untuk tanggal ini.')}</p>:
      <Read<JourneyReport|ReviewReport> key={refresh} lang={lang} query={query} review={!ads}>{report=><>
        <JourneyTable key={selection} {...{data,lang,isLight,rows,report,dimension}} onSelect={select} onDrill={drill}/>
      </>}</Read>}
    {detail&&validData&&<CrmOperationLayer title={(detail.name||ad?.adName||detail.ad)+' · '+names[detail.segment??(detail.mode==='placements'?'placements':'creative')]} customerContext={false} lang={lang} isLight={isLight} onClose={()=>select(undefined)}>
      {detail.mode==='crm'?<Read<JourneyReport|ReviewReport> review={!ads} lang={lang} query={detailQuery}>{report=><JourneyMembers {...{report,detail,lang,isLight,select}}/>}</Read>
        :detail.mode==='placements'&&data?<Read<AdBreakdown[]> lang={lang} query={detailQuery}>{parts=><PlacementList {...{parts,lang,data}}/>}</Read>

          :<Read<CreativeVersion> lang={lang} query={detailQuery}>{creative=><div className="journey-detail">
          <p>{t('当前配置，历史实际展示可能不同。','Current configuration. Past delivery may differ.','Konfigurasi terkini. Tampilan sebelumnya mungkin berbeda.')}</p>
          <b>Creative ID · {creative.creativeId} {creative.multiple?t('多素材','Multiple assets','Banyak aset'):creative.video?t('视频','Video','Video'):''}</b>
          <CurrentPreview query={detailQuery} creative={creative} lang={lang}/>
          <p dir="auto">{creative.title}</p><p dir="auto">{creative.body}</p>
        </div>}</Read>}
    </CrmOperationLayer>}
  </section>
}

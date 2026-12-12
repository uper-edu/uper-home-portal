import {useEffect,useId,useRef,useState} from 'react';
import {ArrowUpRight,BarChart3,CalendarDays,ChartScatter,ChevronDown,Clock3,X} from 'lucide-react';
import {AdminDetailTabs} from '../../admin/AdminDetailTabs';
import {AdminSingleSelect} from '../../admin/AdminSingleSelect';
import {AdminOperationLayer} from '../../admin/AdminOperationLayer';
import {AdminMetricHelp} from '../../admin/AdminMetricHelp';
import {conversionScatterPoints,conversionLevels,conversionPointTime,conversionRiskPriority,conversionSources,conversionStages,conversionThreadKey,
  type ConversionEvidence,type ConversionRisk,type ConversionSnapshot,type ConversionStage,type ConversionThread,type ConversionTimeAxis,type ConversionView} from '../../../utils/consultationConversion';
import {monitorApi,monitorThreadUrl} from '../../../utils/consultationMonitor';
import {enrollmentPaymentPath} from '../../../utils/financeNavigation';
import {formatCrmEventTime} from '../../../utils/crmOperatingTime';
import {formatCurrency} from '../../../utils/currency';
import type {CrmLanguage} from '../../../utils/crmLanguage';
import {conversionPaidLabel,conversionPaidWithinSevenLabel,word,type Words} from './monitorText';
import {demoConversionEvidence} from './monitorDemo';
import {ConversionOrderMoney} from './ConversionOrderMoney';
import {ConversionChartPreview,ConversionTimeScatter,levelName,matchesConversionLevel} from './ConversionTimeScatter';
import {HistoricalConsultationReview} from './HistoricalConsultationReview';
import './monitor-conversion.css';

const stageNames:Record<ConversionStage,Words>={
  missing_v3:['未记录咨询判断','No enquiry assessment recorded','Belum ada catatan penilaian konsultasi'],
  not_qualified:['未发现明确需求','No clear need identified','Belum ditemukan kebutuhan yang jelas'],
  unqualified:['待确认咨询需求','Enquiry need pending confirmation','Kebutuhan konsultasi menunggu konfirmasi'],
  anonymous:['有效咨询·身份待关联','Qualified · identity pending','Konsultasi valid · identitas tertunda'],
  linked:['有效咨询·已关联客户','Qualified · linked customer','Konsultasi valid · pelanggan tertaut'],
  order:['已建单·待足额','Order · awaiting full payment','Pesanan · menunggu pelunasan'],
  paid:conversionPaidLabel,
  closed:['订单已关闭或退款中','Order closed or refunding','Pesanan ditutup atau pengembalian'],
  unknown:['历史证据不足','Historical evidence incomplete','Bukti historis belum lengkap'],
};
const sourceNames:Record<typeof conversionSources[number],Words>={
  meta_direct:['Meta广告直达WhatsApp','Meta ad direct to WhatsApp','Iklan Meta langsung ke WhatsApp'],
  meta_chat:['Meta广告·官网Chat','Meta ads · website Chat','Iklan Meta · Chat situs'],
  web_handoff:['网页中转至WhatsApp','Website to WhatsApp','Situs ke WhatsApp'],
  organic:['自然或直接入口','Organic or direct','Organik atau langsung'],
  other:['其他已记录来源','Other recorded sources','Sumber tercatat lainnya'],
  unknown:['来源未记录','Source unavailable','Sumber tidak tercatat'],
};
const riskNames:Record<ConversionRisk,Words>={
  urgent:['回复失败或人工超时','Reply failure or overdue','Balasan gagal atau terlambat'],
  support:['需要人工关注','Needs staff attention','Perlu perhatian staf'],
  staff:['人工处理中','Staff handling','Ditangani staf'],
  normal:['暂无接待异常','No reception issue','Tidak ada kendala'],
};
const orderNames:Record<string,Words>={
  awaiting_payment:['待付款','Awaiting payment','Menunggu pembayaran'],
  partial:['已核实部分付款','Partial payment verified','Pembayaran sebagian terverifikasi'],
  proof_review:['凭证待核实','Proof under review','Bukti sedang diperiksa'],
  paid:conversionPaidLabel,
  recovered:conversionPaidLabel,
  expired:['已过付款期限','Payment expired','Pembayaran kedaluwarsa'],
  ended:['已关闭','Closed','Ditutup'],
  refunding:['退款中','Refunding','Pengembalian diproses'],
  refunded:['已退款','Refunded','Dana dikembalikan'],
};
const rowsPerPage=12;
type ConversionFacet='source'|'owner'|'risk'|'stage'|'age';
const ageGroup=(now:number,last:number)=>{
  const hours=Math.max(0,(now-last)/3_600_000);
  return hours<24?'day':hours<168?'week':'older';
};
const key=(row:ConversionThread)=>conversionThreadKey(row.channel,row.id);

export function MonitorConversion({lang,isLight,filterKey,revision,search,change,demo,canReview}:{
  lang:CrmLanguage;isLight:boolean;filterKey:string;revision:string;search:URLSearchParams;
  demo?:ConversionSnapshot;canReview?:boolean;
  change:(values:Record<string,string>,replace?:boolean)=>void;
}){
  const t=(...text:Words)=>word(lang,text);
  const chart=search.get('conversionChart')==='leads'?'leads':'cohort';
  const view:ConversionView=search.get('conversionWindow')==='seven'?'seven':'current';
  const source=search.get('conversionSource')??'all',owner=search.get('conversionOwner')??'all';
  const risk=search.get('conversionRisk')??'all',age=search.get('conversionAge')??'all';
  const axis:ConversionTimeAxis=search.get('conversionTimeAxis')==='conversation'?'conversation':'inbound';
  const color=search.get('conversionColor')==='level'?'level':'stage';
  const requestedLevel=search.get('conversionLevel')??'all';
  const level=[...conversionLevels,'multiple','unknown'].some(value=>value===requestedLevel)?requestedLevel:'all';
  const focusDay=search.get('conversionDay'),focusStage=search.get('conversionStage') as ConversionStage|null;
  const [data,setData]=useState<{key:string;value:ConversionSnapshot}>();
  const [failed,setFailed]=useState(false),[retry,setRetry]=useState(0),[help,setHelp]=useState(false);
  const [historical,setHistorical]=useState<ConversionThread[]>();
  const [drawer,setDrawer]=useState<{title:string;keys:string[];leads?:number;axis?:ConversionTimeAxis;selected?:string}>();
  const [restoring,setRestoring]=useState(()=>search.has('conversionRecord'));
  useEffect(()=>{
    if(demo)return;
    const controller=new AbortController();
    setFailed(false);
    fetch(monitorApi+'/conversion-overview?'+filterKey,{signal:controller.signal,cache:'no-store'}).then(async response=>{
      if(!response.ok)throw Error(String(response.status));
      const value:ConversionSnapshot=await response.json();
      if(!controller.signal.aborted)setData({key:filterKey,value});
    }).catch(()=>{if(!controller.signal.aborted){setData(undefined);setFailed(true);}});
    return ()=>controller.abort();
  },[filterKey,revision,retry,demo]);
  const snapshot=demo??data?.value,threads=snapshot?.threads??[];
  const graphScope=new URLSearchParams(demo?filterKey:data?.key??filterKey);
  const scopeChannel=graphScope.get('channel')??'all';
  const waitingForFilters=!demo&&!!data&&data.key!==filterKey&&!failed;
  const stageName=(stage:ConversionStage)=>stage==='order'&&!snapshot?.finance
    ?t('已建单','Order created','Pesanan dibuat')
    :stage==='paid'&&view==='seven'?word(lang,conversionPaidWithinSevenLabel)
    :word(lang,stageNames[stage]);
  const activeFacets={source,owner,risk,stage:focusStage??'all',age};
  const facets=Object.keys(activeFacets) as ConversionFacet[];
  const scoped=threads.filter(row=>scopeChannel==='all'||row.channel===scopeChannel);
  const facetValue=(row:ConversionThread,facet:ConversionFacet)=>{
    switch(facet){
      case 'owner':return row.owner??'unassigned';
      case 'stage':return row.stages[view];
      case 'age':return ageGroup(snapshot!.now,row.last);
      default:return row[facet];
    }
  };
  const matchesFacets=(row:ConversionThread,ignored:ConversionFacet)=>facets.every(
    facet=>facet===ignored||activeFacets[facet]==='all'||facetValue(row,facet)===activeFacets[facet],
  );
  const filtered=scoped.filter(row=>matchesFacets(row,'stage'));
  const matches=filtered.filter(row=>(!focusDay||row.day===focusDay)&&(!focusStage||row.stages[view]===focusStage));
  const points=chart==='leads'?conversionScatterPoints(matches,[...threads,...(snapshot?.peers??[])],view):[];
  const drill=search.get('conversionRecord');
  useEffect(()=>{
    if(!snapshot||!restoring)return;
    setRestoring(false);
    if(!drill||!matches.some(row=>key(row)===drill))return;
    const point=points.find(point=>matchesConversionLevel(point,level)&&point.threads.some(row=>key(row)===drill));
    if(chart==='leads'&&!point)return;
    setDrawer({
      title:focusDay&&focusStage?focusDay+' · '+stageName(focusStage):t('线索详情','Lead details','Detail prospek'),
      keys:(point?.threads??matches).map(key),axis:point?axis:undefined,leads:point?.isLead?1:undefined,
    });
    document.getElementById('consultation-conversion')?.scrollIntoView({block:'start'});
  },[snapshot,restoring,drill,focusDay,focusStage]);
  const show=(title:string,rows:readonly ConversionThread[])=>setDrawer({title,keys:rows.map(key)});
  const close=()=>{
    setDrawer(undefined);
    if(new URLSearchParams(window.location.search).has('conversionRecord'))change({conversionRecord:''},true);
  };
  const all=t('全部','All','Semua');
  const select=(label:string,facet:ConversionFacet,values:ReadonlyArray<readonly [string,string]>,param:string)=>{
    const value=activeFacets[facet];
    const counts=new Map<string,number>();
    let total=0;
    for(const row of scoped){
      if((focusDay&&row.day!==focusDay)||!matchesFacets(row,facet))continue;
      const option=facetValue(row,facet);
      counts.set(option,(counts.get(option)??0)+1);
      total++;
    }
    return <AdminSingleSelect label={label} value={value} activeFilter={value!=='all'}
      options={[{value:'all',label:all,count:total},...values.map(([value,label])=>({value,label,count:counts.get(value)??0}))]}
      onChange={value=>change({[param]:value==='all'?'':value})}
      lang={lang} isLight={isLight} displayValue={value==='all'?label:undefined}/>;
  };
  const count=(n:number)=>new Intl.NumberFormat(lang).format(n);
  const mature=filtered.filter(row=>!row.observing);
  const maturePaid=mature.filter(row=>row.stages.seven==='paid').length;
  const matureUnknown=mature.filter(row=>row.stages.seven==='unknown').length;
  const historicalTargets=canReview&&!demo&&!waitingForFilters?matches.filter(row=>row.stages.current==='missing_v3'):[];
  const missingV3=matches.filter(row=>row.stages[view]==='missing_v3').length;
  const observing=filtered.length-mature.length;
  const label=(row:ConversionThread)=>row.channel==='web'?t('官网Chat','Website Chat','Chat situs'):
    row.number?'WhatsApp ····'+row.number:'WhatsApp';
  const drawerRows=drawer?.keys.flatMap(id=>{const row=threads.find(item=>key(item)===id);return row?[row]:[];})??[];
  const rememberConversation=(row:ConversionThread)=>{
    const url=new URL(window.location.href);
    url.searchParams.set('conversionRecord',key(row));
    window.history.replaceState(window.history.state,'',url);
  };
  const clearSegment=t('清除选中分段','Clear segment','Hapus segmen');
  return <section id="consultation-conversion" className="monitor-block conversion-workspace"
    aria-busy={waitingForFilters||undefined} inert={waitingForFilters||undefined}>
    <header className="conversion-header">
      <div className="conversion-heading"><h2>{t('咨询转化全览','Consultation conversion','Konversi konsultasi')}</h2>
        {demo&&<span className="monitor-demo-chip">{t('虚构数据','Fictional data','Data fiktif')}</span>}
        <AdminMetricHelp open={help} onOpen={setHelp} title={t('怎么读这两张图','How to read these charts','Cara membaca kedua grafik')}
          label={t('解读咨询转化与线索图','Explain conversion and leads','Jelaskan konversi dan prospek')} closeLabel={t('关闭','Close','Tutup')}>
          <p>{t('柱图按首次来信的印尼西部时间归入当天。一段会话只占一格，后续建单和付款更新原来那天。','Bars group each conversation by its first inbound day in WIB. An order or payment updates that original day.','Batang mengelompokkan percakapan menurut hari pesan pertama di WIB. Pesanan dan pembayaran memperbarui hari asal.')}</p>
          <p>{t('例：周一来信，周五核验全额付款，计入周一的7天成果。下周二才核验，当前进度会更新，7天成果仍为待足额。','Example: a Monday enquiry paid on Friday counts on Monday within 7 days. Payment the next Tuesday changes current progress only.','Contoh: konsultasi Senin lunas Jumat dihitung pada Senin dalam 7 hari. Pelunasan Selasa berikutnya hanya mengubah progres terkini.')}</p>
          <p>{t('有线索的会话按已确认的客户关联归并，没有有效线索的会话各自保留。例：同一客户用官网Chat和WhatsApp发起两次有效咨询，柱图有两段会话，散点图有一个菱形。','The plot groups leads with confirmed customer links and shows each conversation without a lead separately. Two qualified conversations from one confirmed customer on two channels appear as two conversations in the bars and one diamond in the plot.','Grafik menggabungkan prospek dengan identitas pelanggan terkonfirmasi. Percakapan tanpa prospek tetap satu titik per percakapan. Dua konsultasi valid dari satu pelanggan di dua kanal tampil sebagai dua percakapan pada grafik batang dan satu wajik pada grafik sebar.')}</p>
          <p>{t('散点的横轴是首次来信。纵轴默认是客户最近来信；切换到最近有效沟通后，只有已确认展示的官网Chat回复或有送达回执的WhatsApp回复才能把点向上移。','The horizontal axis shows first contact. The vertical axis defaults to the latest customer message. In the confirmed communication view, only replies shown in website Chat or delivered on WhatsApp move the point up.','Sumbu horizontal menunjukkan kontak pertama. Sumbu vertikal secara default menunjukkan pesan pelanggan terakhir. Dalam tampilan komunikasi terkonfirmasi, hanya balasan Chat yang telah tampil atau WhatsApp yang telah diterima yang menggeser titik ke atas.')}</p>
          <p>{t('上排筛选显示会话数，散点图筛选显示点数。每个选项的数字表示保留其他条件后，选中它会显示多少条。','The top filters count conversations. Plot filters count points. Each option shows how many items match with the other filters still applied.','Filter atas menghitung percakapan. Filter grafik sebar menghitung titik. Angka pada opsi menunjukkan jumlah hasil saat filter lain tetap berlaku.')}</p>
          <p>{t('「未记录咨询判断」表示有来信，但系统没有保存对此会话的咨询判定。「待确认咨询需求」表示已有咨询记录，需求仍待核对。「未发现明确需求」表示已做过判断，例如客户只打了招呼。已有凭据的订单仍显示实际进度。','“No enquiry assessment recorded” means messages exist but no assessment was saved. “Enquiry need pending confirmation” means an enquiry record exists and the need is still unclear. “No clear need identified” means a decision was made, for example when the customer only said hello. Orders with evidence show their actual progress.','“Belum ada catatan penilaian konsultasi” berarti sudah ada pesan, tetapi penilaian belum tersimpan. “Kebutuhan konsultasi menunggu konfirmasi” berarti catatan sudah ada dan kebutuhannya perlu dikonfirmasi. “Belum ditemukan kebutuhan yang jelas” berarti penilaian sudah dibuat, misalnya pelanggan hanya menyapa. Pesanan dengan bukti menampilkan progresnya.')}</p>
          <p>{t('订单需要有明确的会话来源。旧App号码以及缺少会话凭据的订单不计入转化。','An order must have conversation evidence to count. Legacy App activity and orders without that evidence are excluded.','Pesanan memerlukan bukti percakapan. Aktivitas App lama dan pesanan tanpa bukti tidak dihitung.')}</p>
        </AdminMetricHelp>
      </div>
      {waitingForFilters&&<small className="monitor-muted" role="status">{t('正在更新转化数据…','Updating conversion data…','Memperbarui data konversi…')}</small>}
      <AdminDetailTabs id="conversion-tabs" contentId="conversion-panel" value={chart} label={t('选择图表','Select chart','Pilih grafik')}
        tabs={[{id:'cohort',label:t('按首次来信日','By first contact','Menurut kontak pertama'),icon:BarChart3},
          {id:'leads',label:t('线索分布图','Lead distribution','Sebaran prospek'),icon:ChartScatter}]}
        onChange={id=>change({conversionChart:id==='leads'?id:''})}/>
    </header>
    {failed&&!demo?<div className="monitor-notice" role="alert">{t('读取转化数据失败。','Conversion data could not load.','Data konversi gagal dimuat.')}{' '}
      <button type="button" className="monitor-inline" onClick={()=>setRetry(n=>n+1)}>{t('重试','Retry','Coba lagi')}</button></div>
    :!snapshot?<p className="monitor-muted" role="status">{t('正在读取转化数据…','Loading conversion data…','Memuat data konversi…')}</p>
    :snapshot.unavailable?<p className="monitor-muted">{t('模拟发送没有客户来信转化数据。','Simulated sends have no customer conversion data.','Pengiriman simulasi tidak memiliki data konversi pelanggan.')}</p>
    :<>
      <div className="conversion-controls">
        <AdminSingleSelect lang={lang} isLight={isLight} label={t('转化口径','Conversion window','Periode konversi')} value={view} activeFilter={view==='seven'}
          options={[
            {value:'current',label:t('截至当前','Current progress','Progres terkini'),count:filtered.length},
            {value:'seven',label:t('首次来信后7天','7 days from first contact','7 hari sejak kontak pertama'),count:filtered.length},
          ]}
          onChange={value=>change({conversionWindow:value==='seven'?value:'',conversionDay:'',conversionStage:'',conversionRecord:''})}/>
        {select(t('来源','Source','Sumber'),'source',conversionSources.map(id=>[id,word(lang,sourceNames[id])] as const),'conversionSource')}
        {select(t('处理人','Owner','Penanggung jawab'),'owner',[['unassigned',t('未分配','Unassigned','Belum ditugaskan')],...Object.entries(snapshot.owners)],'conversionOwner')}
        {select(t('接待状态','Reception state','Status penerimaan'),'risk',Object.entries(riskNames).map(([id,words])=>[id,word(lang,words)]),'conversionRisk')}
        {select(t('转化阶段','Stage','Tahap'),'stage',conversionStages.filter(id=>snapshot.finance||(id!=='paid'&&id!=='closed')).map(id=>[id,stageName(id)]),'conversionStage')}
        {select(t('距末次来信','Time since last message','Sejak pesan terakhir'),'age',[['day',t('24小时内','Under 24 hours','Kurang dari 24 jam')],['week',t('1至7天','1 to 7 days','1 hingga 7 hari')],['older',t('7天及以上','7 days or more','7 hari atau lebih')]],'conversionAge')}
        {focusDay&&<button type="button" className="monitor-button conversion-day-filter" title={clearSegment}
          aria-label={clearSegment+' · '+focusDay} onClick={()=>change({conversionDay:'',conversionStage:'',conversionRecord:''})}>
          <CalendarDays size={14} aria-hidden="true"/><time dateTime={focusDay}>{focusDay}</time><X size={14} aria-hidden="true"/>
        </button>}
        {!!historicalTargets.length&&<button type="button" className="monitor-button"
          onClick={()=>setHistorical(historicalTargets)}>{t('历史咨询补判','Review historical enquiries','Tinjau konsultasi historis')}</button>}
        <div className="conversion-totals" aria-live="polite">
          <span><b>{count(filtered.length)}</b> {t('段会话','conversations','percakapan')}</span>
          {!!missingV3&&<span className="admin-status conversion-coverage-count" data-tone="warning">
            <b>{count(missingV3)}</b> {stageName('missing_v3')}
          </span>}
          {view==='seven'&&<><span><b>{count(mature.length)}</b> {t('段已满7天','reached 7 days','mencapai 7 hari')}</span>
            <span><Clock3 size={14}/><b>{count(observing)}</b> {t('段观察中','still observing','masih diamati')}</span>
            {snapshot.finance&&<span><b>{count(maturePaid)}</b> {word(lang,conversionPaidWithinSevenLabel)+' · '+t('已观察满7天','Observed for 7 days','Diamati selama 7 hari')}</span>}
            {!!matureUnknown&&<span className="admin-status" data-tone="warning"><b>{count(matureUnknown)}</b> {t('段历史阶段待核实','with historical gaps','dengan riwayat belum lengkap')}</span>}</>}
          {!snapshot.finance&&<span>{t('付款进度需财务权限','Payment progress requires finance access','Progres pembayaran memerlukan akses keuangan')}</span>}
        </div>
      </div>
      <div id="conversion-panel" role="tabpanel" aria-labelledby={'conversion-tabs-tab-'+chart}>
        {!filtered.length?<p className="conversion-empty">{t('当前筛选下没有咨询会话。','No conversations match these filters.','Tidak ada percakapan yang cocok.')}</p>
        :chart==='cohort'?<>
          <div className="conversion-legend">{conversionStages.filter(stage=>filtered.some(row=>row.stages[view]===stage)).map(stage=>
            <span key={stage}><i className="conversion-swatch" data-stage={stage}/>{stageName(stage)}</span>)}</div>
          <CohortBars isLight={isLight} days={snapshot.days} rows={focusDay?filtered:matches} lang={lang} view={view} stageName={stageName} focusDay={focusDay} focusStage={focusStage}
            onSelect={(day,stage,items)=>{
              change({conversionDay:day,conversionStage:stage,conversionRecord:''});
              show(day+' · '+stageName(stage),items);
            }}/>
          <p className="conversion-foot">{t('印尼西部时间（WIB） · 点击柱段查看对应会话','WIB · Select a bar segment for its conversations','WIB · Pilih segmen batang untuk melihat percakapan')}</p>
        </>:<ConversionTimeScatter points={points} now={snapshot.now} days={snapshot.days} axis={axis} mode={color} level={level} view={view}
          lang={lang} isLight={isLight} stageLabel={stageName} riskLabel={value=>word(lang,riskNames[value])} change={change}
          demo={!!demo} onNavigate={rememberConversation}
          onSelect={(title,items)=>setDrawer({title,axis,leads:items.filter(point=>point.isLead).length||undefined,
            selected:items.length===1?items[0].orderThread:undefined,keys:items.flatMap(point=>point.threads)
            .sort((a,b)=>conversionRiskPriority[b.risk]-conversionRiskPriority[a.risk]||b.last-a.last).map(key)})}/>}
      </div>
    </>}
    {drawer&&<ConversionDrawer demo={!!demo} lang={lang} isLight={isLight} title={drawer.title} rows={drawerRows} initial={drill??drawer.selected??null}
      owners={snapshot?.owners??{}} axis={drawer.axis} leads={drawer.leads} view={view} stageName={stageName} label={label} onClose={close}
      onNavigate={rememberConversation} onHistorical={canReview&&!demo&&!waitingForFilters?row=>{setDrawer(undefined);setHistorical([row]);}:undefined}/>}
    {historical&&canReview&&!demo&&<HistoricalConsultationReview rows={historical} lang={lang} isLight={isLight} label={label}
      sourceLabel={row=>word(lang,sourceNames[row.source])} onClose={()=>setHistorical(undefined)} onSaved={()=>setRetry(n=>n+1)}/>}
  </section>;
}

function CohortBars({isLight,days,rows,view,stageName,lang,focusDay,focusStage,onSelect}:{
  isLight:boolean;days:string[];rows:ConversionThread[];view:ConversionView;stageName:(id:ConversionStage)=>string;lang:CrmLanguage;
  focusDay:string|null;focusStage:ConversionStage|null;onSelect:(day:string,stage:ConversionStage,rows:ConversionThread[])=>void;
}){
  const t=(...text:Words)=>word(lang,text);
  const [preview,setPreview]=useState<{day:string;stage:ConversionStage;anchor:HTMLButtonElement}>();
  const previewId=useId();
  const hideTimer=useRef<number|undefined>(undefined);
  const holdPreview=()=>window.clearTimeout(hideTimer.current);
  const showPreview=(day:string,stage:ConversionStage,anchor:HTMLButtonElement)=>{
    holdPreview();
    setPreview({day,stage,anchor});
  };
  const hidePreview=()=>{
    holdPreview();
    hideTimer.current=window.setTimeout(()=>setPreview(undefined),140);
  };
  const hasPreview=!!preview;
  useEffect(()=>{
    if(!hasPreview)return;
    const onEscape=(event:KeyboardEvent)=>{
      if(event.key==='Escape')setPreview(undefined);
    };
    document.addEventListener('keydown',onEscape);
    return ()=>document.removeEventListener('keydown',onEscape);
  },[hasPreview]);
  useEffect(()=>()=>window.clearTimeout(hideTimer.current),[]);
  const countLabel=(n:number)=>t(`${n} 段会话`,`${n} conversations`,`${n} percakapan`);
  const hint=t('点击查看会话','Click to view conversations','Klik untuk melihat percakapan');
  const byDay=new Map(days.map(day=>[day,new Map<ConversionStage,ConversionThread[]>()]));
  for(const row of rows){
    const stages=byDay.get(row.day);
    if(stages){const items=stages.get(row.stages[view])??[];items.push(row);stages.set(row.stages[view],items);}
  }
  const totals=days.map(day=>[...byDay.get(day)!.values()].reduce((sum,items)=>sum+items.length,0));
  const max=Math.max(1,...totals);
  const previewCount=preview?byDay.get(preview.day)?.get(preview.stage)?.length:undefined;
  return <>
    <div className="conversion-bars-scroll">
      <div className="conversion-bars" style={{gridTemplateColumns:`repeat(${days.length}, minmax(${days.length>15?38:48}px,1fr))`}}>
        {days.map((day,index)=>{
          const counts=byDay.get(day)!;
          const recent=[...counts.values()].flat().filter(row=>row.observing).length;
          return <div className="conversion-day" key={day}>
            <div className="conversion-bar-track">
              <div className="conversion-bar" style={{height:(100*totals[index]/max)+'%'}}>
                {[...conversionStages].reverse().flatMap(stage=>{
                  const items=counts.get(stage);
                  if(!items?.length)return [];
                  const text=`${day} · ${stageName(stage)} · ${countLabel(items.length)}`;
                  return [<button type="button" key={stage} className="conversion-bar-segment" data-stage={stage}
                    aria-label={text} aria-haspopup="dialog" aria-pressed={day===focusDay&&stage===focusStage}
                    aria-describedby={previewCount!==undefined&&preview?.day===day&&preview.stage===stage?previewId:undefined}
                    onPointerEnter={event=>{if(event.pointerType!=='touch')showPreview(day,stage,event.currentTarget);}}
                    onPointerLeave={event=>{if(!event.currentTarget.matches(':focus-visible'))hidePreview();}}
                    onFocus={event=>{if(event.currentTarget.matches(':focus-visible'))showPreview(day,stage,event.currentTarget);}}
                    onBlur={hidePreview}
                    onClick={()=>{holdPreview();setPreview(undefined);onSelect(day,stage,items);}}
                    style={{flexGrow:items.length}}>{items.length/max>=0.115?items.length:null}</button>];
                })}
                {!!totals[index]&&<strong className="conversion-day-total" title={t('会话总数','Total conversations','Jumlah percakapan')}>{totals[index]}</strong>}
              </div>
            </div>
            <time dateTime={day}>{day.slice(5)}</time>
            {view==='seven'&&recent>0&&<span className="conversion-observing" title={t('尚未满7天','Under 7 days of observation','Belum mencapai 7 hari')}><Clock3 size={12}/>{recent}</span>}
          </div>;
        })}
      </div>
    </div>
    {preview&&previewCount!==undefined&&<ConversionChartPreview id={previewId} anchor={preview.anchor}
      isLight={isLight} title={preview.day} hint={hint} hold={holdPreview} leave={hidePreview}>
      <dt>{t('转化阶段','Conversion stage','Tahap konversi')}</dt><dd>{stageName(preview.stage)}</dd>
      <dt>{t('会话数','Conversations','Percakapan')}</dt><dd><b>{previewCount}</b></dd>
    </ConversionChartPreview>}
  </>;
}

function ConversionDrawer({lang,isLight,title,rows,initial,owners,axis,leads,view,stageName,label,onClose,onNavigate,demo,onHistorical}:{
  lang:CrmLanguage;isLight:boolean;title:string;rows:ConversionThread[];initial:string|null;owners:Record<string,string>;
  demo:boolean;axis?:ConversionTimeAxis;leads?:number;view:ConversionView;stageName:(id:ConversionStage)=>string;label:(row:ConversionThread)=>string;onClose:()=>void;onNavigate:(row:ConversionThread)=>void;onHistorical?:(row:ConversionThread)=>void;
}){
  const t=(...text:Words)=>word(lang,text);
  const conversationCount=t(`${rows.length} 段会话`,`${rows.length} conversations`,`${rows.length} percakapan`);
  const initialIndex=Math.max(0,rows.findIndex(row=>key(row)===initial));
  const [page,setPage]=useState(Math.floor(initialIndex/rowsPerPage));
  const [selection,setSelection]=useState(initial??(rows.length===1?key(rows[0]):''));
  const active=rows.find(row=>key(row)===selection);
  const detailId=useId();
  const changePage=(next:number)=>{setSelection('');setPage(next);};
  const [detail,setDetail]=useState<{key:string;value:ConversionEvidence}>();
  const [error,setError]=useState(false);
  useEffect(()=>{
    if(!active||demo)return;
    const controller=new AbortController();
    setError(false);
    fetch(monitorApi+'/conversion-evidence/'+key(active)+'?window='+view,{signal:controller.signal,cache:'no-store'}).then(async response=>{
      if(!response.ok)throw Error(String(response.status));
      const value=await response.json();
      if(!controller.signal.aborted)setDetail({key:key(active),value});
    }).catch(()=>{if(!controller.signal.aborted)setError(true);});
    return ()=>controller.abort();
  },[active?.id,active?.channel,view,demo]);
  const evidence=demo&&active?demoConversionEvidence(active,lang,view):detail?.key===selection?detail.value:undefined;
  const openOrder=evidence?.order?(evidence.order.state?enrollmentPaymentPath(evidence.order.id)+'&lang='+lang:
    evidence.order.opportunity?'/crm?'+new URLSearchParams({tab:'opportunities',opportunity:evidence.order.opportunity,enrollmentRecord:evidence.order.id,lang}):null):null;
  const communication=active&&axis==='conversation'?conversionPointTime({latest:active.last,outbound:active.outbound??0},axis):null;
  const evidencePanel=active&&<section id={detailId} className="conversion-evidence">
      <h3>{active.displayIdentity?.name??active.displayIdentity?.contact??evidence?.name??label(active)}</h3>
      <dl>
        <dt>{t('渠道','Channel','Kanal')}</dt><dd>{label(active)}</dd>
        <dt>{t('来源','Source','Sumber')}</dt><dd>{word(lang,sourceNames[active.source])}{active.sourcePath&&' · '+active.sourcePath}</dd>
        <dt>{t('首次来信日（WIB）','First contact day (WIB)','Hari kontak pertama (WIB)')}</dt><dd>{active.day}</dd>
        <dt>{t('最近客户来信','Latest customer message','Pesan pelanggan terakhir')}</dt><dd>{formatCrmEventTime(new Date(active.last).toISOString())}</dd>
        {communication&&<><dt>{t('最近有效沟通','Latest confirmed communication','Komunikasi terkonfirmasi terakhir')}</dt>
          <dd>{formatCrmEventTime(new Date(communication.at).toISOString())} · {communication.actor==='uper'?'UPER':t('客户','Customer','Pelanggan')}</dd></>}
        {axis&&<><dt>{t('HSK级别','HSK level','Tingkat HSK')}</dt><dd>{active.levels?.join(' / ')||levelName(lang,'unknown')}</dd></>}
        <dt>{t('转化阶段','Stage','Tahap')}</dt><dd>{stageName(active.stages[view])}</dd>
        <dt>{t('接待状态','Reception state','Status penerimaan')}</dt><dd data-risk={active.risk}>{word(lang,riskNames[active.risk])}</dd>
        {evidence?.order?.paid&&<><dt>{t('全额付款核验时间','Full payment verified at','Waktu verifikasi pelunasan')}</dt><dd>{formatCrmEventTime(new Date(evidence.order.paid).toISOString())}</dd></>}
        {!!active.owner&&<><dt>{t('处理人','Owner','Penanggung jawab')}</dt><dd>{owners[active.owner]??active.owner}</dd></>}
        {evidence?.order?.amounts&&<ConversionOrderMoney amounts={evidence.order.amounts} lang={lang} view={view}/>}
        {evidence?.order?.state&&orderNames[evidence.order.state]&&<><dt>{t('当前订单状态','Current order state','Status pesanan terkini')}</dt><dd>{word(lang,orderNames[evidence.order.state])}</dd></>}
      </dl>
      {error?<p className="monitor-notice" role="alert">{t('读取会话证据失败。请从会话页查阅。','Conversation evidence could not load. Open the conversation to review.','Bukti gagal dimuat. Buka percakapan untuk meninjaunya.')}</p>:
        !evidence?<p role="status" className="monitor-muted">{t('正在读取会话证据…','Loading conversation evidence…','Memuat bukti percakapan…')}</p>:null}
      {evidence?.question&&<blockquote><small>{t('客户最新来信','Latest customer message','Pesan terbaru pelanggan')}</small>{evidence.question}</blockquote>}
      {evidence?.reason&&<p className="monitor-notice" data-tone={active.risk==='urgent'?'danger':'warning'}><strong>{t('需关注的问题','Question needing attention','Pertanyaan yang perlu ditangani')}</strong> {evidence.reason}</p>}
      {demo?<span className="monitor-demo-chip">{t('模拟演示 · 示例记录','Demo data · example record','Data demo · catatan contoh')}</span>:<div className="conversion-evidence-links">
        <a className="monitor-inline" href={monitorThreadUrl(active.channel,active.id,lang,evidence?.message?{kind:'message',id:evidence.message}:undefined)} onClick={()=>onNavigate(active)}>
          {evidence?.message?t('定位客户来信','Open customer message','Buka pesan pelanggan'):t('打开会话','Open conversation','Buka percakapan')}<ArrowUpRight size={14}/>
        </a>
        {onHistorical&&active.stages.current==='missing_v3'&&<button type="button" className="monitor-button"
          onClick={()=>onHistorical(active)}>{t('分析这段历史会话','Analyse this historical conversation','Analisis percakapan historis ini')}</button>}
        {openOrder&&<a className="monitor-inline" href={openOrder} onClick={()=>onNavigate(active)}>{t('查看关联订单','Open linked order','Buka pesanan tertaut')}<ArrowUpRight size={14}/></a>}
      </div>}
  </section>;
  return <AdminOperationLayer title={title} context={leads===undefined?conversationCount:t(`${leads} 条线索`,`${leads} leads`,`${leads} prospek`)+' · '+conversationCount} lang={lang} isLight={isLight} onClose={onClose}>
    {rows.length>1?<ul className="conversion-record-list">{rows.slice(page*rowsPerPage,(page+1)*rowsPerPage).map(row=>{
      const id=key(row),expanded=id===selection;
      const identity=row.displayIdentity?.name??row.displayIdentity?.contact;
      const summary=label(row)+' · '+stageName(row.stages[view]);
      const amounts=row.orderAmounts?.[view];
      const dueLabel=view==='seven'?t('当前订单应付','Current order amount','Jumlah pesanan saat ini'):
        t('订单应付','Order amount','Jumlah pesanan');
      return <li key={id}>
        <div className="conversion-record-head" data-expanded={expanded}>
          <button className="conversion-record-option" type="button" aria-expanded={expanded} aria-controls={expanded?detailId:undefined}
            onClick={()=>setSelection(expanded?'':id)}>
            <strong>{identity??summary}</strong>
            <small className="conversion-record-time">{formatCrmEventTime(new Date(row.first).toISOString())}</small>
            <ChevronDown size={14} aria-hidden="true"/>
            {(identity||axis||amounts)&&<span className="conversion-record-meta">
              {identity&&<small>{summary}</small>}
              {axis&&<small className="conversion-record-risk" data-risk={row.risk}>{word(lang,riskNames[row.risk])}</small>}
              {amounts&&<small className="conversion-record-amount">
                {amounts.afterWindow&&<>{t('7天后建单','Created after 7 days','Dibuat setelah 7 hari')} · </>}
                {dueLabel} <b>{formatCurrency(amounts.due,lang)}</b>
              </small>}
            </span>}
          </button>
          {!demo&&<a className="conversion-record-link monitor-inline" href={monitorThreadUrl(row.channel,row.id,lang)}
            aria-label={t('打开会话','Open conversation','Buka percakapan')+' · '+(identity??label(row))}
            onClick={()=>onNavigate(row)}>
            {t('打开会话','Open conversation','Buka percakapan')}<ArrowUpRight size={13} aria-hidden="true"/>
          </a>}
        </div>
        {expanded&&<div className="conversion-record-detail">{evidencePanel}</div>}
      </li>;
    })}</ul>:evidencePanel}
    {rows.length>rowsPerPage&&<div className="conversion-pages">
      <button type="button" className="monitor-button" disabled={page===0} onClick={()=>changePage(page-1)}>{t('上一页','Previous','Sebelumnya')}</button>
      <span>{page+1} / {Math.ceil(rows.length/rowsPerPage)}</span>
      <button type="button" className="monitor-button" disabled={(page+1)*rowsPerPage>=rows.length} onClick={()=>changePage(page+1)}>{t('下一页','Next','Berikutnya')}</button>
    </div>}
    {!active&&rows.length>1&&<p className="monitor-muted">{t('选择一段会话查看问题和订单依据。','Select a conversation to review its question and order evidence.','Pilih percakapan untuk melihat pertanyaan dan bukti pesanan.')}</p>}
  </AdminOperationLayer>;
}

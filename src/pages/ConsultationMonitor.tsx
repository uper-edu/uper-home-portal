import {WhatsAppTiming,TimingEvidence,replyStatus} from '../components/crm/monitor/WhatsAppTiming';
import {receiptCritical} from '../utils/whatsappTiming';
import {deliveryFocus} from '../utils/deliveryHealth';
import {useCallback,useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {AlertCircle,ArrowUpRight,CircleAlert,Clock3,ListFilter,Settings2} from 'lucide-react';
import {Bar,BarChart,CartesianGrid,Line,LineChart,ResponsiveContainer,XAxis,YAxis,Tooltip} from 'recharts';
import CrmAccess,{type CrmEmployee} from '../components/CrmAccess';
import {AdminHeader} from '../components/AdminHeader';
import {CrmWorkspaceNavigation} from '../components/crm/CrmWorkspaceNavigation';
import {AdminDetailTabs} from '../components/admin/AdminDetailTabs';
import {AdminDisclosure} from '../components/admin/AdminDisclosure';
import {AdminSingleSelect} from '../components/admin/AdminSingleSelect';
import {AdminRefreshAction} from '../components/admin/AdminRefreshAction';
import {AdminMetricHelp} from '../components/admin/AdminMetricHelp';
import {AdminDialog} from '../components/admin/AdminDialog';
import {AdminOperationLayer} from '../components/admin/AdminOperationLayer';
import {AdminStatus} from '../components/AdminStatus';
import {receptionReasonLabel} from '../components/crm/ReceptionDiagnostics';
import {PageMetadata} from '../components/PageMetadata';
import {MonitorReview} from '../components/crm/monitor/MonitorReview';
import {MonitorOverviewLayout} from '../components/crm/monitor/MonitorOverviewLayout';
import {demoMonitorPoint,makeMonitorDemo,makeMonitorDemoConversion} from '../components/crm/monitor/monitorDemo';
import {highestMonitorRisk,isMonitorRisk,monitorMetricTone,type MonitorTone} from '../utils/consultationMonitorTone';
import {MonitorDateFilter} from '../components/crm/monitor/MonitorDateFilter';
import {MonitorConversion} from '../components/crm/monitor/MonitorConversion';
import {MonitorOverviewTable,issueScope,issueUnit} from '../components/crm/monitor/MonitorOverviewTable';
import {metricGuide,groupText,word,type Words} from '../components/crm/monitor/monitorText';
import {useAdminTheme} from '../utils/adminPreferences';
import {useReceptionUpdates} from '../hooks/useReceptionUpdates';
import {monitorApi,monitorCalendarDay,monitorPresetRange,monitorGroups,monitorMetricGroups,monitorMetricIds,monitorThreadUrl,monitorTopics,
  type MonitorGroup,type MonitorMetric,type MonitorMetricId,type MonitorPoint,type MonitorSnapshot,type MonitorTopic} from '../utils/consultationMonitor';
import {formatCrmEventTime} from '../utils/crmOperatingTime';
import type {CrmLanguage} from '../utils/crmLanguage';
import '../components/admin-workspace.css';
import '../components/crm/crm-detail-workspace.css';
import '../components/crm/crm-operation-layer.css';
import '../components/crm/crm-lead-filters.css';
import '../components/crm/monitor/monitor.css';

const pageTitle:Words=['咨询运营监控','Consultation monitor','Pemantauan konsultasi'];
const tabs:Record<MonitorTopic,Words>={overview:['总览','Overview','Ringkasan'],reception:['流量与接待','Traffic and reception','Trafik dan penerimaan'],
  ai:['AI服务','AI service','Layanan AI'],conversion:['线索与成交','Enquiries and purchases','Konsultasi dan pembelian'],cost:['用量与成本','Usage and cost','Penggunaan dan biaya']};
const allGroups=Object.values(monitorGroups).flat();
const channels={web:['官网Chat','Website Chat','Chat situs'],whatsapp:['WhatsApp','WhatsApp','WhatsApp']} as const;
const groupFor=(id:string)=>allGroups.find(g=>(monitorMetricGroups[g] as readonly string[]).includes(id))!;
const topicFor=(group:MonitorGroup)=>Object.entries(monitorGroups).find(([,groups])=>(groups as readonly string[]).includes(group))?.[0]??'overview';
const summaryLinks:Partial<Record<MonitorGroup,string>>={attribution:'/inbox',cost:'/inbox',orders:'/crm?tab=enrollment-management'};
const unavailable:Words=['暂无可核对数据','No verifiable data yet','Belum ada data yang dapat diperiksa'];
const detailLabel:Words=['看明细','View records','Lihat catatan'];
const closeLabel:Words=['关闭','Close','Tutup'];

const reasonLabels:Record<string,Words>={
  provider_result_unknown:["平台响应未能确认是否接收", "Platform response did not confirm acceptance", "Respons platform belum memastikan penerimaan"],
  response_unreadable:["平台响应无法解析", "Unreadable response", "Respons tidak terbaca"],
  interrupted_delivery:["发送中断，结果未知", "Send interrupted, result unknown", "Pengiriman terputus, hasil belum pasti"],
  dispatch_busy:["请求正在处理", "Request in progress", "Permintaan diproses"],
  dispatch_queued:["等待提交平台", "Waiting for submission", "Menunggu pengajuan"],
  wa_sent_pending:["已发出，等待送达", "Sent, awaiting delivery", "Dikirim, menunggu tanda sampai"],
  wa_accepted_pending:["平台已接收，等待送达", "Accepted, awaiting delivery", "Diterima, menunggu tanda sampai"],
  staff:["人工", "Staff", "Staf"],
  ai:["AI", "AI", "AI"],
  service:["系统", "System", "Sistem"],
  enrollment:["报名通知", "Enrollment", "Pendaftaran"],
  delivery_failed:['发送已失败，暂无更具体的回执原因','Delivery failed; the receipt has no further reason','Pengiriman gagal; tanda terima tidak memuat alasannya'],
  reply_queued:['来信仍在回复队列','Incoming message is still queued for a reply','Pesan masuk masih mengantre untuk dibalas'],
  meta_unreported:['回传已失败，CRM未收到更具体的原因','Delivery failed; no further reason was recorded','Pengiriman gagal; tidak ada alasan lebih lanjut'],
  reply_covered:['已有对应回复','Reply confirmed','Balasan dikonfirmasi'],
  reply_open:['尚无确认回复','Reply not yet confirmed','Balasan belum dikonfirmasi'],
  meta_direct:['Meta广告直达','Direct from Meta ad','Langsung dari iklan Meta'],
  meta_chat:['Meta广告进入Chat','Meta ad to Chat','Iklan Meta ke Chat'],
  organic_web:['官网Chat自然入口','Organic website Chat','Chat situs organik'],
  via_website:['网页中转','Website handoff','Peralihan dari situs'],
  source_recorded:['其他已记录来源','Other recorded source','Sumber lain tercatat'],
  unknown_source:['来源未知','Unknown source','Sumber tidak diketahui'],
  ai_failure:['AI未能完成回复','AI could not complete the reply','AI tidak dapat menyelesaikan balasan'],
  provider_timeout:['模型响应超时','Model response timed out','Respons model melewati waktu'],
  provider_blank:['模型返回空内容','Model returned an empty answer','Model menghasilkan jawaban kosong'],
  provider_model_mismatch:['服务返回了不匹配的模型','Provider returned a different model','Penyedia mengembalikan model berbeda'],
  provider_request_failed:['模型请求失败','Model request failed','Permintaan model gagal'],
  transport_result_unknown:['未收到服务回执','No provider receipt','Tanda terima penyedia belum ada'],
  whatsapp_dataset_missing:['未配置消息回传目标','Messaging destination is missing','Tujuan pengiriman pesan belum diatur'],
  matching_information_missing:['缺少匹配资料','Matching evidence is missing','Bukti pencocokan kurang'],
  pricing_receipt_missing:['回执缺少计费分类','Receipt has no pricing classification','Tanda terima tanpa klasifikasi tarif'],
  awaiting_payment:['待付款','Awaiting payment','Menunggu pembayaran'],
  partial:['部分付款','Partially paid','Dibayar sebagian'],
  proof_review:['待核款','Payment under review','Pembayaran ditinjau'],
};
const statusText=(lang:CrmLanguage,value?:string)=>value?reasonLabels[value]?word(lang,reasonLabels[value]):receptionReasonLabel(value,lang):'—';
const focusedMetrics=new Set<MonitorMetricId>([...deliveryFocus,'reply_late','reply_pending','meta_failed']);
const detailLabelFor=(id:MonitorMetricId,lang:CrmLanguage)=>word(lang,focusedMetrics.has(id)
  ? ['查看异常','Inspect issues','Periksa masalah']:detailLabel);
type DetailPosition={page:number;scroll:number};
type MonitorReturn={metric:MonitorMetricId;expanded:Partial<Record<MonitorGroup,boolean>>;scroll:number;position:DetailPosition};
function readMonitorReturn(key:string):MonitorReturn|undefined{
  try{
    const value=JSON.parse(sessionStorage.getItem(key)??'null');
    if(value&&monitorMetricIds.includes(value.metric)&&Number.isFinite(value.scroll)&&value.position)return value;
  }catch{}
}


export default function ConsultationMonitor(){
  return <CrmAccess>{(employee,lang,setLang)=>employee.permissions.includes('crm.read')?
    <MonitorWorkspace key={employee.id} employee={employee} lang={lang} setLang={setLang}/>:
    <main className="monitor-content"><PageMetadata lang={lang} options={{state:'denied'}}/><h1>{word(lang,['无监控访问权限','Monitoring access denied','Tidak memiliki akses pemantauan'])}</h1></main>}</CrmAccess>;
}

function MonitorWorkspace({employee,lang,setLang}:{employee:CrmEmployee;lang:CrmLanguage;setLang:(l:CrmLanguage)=>void}){
  const t=(...words:Words)=>word(lang,words);
  const {isLight,toggleTheme}=useAdminTheme();
  const [search,setSearch]=useSearchParams();
  const topic=monitorTopics.find(v=>v===search.get('view'))??'overview';
  const channel=search.get('channel')??'all', mode=search.get('mode')??'runtime';
  const filter=new URLSearchParams();
  for(const k of ['from','to','channel','mode'])if(search.has(k))filter.set(k,search.get(k)!);
  const filterKey=filter.toString();
  const [state,setState]=useState<{topic:MonitorTopic;filterKey:string;data:MonitorSnapshot[]}>(), [error,setError]=useState<number>(),[loading,setLoading]=useState(true);
  const returnKey='consultation-monitor:return:'+employee.id+':'+search.toString();
  const [returnPosition]=useState(()=>readMonitorReturn(returnKey));
  const pendingReturn=useRef(returnPosition);
  const [restoredDetail,setRestoredDetail]=useState<DetailPosition>();
  const [expanded,setExpanded]=useState<Partial<Record<MonitorGroup,boolean>>>(returnPosition?.expanded??{});
  const [help,setHelp]=useState<string>(),[detail,setDetail]=useState<MonitorMetricId>(),[sample,setSample]=useState<MonitorPoint>(),[settings,setSettings]=useState(false);
  const seq=useRef(0),abort=useRef<AbortController>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const filterPosition=useRef<{element:HTMLElement;top:number}|undefined>(undefined);
  const rememberFilterPosition=()=>{
    if(!window.scrollY){filterPosition.current=undefined;return;}
    const toolbarBottom=fixedFilters.current?.getBoundingClientRect().bottom??0;
    const blocks=Array.from(workspace.current?.querySelectorAll<HTMLElement>(
      '#monitor-panel [data-monitor-block], #monitor-panel .monitor-group',
    )??[]).map(element=>({element,rect:element.getBoundingClientRect()}));
    const anchor=blocks.find(({rect})=>rect.top>=toolbarBottom&&rect.top<window.innerHeight*.8)
      ??blocks.find(({rect})=>rect.top<toolbarBottom&&rect.bottom>toolbarBottom);
    filterPosition.current=anchor?{element:anchor.element,top:anchor.rect.top}:undefined;
  };
  const change=(values:Record<string,string>,replace=false)=>{
    const next=new URLSearchParams(window.location.search);
    for(const [key,v] of Object.entries(values))if(v)next.set(key,v);else next.delete(key);
    if(next.toString()!==search.toString()&&['from','to','channel','mode','demo','dateRange'].some(key=>next.get(key)!==search.get(key))){
      rememberFilterPosition();
    }
    setHelp(undefined);setDetail(undefined);setRestoredDetail(undefined);setSearch(next,{replace,preventScrollReset:true});
  };
  const refresh=useCallback(async()=>{
    const run=++seq.current;
    abort.current?.abort();
    const controller=new AbortController();abort.current=controller;
    setLoading(true);setError(undefined);
    try{
      const params=new URLSearchParams(filterKey);
      if(topic!=='overview')params.set('topic',topic);
      const response=await fetch(monitorApi+'?'+params,{signal:controller.signal,cache:'no-store'});
      if(!response.ok)throw response.status;
      const snapshot=await response.json() as MonitorSnapshot;
      if(seq.current===run)setState({topic,filterKey,data:[snapshot]});
    }catch(error){
      if(seq.current===run&&!controller.signal.aborted){
        const code=typeof error==='number'?error:503;
        if(code===401||code===403){setState(undefined);setDetail(undefined);setSample(undefined);setSettings(false);}
        setError(code);
      }
    }finally{if(seq.current===run)setLoading(false);}
  },[topic,filterKey]);
  useEffect(()=>{void refresh();return()=>{seq.current++;abort.current?.abort();};},[refresh]);
  const queueRefresh=()=>{
    if(document.hidden||timer.current)return;
    timer.current=setTimeout(()=>{timer.current=null;void refresh();},1200);
  };
  useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);timer.current=null;},[refresh]);
  const connected=useReceptionUpdates(queueRefresh,queueRefresh,queueRefresh,employee.id);
  const displayed=state?.topic===topic?state:undefined;
  const actual=displayed?.data[0];
  const displayedFilterKey=displayed?.filterKey??filterKey;
  const displayedFilter=new URLSearchParams(displayedFilterKey);
  const displayedChannel=displayedFilter.get('channel')??'all';
  const displayedMode=displayedFilter.get('mode')??'runtime';
  const waitingForFilters=!!displayed&&displayedFilterKey!==filterKey&&!error;
  const hostname=window.location.hostname;
  const demoAvailable=(actual?.environment==='dev'&&['localhost','127.0.0.1','[::1]'].includes(hostname))||
    (actual?.environment==='test'&&hostname==='home.prototype.uperedu.com');
  const demo=demoAvailable&&search.get('demo')==='1';
  const demoConversion=useMemo(()=>demo&&actual&&topic==='overview'?makeMonitorDemoConversion(actual,lang):undefined,[demo,actual,lang,topic]);
  const first=useMemo(()=>demo&&actual?makeMonitorDemo(actual,topic,displayedChannel,demoConversion??makeMonitorDemoConversion(actual,lang)):actual,
    [actual,demo,topic,displayedChannel,demoConversion,lang]);
  const realDates=useRef<{from:string;to:string;dateRange:string}|undefined>(undefined);
  const [dateReset,setDateReset]=useState(0);
  const dataMode=(value:string)=>{
    if(value==='demo'){
      realDates.current={from:search.get('from')??'',to:search.get('to')??'',dateRange:search.get('dateRange')??''};
      change({demo:'1',mode:'',...monitorPresetRange(14,Date.now()),dateRange:'',conversionRecord:''});
    }else{
      change({demo:'',mode:value==='runtime'?'':value,
        ...(demo?realDates.current??{from:'',to:'',dateRange:''}:{})});
    }
  };
  const workspace=useRef<HTMLDivElement>(null),fixedFilters=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    if(waitingForFilters)return;
    const position=filterPosition.current;
    filterPosition.current=undefined;
    if(!position?.element.isConnected)return;
    const shift=position.element.getBoundingClientRect().top-position.top;
    if(Math.abs(shift)>1)window.scrollBy({top:shift,behavior:'instant'});
  },[search,waitingForFilters]);
  useEffect(()=>{
    const allowScroll=()=>{filterPosition.current=undefined;};
    const onKey=(event:KeyboardEvent)=>{
      if(['PageUp','PageDown','Home','End'].includes(event.key)&&
        !(event.target instanceof Element&&event.target.closest('input,[role="option"],[role="combobox"]')))allowScroll();
    };
    window.addEventListener('wheel',allowScroll,{passive:true});
    window.addEventListener('touchmove',allowScroll,{passive:true});
    window.addEventListener('keydown',onKey);
    return ()=>{
      window.removeEventListener('wheel',allowScroll);
      window.removeEventListener('touchmove',allowScroll);
      window.removeEventListener('keydown',onKey);
    };
  },[]);
  useLayoutEffect(()=>{
    const shell=workspace.current,header=shell?.querySelector<HTMLElement>('[data-admin-header]'),filters=fixedFilters.current;
    if(!shell||!header||!filters)return;
    const measure=()=>{
      shell.style.setProperty('--monitor-header-height',header.offsetHeight+'px');
      shell.style.setProperty('--monitor-fixed-height',(header.offsetHeight+filters.offsetHeight+12)+'px');
    };
    const observer=new ResizeObserver(measure);observer.observe(header);observer.observe(filters);measure();
    return ()=>observer.disconnect();
  },[]);
  useLayoutEffect(()=>{
    const restored=pendingReturn.current;
    if(!first||!restored)return;
    pendingReturn.current=undefined;
    try{sessionStorage.removeItem(returnKey);}catch{}
    if(!first.metrics.some(m=>m.id===restored.metric))return;
    window.scrollTo({top:restored.scroll,behavior:'instant'});
    setRestoredDetail(restored.position);
    setDetail(restored.metric);
  },[first,returnKey]);
  const rememberDetail=(metric:MonitorMetricId,position:DetailPosition)=>{
    const saved:MonitorReturn={metric,expanded,scroll:window.scrollY,position};
    try{sessionStorage.setItem(returnKey,JSON.stringify(saved));}catch{}
  };
  const metrics=first?.metrics??[],issues=first?.issues??[];
  const metricTone=(m:MonitorMetric)=>monitorMetricTone(m,issues);
  const openMetric=detail?metrics.find(m=>m.id===detail):undefined;
  const demoPoint=demo&&openMetric&&first?demoMonitorPoint(openMetric.id as MonitorMetricId,lang,first.asOf,displayedChannel,openMetric.value??0):undefined;
  const metricDates=first?{from:monitorCalendarDay(Date.parse(first.from)),to:monitorCalendarDay(Date.parse(first.to)-1)}:
    monitorPresetRange(7,Date.now());
  const appliedDates={from:search.get('from')??metricDates.from,to:search.get('to')??metricDates.to};
  const print=(m:MonitorMetric)=>m.value===null?'—':new Intl.NumberFormat(lang,{maximumFractionDigits:m.unit==='seconds'||m.unit==='percent'?1:0}).format(m.value)+(m.unit==='percent'?'%':m.unit==='seconds'?' '+t('秒','s','d'):m.unit==='tokens'?' Token':'');
  const metricName=(m:MonitorMetric,place:string)=>{
    const id=m.id as MonitorMetricId, guide=metricGuide[id], target=place+'/'+id;
    return <span className="monitor-metric-name"><span>{word(lang,guide.title)}</span>
      <AdminMetricHelp title={word(lang,guide.title)} label={t('解读指标','Explain metric','Jelaskan metrik')+' · '+word(lang,guide.title)} closeLabel={word(lang,closeLabel)}
        open={help===target} onOpen={open=>setHelp(value=>open?target:value===target?undefined:value)}>
        <p>{word(lang,guide.meaning)}</p>
        <section className="monitor-example"><strong>{t('举个例子','Example','Contoh')}</strong><p>{word(lang,guide.example)}</p></section>
        <section><strong>{t('怎么读','How to read it','Cara membaca')}</strong><p>{word(lang,guide.limit)}</p></section>
        <section><strong>{t('下一步','Next step','Langkah berikutnya')}</strong><p>{word(lang,groupText[groupFor(id)].action)}</p>
          {m.value!==null&&(m.value!==0||!!m.denominator)&&<button type="button" className="monitor-inline" onClick={()=>{setHelp(undefined);setDetail(id);}}>{detailLabelFor(id,lang)} <ArrowUpRight size={14}/></button>}</section>
      </AdminMetricHelp>
    </span>;
  };
  const valueText=(m:MonitorMetric)=>m.value===null?(m.id==='meta_processed'||m.id==='meta_attributed'?t('尚未核验','Unverified','Belum diverifikasi'):word(lang,unavailable)):print(m);
  const hasDetails=(m:MonitorMetric)=>m.value!==null&&(m.value!==0||!!m.denominator);
  const card=(m:MonitorMetric,place:string)=>{
    const tone=metricTone(m),risk=isMonitorRisk(tone);
    return <article className="monitor-metric" key={m.id} data-tone={tone}>
    {metricName(m,place)}<strong className={m.value===null?'monitor-no-value':'monitor-value'}>{risk&&(tone==='danger'?<CircleAlert size={18} aria-hidden="true"/>:<Clock3 size={18} aria-hidden="true"/>)}{valueText(m)}</strong>
    {risk&&<small className="monitor-risk-label">{tone==='danger'?t('需优先核查','Check first','Periksa dahulu'):m.id==='awaiting'?t('尚有余额','Balance remaining','Ada sisa tagihan'):t('需关注','Needs attention','Perlu perhatian')}</small>}
    {m.denominator!==undefined&&m.id!=='conversion_drop'&&<small>{m.numerator} / {m.denominator} {t('可核对','traceable','terlacak')}</small>}
    {m.id==='conversion_drop'&&<small>{t('样本数（本期／上期）','Samples (current / prior)','Sampel (kini / sebelumnya)')} {m.numerator} / {m.denominator}</small>}
    <div className="monitor-card-action">{hasDetails(m)&&<button type="button" className="monitor-inline" onClick={()=>setDetail(m.id as MonitorMetricId)}>{detailLabelFor(m.id as MonitorMetricId,lang)}<ArrowUpRight size={13}/></button>}</div>
  </article>;};
  const showGroup=(group:MonitorGroup)=>{setExpanded(old=>({...old,[group]:true}));change({view:topicFor(group),group});};
  const showIssue=(issue:MonitorSnapshot['issues'][number])=>{
    setDetail(issue.metric as MonitorMetricId);
  };
  const graph=(m:MonitorMetric,group:MonitorGroup)=>{
    const tone=metricTone(m),risk=isMonitorRisk(tone);
    const stroke=risk?`var(--admin-${tone})`:'var(--admin-action)', neutral=risk?stroke:'var(--admin-info)', model='var(--admin-ai)';
    const comparison=group==='replies'||group==='models'||group==='cost'||group==='entry';
    return <div className="monitor-chart" data-tone={risk?tone:undefined}>
      <div className="monitor-chart-heading">{metricName(m,group+'-chart')}<button className="monitor-inline" onClick={()=>setDetail(m.id as MonitorMetricId)}>{word(lang,detailLabel)}<ArrowUpRight size={14}/></button></div>
      {comparison&&m.series.length>0&&<>
        <div className="monitor-chart-keys" data-tone={risk?tone:undefined}><span data-key="web">{word(lang,channels.web)}</span><span data-key="wa">WhatsApp</span></div>
        <div aria-hidden="true" className="monitor-chart-plot"><ResponsiveContainer width="100%" height="100%">
          {group==='entry'?<BarChart data={m.series}>
            <CartesianGrid vertical={false} stroke="var(--admin-border)"/><XAxis dataKey="date" tickFormatter={v=>v.slice(5)}/><YAxis allowDecimals={false} width={42}/>
            <Tooltip cursor={false}/><Bar dataKey="web" name={word(lang,channels.web)} stackId="channels" fill={stroke} isAnimationActive={false}/><Bar dataKey="whatsapp" name="WhatsApp" stackId="channels" fill={neutral} isAnimationActive={false}/>
          </BarChart>:<LineChart data={m.series}>
            <CartesianGrid vertical={false} stroke="var(--admin-border)"/><XAxis dataKey="date" tickFormatter={v=>v.slice(5)}/><YAxis allowDecimals={false} width={52}/>
            <Tooltip cursor={false}/><Line dataKey="web" name={word(lang,channels.web)} stroke={group==='models'&&!risk?model:stroke} strokeWidth={2} isAnimationActive={false}/><Line dataKey="whatsapp" name="WhatsApp" stroke={neutral} strokeDasharray="5 3" strokeWidth={2} isAnimationActive={false}/>
          </LineChart>}
        </ResponsiveContainer></div>
        <AdminDisclosure className="monitor-disclosure" heading={t('查看数据表','View data table','Lihat tabel data')} density="compact"><div className="monitor-table-wrap"><table><thead><tr><th>{t('日期（WIB）','Date (WIB)','Tanggal (WIB)')}</th><th>{word(lang,channels.web)}</th><th>WhatsApp</th></tr></thead>
          <tbody>{m.series.map(row=><tr key={row.date}><td>{row.date}</td><td data-tone={row.web>0&&risk?tone:undefined}>{row.web}</td><td data-tone={row.whatsapp>0&&risk?tone:undefined}>{row.whatsapp}</td></tr>)}</tbody></table></div></AdminDisclosure>
      </>}
      {m.breakdown.length>0&&<ul className="monitor-bars">{m.breakdown.map(row=><li key={row.label} data-tone={row.count>0&&risk?tone:undefined}><span>{statusText(lang,row.label)}</span><meter min={0} max={Math.max(1,...m.breakdown.map(v=>v.count))} value={row.count}/><b>{row.count}</b></li>)}</ul>}
      {m.series.length===0&&m.breakdown.length===0&&<p className="monitor-muted">{word(lang,unavailable)}</p>}
    </div>;
  };
  const comparisons:Partial<Record<MonitorGroup,{title:Words;metrics:MonitorMetricId[]}>>={
    replies:{title:['两种渠道的回复结果','Reply outcomes by channel','Hasil balasan per kanal'],metrics:['web_completed','web_displayed','wa_sent','wa_delivered']},
    staff:{title:['当前接待分工','Current reception workload','Beban penerimaan saat ini'],metrics:['waiting_human','ai_support','staff_active']},
    quality:{title:['已审样本的结果','Reviewed sample outcomes','Hasil sampel yang ditinjau'],metrics:['review_pass','review_issue','review_uncertain']},
    leads:{title:['有效咨询的客户关联','Customer links for qualified enquiries','Kaitan pelanggan untuk konsultasi valid'],metrics:['anonymous','linked']},
    orders:{title:['关联订单进展','Progress of linked orders','Kemajuan pesanan terkait'],metrics:['orders','awaiting','paid']},
    attribution:{title:['已记录的回传结果','Recorded delivery outcomes','Hasil pengiriman tercatat'],metrics:['meta_accepted','meta_blocked','meta_failed','meta_unknown']},
    cost:{title:['WhatsApp计费分类','WhatsApp pricing classifications','Klasifikasi tarif WhatsApp'],metrics:['billable','free','billing_missing']},
  };
  const comparison=(group:MonitorGroup,items:MonitorMetric[])=>{
    const config=comparisons[group];
    if(!config)return null;
    const rows=config.metrics.flatMap(id=>{const m=items.find(v=>v.id===id);return m?[m]:[];});
    if(!rows.some(m=>m.value!==null))return null;
    const highest=Math.max(1,...rows.map(m=>m.value??0));
    return <section className="monitor-chart monitor-comparison">
      <h3>{word(lang,config.title)}</h3>
      <ul className="monitor-bars">{rows.map(m=><li key={m.id} data-tone={metricTone(m)}>
        {metricName(m,group+'-compare')}
        <span className="monitor-meter-track" aria-hidden="true"><span style={{width:((m.value??0)/highest*100)+'%'}}/></span>
        {m.value===null?<small>{word(lang,unavailable)}</small>:m.value===0?<b className="monitor-compare-value">0</b>:<button className="monitor-inline monitor-compare-value" type="button"
          aria-label={word(lang,detailLabel)+' · '+word(lang,metricGuide[m.id as MonitorMetricId].title)} onClick={()=>setDetail(m.id as MonitorMetricId)}>{print(m)} <ArrowUpRight size={13}/></button>}
      </li>)}</ul>
    </section>;
  };
  return <div ref={workspace} className="monitor-workspace" data-admin-workspace="crm" data-theme={isLight?'light':'dark'}>
    <PageMetadata lang={lang} options={{module:'consultation-monitor'}}/>
    <AdminHeader workspace="crm" employee={employee} lang={lang} setLang={setLang} isLight={isLight} toggleTheme={toggleTheme}
      navigation={<CrmWorkspaceNavigation employee={employee} lang={lang} active="monitor"/>}/>
    <main id="monitor-content" className="monitor-content" aria-busy={loading||undefined}>
      <header className="monitor-header">
        <div><h1>{word(lang,pageTitle)}</h1><p>{t('从咨询来信到人工支持、报名和回传，找到需要处理的环节。','Find problems from the first enquiry through staff support, enrollment and attribution.','Temukan masalah dari konsultasi hingga bantuan staf, pendaftaran, dan atribusi.')}</p></div>
        <div className="monitor-header-actions">{first?.canConfigure&&<button className="monitor-button" onClick={()=>setSettings(true)}><Settings2 size={16}/>{t('预警规则','Alert rules','Aturan peringatan')}</button>}
          <AdminRefreshAction label={t('刷新','Refresh','Segarkan')} loading={loading} onClick={()=>void refresh()}/></div>
      </header>
      <div ref={fixedFilters} className="monitor-filter monitor-filter-fixed">
        <ListFilter size={18} aria-hidden="true"/>
        <MonitorDateFilter key={[demo,dateReset].join('/')}
          lang={lang} isLight={isLight} range={appliedDates} custom={search.get('dateRange')==='custom'}
          activeFilter={search.has('from')||search.has('to')}
          onApply={(dateRange,isCustom)=>change({...dateRange,dateRange:isCustom?'custom':'',conversionRecord:'',
            ...(search.has('conversionDay')?{conversionDay:'',conversionStage:''}:{})})}/>
        <AdminSingleSelect label={t('会话渠道','Channel','Kanal')} lang={lang} isLight={isLight} value={channel} activeFilter={channel!=='all'} options={[{value:'all',label:t('所有渠道','All channels','Semua kanal')},...Object.entries(channels).map(([value,label])=>({value,label:word(lang,label)}))]} onChange={v=>change({channel:v})}/>
        <AdminSingleSelect label={t('数据类型','Data mode','Mode data')} lang={lang} isLight={isLight} value={demo?'demo':mode} activeFilter={demo||mode==='simulation'}
          options={[{value:'runtime',label:t('实际运行','Runtime','Operasional')},{value:'simulation',label:t('仅模拟','Simulation','Simulasi')},
            ...(demoAvailable?[{value:'demo',label:t('模拟演示','Demo data','Data demo')}]:[])]} onChange={dataMode}/>
        <button type="button" className="monitor-inline" onClick={()=>{setDateReset(n=>n+1);change({from:'',to:'',dateRange:'',channel:'',mode:'',
          conversionRecord:'',...(search.has('conversionDay')?{conversionDay:'',conversionStage:''}:{})});}}>{t('重置筛选','Reset filters','Reset filter')}</button>
        {waitingForFilters&&<small className="monitor-muted" role="status">{t('正在更新数据…','Updating data…','Memperbarui data…')}</small>}
        {demo&&<span className="monitor-demo-chip">{t('虚构数据','Fictional data','Data fiktif')}</span>}
      </div>
      {demo&&<div className="monitor-demo-banner"><strong>{t('模拟演示','Demo data','Data demo')}</strong><span>{t('页面使用虚构数据，可演示全部转化阶段和异常。','This view uses fictional data to illustrate every conversion stage and alert.','Tampilan ini memakai data fiktif untuk semua tahap konversi dan peringatan.')}</span>
        <button type="button" className="monitor-inline" onClick={()=>dataMode('runtime')}>{t('退出演示','Exit demo','Keluar dari demo')}</button></div>}
      {first&&!demo&&<div className="monitor-data-state"><span>{first.environment} · {first.scope==='company'?t('公司授权范围','Company scope','Cakupan perusahaan'):t('我可查看的会话','My visible conversations','Percakapan yang dapat saya lihat')}</span>
        <span><Clock3 size={14}/> {t('更新于','Updated','Diperbarui')} {formatCrmEventTime(first.asOf)} · {connected?t('实时连接','Live connection','Koneksi langsung'):t('定期校对','Scheduled reconciliation','Pemeriksaan berkala')}</span></div>}
      <AdminDetailTabs id="monitor-tab" contentId="monitor-panel" label={word(lang,pageTitle)} value={topic}
        tabs={monitorTopics.map(id=>({id,label:word(lang,tabs[id])}))} onChange={v=>change({view:v,group:''})}/>
      {error&&<p role="alert" className="monitor-notice">{error===401||error===403?t('登录或访问权限已失效，请重新登录。','Your session or access has expired. Sign in again.','Sesi atau akses kedaluwarsa. Masuk kembali.'):
        error===400?t('请核对日期和筛选条件。','Check dates and filters.','Periksa tanggal dan filter.'):
          t('本次数据读取失败。页面保留上一次可查看的数据及其更新时间。','Refresh failed. The last available snapshot keeps its original timestamp.','Pembaruan gagal. Data terakhir tetap memakai waktu aslinya.')}</p>}
      {!first&&!error&&<p role="status">{t('正在读取监控数据…','Loading monitoring data…','Memuat data pemantauan…')}</p>}
      <div id="monitor-panel" role="tabpanel" aria-labelledby={'monitor-tab-tab-'+topic} inert={waitingForFilters||undefined}>
        {first&&!demo&&<p className="monitor-coverage">{t('API号1317可查看消息与回执。转入旧App号2062后的对话未接入。广告来源和免费资格分别核对。','API number 1317 supplies message and receipt data. Chats after switching to legacy App number 2062 are outside coverage. Ad origin and free pricing are checked separately.','Nomor API 1317 memberi data pesan dan tanda terima. Percakapan pada nomor App lama 2062 berada di luar cakupan. Sumber iklan dan gratis diperiksa terpisah.')}
            {' '}{first.coverageSince?t('新调用与展示记录自部署后开始采集。','New call and display data is collected after deployment.','Data panggilan dan tampilan baru dikumpulkan setelah penerapan.'):t('本环境尚未安装监控记录表。','Monitor storage has not been installed in this environment.','Penyimpanan pemantauan belum dipasang.')}</p>}
        <MonitorOverviewLayout lang={lang} active={!!first&&topic==='overview'} blocks={{
            attention:<section className="monitor-block"><header><h2>{t('优先关注','Needs attention','Perlu perhatian')}</h2><p>{t('每张卡显示问题数量或比率，并注明统计范围。','Cards show the affected count or rate and its time scope.','Kartu menampilkan jumlah atau rasio beserta cakupan waktunya.')}</p></header>
              {issues.length?<ul className="monitor-issues">{issues.flatMap(issue=>{
                const m=metrics.find(item=>item.id===issue.code);
                if(!m)return [];
                const id=m.id as MonitorMetricId, rate=m.unit==='percent';
                return [<li className="monitor-issue-card" key={issue.code} data-tone={issue.severity}>
                  <div className="monitor-issue-heading">{metricName(m,'issue')}<span>{word(lang,issueScope(id))}</span></div>
                  <strong className="monitor-issue-count"><AlertCircle size={18} aria-hidden="true"/>{rate?valueText(m):new Intl.NumberFormat(lang).format(issue.count)}
                    {!rate&&<small>{word(lang,issueUnit(id))}</small>}</strong>
                  <p>{issue.incidents?t(`涉及 ${issue.incidents} 次集中异常`,`${issue.incidents} incidents`,`${issue.incidents} insiden`):
                    id==='failure_rate'?t(`${m.numerator} / ${m.denominator} 次处理失败`,`${m.numerator} of ${m.denominator} processes failed`,`${m.numerator} dari ${m.denominator} proses gagal`):
                    id==='conversion_drop'?t(`本期 ${m.numerator} 笔，上期 ${m.denominator} 笔成熟订单`,`Mature orders: ${m.numerator} this period, ${m.denominator} previous`,`Pesanan matang: ${m.numerator} periode ini, ${m.denominator} sebelumnya`):
                    t('最早记录 ','Earliest record ','Catatan paling awal ')+formatCrmEventTime(issue.oldest)}</p>
                  <div className="monitor-card-action"><button className="monitor-inline" type="button" onClick={()=>showIssue(issue)}>{detailLabelFor(issue.metric as MonitorMetricId,lang)}<ArrowUpRight size={14}/></button></div>
                </li>];
              })}</ul>:<p className="monitor-muted">{t('当前可见数据没有触发预警。','No warnings in the available data.','Data yang tersedia tidak memicu peringatan.')}</p>}
            </section>,
            conversion:<MonitorConversion lang={lang} isLight={isLight} filterKey={displayedFilterKey} revision={first?.asOf??''} search={search} change={change} demo={demoConversion} canReview={first?.canReview&&displayedMode==='runtime'}/>,
            summary:<MonitorOverviewTable lang={lang} channel={displayedChannel} mode={demo?'runtime':displayedMode} metrics={metrics} issues={issues}
              metricName={metricName} print={valueText} sourceLabel={label=>statusText(lang,label)} showDetail={id=>setDetail(id)}/>,
            topics:<section className="monitor-block"><header><h2>{t('咨询流程与专题','Consultation flow and topics','Alur dan topik konsultasi')}</h2><p>{t('选择环节查看证据、趋势和处理入口。','Open a stage for evidence, trends and actions.','Buka tahap untuk bukti, tren, dan tindakan.')}</p></header>
              <div className="monitor-flow">{allGroups.map(group=>{
                const groupItems=metrics.filter(x=>groupFor(x.id)===group),risks=groupItems.map(metricTone).filter(isMonitorRisk),visible=groupItems.length>0;
                return <button key={group} type="button" className="monitor-flow-step" data-tone={highestMonitorRisk(risks)} disabled={!visible} onClick={()=>showGroup(group)}>
                  <strong>{word(lang,groupText[group].title)}</strong><span>{word(lang,groupText[group].purpose)}</span>
                  {!!risks.length&&<span className="monitor-flow-count"><b>{risks.length}</b> {t('类需关注','attention areas','area perhatian')}</span>}
                  <span className="monitor-card-action monitor-flow-action">{visible?<>{t('查看专题','View topic','Lihat topik')} <ArrowUpRight size={13}/></>:t('权限受限','Access limited','Akses terbatas')}</span>
                </button>;
              })}</div>
            </section>,
          }}/>
        {first&&topic!=='overview'&&monitorGroups[topic].map(group=>{
            const text=groupText[group], items=metrics.filter(m=>groupFor(m.id)===group);
            const risks=items.map(metricTone).filter(isMonitorRisk), count=risks.length, tone=highestMonitorRisk(risks);
            const opened=expanded[group]??(count>0||search.get('group')===group);
            const chart=items.find(m=>m.id===text.chart);
            return <AdminDisclosure key={group} className="monitor-disclosure monitor-group" open={opened} onToggle={e=>{
              const open=e.currentTarget.open;if(open!==opened)setExpanded(old=>({...old,[group]:open}));
            }} heading={<span className="monitor-group-heading"><strong>{word(lang,text.title)}</strong>
              <small>{word(lang,text.purpose)}</small>{count>0&&<span className="admin-status monitor-group-risk" data-tone={tone}><AlertCircle size={14}/> {count} {t('类问题','issue types','jenis masalah')}</span>}</span>}>
              <div className="monitor-group-body"><p><b>{t('能发现','What to look for','Yang dicari')}</b> {word(lang,text.find)}</p>
                <p><b>{t('先做什么','First step','Langkah awal')}</b> {word(lang,text.action)}</p>
                {items.length?<>{group==='replies'&&displayedChannel!=='web'&&(demo||displayedMode==='runtime')&&
                  <WhatsAppTiming items={items} lang={lang} light={isLight} name={metricName} open={setDetail}/>}
                  <div className="monitor-metrics">{items.filter(m=>!['wa_first','wa_ad_first'].includes(m.id)).map(m=>card(m,group))}</div>{(comparisons[group]||chart)&&<div className="monitor-visuals">{comparison(group,items)}{chart&&graph(chart,group)}</div>}</>:
                  <p>{t('当前账号没有此分组的查看权限。','Your account cannot view this group.','Akun Anda tidak dapat melihat grup ini.')}</p>}
                {!demo&&items.length>0&&summaryLinks[group]&&<Link to={summaryLinks[group]!}>{group==='orders'?t('打开报名管理','Open enrollment management','Buka pengelolaan pendaftaran'):t('打开客户会话','Open conversations','Buka percakapan')} <ArrowUpRight size={14}/></Link>}
              </div>
            </AdminDisclosure>;
        })}
      </div>
    </main>
    {detail&&<MonitorDetails key={detail+filterKey+String(demo)} metric={detail} tone={openMetric?metricTone(openMetric):undefined} demoPoint={demoPoint} filter={displayedFilterKey} lang={lang} light={isLight} canReview={!!first?.canReview} restore={restoredDetail} onLeave={position=>rememberDetail(detail,position)} onClose={()=>{setRestoredDetail(undefined);setDetail(undefined);}} onReview={point=>{setRestoredDetail(undefined);setDetail(undefined);setSample(point);}}/>}
    {sample&&<MonitorReview point={sample} lang={lang} light={isLight} onClose={()=>setSample(undefined)} onSave={()=>void refresh()}/>}
    {settings&&first&&<MonitorSettings snapshot={first} lang={lang} light={isLight} onClose={()=>setSettings(false)} onSave={()=>void refresh()}/>}
  </div>;
}

function MonitorDetails({metric,tone,demoPoint,filter,lang,light,canReview,restore,onLeave,onClose,onReview}:{
  metric:MonitorMetricId;tone?:MonitorTone;demoPoint?:ReturnType<typeof demoMonitorPoint>;filter:string;lang:CrmLanguage;light:boolean;canReview:boolean;restore?:DetailPosition;
  onLeave:(position:DetailPosition)=>void;onClose:()=>void;onReview:(p:MonitorPoint)=>void;
}){
  const t=(...w:Words)=>word(lang,w);
  const anomaly=focusedMetrics.has(metric), replyWait=metric==='reply_pending'||metric==='reply_late';
  const risk=isMonitorRisk(tone);
  const [page,setPage]=useState(restore?.page??1);
  const [result,setResult]=useState<{items:MonitorPoint[];total:number;threads:number;breakdown:{label:string;count:number}[];page:number;limit:number}>();
  const [error,setError]=useState(false);
  const content=useRef<HTMLDivElement>(null), pendingScroll=useRef(restore?.scroll);
  useEffect(()=>{
    if(demoPoint)return;
    const controller=new AbortController(),params=new URLSearchParams(filter);
    params.set('metric',metric);params.set('page',String(page));
    setError(false);
    fetch(monitorApi+'/details?'+params,{signal:controller.signal,cache:'no-store'}).then(async r=>{
      if(!r.ok)throw Error(String(r.status));
      const data=await r.json();
      if(!controller.signal.aborted){
        if(data.total&&page>Math.ceil(data.total/data.limit)){setPage(Math.ceil(data.total/data.limit));return;}
        setResult(data);
      }
    }).catch(()=>{if(!controller.signal.aborted){setError(true);setResult(undefined);}});
    return()=>controller.abort();
  },[metric,filter,page,demoPoint]);
  useLayoutEffect(()=>{
    const scroller=content.current?.closest('.crm-operation-content');
    if(!result||!scroller||pendingScroll.current===undefined)return;
    scroller.scrollTop=pendingScroll.current;
    pendingScroll.current=undefined;
  },[result]);
  const reviewable=canReview&&groupFor(metric)==='quality';
  const navigateTo=(p:MonitorPoint)=>{
    const focus=metric==='meta_failed'?{kind:'event' as const,id:p.id}:p.message?{kind:'message' as const,id:p.message}:undefined;
    return monitorThreadUrl(p.channel,p.thread,lang,anomaly?focus:undefined);
  };
  const openLabel=metric==='meta_failed'?t('查看这条回传记录','Open this conversion event','Buka catatan pengiriman ini'):
    replyWait?t('定位待回复来信','Locate unanswered message','Temukan pesan yang belum dibalas'):
    metric==='delivery_failed'?t('定位失败消息','Locate failed message','Temukan pesan gagal'):t('打开会话','Open conversation','Buka percakapan');
  const next=metric==='wa_inbound_late'?t('先核对消息抵达时间，再排查系统内的处理耗时。','Check arrival time before investigating processing.','Periksa waktu tiba sebelum menyelidiki pemrosesan.'):
    metric==='wa_first'||metric==='wa_ad_first'?t('仅列出有时间依据的阶段。打开会话可定位到首条来信。','Only measured stages appear. Open the conversation to locate the first message.','Hanya tahap terukur ditampilkan. Buka percakapan untuk melihat pesan pertama.'):
    metric==='meta_failed'?t('核对回传目标和平台回执','Check the destination and Meta receipt','Periksa tujuan dan tanda terima Meta'):
    replyWait?t('核对原来信和等待阶段','Inspect the original message and waiting stage','Periksa pesan asli dan tahap tunggu'):
    metric==='ai_unattended'?t('核实原消息，接手或恢复后续接待','Check the message before takeover or recovery','Periksa pesan sebelum mengambil alih atau memulihkan'):
    metric==='delivery_backlog'?t('核对队列等待和平台请求耗时','Check queue and request times','Periksa waktu antre dan permintaan'):
    metric!=='delivery_failed'?t('请核对原消息和最新回执，避免重复发送','Check the original and latest receipt. Avoid resending.','Cek pesan asli dan tanda terima terbaru. Hindari pengiriman ulang.'):
    t('核对失败回执和后续有无送达','Check the failure and any later delivery','Periksa kegagalan dan pengiriman berikutnya');
  const reason=(p:MonitorPoint)=>{
    if(p.evidence?.timing)return replyStatus(lang,p.evidence.timing);
    const label=statusText(lang,p.detail||p.label);
    if(!replyWait)return label+(p.value!=null&&['delivery_backlog','receipt_wait','receipt_late','ai_unattended'].includes(metric)?' · '+p.value+' s':'');
    return label+' · '+t(`已等 ${p.value} 秒，目标 ${p.evidence?.waitTarget} 秒`,`Waiting ${p.value} s, target ${p.evidence?.waitTarget} s`,`Menunggu ${p.value} dtk, target ${p.evidence?.waitTarget} dtk`);
  };
  const open=(p:MonitorPoint)=>demoPoint?<span className="monitor-muted">{t('演示样例','Demo example','Contoh demo')}</span>:<Link to={navigateTo(p)} state={anomaly?{fromMonitor:true}:undefined} onClick={()=>{
    if(anomaly)onLeave({page,scroll:content.current?.closest('.crm-operation-content')?.scrollTop??0});
  }}>{openLabel} <ArrowUpRight size={14}/></Link>;
  const list=demoPoint??(result?.page===page?result:undefined);
  const footer=list&&list.total>list.limit?<div className="monitor-drill-pagination">
    <button type="button" className="monitor-button" disabled={page===1} onClick={()=>{pendingScroll.current=0;setPage(p=>p-1);}}>{t('上一页','Previous','Sebelumnya')}</button>
    <span>{page} / {Math.ceil(list.total/list.limit)}</span>
    <button type="button" className="monitor-button" disabled={page*list.limit>=list.total} onClick={()=>{pendingScroll.current=0;setPage(p=>p+1);}}>{t('下一页','Next','Berikutnya')}</button>
  </div>:undefined;
  return <AdminOperationLayer title={word(lang,metricGuide[metric].title)} context={word(lang,metricGuide[metric].meaning)}
    isLight={light} lang={lang} onClose={onClose} className="monitor-drill" footer={footer}>
    <div className="monitor-drill-content" ref={content}>
      {demoPoint&&<p className="monitor-demo-chip">{t('模拟演示 · 示例记录','Demo data · example record','Data demo · catatan contoh')}</p>}
      {!anomaly&&list?.items.length&&risk?<div className="monitor-drill-summary" data-tone={tone}><CircleAlert size={18} aria-hidden="true"/><div>
        <strong>{demoPoint?t('示例记录','Example record','Contoh catatan'):t(`${list.total} 条记录`,`${list.total} records`,`${list.total} catatan`)}</strong>
        <p>{word(lang,groupText[groupFor(metric)].action)}</p>
      </div></div>:null}
      {error?<p role="alert">{t('明细暂不可用，请关闭后刷新。','Records unavailable. Close and refresh.','Catatan tidak tersedia. Tutup dan segarkan.')}</p>:
      !list?<p role="status">{t('读取中…','Loading…','Memuat…')}</p>:
      !list.items.length?<p role="status">{anomaly?t('当前范围没有符合此条件的记录。','No matching issues in this scope.','Tidak ada masalah yang sesuai pada cakupan ini.'):t('当前范围没有可抽查的记录。','No records to sample in this scope.','Tidak ada catatan untuk ditinjau pada cakupan ini.')}</p>:
      anomaly?<><div className="monitor-drill-summary" data-tone={tone}><CircleAlert size={18} aria-hidden="true"/><div>
        <strong>{t(`${list.total} 条记录 · 涉及 ${list.threads} 个会话`,`${list.total} records · ${list.threads} conversations`,`${list.total} catatan · ${list.threads} percakapan`)}</strong>
        <p>{next}</p>
        {list.breakdown.length>0&&<ul>{list.breakdown.map(row=><li key={row.label}>{statusText(lang,row.label)} <b>{row.count}</b></li>)}</ul>}
      </div></div>
      <ol className="monitor-drill-list">{list.items.map(p=><li key={p.id}>
        <div className="monitor-drill-row-top"><strong>{p.evidence?.name||word(lang,channels[p.channel])}</strong><span>{word(lang,channels[p.channel])}{p.channel==='whatsapp'?' · '+(p.evidence?.businessPhoneLast4?'•••• '+p.evidence.businessPhoneLast4:t('业务号未记录','Business number not recorded','Nomor bisnis tidak tercatat')):''} · {formatCrmEventTime(p.at)}</span></div>
        {p.evidence?.preview&&<blockquote>{p.evidence.preview}</blockquote>}
        {p.evidence?.sender&&<p>{statusText(lang,p.evidence.sender)}
          {p.evidence.incidentSize&&' · '+p.evidence.incidentSeconds+' s / '+p.evidence.incidentSize+' '+word(lang,issueUnit(metric))}
          {p.evidence.queueMs!=null&&' · '+t('排队 ','Queued ','Antre ')+p.evidence.queueMs+' ms'}
          {p.evidence.requestMs!=null&&' · '+t('请求 ','Request ','Permintaan ')+p.evidence.requestMs+' ms'}
          {p.evidence.httpStatus&&' · HTTP '+p.evidence.httpStatus}{p.evidence.providerCode&&' · Meta '+p.evidence.providerCode}</p>}
        {p.evidence?.eventName&&<p>{p.evidence.eventName} · {t(`尝试 ${p.evidence.attempts} 次`,`${p.evidence.attempts} attempts`,`${p.evidence.attempts} percobaan`)}</p>}
        {p.evidence?.timing&&<TimingEvidence timing={p.evidence.timing} lang={lang}/>}
        <div className="monitor-drill-row-evidence"><AdminStatus tone={p.evidence?.timing?
          (p.evidence.timing.status==='delivered'?'success':p.evidence.timing.status==='failed'?'danger':'warning'):
          metric==='receipt_late'?((p.value??0)>=receiptCritical?'danger':'warning'):tone} showDot={false}>{reason(p)}</AdminStatus>
          {p.evidence?.recovered&&<AdminStatus tone="success" showDot={false}>{t('同一来信后续已获送达回复','A later reply to the same message was delivered','Balasan berikutnya untuk pesan yang sama telah sampai')}</AdminStatus>}
          {replyWait&&<span>{p.evidence?.ownerId?t('接手人 ','Handler ','Petugas ')+p.evidence.ownerId:t('当前无人接手','No staff handler yet','Belum ada petugas')}</span>}
        </div>
        {open(p)}
      </li>)}</ol></>:
      <div className="monitor-table-wrap"><table><thead><tr><th>{t('时间','Time','Waktu')}</th><th>{t('渠道','Channel','Kanal')}</th><th>{t('依据','Evidence','Bukti')}</th><th>{t('打开记录','Open record','Buka catatan')}</th></tr></thead>
        <tbody>{list.items.map(p=><tr key={p.id}><td>{formatCrmEventTime(p.at)}</td><td>{word(lang,channels[p.channel])}</td><td data-tone={risk?tone:undefined}>{p.detail||statusText(lang,p.label)}{p.value!==undefined?' · '+p.value:''}</td>
          <td>{reviewable&&p.message?<button className="monitor-inline" onClick={()=>onReview(p)}>{t('核对问答','Review answer','Tinjau jawaban')}</button>:open(p)}</td></tr>)}</tbody></table></div>}
    </div>
  </AdminOperationLayer>;
}

const ruleLabels:Record<keyof MonitorSnapshot['rules'],Words>={
  slowSeconds:['回复偏慢（秒）','Slow reply (seconds)','Balasan lambat (detik)'],
  overdueSeconds:['回复超目标（秒）','Reply overdue (seconds)','Balasan lewat target (detik)'],
  staffWarningPercent:['人工期限临近（%）','Staff deadline used (%)','Tenggat staf terpakai (%)'],
  windowMinutes:['普通回复剩余时间（分钟）','Free-form reply time left (minutes)','Sisa waktu balasan biasa (menit)'],
  sampleMinimum:['失败率最少样本','Minimum failure-rate sample','Sampel minimum rasio gagal'],
  failureWarningPercent:['失败率提示（%）','Failure warning (%)','Peringatan kegagalan (%)'],
  failureCriticalPercent:['失败率重点预警（%）','Critical failure rate (%)','Rasio gagal kritis (%)'],
  billingMinutes:['计费分类等待（分钟）','Pricing classification wait (minutes)','Tunggu klasifikasi tarif (menit)'],
  conversionMinimum:['成交比较最少样本','Minimum conversion sample','Sampel minimum konversi'],
  conversionDropPercent:['成交率相对降幅（%）','Relative conversion decline (%)','Penurunan konversi relatif (%)'],
};
function MonitorSettings({snapshot,lang,light,onClose,onSave}:{snapshot:MonitorSnapshot;lang:CrmLanguage;light:boolean;onClose:()=>void;onSave:()=>void}){
  const t=(...w:Words)=>word(lang,w), formTitle=useId(),[values,setValues]=useState(snapshot.rules);
  const [busy,setBusy]=useState(false),[error,setError]=useState(false);
  const request=useRef<{body:string;id:string}|null>(null);
  return <AdminDialog light={light} busy={busy} onRequestClose={onClose} aria-labelledby={formTitle} className="monitor-dialog">
    <h2 id={formTitle} tabIndex={-1}>{t('站内预警规则','In-app alert rules','Aturan peringatan di aplikasi')}</h2>
    <p>{t('这些数值控制监控提示。人工处理实际期限仍以会话规则为准。','These values control monitoring signals. Staff deadlines continue to use conversation policy.','Nilai ini mengatur sinyal pemantauan. Tenggat staf mengikuti aturan percakapan.')}</p>
    <form onSubmit={async e=>{
      e.preventDefault();setError(false);setBusy(true);
      const body=JSON.stringify(values);
      if(request.current?.body!==body)request.current={body,id:crypto.randomUUID()};
      try{
        const r=await fetch(monitorApi+'/rules',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({requestId:request.current.id,revision:snapshot.revision,rules:values})});
        if(!r.ok)throw Error(String(r.status));
        onSave();onClose();
      }catch{setError(true);}finally{setBusy(false);}
    }}>
      <div className="monitor-rules">{(Object.keys(ruleLabels) as (keyof typeof ruleLabels)[]).map(key=><label key={key}>
        {word(lang,ruleLabels[key])}<input type="number" min={1} max={key.includes('Percent')?100:86400} required value={values[key]||''}
          onChange={e=>setValues(old=>({...old,[key]:Number(e.target.value)}))}/>
      </label>)}</div>
      {error&&<p role="alert">{t('未确认保存。请核对阈值顺序，或关闭后刷新当前规则。','Save was not confirmed. Check threshold order or close and refresh current rules.','Penyimpanan belum dikonfirmasi. Periksa urutan ambang atau tutup dan segarkan aturan.')}</p>}
      <footer><button className="monitor-button" type="button" onClick={onClose} disabled={busy}>{word(lang,closeLabel)}</button>
        <button className="monitor-button primary" type="submit" disabled={busy}>{t('保存规则','Save rules','Simpan aturan')}</button></footer>
    </form>
  </AdminDialog>;
}

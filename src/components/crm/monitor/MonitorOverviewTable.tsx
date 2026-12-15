import type {ReactNode} from 'react';
import {ArrowUpRight} from 'lucide-react';
import type {CrmLanguage} from '../../../utils/crmLanguage';
import type {MonitorChannel,MonitorIssue,MonitorMetric,MonitorMetricId} from '../../../utils/consultationMonitor';
import {monitorMetricTone} from '../../../utils/consultationMonitorTone';
import {metricGuide,word,type Words} from './monitorText';

const sessionUnit:Words=['会话','conversations','percakapan'];
const messageUnit:Words=['条消息','messages','pesan'];
const eventUnit:Words=['个事件','events','peristiwa'];
const currentQueueIds=new Set<MonitorMetricId>(['ai_unattended','delivery_backlog','reply_pending','reply_late','waiting_human','ai_support','staff_active',
  'staff_near_due','staff_overdue','closing_window','all_failed','meta_pending','meta_unknown']);
export function issueScope(id:MonitorMetricId):Words{
  if(id==='failure_rate')return ['近15分钟','Last 15 minutes','15 menit terakhir'];
  return currentQueueIds.has(id)?['当前队列','Current queue','Antrean saat ini']:['所选期间','Selected period','Periode pilihan'];
}
export function issueUnit(id:MonitorMetricId):Words{
  if(['meta_failed','meta_pending','meta_unknown'].includes(id))return eventUnit;
  if(id==='review_issue')return ['条抽查','reviews','tinjauan'];
  if(id==='ai_unattended'||id==='closing_window'||id==='staff_near_due'||id==='staff_overdue'||id==='all_failed')return sessionUnit;
  return messageUnit;
}

type OverviewRow={id:MonitorMetricId;unit:Words;only?:MonitorChannel};
type OverviewSection={heading:Words;rows:OverviewRow[]};

const overviewSections:OverviewSection[]=[
  {heading:['流量与来源 · 所选期间','Traffic and sources · selected period','Trafik dan sumber · periode pilihan'],rows:[
    {id:'new_threads',unit:sessionUnit},{id:'organic_web',unit:sessionUnit,only:'web'},{id:'unknown_source',unit:sessionUnit},
  ]},
  {heading:['回复进展 · 所选期间','Reply progress · selected period','Progres balasan · periode pilihan'],rows:[
    {id:'inbound',unit:messageUnit},{id:'web_completed',unit:messageUnit,only:'web'},
    {id:'web_displayed',unit:messageUnit,only:'web'},{id:'wa_sent',unit:messageUnit,only:'whatsapp'},
    {id:'wa_delivered',unit:messageUnit,only:'whatsapp'},{id:'delivery_failed',unit:messageUnit,only:'whatsapp'},
    {id:'delivery_unknown',unit:messageUnit,only:'whatsapp'},{id:'staff_unknown',unit:messageUnit,only:'whatsapp'},
    {id:'wa_inbound_late',unit:messageUnit,only:'whatsapp'},{id:'receipt_late',unit:messageUnit,only:'whatsapp'},
    {id:'receipt_wait',unit:messageUnit,only:'whatsapp'},{id:'delivery_burst',unit:messageUnit,only:'whatsapp'},
  ]},
  {heading:['接待状态 · 当前','Reception · current queue','Penerimaan · antrean saat ini'],rows:[
    {id:'ai_unattended',unit:sessionUnit,only:'whatsapp'},{id:'delivery_backlog',unit:messageUnit,only:'whatsapp'},
    {id:'reply_late',unit:messageUnit},{id:'waiting_human',unit:sessionUnit},{id:'ai_support',unit:sessionUnit},{id:'staff_active',unit:sessionUnit},
  ]},
  {heading:['咨询结果 · 所选期间','Enquiry outcomes · selected period','Hasil konsultasi · periode pilihan'],rows:[
    {id:'qualified',unit:sessionUnit},{id:'anonymous',unit:sessionUnit},{id:'linked',unit:sessionUnit},
    {id:'orders',unit:['笔订单','orders','pesanan']},
  ]},
];
const waSimulation:OverviewSection[]=[
  {heading:['模拟回复结果','Simulated reply outcomes','Hasil balasan simulasi'],rows:[
    {id:'wa_sent',unit:messageUnit,only:'whatsapp'},{id:'delivery_failed',unit:messageUnit,only:'whatsapp'},
    {id:'delivery_unknown',unit:messageUnit,only:'whatsapp'},
  ]},
];

export function MonitorOverviewTable({lang,channel,mode,metrics,issues,metricName,print,sourceLabel,showDetail}:{
  lang:CrmLanguage;channel:string;mode:string;metrics:MonitorMetric[];issues:MonitorIssue[];
  metricName:(metric:MonitorMetric,place:string)=>ReactNode;print:(metric:MonitorMetric)=>string;
  sourceLabel:(label:string)=>string;showDetail:(id:MonitorMetricId)=>void;
}){
  const t=(...words:Words)=>word(lang,words);
  const records=new Map(metrics.map(m=>[m.id,m]));
  const flags=new Set(issues.map(issue=>issue.code));
  const tone=(m:MonitorMetric)=>monitorMetricTone(m,issues);
  const source=records.get('new_threads')?.breakdown??[];
  const simulation=mode==='simulation';
  const sections=simulation?waSimulation:overviewSections;
  const formatter=new Intl.NumberFormat(lang);
  const muted=(label:string)=><span className="monitor-table-dash" title={label} aria-label={label}>—</span>;
  const cell=(m:MonitorMetric,scope:MonitorChannel,row:OverviewRow)=>{
    if((channel!=='all'&&channel!==scope)||(row.only&&row.only!==scope))return muted(t('当前不适用','Not applicable here','Tidak berlaku di sini'));
    if(m.value===null)return <span className="monitor-table-dash">{t('暂无数据','No data yet','Belum ada data')}</span>;
    const count=m.series.reduce((sum,day)=>sum+day[scope],0);
    return <span data-tone={count>0?tone(m):undefined}>{formatter.format(count)}</span>;
  };
  return <section className="monitor-block monitor-overview-table">
    <header><h2>{t('咨询会话全貌','Consultation at a glance','Gambaran konsultasi')}</h2>
      <p>{simulation?t('仅显示模拟回复记录。','Showing simulated reply records.','Menampilkan catatan balasan simulasi.'):
        t('沿着从来信到报名的过程查看。接待状态显示当前积压，其余按所选期间统计。','Follow enquiries from first contact to enrollment. Reception is current. Other counts use the selected period.','Ikuti konsultasi hingga pendaftaran. Penerimaan memakai antrean saat ini. Angka lain mengikuti periode pilihan.')}</p>
    </header>
    {!simulation&&source.length>0&&<div className="monitor-overview-sources">
      <strong>{t('新会话来源','New conversation sources','Sumber percakapan baru')}</strong>
      <ul>{source.map(item=><li key={item.label} data-tone={item.count>0&&item.label==='unknown_source'?'warning':undefined}>
        <span>{sourceLabel(item.label)}</span> <b>{formatter.format(item.count)}</b>
      </li>)}</ul>
    </div>}
    <div className="monitor-table-wrap"><table>
      <thead><tr><th scope="col">{t('指标','Metric','Metrik')}</th><th scope="col">{t('合计','Total','Total')}</th>
        <th scope="col">{t('官网Chat','Website Chat','Chat situs')}</th><th scope="col">WhatsApp</th>
        <th scope="col">{t('查看','Review','Lihat')}</th></tr></thead>
      {sections.map(({heading,rows})=>{
        const visible=rows.flatMap(row=>{const m=records.get(row.id);return m?[{row,m}]:[];});
        if(!visible.length)return null;
        return <tbody key={heading[0]} aria-label={word(lang,heading)}>
          <tr className="monitor-overview-section"><th colSpan={5} scope="rowgroup">{word(lang,heading)}</th></tr>
          {visible.map(({row,m})=><tr key={row.id}>
            <th scope="row">{metricName(m,'overview-table')}<small>{word(lang,row.unit)}</small></th>
            <td><strong data-tone={tone(m)}>{print(m)}</strong></td><td>{cell(m,'web',row)}</td><td>{cell(m,'whatsapp',row)}</td>
            <td>{m.value!==null&&m.value>0&&<button type="button" className="monitor-inline"
              aria-label={t('查看明细','View records','Lihat catatan')+' · '+word(lang,metricGuide[row.id].title)}
              onClick={()=>showDetail(row.id)}>{flags.has(row.id)?t('异常','Issues','Masalah'):t('明细','Records','Catatan')} <ArrowUpRight size={13}/></button>}</td>
          </tr>)}
        </tbody>;
      })}
    </table></div>
  </section>;
}

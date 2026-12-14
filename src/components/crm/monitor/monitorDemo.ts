import {type ReplyTiming,summarizeTimings} from '../../../utils/whatsappTiming';
import {conversionDayMs as day,conversionHasTrackedProgress,conversionLevels,conversionStages,conversionThreadKey,type ConversionEvidence,
  type ConversionRisk,type ConversionSnapshot,type ConversionStage,type ConversionThread,type ConversionView} from '../../../utils/consultationConversion';
import {monitorGroups,monitorMetricGroups,monitorMetricIds,type MonitorChannel,type MonitorGroup,type MonitorMetricId,
  type MonitorPoint,type MonitorSnapshot,type MonitorTopic} from '../../../utils/consultationMonitor';
import type {CrmLanguage} from '../../../utils/crmLanguage';
import {word,type Words} from './monitorText';

const hour=3600000, wib=7*hour;
const displayDay=(timestamp:number)=>new Date(timestamp+wib).toISOString().slice(0,10);
const iso=(timestamp:number)=>new Date(timestamp).toISOString();

function sampleDays(snapshot:MonitorSnapshot){
  const from=Date.parse(snapshot.from),end=Date.parse(snapshot.to);
  const days=Array.from({length:Math.ceil((end-from)/day)},(_,i)=>from+i*day);
  return {days,now:Math.min(Date.parse(snapshot.asOf),end-1)};
}

const demoVolumes=[0,2,-1,1,3,1,-1,0,2,-1,3,2,-1,0];
const samples:readonly [ConversionStage,ConversionStage,ConversionRisk][]=[
  ['unqualified','unqualified','normal'],['anonymous','anonymous','support'],
  ['linked','linked','staff'],['order','order','support'],
  ['paid','paid','normal'],['closed','paid','normal'],['unknown','unknown','support'],
  ['paid','order','staff'],['linked','unknown','urgent'],
  ['missing_v3','missing_v3','support'],['not_qualified','not_qualified','normal'],
];

export function makeMonitorDemoConversion(snapshot:MonitorSnapshot,lang:CrmLanguage):ConversionSnapshot {
  const {days,now}=sampleDays(snapshot);
  const compact=snapshot.environment==='test';
  const owners={'demo-support':word(lang,['模拟接待员 A','Demo staff A','Staf simulasi A']),
    'demo-staff':word(lang,['模拟接待员 B','Demo staff B','Staf simulasi B'])};
  const threads:ConversionThread[]=days.flatMap((date,offset)=>{
    return samples.flatMap(([current,seven,risk],scenario)=>{
      const fluctuation=scenario%3===offset%3?demoVolumes[offset%demoVolumes.length]:0;
      // Pair adjacent days so the smaller company test sample covers every stage on both channels.
      const dayPair=Math.floor(offset/2);
      if(compact&&(dayPair+scenario)%2!==0)return [];
      const copies=compact?1:Math.max(1,1+(offset+scenario*2)%3+fluctuation);
      return Array.from({length:copies},(_,index)=>{
        const copy=compact?(dayPair+scenario)%3:index;
        const first=Math.min(now,date+((scenario*3+offset)%20+1)*hour+copy*120_000);
        const lagHours=(scenario*11+copy*5+offset*5)%(scenario%3===0?22:scenario%3===1?108:190);
        const last=Math.min(now,first+(lagHours>6?lagHours:0)*hour);
        const outbound=scenario%3!==0?Math.min(now,last+(4+copy*3+scenario%4)*hour):undefined;
        const level=conversionLevels[(scenario+offset+copy)%6];
        const channel:MonitorChannel=(offset+copy+scenario)%2===0?'web':'whatsapp';
        const observing=now-first<7*day;
        const base=channel==='web'?'web':'whatsapp';
        const source=base==='web'?(['meta_chat','organic','unknown'] as const)[scenario%3]:
          (['meta_direct','web_handoff','organic'] as const)[scenario%3];
        const due=[920_000,2_376_000,2_760_000][(offset+scenario+copy)%3];
        const receipt=current==='paid'||current==='closed'?due:copy%2===0?0:due/2;
        const order=['paid','closed','order'].includes(current)?{due,received:receipt}:undefined;
        const lateOrder=!!order&&current==='order'&&!observing&&copy===2;
        const orderAmounts=order?{current:order,seven:lateOrder?{...order,afterWindow:true as const}:order}:undefined;
        const shared=scenario===4&&copy<2;
        const person=(offset+scenario+(shared?0:copy))%4;
        const displayIdentity=['linked','order','paid','closed'].includes(current)?{
          name:person===3?undefined:['Nadia Visa','Bagas Putra','Ayu Lestari'][person],
          contact:person%2===0?'WhatsApp ····1250':'n•••@example.test',
        }:undefined;
        return {id:`demo-${offset}-${scenario}-${copy}`,channel,day:displayDay(date),first,orderAmounts,displayIdentity,
          last,outbound,recent:last<now-7*day?0:1+(offset*3+scenario*5+copy)%25,
          levels:scenario===6?[]:scenario===4&&copy===0?[level,conversionLevels[(scenario+offset+1)%6]]:[level],
          group:shared?`demo-confirmed-${offset}`:`demo-${base}-${offset}-${scenario}-${copy}`,
          stages:{current,seven:lateOrder?'linked':observing?current:seven},observing,source,
          sourcePath:source==='web_handoff'?(scenario%2?'/chat':'/enrollment'):undefined,
          number:channel==='whatsapp'?(offset%4===0?'4821':'1317'):undefined,
          owner:scenario%3===0?undefined:scenario%2?'demo-support':'demo-staff',risk};
      });
    });
  });
  return {now,days:days.map(displayDay),threads,finance:true,owners};
}

const counts:Record<MonitorMetricId,number|null>={
  new_threads:0,known_source:0,meta_direct:0,organic_web:0,via_website:0,unknown_source:0,inbound:0,
  web_completed:54,web_displayed:49,wa_sent:62,wa_delivered:56,reply_pending:4,reply_late:3,delivery_failed:2,
  wa_first:6,wa_ad_first:4,wa_inbound_late:2,receipt_late:2,
  staff_unknown:3,delivery_burst:3,receipt_wait:6,delivery_backlog:0,ai_unattended:1,delivery_unknown:4,reply_coverage:84,waiting_human:5,ai_support:7,staff_active:9,staff_near_due:3,
  staff_overdue:2,closing_window:3,calls:112,fallback:12,call_failed:11,all_failed:4,p50:5.6,p95:24.2,
  failure_rate:18,review_samples:16,priority_samples:8,review_pass:11,review_issue:3,review_uncertain:2,
  qualified:0,anonymous:0,linked:0,reachable:24,followup:12,declined:5,identity_pending:6,
  orders:0,awaiting:0,paid:0,paid_7d:0,conversion_drop:38,attributed_orders:27,meta_accepted:22,meta_blocked:4,
  meta_failed:2,meta_pending:3,meta_unknown:2,meta_retries:7,meta_processed:null,meta_attributed:null,
  tokens:32800,billable:18,free:35,billing_missing:3,
};
const risk:Partial<Record<MonitorMetricId,'warning'|'danger'>>={
  wa_inbound_late:'danger',receipt_late:'warning',reply_pending:'warning',reply_late:'danger',delivery_failed:'danger',delivery_burst:'danger',ai_unattended:'danger',delivery_unknown:'warning',
  staff_near_due:'warning',staff_overdue:'danger',closing_window:'warning',all_failed:'danger',
  failure_rate:'danger',review_issue:'warning',conversion_drop:'warning',meta_failed:'danger',
  meta_pending:'warning',meta_unknown:'warning',billing_missing:'warning',
};
const webOnly=new Set<MonitorMetricId>(['organic_web','web_completed','web_displayed']);
const exampleTimings:ReplyTiming[]=[.8,1.2,12,41,.4,1].map((arrival,i)=>{
  const reply=arrival+4+i;
  return {ad:i<4,status:i===1||i===3?'waiting':'delivered',seconds:{arrival,processing:4+i,beforeAi:1,generation:3+i,reply,prepare:.2,dispatch:.3,request:.5,
    ...((i!==1&&i!==3)&&{total:Math.ceil(reply+2),delivery:Math.ceil(reply+2)-reply-.5})}};
});
const waOnly=new Set<MonitorMetricId>(['wa_first','wa_ad_first','wa_inbound_late','receipt_late','ai_unattended','delivery_burst','delivery_backlog','staff_unknown','receipt_wait','meta_direct','via_website','wa_sent','wa_delivered','delivery_failed','delivery_unknown',
  'closing_window','billable','free','billing_missing']);
const categories:Partial<Record<MonitorMetricId,string>>={
  delivery_failed:'provider_rejected',delivery_unknown:'provider_result_unknown',delivery_burst:'provider_result_unknown',staff_unknown:'provider_result_unknown',receipt_wait:'wa_sent_pending',ai_unattended:'provider_result_unknown',reply_late:'reply_queued',
  reply_pending:'reply_queued',call_failed:'provider_timeout',all_failed:'ai_failure',review_issue:'facts',
  meta_failed:'whatsapp_dataset_missing',meta_blocked:'matching_information_missing',billing_missing:'pricing_receipt_missing',
  awaiting:'partial',unknown_source:'unknown_source',meta_pending:'awaiting_reply',identity_pending:'unverified_contact_matches_existing',
};
const groupFor=(id:MonitorMetricId)=>Object.keys(monitorMetricGroups).find(key=>
  (monitorMetricGroups[key as MonitorGroup] as readonly string[]).includes(id)) as MonitorGroup;

export function makeMonitorDemo(snapshot:MonitorSnapshot,topic:MonitorTopic,channel:string,conversion:ConversionSnapshot):MonitorSnapshot {
  const {days,now}=sampleDays(snapshot);
  const cohort=conversion.threads.filter(row=>channel==='all'||row.channel===channel);
  const operators:Partial<Record<MonitorMetricId,(row:ConversionThread)=>boolean>>={
    new_threads:()=>true,known_source:r=>r.source!=='unknown',unknown_source:r=>r.source==='unknown',
    meta_direct:r=>r.source==='meta_direct',organic_web:r=>r.channel==='web'&&r.source==='organic',
    via_website:r=>r.source==='web_handoff',qualified:r=>conversionHasTrackedProgress(r.stages.current),
    linked:r=>conversionHasTrackedProgress(r.stages.current)&&!['anonymous','unknown'].includes(r.stages.current),
    anonymous:r=>r.stages.current==='anonymous',orders:r=>['order','paid','closed'].includes(r.stages.current),
    awaiting:r=>r.stages.current==='order',paid:r=>r.stages.current==='paid',
  };
  const ids=topic==='overview'?monitorMetricIds:monitorGroups[topic].flatMap(group=>monitorMetricGroups[group]) as MonitorMetricId[];
  const issues:MonitorSnapshot['issues']=[];
  const metrics=ids.map(id=>{
    const filter=operators[id];
    const eligibleChannel=webOnly.has(id)?'web':waOnly.has(id)?'whatsapp':undefined;
    const samples=filter?cohort.filter(filter):[];
    const usesSelectedChannel=!eligibleChannel||channel==='all'||eligibleChannel===channel;
    const mature=cohort.filter(row=>!row.observing);
    let value=filter?samples.length:usesSelectedChannel?counts[id]:0;
    let numerator: number|undefined,denominator: number|undefined;
    if(id==='inbound')value=cohort.reduce((sum,row)=>sum+1+row.recent,0);
    if(id==='paid_7d'){
      numerator=mature.filter(row=>row.stages.seven==='paid').length;
      denominator=mature.length;
      value=denominator?Math.round(1000*numerator/denominator)/10:null;
    }else if(id==='reply_coverage'){
      numerator=84;denominator=100;
    }else if(id==='failure_rate'){
      numerator=9;denominator=50;
    }else if(id==='conversion_drop'){
      numerator=45;denominator=50;
    }
    const unit=id==='tokens'?'tokens' as const:id==='p50'||id==='p95'?'seconds' as const:denominator!==undefined?'percent' as const:'count' as const;
    const series=days.map((date,index)=>{
      const day=displayDay(date);
      if(id==='inbound'){
        const count=(channel:MonitorChannel)=>cohort.filter(row=>row.channel===channel).reduce((sum,row)=>
          sum+Number(row.day===day)+(displayDay(row.last)===day?row.recent:0),0);
        return {date:day,web:count('web'),whatsapp:count('whatsapp')};
      }
      if(filter)return {date:day,web:samples.filter(row=>row.day===day&&row.channel==='web').length,
        whatsapp:samples.filter(row=>row.day===day&&row.channel==='whatsapp').length};
      const total=value!==null&&unit!=='percent'&&unit!=='seconds'?Math.floor((index+1)*value/days.length)-Math.floor(index*value/days.length):0;
      const web=channel==='whatsapp'||eligibleChannel==='whatsapp'?0:channel==='web'||eligibleChannel==='web'?total:Math.round(total/2);
      return {date:day,web,whatsapp:total-web};
    });
    const category=categories[id],severity=risk[id];
    if(severity&&value&&value>0)issues.push({code:id,group:groupFor(id),metric:id==='conversion_drop'?'orders':id,
      severity,...(id==='delivery_burst'?{incidents:1}:{}),oldest:iso(now-27*60000),count:unit==='percent'?numerator??0:value});
    const timings=(id==='wa_first'||id==='wa_ad_first')&&value?summarizeTimings(exampleTimings.slice(0,value)):undefined;
    return {id,timings,value,unit,numerator,denominator,series,breakdown:category&&value?[{label:category,count:value}]:[]};
  });
  issues.sort((a,b)=>Number(b.severity==='danger')-Number(a.severity==='danger')||b.count-a.count);
  return {...snapshot,metrics,issues,canConfigure:false,canReview:false};
}

export function demoMonitorPoint(metric:MonitorMetricId,lang:CrmLanguage,at:string,channel:string,value:number){
  const name=word(lang,['模拟会话 · 课程咨询','Demo conversation · course enquiry','Percakapan simulasi · konsultasi kelas']);
  const preview:Words=metric==='meta_failed'?['模拟平台回执：关联的数据集暂不可用。','Demo receipt: the linked dataset is unavailable.','Tanda terima simulasi: dataset tertaut tidak tersedia.']:
    metric==='delivery_failed'?['模拟回执：这条课程回复未送达。','Demo receipt: the course reply was not delivered.','Tanda terima simulasi: balasan kelas tidak terkirim.']:
    ['您好，请问最近的 HSK 1 周末班几点上课？','Hello, when does the next weekend HSK 1 class meet?','Halo, pukul berapa kelas akhir pekan HSK 1 berikutnya?'];
  const point:MonitorPoint={id:'demo-point',thread:'demo-thread',channel:channel==='web'?'web':'whatsapp',at,
    label:categories[metric],detail:word(lang,preview),simulated:true,
    evidence:{name,preview:word(lang,preview),waitTarget:180,eventName:metric==='meta_failed'?'LeadSubmitted':undefined,attempts:2,businessPhoneLast4:'4821'}};
  if(['wa_first','wa_ad_first','wa_inbound_late','receipt_late'].includes(metric)){
    const items=exampleTimings.filter(t=>metric==='wa_inbound_late'?(t.seconds.arrival??0)>=10:metric==='receipt_late'?t.status==='waiting':true)
      .slice(0,value).map((timing,i)=>({...point,id:'example-'+i,thread:'example-'+i,detail:undefined,value:metric==='receipt_late'?91+i:timing.seconds.arrival,
        label:metric==='receipt_late'?'wa_sent_pending':undefined,evidence:{...point.evidence!,name:name+' '+(i+1),timing:metric==='receipt_late'?undefined:timing}}));
    return {items,threads:value,total:value,page:1,limit:25,breakdown:[]};
  }
  if(['reply_late','reply_pending'].includes(metric)){point.value=metric==='reply_late'?248:98;point.detail=undefined;}
  if(['delivery_unknown','delivery_burst','staff_unknown','receipt_wait','ai_unattended'].includes(metric)){
    const items:MonitorPoint[]=Array.from({length:value},(_,i)=>({...point,id:'sample-'+i,thread:'sample-thread-'+i,
      at:iso(Date.parse(at)-[0,34,68,600,610,620][i]*1000),value:metric==='ai_unattended'?600:undefined,
      evidence:{name:name+' '+(i+1),preview:word(lang,['我帮您核对周末班的具体时间。','Let me check the weekend schedule.','Saya cek jadwal akhir pekan.']),
        sender:metric==='ai_unattended'||i>=3?'ai':'staff',businessPhoneLast4:'0001',queueMs:20+i,requestMs:410+i*50,
        ...(metric==='delivery_burst'?{incidentSize:3,incidentSeconds:68}:{})}}));
    return {items,threads:value,total:value,page:1,limit:25,breakdown:[]};
  }
  return {items:[point],threads:1,total:Math.min(1,value),page:1,limit:25,breakdown:[]};
}

export function demoConversionEvidence(row:ConversionThread,lang:CrmLanguage,view:ConversionView='current'):ConversionEvidence{
  const current=row.stages.current;
  const amounts=row.orderAmounts?.[view];
  return {name:word(lang,['模拟客户','Demo customer','Pelanggan simulasi'])+' · '+conversionThreadKey(row.channel,row.id),
    question:word(lang,['我想看看 HSK 1 周末班，有什么班型和时间？','I’m looking for an HSK 1 weekend class. What formats and times are available?','Saya mencari kelas HSK 1 akhir pekan. Apa format dan jadwal yang tersedia?']),
    reason:row.risk==='urgent'?word(lang,['模拟逾期：还没有收到人工回复。','Demo overdue: a staff reply is still missing.','Simulasi terlambat: balasan staf belum ada.']):
      row.risk==='support'?word(lang,['模拟待核查：周末班时间仍需确认。','Demo review: the weekend schedule needs confirmation.','Simulasi tinjauan: jadwal akhir pekan perlu dikonfirmasi.']):undefined,
    order:amounts?{id:'demo-order-'+row.id,amounts,state:current==='paid'?'paid':current==='closed'?'refunded':
      amounts.received>0?'partial':'awaiting_payment'}:undefined};
}

export function allDemoStages(conversion:ConversionSnapshot){
  return conversionStages.every(stage=>conversion.threads.some(row=>row.stages.current===stage));
}

/**
 * Business operational metrics (`uper.*`), read from the database when Prometheus scrapes.
 *
 * - States (queues, quotas, backlogs, intake, data freshness) are observable gauges.
 * - Totals (deliveries, replies, orders, payments, promotion opens) are observable counters over
 *   all-time database counts, so a restart never resets them and `increase()` stays exact.
 * Reads are cached for 60 s and every collector is isolated: a failing query keeps its last values
 * and increments `uper.metrics.collect.errors{collector}`. Labels are bounded (channel, result,
 * sender mailbox, pool, campaign code, model); no customer data is ever a label.
 * Business reporting (counts per day, year-over-year) uses the rpt_ views, not these metrics.
 */
import type {Attributes,BatchObservableResult,Counter,Meter,Observable} from '@opentelemetry/api';
import {onMeter} from './telemetry.ts';
import {pool,tx,databaseConfigured} from '../portal/store.ts';
import {readEnrollmentMailHealth,type EnrollmentMailHealth} from '../portal/enrollmentMail.ts';
import {readEnrollmentFinancePendingSummary} from '../portal/enrollmentFinanceWorklist.ts';
import {enrollmentReadiness} from '../portal/enrollmentApplication.ts';
import {trafficEnvironment} from '../portal/operationsDashboardTraffic.ts';
import {readMetaSyncSettings,readMetaSyncStatus} from '../portal/metaAdsSpend.ts';
import {workerHeartbeat} from '../portal/worker.ts';

type Client={query:(sql:string,params?:unknown[])=>Promise<{rows:any[]}>};
type Point={value:number;attributes?:Attributes};

const day=86_400_000;
const seconds=(from:string|null|undefined,now:number)=>{
  const at=from?Date.parse(from):NaN;
  return Number.isFinite(at)?Math.max(0,(now-at)/1000):undefined;
};
/** Code-defined values only; anything unexpected is folded into `other` so labels stay bounded. */
const boundedLabel=(value:unknown)=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:@-]{0,79}$/.test(value)?value:'other';
const portalEnvironment=()=>process.env.PORTAL_ENV||'unconfigured';

/** Everything one scrape reports; each part is undefined when its collector failed and has no earlier value. */
export type OperationalState={
  mail?:EnrollmentMailHealth;
  notifications?:{channel:string;overdue:number;oldestDueAt:string|null;stuck:number}[];
  notificationTotals?:{channel:string;result:string;total:number}[];
  outbox?:{pending:number;oldestAt:string|null};
  finance?:{pending:number;oldestAt:string|null};
  intake?:{open:boolean;enabled:boolean};
  sync?:{source:string;through:string|null}[];
  meta?:{enabled:boolean;lastSuccessAt:string|null};
  promotionOpens?:{campaign:string;total:number}[];
  chat?:{outcome:string;total:number}[];
  ai?:{model:string;result:string;total:number}[];
  orders?:{entry:string;total:number}[];
  paymentsConfirmed?:number;
};
type Collectors={[K in keyof OperationalState]-?:(c:Client,now:number)=>Promise<OperationalState[K]>};

export const collectors:Collectors={
  mail:(c,now)=>readEnrollmentMailHealth(c,now),
  notifications:async c=>(await c.query(`SELECT channel,
      COUNT(CASE WHEN state='pending' AND due_at<=UTC_TIMESTAMP(6) THEN 1 END) AS overdue,
      DATE_FORMAT(MIN(CASE WHEN state='pending' AND due_at<=UTC_TIMESTAMP(6) THEN due_at END),'%Y-%m-%dT%H:%i:%s.%fZ') AS oldest,
      COUNT(CASE WHEN state='sending' AND lease_until<UTC_TIMESTAMP(6) THEN 1 END) AS stuck
    FROM notification_jobs WHERE state IN ('pending','sending') GROUP BY channel`)).rows
    .map(row=>({channel:boundedLabel(row.channel),overdue:Number(row.overdue),oldestDueAt:row.oldest??null,stuck:Number(row.stuck)})),
  notificationTotals:async c=>(await c.query(`SELECT channel,state,COUNT(*) AS total FROM notification_jobs
    WHERE state IN ('accepted','failed','unknown','cancelled','simulated') GROUP BY channel,state`)).rows
    .map(row=>({channel:boundedLabel(row.channel),result:boundedLabel(row.state),total:Number(row.total)})),
  outbox:async c=>{
    const {rows:[row]}=await c.query(`SELECT COUNT(*) AS pending,DATE_FORMAT(MIN(created_at),'%Y-%m-%dT%H:%i:%s.%fZ') AS oldest
      FROM outbox WHERE processed_at IS NULL`);
    return {pending:Number(row?.pending??0),oldestAt:row?.oldest??null};
  },
  finance:async c=>{
    const {pending,oldest}=await readEnrollmentFinancePendingSummary(c);
    return {pending,oldestAt:oldest};
  },
  // Readiness briefly holds the shared enrollment settings lock, so it runs in its own short transaction.
  intake:async()=>{
    const {accepting,servicing,reasons}=await tx((c:Client)=>enrollmentReadiness(c as any));
    return {open:accepting,enabled:servicing&&!reasons.includes('enrollment_closed')};
  },
  sync:async c=>{
    const analytics=trafficEnvironment(process.env.PORTAL_ENV);
    const prefixes={ga_traffic:`ga_traffic_v1:${analytics}:`,ga_funnel:`ga_enrollment_funnel_v1:${analytics}:`};
    const result=[];
    for(const [source,prefix] of Object.entries(prefixes)){
      const {rows:[row]}=await c.query('SELECT MAX(id) AS latest FROM portal_settings WHERE id LIKE :p1',[prefix+'%']);
      const through=typeof row?.latest==='string'?row.latest.slice(prefix.length):null;
      result.push({source,through:through&&/^\d{4}-\d{2}-\d{2}$/.test(through)?through:null});
    }
    return result;
  },
  meta:async c=>{
    const environment=portalEnvironment();
    if(environment!=='dev'&&environment!=='test'&&environment!=='prod')return {enabled:false,lastSuccessAt:null};
    const [settings,status]=await Promise.all([readMetaSyncSettings(c as any,environment),readMetaSyncStatus(c as any,environment)]);
    return {enabled:Boolean(settings.enabled),lastSuccessAt:status.lastSuccessAt??null};
  },
  promotionOpens:async c=>(await c.query(`SELECT code,
      COALESCE(CAST(config->>'$.stats.impressions' AS UNSIGNED),0) AS opens FROM trial_campaigns`)).rows
    .map(row=>({campaign:boundedLabel(row.code),total:Number(row.opens)})),
  chat:async c=>(await c.query(`SELECT status,COUNT(*) AS total FROM messages
    WHERE role='assistant' AND status IN ('completed','failed') GROUP BY status`)).rows
    .map(row=>({outcome:boundedLabel(row.status),total:Number(row.total)})),
  ai:async c=>(await c.query(`SELECT model,CASE WHEN error IS NULL THEN 'success' ELSE 'error' END AS result,COUNT(*) AS total
    FROM ai_attempts GROUP BY model,result`)).rows
    .map(row=>({model:boundedLabel(row.model),result:boundedLabel(row.result),total:Number(row.total)})),
  // Same entry as the CRM dashboard: chat and WhatsApp hand-offs override the landing entry.
  orders:async c=>(await c.query(`SELECT CASE WHEN a.attribution->>'$.via' IN ('ai_chat','whatsapp') THEN a.attribution->>'$.via'
      ELSE COALESCE(NULLIF(a.attribution->>'$.entry','null'),'unknown') END AS entry,COUNT(*) AS total
    FROM enrollment_orders o LEFT JOIN enrollment_record_attribution a ON a.kind='order' AND a.record_id=o.id GROUP BY entry`)).rows
    .map(row=>({entry:boundedLabel(row.entry),total:Number(row.total)})),
  paymentsConfirmed:async c=>{
    const {rows:[row]}=await c.query(`SELECT COUNT(DISTINCT subject_id) AS total FROM enrollment_notification_receipts
      WHERE channel='email' AND kind IN ('payment_confirmed','payment_and_opening')`);
    return Number(row?.total??0);
  },
};

let errors:Counter|undefined;
let state:OperationalState={};
let refreshedAt=0;
let refreshing:Promise<void>|undefined;
const maxAge=60_000;

/** Refresh every collector that is older than a minute; failures keep the previous value. */
export async function readOperationalState(now=Date.now(),client:Client=pool):Promise<OperationalState>{
  if(!databaseConfigured()&&client===pool)return state;
  if(now-refreshedAt<maxAge)return state;
  refreshing??=(async()=>{
    const next:OperationalState={...state};
    await Promise.all((Object.keys(collectors) as (keyof Collectors)[]).map(async name=>{
      try{(next as Record<string,unknown>)[name]=await collectors[name](client,now);}
      catch{errors?.add(1,{collector:name});}
    }));
    state=next;
    refreshedAt=now;
  })().finally(()=>{refreshing=undefined;});
  await refreshing;
  return state;
}
/** Tests reset the cache between cases. */
export function resetOperationalState(){state={};refreshedAt=0;refreshing=undefined;}

/**
 * Known label values are reported as 0 before their first event. Prometheus cannot see the first
 * increment of a counter series that did not exist yet, so without these a first failure would never
 * raise an increase()-based alert.
 */
export const knownLabels={
  notificationChannels:['inapp','lark'],
  notificationResults:['accepted','failed','unknown','cancelled','simulated'],
  mailResults:['accepted','rejected','unknown','simulated'],
  chatOutcomes:['completed','failed'],
};
const withZeros=<T extends {total:number}>(rows:T[],keys:Record<string,string[]>,key:(row:T)=>Record<string,string>)=>{
  const seen=new Map(rows.map(row=>[JSON.stringify(key(row)),row.total]));
  const names=Object.keys(keys);
  let combos:Record<string,string>[]=[{}];
  for(const name of names)combos=combos.flatMap(combo=>keys[name].map(value=>({...combo,[name]:value})));
  for(const row of rows){const k=key(row);if(!combos.some(c=>JSON.stringify(c)===JSON.stringify(k)))combos.push(k);}
  return combos.map(attributes=>({attributes,value:seen.get(JSON.stringify(attributes))??0}));
};

/** Translate one state into metric points; pure, so the mapping is tested without a database. */
export function operationalPoints(s:OperationalState,now:number){
  const points:Record<string,Point[]>={};
  const add=(name:string,value:number|undefined|null,attributes?:Attributes)=>{
    if(value===undefined||value===null||!Number.isFinite(value))return;
    (points[name]??=[]).push({value,attributes});
  };
  if(s.mail){
    add('uper.mail.queue.messages',s.mail.queue.count);
    add('uper.mail.queue.age',s.mail.queue.count?seconds(s.mail.queue.oldestAt,now):0);
    add('uper.mail.delivery.enabled',Number(s.mail.enabled&&s.mail.mode!=='disabled'),{mode:s.mail.mode});
    for(const account of s.mail.accounts.filter(item=>item.enabled&&item.inPool)){
      for(const period of ['daily','external','monthly'] as const){
        const {used,limit}=account[period];
        add('uper.mail.quota.used',used,{account:account.address,period});
        add('uper.mail.quota.limit',limit,{account:account.address,period});
      }
    }
    for(const item of s.mail.pools.filter(entry=>entry.enabled)){
      add('uper.mail.pool.used',item.daily.used,{pool:item.id,kind:'messages'});
      add('uper.mail.pool.limit',item.daily.limit,{pool:item.id,kind:'messages'});
      add('uper.mail.pool.used',item.recipients.used,{pool:item.id,kind:'recipients'});
      add('uper.mail.pool.limit',item.recipients.limit,{pool:item.id,kind:'recipients'});
    }
    for(const result of new Set([...knownLabels.mailResults,...Object.keys(s.mail.deliveries)]))
      add('uper.mail.deliveries',s.mail.deliveries[result]??0,{result});
  }
  if(s.notifications){
    const byChannel=new Map(s.notifications.map(row=>[row.channel,row]));
    for(const channel of new Set([...knownLabels.notificationChannels,...byChannel.keys()])){
      const row=byChannel.get(channel)??{channel,overdue:0,oldestDueAt:null,stuck:0};
      add('uper.notification.overdue.jobs',row.overdue,{channel});
      add('uper.notification.overdue.age',row.overdue?seconds(row.oldestDueAt,now):0,{channel});
      add('uper.notification.stuck.jobs',row.stuck,{channel});
    }
  }
  if(s.notificationTotals){
    const channels=[...new Set([...knownLabels.notificationChannels,...s.notificationTotals.map(row=>row.channel)])];
    for(const point of withZeros(s.notificationTotals,{channel:channels,result:knownLabels.notificationResults},row=>({channel:row.channel,result:row.result})))
      add('uper.notification.deliveries',point.value,point.attributes);
  }
  if(s.outbox){
    add('uper.outbox.pending.events',s.outbox.pending);
    add('uper.outbox.age',s.outbox.pending?seconds(s.outbox.oldestAt,now):0);
  }
  if(s.finance){
    add('uper.finance.review.pending',s.finance.pending);
    add('uper.finance.review.age',s.finance.pending?seconds(s.finance.oldestAt,now):0);
  }
  if(s.intake){
    add('uper.enrollment.intake.open',Number(s.intake.open));
    add('uper.enrollment.enabled',Number(s.intake.enabled));
  }
  // Freshness counts from the end of the newest covered Jakarta day.
  for(const row of s.sync??[])
    add('uper.data_sync.age',row.through?Math.max(0,(now-(Date.parse(row.through+'T00:00:00+07:00')+day))/1000):undefined,{source:row.source});
  if(s.meta?.enabled)add('uper.data_sync.age',seconds(s.meta.lastSuccessAt,now),{source:'meta_spend'});
  for(const row of s.promotionOpens??[])add('uper.promotion.opens',row.total,{campaign:row.campaign});
  if(s.chat)for(const point of withZeros(s.chat,{outcome:knownLabels.chatOutcomes},row=>({outcome:row.outcome})))
    add('uper.chat.replies',point.value,point.attributes);
  for(const row of s.ai??[])add('uper.ai.requests',row.total,{model:row.model,result:row.result});
  for(const row of s.orders??[])add('uper.enrollment.orders',row.total,{entry:row.entry});
  add('uper.enrollment.payments.confirmed',s.paymentsConfirmed);
  const heartbeat=workerHeartbeat();
  if(heartbeat!==null)add('uper.worker.heartbeat.timestamp',heartbeat/1000);
  return points;
}

/** Instrument definitions: OpenTelemetry name, kind, unit and description. */
export const operationalInstruments:[name:string,kind:'gauge'|'counter',unit:string,description:string][]=[
  ['uper.mail.queue.messages','gauge','{message}','Enrollment mail waiting in the queue'],
  ['uper.mail.queue.age','gauge','s','Age of the oldest queued enrollment mail'],
  ['uper.mail.delivery.enabled','gauge','1','1 when enrollment mail delivery is enabled, labelled with its mode'],
  ['uper.mail.quota.used','gauge','{message}','Sender mailbox usage in the current day or month'],
  ['uper.mail.quota.limit','gauge','{message}','Sender mailbox limit saved in the mail settings'],
  ['uper.mail.pool.used','gauge','{message}','Mail pool usage today'],
  ['uper.mail.pool.limit','gauge','{message}','Mail pool daily limit saved in the mail settings'],
  ['uper.mail.deliveries','counter','{message}','Finished enrollment mail attempts by result'],
  ['uper.notification.overdue.jobs','gauge','{job}','Notification jobs due but not sent'],
  ['uper.notification.overdue.age','gauge','s','How long the oldest due notification has waited'],
  ['uper.notification.stuck.jobs','gauge','{job}','Notification jobs left sending after their lease expired'],
  ['uper.notification.deliveries','counter','{job}','Finished notification jobs by channel and result'],
  ['uper.outbox.pending.events','gauge','{event}','Business events not yet processed by the worker'],
  ['uper.outbox.age','gauge','s','Age of the oldest unprocessed business event'],
  ['uper.finance.review.pending','gauge','{proof}','Payment proofs waiting for review'],
  ['uper.finance.review.age','gauge','s','How long the oldest payment proof has waited'],
  ['uper.enrollment.intake.open','gauge','1','1 when new enrollments are accepted'],
  ['uper.enrollment.enabled','gauge','1','1 when enrollment is switched on in the settings'],
  ['uper.data_sync.age','gauge','s','Time since the newest synced external data'],
  ['uper.promotion.opens','counter','{open}','Verified promotion link opens'],
  ['uper.chat.replies','counter','{reply}','AI consultation replies by outcome'],
  ['uper.ai.requests','counter','{request}','AI provider requests by model and result'],
  ['uper.enrollment.orders','counter','{order}','Enrollment orders by entry'],
  ['uper.enrollment.payments.confirmed','counter','{order}','Orders with a confirmed payment'],
  ['uper.worker.heartbeat.timestamp','gauge','s','Unix time of the last completed worker tick'],
];

onMeter((meter:Meter)=>{
  errors=meter.createCounter('uper.metrics.collect.errors',{description:'Failed business metric collections by collector'});
  // Export every collector at 0 so increase() also counts a collector's first failure.
  for(const collector of Object.keys(collectors))errors.add(0,{collector});
  const instruments=new Map<string,Observable>(operationalInstruments.map(([name,kind,unit,description])=>
    [name,kind==='counter'?meter.createObservableCounter(name,{unit,description}):meter.createObservableGauge(name,{unit,description})]));
  meter.addBatchObservableCallback(async (result:BatchObservableResult)=>{
    const now=Date.now();
    const points=operationalPoints(await readOperationalState(now),now);
    for(const [name,values] of Object.entries(points)){
      const instrument=instruments.get(name);
      if(instrument)for(const point of values)result.observe(instrument,point.value,point.attributes);
    }
  },[...instruments.values()]);
});

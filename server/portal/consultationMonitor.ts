import {metaSource} from '../../src/utils/metaConversions.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {receptionNeedsAttention,receptionTiming} from '../../src/utils/reception.ts';
import {receptionServicePolicy} from '../../src/utils/receptionService.ts';
import {dashboardScopes} from '../../src/utils/crmOperationsDashboard.ts';
import {monitorCalendarDay,monitorDefaults,monitorMaxDateDays,monitorMetricGroups,monitorMetricIds,monitorRules,
  type MonitorChannel,type MonitorMetricId,type MonitorMetric,type MonitorPoint,type MonitorRules,type MonitorIssue,type MonitorGroup} from '../../src/utils/consultationMonitor.ts';
import {allowed,type Employee} from './identity.ts';
import {canReadBillingReport} from './whatsappBillingRoutes.ts';
import {receptionIndex} from './receptionList.ts';
import {enrollmentFirstPaidSql} from './enrollmentFinancialFacts.ts';
import {waEnvironment} from './whatsappSettings.ts';
import {invalid} from './trustWorkflow.ts';

type Db = {query(sql:string,args?:unknown[]):Promise<{rows:any[]}>};
const hour = 3600000;
const day = 24 * hour;
const week = 7 * day;
const parseTime = (value:unknown) => crmInstant(value as string)?.getTime() ?? NaN;
const date = (value:number) => new Date(value).toISOString();
export const monitorDay = monitorCalendarDay;
export const monitorRuleKey = () => 'consultation_monitor_v1:' + waEnvironment();
export const monitorScopes = (actor:Employee) => {
  const scope = dashboardScopes(actor);
  return {company:actor.scope === 'all', review:scope.operations, configure:scope.operations,
    marketing:scope.marketing, finance:scope.finance, cost:canReadBillingReport(actor)};
};

export function monitorSelection(query:Record<string,unknown>, now:number) {
  const dateParam = (v:unknown) => {
    if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(v)) invalid('monitor_invalid_period',400);
    const n=Date.parse(v+'T00:00:00Z');
    if (!Number.isFinite(n)||date(n).slice(0,10)!==v) invalid('monitor_invalid_period',400);
    return n - 7*hour;
  };
  const from=query.from ? dateParam(query.from) : dateParam(monitorDay(now - 6*day));
  const to=query.to ? dateParam(query.to) + day : dateParam(monitorDay(now)) + day;
  const channel=query.channel??'all', mode=query.mode??'runtime';
  if (!(from<to) || to-from>monitorMaxDateDays*day || from>now || to>dateParam(monitorDay(now))+day ||
    !['all','web','whatsapp'].includes(String(channel)) || !['runtime','simulation'].includes(String(mode))) invalid('monitor_invalid_filter',400);
  return {from,to,channel:channel as MonitorChannel|'all',mode:mode as 'runtime'|'simulation'};
}
type Selection = ReturnType<typeof monitorSelection>;
type Thread = {channel:MonitorChannel; id:string; leadId?:string; name:string; source?:unknown; service:any; help:any;
  consultation:any; identityPending:boolean; automation?:any; ownerId?:string; lastInboundAt?:unknown};

const picked = "SELECT id FROM JSON_TABLE(:p2,'$[*]' COLUMNS(id VARCHAR(191) PATH '$')) picked";
const pointTables = ['replies','models','quality','cost','orders','attribution'] as const;
const riskMetrics:Partial<Record<MonitorMetricId,[MonitorGroup,'danger'|'warning']>> = {
  reply_pending:['replies','warning'],reply_late:['replies','danger'],delivery_failed:['replies','danger'],
  delivery_unknown:['replies','warning'], all_failed:['models','danger'],staff_near_due:['staff','warning'],
  staff_overdue:['staff','danger'],closing_window:['staff','warning'],meta_failed:['attribution','danger'],
  meta_pending:['attribution','warning'],meta_unknown:['attribution','warning'],billing_missing:['cost','warning'],
  conversion_drop:['orders','warning'],review_issue:['quality','warning'],
};
const metricsOf = (group:MonitorGroup) => monitorMetricGroups[group] as readonly MonitorMetricId[];
const groupFor = (id:MonitorMetricId) => (Object.keys(monitorMetricGroups) as MonitorGroup[]).find(group=>metricsOf(group).includes(id));
const sensitive = new Set<MonitorMetricId>(['paid','paid_7d','conversion_drop']);
const notYetVerified = ['meta_processed','meta_attributed'] as const;
const ratioMetrics = new Set<MonitorMetricId>(['reply_coverage','failure_rate','paid_7d','conversion_drop']);
const age = (now:number, at:unknown) => (now-parseTime(at))/1000;

export const canReadMonitorMetric = (scope:ReturnType<typeof monitorScopes>, id:MonitorMetricId) =>
  (groupFor(id)!=='attribution'||scope.marketing) && (groupFor(id)!=='cost'||scope.cost) &&
  (!sensitive.has(id)||scope.finance);

export async function readMonitorConfiguration(db:Db) {
  const env=waEnvironment();
  const [saved, migrated]=await Promise.all([
    db.query('SELECT value FROM portal_settings WHERE id=:p1',[monitorRuleKey()]),
    db.query("SELECT created_at FROM portal_audit WHERE actor='manual-sql' AND action='schema.consultation-monitor.20261211204926' AND data->>'$.environment'=:p1 ORDER BY id LIMIT 1",[env]),
  ]);
  const value=saved.rows[0]?.value;
  return {rules:monitorRules(value?.rules)??monitorDefaults,revision:Number(value?.revision??0),
    coverageSince: migrated.rows[0] && Number.isFinite(parseTime(migrated.rows[0].created_at))?date(parseTime(migrated.rows[0].created_at)):null};
}

export async function readConsultationMonitor(db:Db, actor:Employee, selection:Selection, group:MonitorGroup|'overview',
  now=Date.now(), only?:MonitorMetricId, topicGroups?:readonly MonitorGroup[]) {
  const env=waEnvironment(), scope=monitorScopes(actor), config=await readMonitorConfiguration(db);
  const visible:Thread[]=[];
  if(selection.mode==='runtime'){
    for await(const row of receptionIndex(db,actor)) if(selection.channel==='all'||row.channel===selection.channel) visible.push(row);
  } else {
    // Real visitors and incoming messages are never relabelled based on a current sending setting.
    for await(const row of receptionIndex(db,actor)) if(row.channel==='whatsapp'&&selection.channel!=='web') visible.push(row);
  }
  const requested=only?[only]:topicGroups?topicGroups.flatMap(metricsOf):group==='overview'?monitorMetricIds:metricsOf(group);
  const ids=requested.filter(id=>canReadMonitorMetric(scope,id));
  const metrics=new Map(ids.map(id=>[id,new Map<string,MonitorPoint>()]));
  const current=(at:unknown)=>parseTime(at)>=selection.from&&parseTime(at)<Math.min(selection.to,now+1);
  const recent=(at:unknown)=>parseTime(at)>=now-15*60000&&parseTime(at)<=now;
  const replyScope:{eligible:Set<string>;covered:Set<string>}={eligible:new Set(),covered:new Set()};
  const modelOutcomes=new Map<string,{row:MonitorPoint;failed:boolean}>();
  const mature = {total:0, paid:0, prior:0, priorPaid:0};
  const orderIds=new Set<string>();
  const want=(...groups:MonitorGroup[])=>topicGroups?groups.some(g=>topicGroups.includes(g)):group==='overview'||groups.includes(group);
  const add=(id:MonitorMetricId,t:Thread,at:unknown,extra:Partial<MonitorPoint>={})=>{
    const dest=metrics.get(id), time=parseTime(at);
    if(!dest||!Number.isFinite(time))return;
    const key=extra.id??t.channel+'/'+t.id;
    dest.set(key,{id:key,at:date(time),channel:t.channel,thread:t.id,...extra});
  };
  for(const t of visible){
    if(selection.mode==='simulation')continue;
    const help=t.help, support=t.service?.state==='automatic_help', waiting=t.service?.state==='waiting_human';
    if(waiting)add('waiting_human',t,help?.createdAt??t.lastInboundAt,{detail:help?.reason,message:help?.evidenceId});
    if(support)add('ai_support',t,help?.createdAt??t.lastInboundAt,{detail:help?.reason,message:help?.evidenceId});
    if(t.service?.state==='manual')add('staff_active',t,help?.claimedAt??t.lastInboundAt,{label:t.ownerId});
    if(help&&receptionNeedsAttention(help)&&parseTime(help.createdAt)>0){
      const timing=receptionTiming(help,now);
      const detail={detail:help.reason,message:help.evidenceId};
      if(timing.expired)add('staff_overdue',t,help.createdAt,detail);
      else if(timing.percent>=config.rules.staffWarningPercent)add('staff_near_due',t,help.createdAt,detail);
      const remaining=24*3600-age(now,t.lastInboundAt);
      if(t.channel==='whatsapp'&&remaining>0&&remaining<=config.rules.windowMinutes*60)add('closing_window',t,t.lastInboundAt,detail);
      if(t.automation?.paused?.kind==='ai_failure'&&help.state!=='resolved')add('all_failed',t,help.createdAt,{...detail,label:'ai_failure'});
    }
    const c=t.consultation;
    if(c?.qualification==='qualified'&&current(c.qualifiedAt)){
      add('qualified',t,c.qualifiedAt);
      add(t.leadId?'linked':'anonymous',t,c.qualifiedAt);
      if(c.reachable&&!c.stopped)add('reachable',t,c.qualifiedAt);
      if(c.followup)add('followup',t,c.qualifiedAt);
      if(c.declined)add('declined',t,c.qualifiedAt);
      if(t.identityPending)add('identity_pending',t,c.qualifiedAt);
    }
  }

  for(const channel of ['web','whatsapp'] as const){
    const channelThreads=visible.filter(t=>t.channel===channel), wa=channel==='whatsapp';
    for(let n=0;n<channelThreads.length;n+=200){
      const map=new Map(channelThreads.slice(n,n+200).map(t=>[t.id,t]));
      const params=[env,JSON.stringify([...map.keys()]),new Date(selection.from),new Date(Math.min(selection.to,now+1))];
      const query=async(sql:string,args:unknown[]=params)=>(await db.query(sql,args)).rows;
      const live=selection.mode==='runtime';
      if(live&&want('entry')){
        const rows=await query(wa?`SELECT c.id,c.source,MIN(m.created_at) AS first_at FROM whatsapp_conversations c
          JOIN whatsapp_messages m ON m.environment=c.environment AND m.conversation_id=c.id AND m.direction='in' AND m.kind<>'reaction'
          WHERE c.environment=:p1 AND c.id IN (${picked}) GROUP BY c.environment,c.id HAVING first_at>=:p3 AND first_at<:p4`:
          `SELECT c.id,c.attribution AS source,MIN(m.created_at) AS first_at FROM conversations c
          JOIN messages m ON m.conversation_id=c.id AND m.role='user'
          WHERE :p1 IS NOT NULL AND c.id IN (${picked}) GROUP BY c.id HAVING first_at>=:p3 AND first_at<:p4`);
        for(const r of rows){
          const thread=map.get(r.id)!;
          const page=typeof r.source?.page==='string'?r.source.page:'';
          const touch=wa?r.source?.first??r.source:metaSource(page.split('?')[1]??'',page.split('?')[0]);
          const directAd=wa&&touch?.source_type==='ad';
          const via=wa&&touch?.kind==='first_party_entry';
          const websiteAd=!wa&&(touch?.platform==='meta'||Boolean(touch?.parameters?.meta_ad_id||touch?.meta_ad_id)||['meta','facebook','instagram','fb','ig'].includes(String(touch?.parameters?.utm_source??touch?.utm_source??'').toLowerCase()));
          const known=directAd||via||websiteAd||touch?.kind==='direct'||!!touch?.parameters?.utm_source||!!touch?.parameters?.p;
          const label=directAd?'meta_direct':via?'via_website':websiteAd?'meta_chat':known?'source_recorded':'unknown_source';
          add('new_threads',thread,r.first_at,{label});
          add(known?'known_source':'unknown_source',thread,r.first_at,{label});
          if(directAd)add('meta_direct',thread,r.first_at,{label});
          if(via)add('via_website',thread,r.first_at,{label});
          if(!wa&&known&&!websiteAd&&(['organic','referral','direct'].includes(touch?.medium??touch?.parameters?.utm_medium)||touch?.kind==='direct'))add('organic_web',thread,r.first_at,{label});
        }
      }
      if(want('replies','quality')){
        const messages=await query(wa?`SELECT m.id,m.conversation_id,m.created_at,m.direction,m.actor,m.state,m.kind,
          m.data->>'$.mode' AS mode,m.data->'$.handling' AS handling,m.data->>'$.reason' AS reason,
          reply.actor AS reply_actor,reply.state AS reply_state,reply.data->>'$.mode' AS reply_mode
          FROM whatsapp_messages m LEFT JOIN whatsapp_messages reply ON reply.environment=m.environment AND reply.conversation_id=m.conversation_id AND reply.id=m.data->>'$.handling.replyMessageId'
          WHERE m.environment=:p1 AND m.conversation_id IN (${picked}) AND m.kind<>'reaction' AND
          (m.created_at>=:p3 AND m.created_at<:p4 OR m.direction='in' AND m.data->>'$.handling.state' IN ('pending','queued','delivery_unknown','delivery_failed'))`:
          `SELECT m.id,m.conversation_id,m.created_at,m.role,m.model,m.status,m.error IS NOT NULL AS has_error,
          m.metadata->'$.handling' AS handling,NULLIF(m.metadata->>'$.monitorCompletedAt','null') AS completed_at,m.metadata->>'$.monitorDisplayedAt' AS displayed_at,m.metadata->>'$.monitorOutcome' AS monitor_outcome,
          a.model AS reply_model,a.status AS reply_status,NULLIF(a.metadata->>'$.monitorCompletedAt','null') AS reply_complete
          FROM messages m LEFT JOIN messages a ON m.role='user' AND a.conversation_id=m.conversation_id AND a.request_id=m.request_id AND a.role='assistant'
          WHERE :p1 IS NOT NULL AND m.conversation_id IN (${picked}) AND
          (m.created_at>=:p3 AND m.created_at<:p4 OR m.role='user' AND m.metadata->>'$.handling.state' IN ('pending','queued','resume_requested'))`);
        const sampleCandidates = new Map<string,typeof messages>();
        for(const m of messages){
          const t=map.get(m.conversation_id)!;
          const simulated=m.mode==='simulation'||m.state==='simulated'||m.reply_mode==='simulation';
          const incoming=wa?m.direction==='in':m.role==='user', at=m.created_at;
          const extra={id:m.id,message:m.id,simulated};
          if(incoming){
            if(live&&current(at))add('inbound',t,at,extra);
            const h=m.handling;
            const canTrack=h?.version===receptionServicePolicy&&
              (wa ? m.reply_actor==='ai'||!m.reply_actor&&t.service.canGenerate&&h.state==='pending'
                : !!m.reply_complete||m.reply_status==='generating'&&t.service.canGenerate&&h.state==='pending');
            const answered=wa?['delivered','read','simulated'].includes(m.reply_state):!!m.reply_complete;
            if(canTrack&&current(at)&&simulated!==live){
              replyScope.eligible.add(m.id);
              if(answered)replyScope.covered.add(m.id);
              add('reply_coverage',t,at,{...extra,label:answered?'reply_covered':'reply_open'});
            }
            if(live&&!simulated&&canTrack&&!answered&&['pending','queued','resume_requested'].includes(h.state)){
              const seconds=age(now,at);
              const pending={...extra,label:h.state==='queued'?'reply_queued':'reply_open',value:Math.floor(seconds),
                ...(only&&{evidence:{name:t.name,ownerId:t.ownerId,waitTarget:only==='reply_pending'?config.rules.slowSeconds:config.rules.overdueSeconds}})};
              if(seconds>=config.rules.overdueSeconds)add('reply_late',t,at,pending);
              else if(seconds>=config.rules.slowSeconds)add('reply_pending',t,at,pending);
            }
            continue;
          }
          if((wa?m.direction!=='out'||m.actor!=='ai':m.role!=='assistant'||!m.model||Number(m.has_error)===1||m.monitor_outcome==='deferred'||m.status!=='completed')||simulated===live||!current(at))continue;
          if(wa){
            if(['accepted','sent','delivered','read','simulated'].includes(m.state))add('wa_sent',t,at,extra);
            if(['delivered','read'].includes(m.state))add('wa_delivered',t,at,extra);
            if(m.state==='failed')add('delivery_failed',t,at,{...extra,label:m.reason??'delivery_failed',...(only==='delivery_failed'&&{evidence:{name:t.name}})});
            if(m.state==='unknown')add('delivery_unknown',t,at,extra);
            if(!['delivered','read','simulated'].includes(m.state))continue;
          }else{
            add('web_completed',t,at,extra);
            if(m.displayed_at)add('web_displayed',t,at,extra);
          }
          if(scope.review&&live){
            if(t.help&&receptionNeedsAttention(t.help))add('priority_samples',t,at,extra);
            const key=monitorDay(parseTime(at));
            const samples=sampleCandidates.get(key)??[];
            samples.push(m);sampleCandidates.set(key,samples);
          }
        }
        for(const samples of sampleCandidates.values())for(const m of samples.sort((a,b)=>a.id.localeCompare(b.id)).slice(0,5)){
          add('review_samples',map.get(m.conversation_id)!,m.created_at,{id:m.id,message:m.id});
        }
      }
      if(config.coverageSince&&want('models','cost')){
        const rows=await query(`SELECT id,conversation_id,message_id,created_at,mode,outcome,model,provider_role,status,error_code,elapsed_ms,input_tokens,output_tokens
          FROM consultation_monitor_calls WHERE environment=:p1 AND conversation_id IN (${picked}) AND channel=:p5 AND (created_at>=:p3 AND created_at<:p4 OR created_at>=:p6 AND created_at<=:p7)`,[...params,channel,new Date(now-15*60000),new Date(now)]);
        for(const r of rows){
          if((r.mode==='simulation')===live)continue;
          const t=map.get(r.conversation_id)!;
          const extra={id:r.id,message:r.message_id,label:r.model};
          if(current(r.created_at)){
            add('calls',t,r.created_at,extra);
            if(r.provider_role==='fallback')add('fallback',t,r.created_at,extra);
            if(['error','blank'].includes(r.status))add('call_failed',t,r.created_at,{...extra,detail:r.error_code??r.status});
            if(r.input_tokens!==null&&r.output_tokens!==null)add('tokens',t,r.created_at,{...extra,value:Number(r.input_tokens)+Number(r.output_tokens)});
            if(r.status==='received'){
              add('p50',t,r.created_at,{...extra,value:Number(r.elapsed_ms)/1000});
              add('p95',t,r.created_at,{...extra,value:Number(r.elapsed_ms)/1000});
            }
          }
          if(recent(r.created_at)&&['completed','failed'].includes(r.outcome)){
            const key=channel+'/'+t.id+'/'+r.message_id;
            const old=modelOutcomes.get(key);
            if(!old||parseTime(old.row.at)<=parseTime(r.created_at))
              modelOutcomes.set(key,{row:{...extra,id:key,channel,thread:t.id,at:date(parseTime(r.created_at))},failed:r.outcome==='failed'});
          }
        }
      }
      if(config.coverageSince&&live&&want('quality')){
        const rows=await query(`SELECT message_id,conversation_id,created_at,verdict,categories FROM consultation_monitor_reviews
          WHERE environment=:p1 AND conversation_id IN (${picked}) AND channel=:p5 AND created_at>=:p3 AND created_at<:p4`,[...params,channel]);
        for(const r of rows)if(['pass','issue','uncertain'].includes(r.verdict))
          add(('review_'+r.verdict) as MonitorMetricId,map.get(r.conversation_id)!,r.created_at,{id:r.message_id,message:r.message_id,label:r.categories?.[0]});
      }
      if(scope.cost&&wa&&want('cost')){
        const rows=await query(`SELECT id,conversation_id,message_id,delivered_at,delivery_state,data->>'$.mode' AS mode,
          data->>'$.pricing.type' AS pricing FROM whatsapp_billing_messages WHERE environment=:p1 AND conversation_id IN (${picked})
          AND delivered_at>=:p3 AND delivered_at<:p4`);
        for(const r of rows){
          if((r.mode==='simulation'||r.delivery_state==='simulated')===live)continue;
          const t=map.get(r.conversation_id)!,extra={id:r.id,message:r.message_id,label:r.pricing??'pricing_receipt_missing'};
          if(r.pricing==='regular')add('billable',t,r.delivered_at,extra);
          else if(r.pricing?.startsWith('free_'))add('free',t,r.delivered_at,extra);
          else if(age(now,r.delivered_at)>=60*config.rules.billingMinutes)add('billing_missing',t,r.delivered_at,extra);
        }
      }
      const linkedOrders=new Map<string,Thread>();
      if(live&&want('orders','attribution')){
        const orders=await query(`SELECT o.id,o.created_at,o.state,o.price,o.received,
          a.attribution->>'$.verified' AS verified,a.attribution->>'$.via' AS via,
          COALESCE(w.conversation_id,c.conversation_id) AS conversation_id,
          ${enrollmentFirstPaidSql('o')} AS paid_at, customer.profile AS profile
          FROM enrollment_orders o
          JOIN enrollment_customer_records r ON r.kind='order' AND r.record_id=o.id
          JOIN portal_leads original ON original.id=r.lead_id
          JOIN portal_leads customer ON customer.id=COALESCE(NULLIF(original.profile->>'$.identityMergedInto','null'),original.id)
          LEFT JOIN enrollment_record_attribution a ON a.kind='order' AND a.record_id=o.id
          LEFT JOIN whatsapp_enrollment_links w ON w.environment=:p1 AND w.kind='order' AND w.record_id=o.id
          LEFT JOIN consultation_service_requests s ON s.environment=:p1 AND s.id=a.attribution->>'$.emailTouch.serviceId'
          LEFT JOIN consultation_records c ON c.environment=s.environment AND c.id=s.record_id AND c.channel=:p6
          WHERE (w.conversation_id IN (${picked}) OR c.conversation_id IN (${picked}))
           AND o.created_at>=DATE_SUB(:p3, INTERVAL :p5 DAY) AND o.created_at<:p4`,[...params,Math.round((selection.to-selection.from)/day),channel]);
        for(const r of orders){
          const t=map.get(r.conversation_id);
          if(!t||!allowed(actor,r.profile))continue;
          linkedOrders.set(r.id,t);
          const at=r.created_at, extra={id:r.id,label:r.via??channel};
          const full=Number(r.price)>0&&Number(r.received)>=Number(r.price)&&['paid','recovered'].includes(r.state);
          const matureOrder=parseTime(at)+week<=now, within=parseTime(r.paid_at)>=parseTime(at)&&parseTime(r.paid_at)<=parseTime(at)+week;
          if(current(at)){
            if(orderIds.has(r.id))continue;
            orderIds.add(r.id);
            add('orders',t,at,extra);
            if(['awaiting_payment','partial','proof_review'].includes(r.state))add('awaiting',t,at,{...extra,label:r.state});
            if(full)add('paid',t,at,extra);
            if(matureOrder){mature.total++;if(within){mature.paid++;add('paid_7d',t,at,extra);}}
            if(r.verified==='true')add('attributed_orders',t,at,extra);
          } else if(matureOrder&&!orderIds.has(r.id)){orderIds.add(r.id);mature.prior++;if(within)mature.priorPaid++;}
        }
      }
      if(scope.marketing&&want('attribution')){
        const rows=await query(`SELECT e.id,e.event_name,e.state,e.reason,e.attempts,e.mode,e.occurred_at,c.conversation_id
          FROM consultation_records c JOIN consultation_acquisitions a ON a.environment=c.environment AND a.record_id=c.id
          JOIN meta_conversion_events e ON e.environment=a.environment AND e.id=a.event_id
          WHERE c.environment=:p1 AND c.channel=:p5 AND c.conversation_id IN (${picked})
          AND (e.occurred_at>=:p3 AND e.occurred_at<:p4 OR e.state IN ('pending','sending','unknown'))`,[...params,channel]);
        if(linkedOrders.size){
          const orderEvents=await query(`SELECT e.id,e.event_name,e.state,e.reason,e.attempts,e.mode,e.occurred_at,
            SUBSTRING(e.business_key,7) AS order_id FROM meta_conversion_events e
            WHERE e.environment=:p1 AND e.business_key IN (
              SELECT CONCAT('order:',id) FROM JSON_TABLE(:p2,'$[*]' COLUMNS(id VARCHAR(191) PATH '$')) monitor_orders
            ) AND (e.occurred_at>=:p3 AND e.occurred_at<:p4 OR e.state IN ('pending','sending','unknown'))`,
            [env,JSON.stringify([...linkedOrders.keys()]),params[2],params[3]]);
          for(const event of orderEvents)rows.push({...event,conversation_id:linkedOrders.get(event.order_id)?.id});
        }
        for(const r of rows){
          if((r.mode==='simulation'||r.state==='simulated')===live)continue;
          const t=map.get(r.conversation_id);
          if(!t)continue;
          const at=r.occurred_at, extra={id:r.id,label:r.reason??(r.state==='failed'?'meta_unreported':r.event_name),
            ...(only==='meta_failed'&&{evidence:{name:t.name,eventName:r.event_name,attempts:Number(r.attempts)}})};
          if(current(at)){
            if(r.state==='accepted')add('meta_accepted',t,at,extra);
            if(['suppressed','cancelled','expired'].includes(r.state))add('meta_blocked',t,at,extra);
            if(r.state==='failed')add('meta_failed',t,at,extra);
            if(Number(r.attempts)>1)add('meta_retries',t,at,{...extra,value:Number(r.attempts)-1});
          }
          if(r.state==='unknown')add('meta_unknown',t,at,extra);
          if(['pending','sending'].includes(r.state)&&age(now,at)>180)add('meta_pending',t,at,extra);
        }
      }
    }
  }
  const reviewed=new Set(['review_pass','review_issue','review_uncertain'].flatMap(id=>[...(metrics.get(id as MonitorMetricId)?.keys()??[])]));
  for(const id of reviewed){metrics.get('review_samples')?.delete(id);metrics.get('priority_samples')?.delete(id);}
  const keepSample=new Map<string,number>();
  const sampleRows=metrics.get('review_samples');
  for(const r of [...(sampleRows?.values()??[])].sort((a,b)=>a.id.localeCompare(b.id))){
    const key=r.channel+monitorDay(parseTime(r.at)),count=keepSample.get(key)??0;
    if(count>=5)sampleRows?.delete(r.id);else keepSample.set(key,count+1);
  }

  const failed=[...modelOutcomes.values()].filter(x=>x.failed);
  for(const r of failed)metrics.get('failure_rate')?.set(r.row.id,r.row);
  const pct=(a:number,b:number)=>b?100*a/b:null;
  const priorRate=pct(mature.priorPaid,mature.prior), rate=pct(mature.paid,mature.total);
  const change=priorRate&&rate!==null?100*(priorRate-rate)/priorRate:null;
  const ratios:Partial<Record<MonitorMetricId,[number,number,number|null]>>={
    reply_coverage:[replyScope.covered.size,replyScope.eligible.size,pct(replyScope.covered.size,replyScope.eligible.size)],
    failure_rate:[failed.length,modelOutcomes.size,pct(failed.length,modelOutcomes.size)],
    paid_7d:[mature.paid,mature.total,rate],
    conversion_drop:[mature.total,mature.prior,change],
  };
  const counts:MonitorMetric[]=[];
  const issues:MonitorIssue[]=[];
  for(const [id,points] of metrics){
    const list=[...points.values()], series=new Map<string,{date:string;web:number;whatsapp:number}>(), breakdown=new Map<string,number>();
    const quantile=id==='p50'||id==='p95', ratio=ratios[id];
    const sum=id==='tokens'||id==='meta_retries';
    for(const r of list){
      const dayKey=monitorDay(parseTime(r.at)), bucket=series.get(dayKey)??{date:dayKey,web:0,whatsapp:0};
      bucket[r.channel]+=sum?r.value??0:1;series.set(dayKey,bucket);
      if(r.label)breakdown.set(r.label,(breakdown.get(r.label)??0)+1);
    }
    const sorted=list.map(p=>p.value??0).sort((a,b)=>a-b);
    const freshOnly=['calls','fallback','call_failed','p50','p95','failure_rate','tokens','web_displayed','review_pass','review_issue','review_uncertain'].includes(id);
    const unavailable=(notYetVerified as readonly string[]).includes(id)||
      (freshOnly&&(!config.coverageSince||id!=='failure_rate'&&parseTime(config.coverageSince)>=selection.to));
    const value=unavailable?null:ratio?ratio[2]:quantile?sorted[Math.ceil(sorted.length*(id==='p50'?.5:.95))-1]??null:sum?sorted.reduce((a,b)=>a+b,0):list.length;
    counts.push({id,value,unit:ratioMetrics.has(id)?'percent':quantile?'seconds':id==='tokens'?'tokens':'count',
      ...(ratio?{numerator:ratio[0],denominator:ratio[1]}:{}),
      series:ratio||quantile?[]:[...series.values()].sort((a,b)=>a.date.localeCompare(b.date)),breakdown:[...breakdown].map(([label,count])=>({label,count})).sort((a,b)=>b.count-a.count).slice(0,12)});
    const risk=riskMetrics[id];
    if(risk&&list.length)issues.push({code:id,group:risk[0],severity:risk[1],oldest:list.reduce((a,b)=>a<b.at?a:b.at,list[0].at),count:list.length,metric:id});
  }
  const failureRate=ratios.failure_rate![2];
  if(metrics.has('failure_rate')&&modelOutcomes.size>=config.rules.sampleMinimum&&failureRate!==null&&failureRate>=config.rules.failureWarningPercent)
    issues.push({code:'failure_rate',group:'models',severity:failureRate>=config.rules.failureCriticalPercent?'danger':'warning',oldest:date(now-15*60000),count:failed.length,metric:'failure_rate'});
  if(metrics.has('conversion_drop')&&mature.total>=config.rules.conversionMinimum&&mature.prior>=config.rules.conversionMinimum&&change!==null&&change>=config.rules.conversionDropPercent)
    issues.push({code:'conversion_drop',group:'orders',severity:'warning',oldest:date(selection.from),count:mature.total,metric:'orders'});
  return {environment:env,asOf:date(now),coverageSince:config.coverageSince,from:date(selection.from),to:date(selection.to),
    scope:scope.company?'company' as const:'visible' as const,metrics:counts,
    issues:issues.sort((a,b)=>Number(b.severity==='danger')-Number(a.severity==='danger')||b.count-a.count||a.oldest.localeCompare(b.oldest)),
    canReview:scope.review,canConfigure:scope.configure,rules:config.rules,revision:config.revision,
    details:only?[...(metrics.get(only)?.values()??[])].sort((a,b)=>b.at.localeCompare(a.at)||a.id.localeCompare(b.id)):undefined};
}

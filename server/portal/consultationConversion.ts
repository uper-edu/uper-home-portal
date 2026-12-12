import {createHash} from 'node:crypto';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {metaSource} from '../../src/utils/metaConversions.ts';
import {receptionNeedsAttention,receptionTiming} from '../../src/utils/reception.ts';
import {confirmedConversionOutbound,consultationStatedLevels,conversionDayMs,conversionDisplayIdentity,conversionDisplayOrder,conversionStage,conversionThreadKey,conversionWindowMs,uniqueConversionOrigins,
  type ConversionActivity,type ConversionView,type ConversionEvidence,type ConversionSnapshot,type ConversionSource,type ConversionThread,type ConversionOrder} from '../../src/utils/consultationConversion.ts';
import {monitorDay,monitorScopes,monitorSelection} from './consultationMonitor.ts';
import {receptionIndex} from './receptionList.ts';
import {receptionAccess} from './reception.ts';
import {allowed,platform,type Employee} from './identity.ts';
import {canonicalIdentity} from './identityConsolidation.ts';
import {readConsultationRecord} from './consultationRecords.ts';
import {enrollmentFirstPaidSql} from './enrollmentFinancialFacts.ts';
import {consultationOrderOriginJoins} from './consultationOrderOrigin.ts';
import {waEnvironment} from './whatsappSettings.ts';
import type {MonitorChannel} from '../../src/utils/consultationMonitor.ts';

type DB=Parameters<typeof receptionIndex>[0];
type Thread=ReturnType<typeof receptionIndex> extends AsyncGenerator<infer T,any,any>?T:never;
const stamp=(v:unknown)=>v instanceof Date?v.getTime():crmInstant(typeof v==='string'?v:undefined)?.getTime();
const idsTable="SELECT id FROM JSON_TABLE(:p2,'$[*]' COLUMNS(id VARCHAR(191) PATH '$')) picked";
const publicPath=(v:unknown)=>typeof v==='string'&&/^\/(?:chat|enrollment)(?:\/[\w-]+)?$/.test(v)?v:undefined;
const lastFour=(v:unknown)=>typeof v==='string'&&/^\d{4}$/.test(v)?v:undefined;

function entry(channel:MonitorChannel, raw:any):{source:ConversionSource;sourcePath?:string}{
  const touch=raw?.first??raw;
  if(channel==='whatsapp'){
    if(touch?.source_type==='ad')return {source:'meta_direct'};
    if(touch?.kind==='first_party_entry')return {source:'web_handoff',sourcePath:publicPath(touch.landingPath??touch.path??touch.surface)};
    if(touch?.kind==='direct')return {source:'organic'};
    return {source:touch?.source_type||touch?.kind?'other':'unknown'};
  }
  const page=typeof touch?.page==='string'?touch.page:'';
  const [path,params]=page.split('?');
  const attribution=metaSource(params??'',path||'/chat');
  const sourcePath=publicPath(path);
  const sourceInfo=touch?.parameters??attribution.parameters;
  const medium=String(sourceInfo?.utm_medium??'');
  if(/^(organic|referral)$/i.test(medium)||touch?.kind==='direct')return {source:'organic',sourcePath};
  if(touch?.platform==='meta'||attribution.platform==='meta'||sourceInfo?.meta_ad_id||
     /^(meta|facebook|instagram|fb|ig)$/i.test(sourceInfo?.utm_source??''))return {source:'meta_chat',sourcePath};
  return {source:Object.values(sourceInfo??{}).some(Boolean)?'other':'unknown',sourcePath};
}

function inboundQuery(channel:MonitorChannel,cohort:boolean){
  const wa=channel==='whatsapp';
  const table=wa?'whatsapp_messages':'messages';
  const predicate=wa?"m.direction='in' AND m.kind<>'reaction' AND m.environment=:p1":"m.role='user' AND :p1 IS NOT NULL";
  const number=wa?", (SELECT n.data->>'$.businessPhoneLast4' FROM whatsapp_messages n WHERE n.environment=:p1 AND n.conversation_id=c.id AND n.data->>'$.businessPhoneLast4' REGEXP '^[0-9]{4}$' ORDER BY n.created_at,n.id LIMIT 1) AS phone_last4":", NULL AS phone_last4";
  return `SELECT c.id,${wa?'c.source':'c.attribution AS source'}, incoming.first_at,incoming.last_at,incoming.recent${number}
    FROM (SELECT m.conversation_id, MIN(m.created_at) AS first_at,MAX(m.created_at) AS last_at,
      SUM(m.created_at>=:p5) AS recent FROM ${table} m
      WHERE ${predicate} AND m.created_at<=:p4 AND m.conversation_id IN (${idsTable})
      GROUP BY m.conversation_id ${cohort?'HAVING first_at>=:p3 AND first_at<:p6':''}) incoming
    JOIN ${wa?'whatsapp_conversations':'conversations'} c ON c.id=incoming.conversation_id ${wa?'AND c.environment=:p1':''}`;
}

async function outboundTimes(db:DB,channel:MonitorChannel,params:unknown[]){
  const rows=(await db.query(channel==='whatsapp'
    ? `SELECT m.conversation_id,MAX(b.delivered_at) AS outbound_at
       FROM whatsapp_messages m
       JOIN whatsapp_billing_messages b ON b.environment=m.environment AND b.conversation_id=m.conversation_id
        AND b.message_id=m.id AND b.delivery_state IN ('delivered','read')
       WHERE m.environment=:p1 AND m.conversation_id IN (${idsTable}) AND m.direction='out'
        AND m.kind<>'reaction' AND m.state IN ('delivered','read') AND b.delivered_at<=:p3
        AND COALESCE(b.data->>'$.mode','')<>'simulation'
       GROUP BY m.conversation_id`
    : `SELECT m.conversation_id,MAX(m.metadata->>'$.monitorDisplayedAt') AS outbound_at
       FROM messages m WHERE :p1 IS NOT NULL AND m.conversation_id IN (${idsTable})
        AND m.role='assistant' AND m.status='completed' AND m.created_at<=:p3
        AND m.metadata->>'$.monitorDisplayedAt'<=:p4
       GROUP BY m.conversation_id`,params)).rows;
  return new Map(rows.map(row=>[row.conversation_id,stamp(row.outbound_at)]));
}

const confirmedGroup=(row:Thread)=>row.leadId&&!row.identityPending?
  createHash('sha256').update('consultation-monitor:'+row.leadId).digest('base64url'):null;
function activityFor(row:Thread,input:any,now:number,outbound?:number):ConversionActivity|undefined{
  const first=stamp(input?.first_at);
  if(first===undefined)return;
  const last=stamp(input.last_at)??first;
  return {group:confirmedGroup(row)??conversionThreadKey(row.channel,row.id),channel:row.channel,first,last,
    outbound:confirmedConversionOutbound(last,now,outbound),recent:Number(input.recent),
    levels:consultationStatedLevels(row.consultation?.facts?.level)};
}

type OrderOrigin=ConversionOrder&{order:string;thread:string;customer:string;opportunity?:string};
async function origins(db:DB,e:Employee,env:string,channel:MonitorChannel,ids:string[]):Promise<OrderOrigin[]>{
  const financial=monitorScopes(e).finance;
  const rows=(await db.query(`SELECT o.id,o.created_at,r.opportunity_id,customer.profile,customer.id AS customer_id,w.conversation_id AS wa_id,
    service_chat.conversation_id AS service_id,service_chat.channel AS service_channel,direct_chat.conversation_id AS web_id,
    ${financial?`o.state,o.price,o.received,${enrollmentFirstPaidSql('o')} AS paid_at`:'NULL AS state'}
    FROM enrollment_orders o
    JOIN enrollment_customer_records r ON r.kind='order' AND r.record_id=o.id
    JOIN portal_leads original ON original.id=r.lead_id
    JOIN portal_leads customer ON customer.id=COALESCE(NULLIF(original.profile->>'$.identityMergedInto','null'),original.id)
    LEFT JOIN enrollment_record_attribution a ON a.kind='order' AND a.record_id=o.id
    ${consultationOrderOriginJoins}
    WHERE ${channel==='whatsapp'?`w.conversation_id`:`direct_chat.conversation_id`} IN (${idsTable})
      OR (service_chat.channel=:p3 AND service_chat.conversation_id IN (${idsTable}))`,[env,JSON.stringify(ids),channel])).rows;
  const result:OrderOrigin[]=[];
  for(const row of rows){
    const created=stamp(row.created_at);
    if(created===undefined||!allowed(e,row.profile))continue;
    const due=Number(row.price),received=Number(row.received);
    const amounts=financial&&row.price!=null&&row.received!=null&&Number.isFinite(due)&&Number.isFinite(received)?{due,received}:undefined;
    const facts={id:row.id,order:row.id,customer:row.customer_id,opportunity:row.opportunity_id??undefined,created,paid:stamp(row.paid_at),state:row.state??undefined,
      amounts,closed:['ended','expired','refunding','refunded'].includes(row.state),
      currentPaid:['paid','recovered'].includes(row.state)&&due>0&&received>=due};
    // Evaluate both sides of the stored order evidence before applying date or channel filters.
    if(row.web_id)result.push({...facts,thread:conversionThreadKey('web',row.web_id)});
    if(row.wa_id)result.push({...facts,thread:conversionThreadKey('whatsapp',row.wa_id)});
    if(row.service_id&&['web','whatsapp'].includes(row.service_channel))result.push({...facts,thread:conversionThreadKey(row.service_channel,row.service_id)});
  }
  return uniqueConversionOrigins(result);
}
const batchSize=200;

export async function readConversionOverview(db:DB,e:Employee,selection:ReturnType<typeof monitorSelection>,now:number):Promise<ConversionSnapshot>{
  const env=waEnvironment(),finance=monitorScopes(e).finance;
  const results:ConversionSnapshot={now,finance,days:[],threads:[],owners:{}};
  for(let n=selection.from;n<selection.to;n+=conversionDayMs)results.days.push(monitorDay(n));
  if(selection.mode==='simulation')return {...results,unavailable:'simulation'};
  const threads=new Map<MonitorChannel,Thread[]>([['web',[]],['whatsapp',[]]]);
  for await(const row of receptionIndex(db,e))threads.get(row.channel)?.push(row);
  for(const [channel,items] of threads){
    for(let i=0;i<items.length;i+=batchSize){
      const batch=items.slice(i,i+batchSize);
      const candidates=(await db.query(inboundQuery(channel,true),[env,JSON.stringify(batch.map(row=>row.id)),new Date(selection.from),
        new Date(now),new Date(now-conversionWindowMs),new Date(selection.to)])).rows;
      if(!candidates.length)continue;
      const rows=new Map(candidates.map(row=>[row.id,row]));
      const ids=[...rows.keys()];
      const [orders,outbound]=await Promise.all([origins(db,e,env,channel,ids),
        outboundTimes(db,channel,[env,JSON.stringify(ids),new Date(now),new Date(now).toISOString()])]);
      for(const row of batch){
        const input=rows.get(row.id),activity=activityFor(row,input,now,outbound.get(row.id));
        if(!activity)continue;
        const first=activity.first;
        const identity=Boolean(row.leadId&&!row.identityPending);
        const key=conversionThreadKey(channel,row.id);
        const linked=identity?orders.filter(order=>order.thread===key&&order.customer===row.leadId):[];
        // The cohort ends at the date filter; activity age and 7-day sizing always use the latest known customer message.
        const facts={
          first,now,identity,finance,orders:linked,
          v3State:!row.consultation?'missing' as const:row.consultation.qualification==='not_qualified'?'not_qualified' as const:undefined,
          v3DecisionAt:stamp(row.consultation?.decisionAt),
          qualified:row.consultation?.qualification==='qualified'?stamp(row.consultation.qualifiedAt):undefined,
          historicQualified:stamp(row.consultation?.qualifiedAt),linkedAt:stamp(row.consultation?.identityLinkedAt),
          qualifiedWithoutDate:row.consultation?.qualification==='qualified'&&stamp(row.consultation.qualifiedAt)===undefined};
        const attention=row.help&&receptionNeedsAttention(row.help);
        const pausedFailure=row.automation?.paused?.kind==='ai_failure'||row.automation?.paused?.kind==='delivery_failure';
        const openDeliveryFailure=row.help?.issues?.some(issue=>issue.status==='open'&&issue.category==='delivery_failure')
          ||row.help?.category==='delivery_failure'&&row.help.state!=='resolved'&&row.help.response?.state==='failed';
        const risk=pausedFailure||openDeliveryFailure||attention&&receptionTiming(row.help,now).expired?'urgent':
          attention||row.service.state==='waiting_human'||row.service.state==='automatic_help'?'support':
          row.ownerId&&row.service.state==='manual'?'staff':'normal';
        const orderAmounts=finance&&linked.length?{
          current:conversionDisplayOrder(linked,first,now,'current',finance).amounts,
          seven:conversionDisplayOrder(linked,first,now,'seven',finance).amounts,
        }:undefined;
        results.threads.push({...activity,id:row.id,day:monitorDay(first),orderAmounts,
          displayIdentity:conversionDisplayIdentity({confirmed:identity,name:row.name,phone:row.phone,email:row.email}),
          stages:{current:conversionStage(facts,'current'),seven:conversionStage(facts,'seven')},
          observing:now-first<conversionWindowMs,...entry(channel,input.source),number:lastFour(input.phone_last4),
          owner:row.ownerId??undefined,risk});
      }
    }
  }
  // Observe authorised, explicitly linked peers outside the selected first-contact dates.
  // They supply timing and channel evidence only, without adding bars or orders.
  const activeGroups=new Set(results.threads.map(row=>row.group));
  const included=new Set(results.threads.map(row=>conversionThreadKey(row.channel,row.id)));
  const peers:ConversionActivity[]=[];
  for(const [channel,items] of threads){
    const related=items.filter(row=>!included.has(conversionThreadKey(channel,row.id))&&activeGroups.has(confirmedGroup(row)??''));
    for(let i=0;i<related.length;i+=batchSize){
      const batch=related.slice(i,i+batchSize),ids=JSON.stringify(batch.map(row=>row.id));
      const [evidence,outbound]=await Promise.all([
        db.query(inboundQuery(channel,false),[env,ids,null,new Date(now),new Date(now-conversionWindowMs)]),
        outboundTimes(db,channel,[env,ids,new Date(now),new Date(now).toISOString()]),
      ]);
      const rows=new Map(evidence.rows.map(row=>[row.id,row]));
      for(const row of batch){
        const activity=activityFor(row,rows.get(row.id),now,outbound.get(row.id));
        if(activity)peers.push(activity);
      }
    }
  }
  if(peers.length)results.peers=peers;
  const owners=new Set(results.threads.flatMap(row=>row.owner?[row.owner]:[]));
  if(owners.size)for(const employee of await platform.employees())if(owners.has(employee.id))results.owners[employee.id]=employee.displayName??employee.id;
  return results;
}

export async function readConversionEvidence(db:DB,e:Employee,channel:MonitorChannel,id:string,view:ConversionView):Promise<ConversionEvidence>{
  const access=await receptionAccess(db,e,channel,id);
  const env=waEnvironment();
  const rows=(await db.query(channel==='whatsapp'
    ? "SELECT id,LEFT(body,240) AS question,MIN(created_at) OVER () AS first_at FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND kind<>'reaction' ORDER BY created_at DESC,id DESC LIMIT 1"
    : "SELECT id,LEFT(content,240) AS question,MIN(created_at) OVER () AS first_at FROM messages WHERE :p1 IS NOT NULL AND conversation_id=:p2 AND role='user' ORDER BY created_at DESC,id DESC LIMIT 1",[env,id])).rows;
  const inbound=rows[0];
  const consultation=await readConsultationRecord(db,channel,id);
  const leadId=access.source.lead_id??consultation?.lead_id;
  const customer=leadId&&consultation?.data?.identityReview?.state!=='pending'?await canonicalIdentity(db,leadId):undefined;
  const confirmed=customer&&customer.profile.identityLifecycle!=='pending'&&allowed(e,customer.profile);
  const linked=confirmed?
    (await origins(db,e,env,channel,[id])).filter(row=>row.thread===conversionThreadKey(channel,id)&&row.customer===customer.id):[];
  const display=conversionDisplayIdentity({confirmed:!!confirmed,name:customer?.profile.fullName});
  const first=stamp(inbound?.first_at)??Infinity,now=Date.now();
  const {order,amounts}=conversionDisplayOrder(linked,first,now,view,monitorScopes(e).finance);
  return {name:display?.name,message:inbound?.id,question:inbound?.question,
    reason:access.row?.data?.help?.reason?.slice(0,240),
    order:order?{id:order.order,state:order.state,paid:order.paid,opportunity:order.opportunity,amounts}:undefined};
}

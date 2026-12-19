import {jakartaInstant,type MetaPerformanceSnapshot} from '../../src/utils/metaAdsPerformance.ts';
import {journeySource,matchJourneyAd,type JourneySource} from '../../src/utils/customerJourney.ts';
import {matchesSlice} from '../../src/utils/journeyFlow.ts';
import {journeyFacets,type JourneySlice,type JourneyPath,reviewStages,reviewChannels,type ReviewStage,type ReviewChannel,type ReviewDimension,type ReviewReport,journeyDrillSegments,type JourneyReport,type JourneySegment} from '../../src/utils/journeyReport.ts';
import {enrollmentFirstPaidSql} from './enrollmentFinancialFacts.ts';
import {journeyTime,publicOrderSource,type JourneyDb} from './customerJourney.ts';

type Entry={customer:string;channel?:ReviewChannel;level?:string;opportunityLevel?:string;intentLevel?:string;intentFormat?:string;businessNumber?:string;at:string;source:JourneySource;newCustomer:boolean};
type Order={customer:string;order:string;at:string;paid:string;net:number;source:JourneySource};
type Outcome={customer:string;qualified:string};
export type JourneyFilter={days:7|30;finance?:boolean;operations?:boolean;slice?:JourneySlice;adId?:string;rollup?:boolean;campaign?:string;adset?:string;segment?:JourneySegment;page?:number};
const day=86400000;
const millis=(at:string)=>Date.parse(at);
const limit=25000;
const emptySegments=()=>Object.fromEntries(journeyDrillSegments.map(s=>[s,new Map<string,string>()])) as Record<JourneySegment,Map<string,string>>;
type Segments=ReturnType<typeof emptySegments>;
function recordProgress(segments:Segments,customer:string,at:string,span:number,now:number,qualifiedAt:string|undefined,customerOrders:Order[]){
  let net=0;
  const since=millis(at),until=since+span;
  const within=(when:string)=>millis(when)>=since&&millis(when)<until&&millis(when)<=now;
  if(within(qualifiedAt??''))segments.qualified.set(customer,at);
  const first=customerOrders.map(o=>o.paid).filter(Boolean).sort()[0];
  if(first&&within(first))segments.buyers.set(customer,at);
  for(const order of customerOrders)if(within(order.at)){
    segments.registered.set(customer,at);
    net+=order.net;
  }
  // The cohort window fixes who entered each stage. Later progress still clears the review list.
  if(!first||millis(first)>now){
    if(segments.registered.has(customer))segments.orderedOnly.set(customer,
      customerOrders.filter(o=>millis(o.at)<=now).map(o=>o.at).sort().at(-1)!);
    else if(segments.qualified.has(customer)&&!customerOrders.some(o=>millis(o.at)<=now))
      segments.consultedOnly.set(customer,qualifiedAt!);
  }
  return net;
}
// Stage counts need not be nested. Only actual shared identities can connect two stages.
function overlap(s:Segments){
  const registered=[...s.registered.keys()];
  return {qualifiedRegistered:registered.filter(id=>s.qualified.has(id)).length,
    registeredBuyers:registered.filter(id=>s.buyers.has(id)).length};
}
function combine(groups:Iterable<Segments>){
  const result=emptySegments();
  for(const group of groups)for(const key of journeyDrillSegments){
    for(const [id,at] of group[key])result[key].set(id,at);
  }
  for(const id of result.acquired.keys())result.returning.delete(id);
  return result;
}
// Use a publisher only when the entry supplies evidence. Do not promote a destination to a publisher.
function originFor(entry:Entry){
  const s=entry.source;
  if(s.status!=='conflict'){
    if(s.site)return s.site;
    const channel=s.channel?.toLowerCase();
    if(channel==='google'||channel==='tiktok'||channel==='youtube')return channel;
  }
  return entry.channel??'unknown';
}
const validLevel=/^HSK (?:[1-9]|4[AB])$/;
function levelFor(entry:Entry){
  if(entry.intentLevel)return entry.intentLevel;
  if(entry.level&&validLevel.test(entry.level))return entry.level;
  // Do not present a sales opportunity as an explicit customer preference.
  return entry.opportunityLevel&&validLevel.test(entry.opportunityLevel)?'opportunity_'+entry.opportunityLevel:'unknown';
}
function crmChannel(entryPoint:string):ReviewChannel{
  if(entryPoint==='sales_manual')return 'manual';
  if(entryPoint==='whatsapp')return 'whatsapp';
  if(['enrollment','contact_form','standalone_chat','website','chat'].includes(entryPoint))return 'web';
  return 'unknown';
}
function newPathIndex(slice?:JourneySlice){
  const bins=new Map<string,JourneyPath>(),allowed=slice?new Set<string>():undefined;
  return {
    allowed,
    rows:()=>[...bins.values()],
    record(entry:Entry,group:string,segments:Segments,advert?:string){
      const id=entry.customer;
      const level=levelFor(entry);
      const origin=originFor(entry),format=entry.intentFormat??'unknown';
      const registered=segments.registered.has(id),paid=segments.buyers.has(id);
      const key=JSON.stringify([group,origin,advert,level,format,registered,paid]);
      let bin=bins.get(key);
      if(!bin){
        bin={group,origin,level,format,...(advert?{advert}:{}),registered,paid,count:0,qualified:0,consultedOnly:0,orderedOnly:0};
        bins.set(key,bin);
      }
      bin.count++;
      for(const stage of ['qualified','consultedOnly','orderedOnly'] as const)if(segments[stage].has(id))bin[stage]++;
      if(allowed&&slice&&matchesSlice(bin,slice))allowed.add(id);
    }
  };
}

export function journeySlice(params:URLSearchParams){
  const slice:JourneySlice={};
  for(const key of journeyFacets){
    const value=params.get('path_'+key);
    if(value===null)continue;
    if(!value.trim()||value.length>90||!/^[a-zA-Z0-9 +_-]+$/.test(value))return null;
    slice[key]=value;
  }
  return Object.keys(slice).length?slice:undefined;
}

function memberPage(segments:Segments,segment:JourneySegment,page:number|undefined,numbers:Map<string,string|undefined>,allowed?:Set<string>){
  const offset=(page??0)*30;
  const oldestFirst=segment==='consultedOnly'||segment==='orderedOnly';
  const members=[...segments[segment]].filter(([id])=>!allowed||allowed.has(id)).sort(([a,x],[b,y])=>
    (oldestFirst?x.localeCompare(y):y.localeCompare(x))||a.localeCompare(b));
  const pageMembers=members.slice(offset,offset+30).map(([id,at])=>({
    id,at,businessNumber:numbers.get(id),segments:journeyDrillSegments.filter(key=>segments[key].has(id))
  }));
  return {members:pageMembers,total:members.length};
}
export function projectJourneyReport(snapshot:MetaPerformanceSnapshot,filter:JourneyFilter,entries:Entry[],orders:Order[],outcomes:Outcome[],now:number):JourneyReport{
  const start=+jakartaInstant(snapshot.from),end=+jakartaInstant(snapshot.to,true);
  const span=filter.days*day;
  const inPeriod=(at:string)=>millis(at)>=start&&millis(at)<end&&millis(at)<=now;
  const campaigns=new Map(snapshot.ads.map(ad=>[ad.adId,ad]));
  const evidence={unmatched:0,conflicts:0,unknown:0,matched:0,withMedia:0,withPlacement:0};
  const groups=new Map(snapshot.ads.map(ad=>[ad.adId,{
    segments:emptySegments(),
    net:0,linkedPaid:0,headlines:new Set<string>(),placementKnown:0,matches:0
  }]));
  const qualified=new Map<string,string>();
  for(const q of outcomes)if(q.qualified&&(!qualified.has(q.customer)||q.qualified<qualified.get(q.customer)!))qualified.set(q.customer,q.qualified);
  const byCustomer=new Map<string,Order[]>(),seen=new Set<string>();
  for(const o of orders){
    if(seen.has(o.order))continue;
    seen.add(o.order);
    const history=byCustomer.get(o.customer)??[];history.push(o);byCustomer.set(o.customer,history);
    if(!inPeriod(o.at)||!o.source.adId)continue;
    if(matchJourneyAd(o.source,campaigns.get(o.source.adId),snapshot.accountId).status!=='matched')continue;
    const g=groups.get(o.source.adId)!;
    g.segments.linkedOrders.set(o.customer,o.at);
    if(o.paid&&millis(o.paid)<=now)g.linkedPaid++;
  }
  const numbers=new Map(entries.filter(e=>e.businessNumber).map(e=>[e.customer,e.businessNumber]));
  const acquired=new Set<string>(),paths=newPathIndex(filter.slice);
  for(const entry of [...entries].sort((a,b)=>a.at.localeCompare(b.at))){
    const {customer,at,source:s}=entry;
    if(!customer||!inPeriod(at))continue;
    // Reserve the first confirmed entry before inspecting ad evidence. A later ad cannot
    // reclaim a customer whose original source was missing, conflicting or organic.
    const first=entry.newCustomer&&!acquired.has(customer);
    if(first)acquired.add(customer);
    const source=matchJourneyAd(s,campaigns.get(s.adId??''),snapshot.accountId);
    if(source.status==='conflict'){evidence.conflicts++;continue;}
    if(!source.adId){evidence.unknown++;continue;}
    if(source.status!=='matched'){evidence.unmatched++;continue;}
    const g=groups.get(source.adId)!;
    evidence.matched++;g.matches++;
    if(source.headline&&g.headlines.size<5)g.headlines.add(source.headline);
    if(source.media)evidence.withMedia++;
    if(source.placement){evidence.withPlacement++;g.placementKnown++;}
    if(!entry.newCustomer){
      if(!g.segments.acquired.has(customer)&&!g.segments.returning.has(customer))g.segments.returning.set(customer,at);
      continue;
    }
    if(!first)continue;
    g.segments.acquired.set(customer,at);g.segments.returning.delete(customer);
    g.net+=recordProgress(g.segments,customer,at,span,now,qualified.get(customer),byCustomer.get(customer)??[]);
    paths.record(entry,source.adId,g.segments,source.adId);
  }
  const report:JourneyReport={paths:filter.segment?undefined:paths.rows(),from:snapshot.from,to:snapshot.to,accountId:snapshot.accountId,days:filter.days,
    mature:now>=end+span,asOf:new Date(now).toISOString(),evidence,ads:[]};
  for(const [adId,g] of groups){
    const {acquired,returning,qualified,registered,buyers,linkedOrders}=g.segments;
    report.ads.push({adId,...overlap(g.segments),acquired:acquired.size,returning:returning.size,qualified:qualified.size,registered:registered.size,
      consultedOnly:g.segments.consultedOnly.size,orderedOnly:g.segments.orderedOnly.size,
      buyers:buyers.size,linkedOrders:linkedOrders.size,net:filter.finance?g.net:null,linkedPaid:g.linkedPaid,headlines:[...g.headlines],
      placementKnown:g.placementKnown,matches:g.matches});
    if(filter.adId===adId&&filter.segment){
      Object.assign(report,memberPage(g.segments,filter.segment,filter.page,numbers,paths.allowed));
    }
  }
  if(filter.rollup&&filter.segment){
    const scoped=snapshot.ads.filter(a=>(!filter.campaign||a.campaignId===filter.campaign)&&(!filter.adset||a.adsetId===filter.adset));
    Object.assign(report,memberPage(combine(scoped.map(a=>groups.get(a.adId)!.segments)),filter.segment,filter.page,numbers,paths.allowed));
  }
  return report;
}

// Scope to one environment, confirmed canonical customers and the chosen WIB interval.
// Reject oversized selections instead of reporting partial counts or truncated CAC.
async function readFacts(db:JourneyDb,env:string,snapshot:{from:string;to:string},filter:{finance?:boolean;operations?:boolean;segment?:JourneySegment;byChannel?:boolean;dimension?:ReviewDimension}){
  const period=[env,jakartaInstant(snapshot.from),jakartaInstant(snapshot.to,true)];
  const root="COALESCE(NULLIF(l.profile->>'$.identityMergedInto','null'),l.id)";
  const confirmed="COALESCE(c.profile->>'$.identityLifecycle','')<>'pending' AND COALESCE(l.profile->>'$.identityLifecycle','')<>'pending'";
  const customers=` JOIN portal_leads c ON c.id=${root} `;
  async function bounded(sql:string,args:unknown[]){
    const result=await db.query(sql+' LIMIT '+(limit+1),args);
    if(result.rows.length>limit)throw Object.assign(Error('journey_range_too_large'),{status:413});
    return result.rows;
  }
  const withOwner=filter.operations&&filter.segment;
  // A customer can have multiple learners. Only a single unambiguous opportunity level is useful.
  const opportunity=`(SELECT IF(MIN(o.level)=MAX(o.level),MIN(o.level),NULL)
    FROM enrollment_opportunities o WHERE o.lead_id=c.id) AS opportunity_level,`;
  const facet=(filter.byChannel?'':opportunity)+(withOwner||filter.dimension==='owner'?`c.profile->>'$.owner' AS owner_id,
    (SELECT u.display_name FROM crm_users u WHERE u.id=c.profile->>'$.owner') AS owner_name,`:'')+
    "c.profile->>'$.targetHskLevel' AS target_level,";
  const wa=await bounded(`SELECT c.id AS customer,c.profile->>'$.businessNumber' AS business_number,${facet}m.created_at AS at_time,
    m.data->'$.referral' AS referral,m.data->'$.journeyEntry' AS entry_data,
    (l.id=c.id AND (m.data->>'$.journeyNew'='true' OR
      (m.data->>'$.firstAdEntry'='true' AND c.profile->>'$.entryPoint'='whatsapp'
       AND EXISTS (SELECT 1 FROM whatsapp_identities i WHERE i.environment=w.environment
          AND i.id=w.identity_id AND i.lead_id=c.id AND i.created_at=c.created_at)))) AS new_customer
    FROM whatsapp_messages m JOIN whatsapp_conversations w ON m.environment=w.environment AND w.id=m.conversation_id
    JOIN portal_leads l ON l.id=w.lead_id ${customers}
    WHERE m.environment=:p1 AND m.direction='in' AND m.kind<>'reaction' AND m.created_at>=:p2 AND m.created_at<:p3
      AND ${confirmed} AND (JSON_TYPE(m.data->'$.referral')='OBJECT' OR JSON_TYPE(m.data->'$.journeyEntry')='OBJECT'
        OR m.data->>'$.journeyNew'='true')`,period);
  const web=await bounded(`SELECT c.id AS customer,c.profile->>'$.businessNumber' AS business_number,${facet}t.first_source AS entry_data,
    IF(t.business_kind='lead',IF(t.first_source->>'$.journeyNew'='false',t.created_at,l.created_at),t.updated_at) AS at_time,(t.business_kind='lead' AND l.id=c.id AND
      (t.first_source->>'$.journeyNew'='true' OR (t.first_source->>'$.journeyNew' IS NULL AND EXISTS
        (SELECT 1 FROM meta_conversion_events ev WHERE ev.environment=t.environment AND ev.touch_id=t.id
         AND ev.event_name='Lead' AND ev.business_key=CONCAT('lead:',l.id))))) AS new_customer
    FROM meta_conversion_touches t JOIN portal_leads l ON t.lead_id=l.id ${customers}
    WHERE t.environment=:p1 AND ${confirmed} AND (
      (t.business_kind='lead' AND COALESCE(l.profile->>'$.entryPoint','')<>'whatsapp' AND
        ((COALESCE(t.first_source->>'$.journeyNew','')<>'false' AND l.created_at>=:p2 AND l.created_at<:p3)
        OR (t.first_source->>'$.journeyNew'='false' AND t.created_at>=:p2 AND t.created_at<:p3)))
      OR (t.business_kind='visitor_source' AND t.updated_at>c.created_at AND t.updated_at>=:p2 AND t.updated_at<:p3))`,period);
  const collect=(rows:typeof wa,channel:ReviewChannel)=>rows.map(r=>({channel,customer:r.customer,owner:r.owner_id as string|undefined,ownerName:r.owner_name as string|undefined,level:r.target_level as string|undefined,opportunityLevel:r.opportunity_level as string|undefined,
    businessNumber:r.business_number&&r.business_number!=='null'?String(r.business_number):undefined,at:journeyTime(r.at_time),source:journeySource(r.referral??r.entry_data),
    newCustomer:Number(r.new_customer)===1}));
  const entries=[...collect(wa,'whatsapp'),...collect(web,'web')];
  if(filter.byChannel){
    // A confirmed CRM customer may have no marketing touch. Keep these rows out of ad attribution.
    const roster=await bounded(`SELECT c.id AS customer,c.business_number,${facet}${opportunity}c.created_at AS at_time,
      c.profile->>'$.entryPoint' AS entry_point
      FROM portal_leads c
      WHERE c.created_at>=:p1 AND c.created_at<:p2
        AND COALESCE(c.profile->>'$.identityLifecycle','')<>'pending'
        AND NULLIF(c.profile->>'$.identityMergedInto','null') IS NULL`,period.slice(1));
    const captured=new Set(entries.filter(e=>e.newCustomer).map(e=>e.customer));
    const levels=new Map(roster.map(r=>[r.customer,r.opportunity_level]));
    for(const row of roster){
      if(captured.has(row.customer))continue;
      entries.push(...collect([{...row,new_customer:1}],crmChannel(row.entry_point)));
    }
    for(const entry of entries)entry.opportunityLevel=levels.get(entry.customer);
  }
  const ids=[...new Set(entries.filter(e=>e.newCustomer&&(filter.byChannel||e.source.adId)).map(e=>e.customer))];
  const selected="SELECT picked.id FROM JSON_TABLE(:p4,'$[*]' COLUMNS(id VARCHAR(191) PATH '$')) picked";
  const args=[...period,JSON.stringify(ids)];
  const net=filter.finance?`CAST(o.received AS SIGNED)-COALESCE((SELECT SUM(p.amount-COALESCE((SELECT SUM(r.amount) FROM enrollment_refund_returns r
       WHERE r.refund_reference=p.reference),0)) FROM enrollment_refund_payments p WHERE p.order_id=o.id),0)`:'NULL';
  const orders=await bounded(`SELECT c.id AS customer,o.id,o.created_at,${filter.byChannel?'':'a.attribution,w.source AS wa_source,'}${enrollmentFirstPaidSql('o',':p1')} AS paid_at,${net} AS net
    FROM enrollment_orders o JOIN enrollment_customer_records k ON k.kind='order' AND k.record_id=o.id
    JOIN portal_leads l ON l.id=k.lead_id ${customers}
    ${filter.byChannel?'':`LEFT JOIN whatsapp_enrollment_links w ON w.environment=:p1 AND w.kind='order' AND w.record_id=o.id AND w.lead_id=k.lead_id
      AND EXISTS (SELECT 1 FROM whatsapp_conversations own WHERE own.environment=w.environment
        AND own.id=w.conversation_id AND own.lead_id=w.lead_id)
    LEFT JOIN enrollment_record_attribution a ON a.kind='order' AND a.record_id=o.id`}
    WHERE ${confirmed} AND (c.id IN (${selected}) ${filter.byChannel?'':'OR (o.created_at>=:p2 AND o.created_at<:p3)'})`,args);
  const qualified=ids.length?await bounded(`SELECT c.id AS customer,MIN(q.first_qualified_at) AS qualified
    FROM consultation_records q JOIN portal_leads l ON l.id=q.lead_id ${customers}
    WHERE q.environment=:p1 AND q.first_qualified_at IS NOT NULL AND ${confirmed} AND c.id IN
      (SELECT picked.id FROM JSON_TABLE(:p2,'$[*]' COLUMNS(id VARCHAR(191) PATH '$')) picked) GROUP BY c.id`,[env,JSON.stringify(ids)]):[];
  const intents=new Map<string,{intentLevel?:string;intentFormat?:string}>();
  if(ids.length){
    const values=await bounded(`SELECT c.id AS customer,q.data->'$.facts.current.level.fact.value' AS interest_level,
      q.data->'$.facts.current.format.fact.value' AS interest_format
      FROM consultation_records q JOIN portal_leads l ON l.id=q.lead_id ${customers}
      WHERE q.environment=:p1 AND ${confirmed} AND c.id IN
        (SELECT picked.id FROM JSON_TABLE(:p2,'$[*]' COLUMNS(id VARCHAR(191) PATH '$')) picked)
        AND (JSON_TYPE(q.data->'$.facts.current.level.fact.value')='ARRAY'
          OR JSON_TYPE(q.data->'$.facts.current.format.fact.value')='ARRAY')
      ORDER BY q.updated_at DESC,q.id DESC`,[env,JSON.stringify(ids)]);
    function preference(raw:unknown,pattern:RegExp){
      let choices=raw;
      if(typeof choices==='string'){
        try{choices=JSON.parse(choices)}catch{return}
      }
      if(!Array.isArray(choices))return;
      return [...new Set(choices.filter(v=>typeof v==='string'&&pattern.test(v)))].sort().join('+')||undefined;
    }
    // Never manufacture a level/format pair by joining two unrelated conversations.
    for(const row of values)if(!intents.has(row.customer))intents.set(row.customer,{
      intentLevel:preference(row.interest_level,validLevel),
      intentFormat:preference(row.interest_format,/^(small|standard|one-on-one)$/)
    });
  }
  return {entries:entries.map(entry=>({...entry,...intents.get(entry.customer)})),orders:orders.map(o=>({customer:o.customer,order:o.id,
    at:journeyTime(o.created_at),paid:journeyTime(o.paid_at),net:Number(o.net),source:publicOrderSource(o).source})),
    outcomes:qualified.map(q=>({customer:q.customer,qualified:journeyTime(q.qualified)}))};
}

function addMemberContext(report:Pick<JourneyReport,'members'>,entries:Awaited<ReturnType<typeof readFacts>>['entries']){
  if(!report.members?.length)return;
  const members=new Map(report.members.map(m=>[m.id,m]));
  for(const entry of entries){
    const member=members.get(entry.customer);
    if(!member)continue;
    member.ownerName=entry.ownerName||(entry.owner&&entry.owner!=='null'?undefined:null);
    if(entry.level&&validLevel.test(entry.level))member.targetLevel=entry.level;
    members.delete(entry.customer);
    if(!members.size)break;
  }
}

export async function readJourneyReport(db:JourneyDb,env:string,snapshot:MetaPerformanceSnapshot,filter:JourneyFilter,now:number){
  const facts=await readFacts(db,env,snapshot,filter);
  const report=projectJourneyReport(snapshot,filter,facts.entries,facts.orders,facts.outcomes,now);
  if(filter.operations)addMemberContext(report,facts.entries);
  return report;
}

// Operations can review confirmed new entries without ad management, ad metadata or financial access.
export async function readChannelReview(db:JourneyDb,env:string,range:{from:string;to:string},
  filter:{days:7|30;dimension?:ReviewDimension;slice?:JourneySlice;snapshot?:MetaPerformanceSnapshot;channel?:string;segment?:ReviewStage;page:number},now:number):Promise<ReviewReport>{
  const {entries,orders,outcomes}=await readFacts(db,env,range,{byChannel:true,operations:true,segment:filter.segment,dimension:filter.dimension});
  const qualified=new Map<string,string>(outcomes.map(q=>[q.customer,q.qualified]));
  const history=new Map<string,Order[]>();
  for(const order of orders){
    const list=history.get(order.customer)??[];
    list.push(order);history.set(order.customer,list);
  }
  const numbers=new Map<string,string|undefined>();
  const paths=newPathIndex(filter.slice);
  const ads=filter.snapshot&&new Map(filter.snapshot.ads.map(ad=>[ad.adId,ad]));
  const groups=new Map<string,Segments>();
  const labels=new Map<string,string>();
  if(!filter.dimension||filter.dimension==='channel'){
    for(const ch of reviewChannels)if(ch==='whatsapp'||ch==='web')groups.set(ch,emptySegments());
  }
  for(const entry of entries.sort((a,b)=>a.at.localeCompare(b.at))){
    if(!entry.newCustomer||!entry.customer||numbers.has(entry.customer)||!(millis(entry.at)<=now))continue;
    numbers.set(entry.customer,entry.businessNumber);
    let key:string=entry.channel;
    if(filter.dimension==='level'||filter.dimension==='format'){
      key=filter.dimension==='level'?levelFor(entry):entry.intentFormat??'unknown';
    }else if(filter.dimension==='owner'){
      key=entry.owner&&entry.owner!=='null'?'owner:'+entry.owner:'unknown';
      if(entry.ownerName)labels.set(key,entry.ownerName);
    }
    const segments=groups.get(key)??emptySegments();
    groups.set(key,segments);
    segments.acquired.set(entry.customer,entry.at);
    recordProgress(segments,entry.customer,entry.at,filter.days*day,now,
      qualified.get(entry.customer),history.get(entry.customer)??[]);
    const match=ads&&matchJourneyAd(entry.source,ads.get(entry.source.adId??''),filter.snapshot?.accountId);
    const advert=match?.status==='matched'?match.adId:match?(match.adId||match.status==='conflict'?'unmatched':'none'):undefined;
    paths.record(entry,key,segments,advert);
  }
  const result:ReviewReport={paths:filter.segment?undefined:paths.rows(),from:range.from,to:range.to,asOf:new Date(now).toISOString(),days:filter.days,
    channels:[...groups].map(([channel,segments])=>({channel,label:labels.get(channel),...overlap(segments),
      ...Object.fromEntries(reviewStages.map(stage=>[stage,segments[stage].size])) as Record<ReviewStage,number>})),
    ...(filter.segment&&filter.channel?memberPage(filter.channel==='all'?combine(groups.values()):groups.get(filter.channel)??emptySegments(),filter.segment,filter.page,numbers,paths.allowed):{})};
  addMemberContext(result,entries);
  return result;
}

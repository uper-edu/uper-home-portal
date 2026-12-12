import {validContactEmail} from './contactEmail';
import {parseContactPhone} from './contactPhone';
import {maskEnrollmentEmail} from './enrollmentEmailIdentity';
import {monitorCalendarDay,type MonitorChannel} from './consultationMonitor';
import {formatCrmOperatingTime} from './crmOperatingTime';

export const conversionDayMs=86_400_000;
export const conversionWindowMs=7*conversionDayMs;
export const conversionStages=['missing_v3','not_qualified','unqualified','anonymous','linked','order','paid','closed','unknown'] as const;
export type ConversionStage=typeof conversionStages[number];
export const conversionSources=['meta_direct','meta_chat','web_handoff','organic','other','unknown'] as const;
export type ConversionSource=typeof conversionSources[number];
export type ConversionView='current'|'seven';
export type ConversionRisk='urgent'|'support'|'staff'|'normal';

export const conversionLevels=['HSK 1','HSK 2','HSK 3','HSK 4','HSK 5','HSK 6','HSK 7','HSK 8','HSK 9'] as const;
export type ConversionLevel=typeof conversionLevels[number];
export type ConversionLevelGroup=ConversionLevel|'multiple'|'unknown';
export type ConversionTimeAxis='inbound'|'conversation';

export interface ConversionActivity {
  first:number;
  last:number;
  recent:number;
  outbound?:number;
  levels?:ConversionLevel[];
  group:string;
  channel:MonitorChannel;
}

export interface ConversionThread extends ConversionActivity {
  id:string;
  day:string;
  stages:Record<ConversionView,ConversionStage>;
  observing:boolean;
  source:ConversionSource;
  sourcePath?:string;
  number?:string;
  owner?:string;
  risk:ConversionRisk;
  orderAmounts?:Partial<Record<ConversionView,ConversionOrderAmounts>>;
  displayIdentity?:ConversionDisplayIdentity;
}
export interface ConversionDisplayIdentity {name?:string;contact?:string}

export function conversionDisplayIdentity({confirmed,name,phone,email}:{
  confirmed:boolean;name?:unknown;phone?:unknown;email?:unknown;
}):ConversionDisplayIdentity|undefined {
  if(!confirmed)return;
  const candidate=typeof name==='string'?name.trim():'';
  const number=parseContactPhone(phone)??parseContactPhone(candidate);
  const address=[email,candidate].find(value=>typeof value==='string'&&validContactEmail(value));
  const safeName=candidate&&candidate!=='Anonymous visitor'&&!candidate.includes('@')&&!/^\+?[\d\s().-]+$/.test(candidate)
    ?candidate.slice(0,120):undefined;
  const contact=number?'WhatsApp ····'+number.number.slice(-4):typeof address==='string'?maskEnrollmentEmail(address.trim()):undefined;
  if(safeName||contact)return {name:safeName,contact};
}

export interface ConversionOrderAmounts {due:number;received:number;afterWindow?:true}
export interface ConversionOrder {
  id:string;
  created:number;
  paid?:number;
  currentPaid:boolean;
  closed:boolean;
  state?:string;
  amounts?:ConversionOrderAmounts;
}
export interface ConversionEvidence {
  name?:string;
  message?:string;
  question?:string;
  reason?:string;
  order?:{id:string;state?:string;paid?:number;opportunity?:string;amounts?:ConversionOrderAmounts};
}
export interface ConversionSnapshot {
  now:number;
  days:string[];
  threads:ConversionThread[];
  peers?:ConversionActivity[];
  finance:boolean;
  owners:Record<string,string>;
  unavailable?:'simulation';
}
export interface ConversionEvidenceInput {
  first:number;
  now:number;
  qualified?:number;
  historicQualified?:number;
  v3State?:'missing'|'not_qualified';
  v3DecisionAt?:number;
  qualifiedWithoutDate?:boolean;
  identity:boolean;
  linkedAt?:number;
  finance:boolean;
  orders:ConversionOrder[];
}

function conversionCutoff(first:number,now:number,view:ConversionView){
  return view==='seven'?Math.min(first+conversionWindowMs,now):now;
}

function conversionOrdersWithin<T extends ConversionOrder>(orders:readonly T[],first:number,cutoff:number){
  return orders.filter(order=>order.created>=first&&order.created<=cutoff);
}

function conversionOrderPaidBy(order:ConversionOrder,cutoff:number){
  return typeof order.paid==='number'&&order.paid>=order.created&&order.paid<=cutoff;
}

function conversionOrderPaidWithoutDate(order:ConversionOrder){
  return order.currentPaid&&!(typeof order.paid==='number'&&order.paid>=order.created);
}

export function conversionDisplayOrder<T extends ConversionOrder>(orders:readonly T[],first:number,now:number,view:ConversionView,finance:boolean){
  const choose=(mode:ConversionView)=>{
    const cutoff=conversionCutoff(first,now,mode);
    const rank=(order:T)=>mode==='seven'?conversionOrderPaidBy(order,cutoff)?2:Number(conversionOrderPaidWithoutDate(order)):
      Number(order.currentPaid);
    return conversionOrdersWithin(orders,first,cutoff).sort((a,b)=>
      rank(b)-rank(a)||Number(a.closed)-Number(b.closed)||b.created-a.created||a.id.localeCompare(b.id))[0];
  };
  const selected=choose(view);
  if(selected||view==='current'||!finance)return {order:selected,amounts:finance?selected?.amounts:undefined};
  const later=choose('current');
  return {order:later,amounts:later?.amounts?{...later.amounts,afterWindow:true as const}:undefined};
}

export function conversionStage(input:ConversionEvidenceInput, view:ConversionView):ConversionStage {
  const {first,now,qualifiedWithoutDate,identity,linkedAt,finance}=input;
  const qualified=view==='seven'?input.historicQualified??input.qualified:input.qualified;
  const cutoff=conversionCutoff(first,now,view);
  const orders=conversionOrdersWithin(input.orders,first,cutoff);
  if(orders.length){
    if(!finance)return 'order';
    if(view==='current'){
      if(orders.some(order=>order.currentPaid&&!order.closed))return 'paid';
      return orders.every(order=>order.closed)?'closed':'order';
    }
    if(orders.some(order=>conversionOrderPaidBy(order,cutoff)))return 'paid';
    if(orders.some(conversionOrderPaidWithoutDate))return 'unknown';
    // Closed status has no single historical effective timestamp. An order existed by the deadline.
    return 'order';
  }
  if(input.v3State==='missing')return 'missing_v3';
  if(qualifiedWithoutDate&&view==='seven')return 'unknown';
  if(!qualifiedWithoutDate&&!(qualified!==undefined&&qualified>=first&&qualified<=cutoff)){
    const negativeIsInWindow=view==='current'||(input.v3DecisionAt!==undefined&&input.v3DecisionAt>=first&&input.v3DecisionAt<=cutoff);
    return input.v3State==='not_qualified'&&negativeIsInWindow?'not_qualified':'unqualified';
  }
  if(!identity)return 'anonymous';
  if(view==='seven'&&cutoff<now){
    if(linkedAt===undefined)return 'unknown';
    if(linkedAt>cutoff)return 'anonymous';
  }
  return 'linked';
}

export const conversionThreadKey=(channel:MonitorChannel,id:string)=>channel+'/'+id;

export function uniqueConversionOrigins<T extends {order:string;thread:string}>(rows:readonly T[]){
  const byOrder=new Map<string,Map<string,T>>();
  for(const row of rows){
    const origins=byOrder.get(row.order)??new Map<string,T>();
    origins.set(row.thread,row);
    byOrder.set(row.order,origins);
  }
  return [...byOrder.values()].flatMap(origins=>origins.size===1?[...origins.values()]:[]);
}

export const conversionRiskPriority:Record<ConversionRisk,number>={normal:0,staff:1,support:2,urgent:3};
const stagePriority:Record<ConversionStage,number>={missing_v3:0,not_qualified:0,unqualified:0,anonymous:1,linked:2,closed:3,unknown:4,order:5,paid:6};
export const conversionHasTrackedProgress=(stage:ConversionStage)=>stagePriority[stage]>0;

export function consultationStatedLevels(record:{fact?:{certainty?:string;value?:unknown}}|null|undefined):ConversionLevel[]{
  const value=record?.fact?.value;
  return record?.fact?.certainty==='stated'&&Array.isArray(value)?conversionLevels.filter(level=>value.includes(level)):[];
}

/** Only actual display/delivery evidence within the observation window can move the time point. */
export function confirmedConversionOutbound(lastInbound:number,now:number,at:number|undefined){
  return at!==undefined&&Number.isFinite(at)&&lastInbound<at&&at<=now?at:undefined;
}

export function conversionScatterPoints(selected:readonly ConversionThread[],all:readonly ConversionActivity[],view:ConversionView){
  const groups=<T extends ConversionActivity>(threads:readonly T[])=>{
    const result=new Map<string,T[]>();
    for(const thread of threads){
      const items=result.get(thread.group);
      if(items)items.push(thread);
      else result.set(thread.group,[thread]);
    }
    return result;
  };
  const complete=groups(all);
  const leads=groups(selected.filter(thread=>conversionHasTrackedProgress(thread.stages[view])));
  const conversations=selected.filter(thread=>!conversionHasTrackedProgress(thread.stages[view]))
    .map<[string,ConversionThread[]]>(thread=>[conversionThreadKey(thread.channel,thread.id),[thread]]);
  return [...leads,...conversations].map(([id,threads])=>{
    const stage=threads.reduce((best,t)=>stagePriority[t.stages[view]]>stagePriority[best]?t.stages[view]:best,threads[0].stages[view]);
    const isLead=conversionHasTrackedProgress(stage);
    const related=isLead?complete.get(id)??threads:threads;
    const channels=[...new Set(related.map(t=>t.channel))];
    const risk=threads.reduce((best,t)=>conversionRiskPriority[t.risk]>conversionRiskPriority[best]?t.risk:best,'normal' as ConversionRisk);
    let first=Infinity,latest=0,outbound=0,recent=0;
    const levels=new Set<ConversionLevel>();
    for(const row of related){
      first=Math.min(first,row.first);
      latest=Math.max(latest,row.last);
      outbound=Math.max(outbound,row.outbound??0);
      recent+=row.recent;
      for(const level of row.levels??[])levels.add(level);
    }
    const levelGroup:ConversionLevelGroup=levels.size>1?'multiple':levels.values().next().value??'unknown';
    const orderThread=threads.find(thread=>thread.stages[view]===stage&&thread.orderAmounts?.[view]);
    const displayIdentity=threads.find(thread=>thread.displayIdentity?.name)?.displayIdentity
      ??threads.find(thread=>thread.displayIdentity)?.displayIdentity;
    return {id,stage,risk,isLead,shape:channels.length>1?'both' as const:channels[0],
      first,latest,outbound,recent,levels:conversionLevels.filter(level=>levels.has(level)),levelGroup,threads,displayIdentity,
      orderAmounts:orderThread?.orderAmounts?.[view],orderThread:orderThread?conversionThreadKey(orderThread.channel,orderThread.id):undefined};
  });
}
export type ConversionScatterPoint=ReturnType<typeof conversionScatterPoints>[number];

export function conversionConversationThreads(threads:readonly ConversionThread[]){
  const latest=new Map<MonitorChannel,ConversionThread>();
  for(const row of threads){
    const chosen=latest.get(row.channel);
    if(!chosen||row.last>chosen.last)latest.set(row.channel,row);
  }
  return [...latest.values()];
}


export function conversionPointTime(point:Pick<ConversionScatterPoint,'latest'|'outbound'>,axis:ConversionTimeAxis){
  const outgoing=axis==='conversation'&&point.outbound>point.latest;
  return {at:outgoing?point.outbound:point.latest,actor:outgoing?'uper' as const:'customer' as const};
}

/** Area increases continuously; the saturating curve keeps very active leads in scale. */
export function conversionPointDiameter(messages:number){
  const count=Math.max(0,messages);
  return Math.sqrt(6**2+(23**2-6**2)*(count/(count+7)));
}

export type ConversionTimeRange=readonly [number,number];

export const conversionMinTimeRange=15*60_000;
export type ConversionTimePreset='today'|'six_hours'|'day';

export function conversionPresetTimeRange(preset:ConversionTimePreset,now:number,extent:ConversionTimeRange):ConversionTimeRange {
  const end=Math.max(extent[0]+1,Math.min(now,extent[1]));
  const start=preset==='today'?Date.parse(monitorCalendarDay(now)+'T00:00:00+07:00'):
    now-(preset==='six_hours'?6:24)*3_600_000;
  return [Math.max(extent[0],Math.min(start,end-1)),end];
}

export function conversionWibTimeInput(at:number){
  return formatCrmOperatingTime(new Date(at).toISOString(),'Asia/Jakarta').slice(0,16).replace(' ','T');
}

export function conversionCustomTimeRange(from:string,to:string,extent:ConversionTimeRange):
  {range:ConversionTimeRange}|{issue:'incomplete'|'reversed'|'outside'|'too_short'} {
  const parse=(input:string)=>{
    const at=Date.parse(input+'+07:00');
    return Number.isFinite(at)&&conversionWibTimeInput(at)===input?at:NaN;
  };
  const start=parse(from),end=parse(to);
  if(!Number.isFinite(start)||!Number.isFinite(end))return {issue:'incomplete'};
  if(end<=start)return {issue:'reversed'};
  if(start<extent[0]||end>extent[1])return {issue:'outside'};
  if(end-start<conversionMinTimeRange)return {issue:'too_short'};
  return {range:[start,end]};
}

export function boundConversionRange(requested:ConversionTimeRange,limit:ConversionTimeRange,minRange=conversionMinTimeRange):ConversionTimeRange {
  const span=Math.min(limit[1]-limit[0],Math.max(minRange,requested[1]-requested[0]));
  const left=(requested[0]+requested[1]-span)/2;
  const start=Math.max(limit[0],Math.min(left,limit[1]-span));
  return [start,start+span];
}

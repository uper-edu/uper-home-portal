import type {EnrollmentClassIdentity} from './enrollmentCatalog';
/** Read-only registration facts. They never advance a salesperson's recorded stage. */
export const enrollmentProgressStates = ['proof_review','partial_review','closed_review','partial','awaiting_payment','payment_paused','paid_cancelled','refunding','waitlist','lesson_pending','lesson_confirmed','preferences','paid','refunded','expired','ended','request_closed','unknown'] as const;
export type EnrollmentProgressState=typeof enrollmentProgressStates[number];
export type EnrollmentProgressRecord={id:string;kind:string;state:string;pendingProof?:boolean;paymentPaused?:boolean;classCancelled?:boolean;appointment?:{confirmation?:unknown}|null;opportunityId?:string|null;received?:number|null;class?:(EnrollmentClassIdentity&{id?:string})|null;criteria?:{level?:string}|null};
export type EnrollmentBusinessProgress={orderCount:number;recordCount:number;opportunityCount:number;onlyOpportunity?:{id:string;level:string};counts:Partial<Record<EnrollmentProgressState,number>>;salesStages:{stage:string|null;count:number}[];worklist?:EnrollmentWorklistProgress};
export function enrollmentProgressState(row:EnrollmentProgressRecord):EnrollmentProgressState {
 if(row.kind==='order'){
  if(row.state==='paid'||row.state==='recovered')return row.classCancelled?'paid_cancelled':'paid';
  if(row.state==='paid_cancelled')return 'paid_cancelled';
  if(row.state==='refunding'||row.state==='refunded')return row.state;
  const pending=row.pendingProof||row.state==='proof_review';
  if(pending)return row.state==='expired'||row.state==='ended'||row.classCancelled?'closed_review':row.state==='partial'?'partial_review':'proof_review';
  if(row.state==='expired'||row.state==='ended')return row.state;
  if(row.classCancelled)return 'ended';
  if(row.paymentPaused)return 'payment_paused';
  return row.state==='partial'?'partial':row.state==='awaiting_payment'?'awaiting_payment':'unknown';
 }
 if(row.kind==='waitlist')return row.state==='waiting'?'waitlist':'request_closed';
 if(row.kind!=='demand')return 'unknown';
 if(row.state!=='active')return 'request_closed';
 return row.appointment?row.appointment.confirmation?'lesson_confirmed':'lesson_pending':'preferences';
}
export function enrollmentBusinessProgress(records:readonly EnrollmentProgressRecord[],opportunities:readonly {id:string;level:string;stage?:string|null;open?:boolean}[],fallbackStage?:string):EnrollmentBusinessProgress {
 const unique=[...new Map(records.map(row=>[row.kind+':'+row.id,row])).values()];
 const counts:EnrollmentBusinessProgress['counts']={};
 for(const row of unique){const state=enrollmentProgressState(row);counts[state]=(counts[state]??0)+1;}
 const distinctOpportunities=[...new Map(opportunities.map(row=>[row.id,row])).values()];
 const open=distinctOpportunities.filter(row=>row.open);
 const stages=new Map<string|null,number>();
 for(const row of open.length?open:distinctOpportunities){const stage=row.stage?.trim()||null;stages.set(stage,(stages.get(stage)??0)+1);}
 if(!distinctOpportunities.length&&fallbackStage?.trim())stages.set(fallbackStage,1);
 return {orderCount:unique.filter(row=>row.kind==='order').length,recordCount:unique.length,opportunityCount:distinctOpportunities.length,
  ...(distinctOpportunities.length===1?{onlyOpportunity:{id:distinctOpportunities[0].id,level:distinctOpportunities[0].level}}:{}),counts,
  salesStages:[...stages].map(([stage,count])=>({stage,count}))};
}
export const enrollmentProgressLabels:Record<EnrollmentProgressState,string>={proof_review:'凭证待财务核实',partial_review:'部分到账 · 凭证待核实',closed_review:'订单已终止 · 凭证待核实',partial:'部分到账 · 待补款',awaiting_payment:'待付款',payment_paused:'付款已暂停',paid_cancelled:'已到账 · 原班不开班',refunding:'退款处理中',waitlist:'候补中',lesson_pending:'待约课',lesson_confirmed:'约课已确认',preferences:'选课需求已登记',paid:'已付清 · 报名确认',refunded:'退款已完成',expired:'付款超时 · 订单终止',ended:'订单已结束',request_closed:'候补／需求已结束',unknown:'订单状态待核对'};
export function enrollmentProgressTone(state:EnrollmentProgressState):'neutral'|'success'|'info'|'warning'{
 if(['proof_review','partial_review','closed_review','paid_cancelled'].includes(state))return 'warning';
 if(['paid','lesson_confirmed'].includes(state))return 'success';
 if(['partial','refunding','waitlist','lesson_pending','preferences'].includes(state))return 'info';
 return 'neutral';
}

export type EnrollmentWorklistState=EnrollmentProgressState|'no_order'|'closed_balance';
export type EnrollmentWorklistItem={key:string;state:EnrollmentWorklistState;count:number;opportunityId?:string;level?:string;class?:EnrollmentClassIdentity};
export type EnrollmentWorklistProgress={current:EnrollmentWorklistItem[];confirmed:number;historyOrders:number;historyRequests:number};
export const worklistPriority:readonly EnrollmentWorklistState[]=['closed_review','closed_balance','paid_cancelled','unknown','partial_review','proof_review','refunding','partial','awaiting_payment','no_order','payment_paused','waitlist','lesson_pending','preferences','lesson_confirmed'];
export function enrollmentWorklistState(row:EnrollmentProgressRecord):EnrollmentWorklistState {
 const state=enrollmentProgressState(row);
 return ['expired','ended'].includes(state)&&typeof row.received==='number'&&Number.isFinite(row.received)&&row.received>0?'closed_balance':state;
}
/** Presentation only: preserve original totals/stages and every historical record. Never used for financial decisions or reports. */
export function customerEnrollmentProgress(records:readonly EnrollmentProgressRecord[],opportunities:readonly {id:string;level:string;stage?:string|null;open?:boolean}[],fallbackStage?:string):EnrollmentBusinessProgress {
 const progress=enrollmentBusinessProgress(records,opportunities,fallbackStage),unique=[...new Map(records.map(row=>[row.kind+':'+row.id,row])).values()];
 const current=new Map<string,EnrollmentWorklistItem>(),currentOpportunities=new Set<string>();
 let confirmed=0,historyOrders=0,historyRequests=0;
 for(const row of unique){
  const state=enrollmentWorklistState(row);
  // Ended registrations with known funds are not clean history. This label requests a review, not a new balance or refund.
  if(state==='paid'){confirmed++;if(row.opportunityId)currentOpportunities.add(row.opportunityId);continue;}
  if(['expired','ended','refunded'].includes(state)){historyOrders++;continue;}
  if(state==='request_closed'){historyRequests++;continue;}
  if(row.opportunityId)currentOpportunities.add(row.opportunityId);
  const level=row.class?.level??row.criteria?.level??opportunities.find(o=>o.id===row.opportunityId)?.level;
  const key=JSON.stringify([row.opportunityId??'',row.class?.id??row.id,state]);const prior=current.get(key);
  if(prior)prior.count++;else current.set(key,{key,state,count:1,opportunityId:row.opportunityId??undefined,level,class:row.class??undefined});
 }
 for(const o of new Map(opportunities.map(o=>[o.id,o])).values())if(o.open&&!currentOpportunities.has(o.id)){
  const key='opportunity:'+o.id;current.set(key,{key,state:'no_order',count:1,opportunityId:o.id,level:o.level});
 }
 const rank=(state:EnrollmentWorklistState)=>worklistPriority.indexOf(state);
 return {...progress,worklist:{current:[...current.values()].sort((a,b)=>rank(a.state)-rank(b.state)||a.key.localeCompare(b.key)),confirmed,historyOrders,historyRequests}};
}

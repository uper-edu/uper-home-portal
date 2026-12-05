import {emailChallengeFacts,summarizeEmailChallenges,type EmailChallengeFact} from './enrollmentEmailDiagnostics.ts';
import {enrollmentProgressState,type EnrollmentProgressState} from './crmEnrollmentProgress.ts';
import {enrollmentPaymentPath} from './financeNavigation.ts';
import {submittedWithoutOrder,emailCodePending} from './enrollmentSubmissionState.ts';
import {enrollmentIntentCohort,type EnrollmentIntentRecord} from './enrollmentIntent.ts';
export const salesDailyVersion=2;
export const salesDayMetrics=['customers','submitted','verified','orders','proofs','paid'] as const;
export type SalesDayMetric=typeof salesDayMetrics[number];
export type SalesDailyRow={id:string;href:string;at:string|null;kind?:string;deadline?:string|null};
export type SalesDailyBucket={count:number;rows:SalesDailyRow[];oldest:string|null;overdue?:number;related?:number};
export type SalesDailyReport={version:1|2;asOf:string;timezone:string;from:string;to:string;
 progress:Record<SalesDayMetric,SalesDailyBucket|null>&{opportunities?:SalesDailyBucket};
 backlog:Record<'booking'|'unverified'|'firstContact'|'identity'|'payment'|'partial'|'finance',SalesDailyBucket|null>&Partial<Record<'reviewOrders'|'paused',SalesDailyBucket>>;
 cohort:ReturnType<typeof enrollmentIntentCohort>&{paid:number;paidTimeUnknown:number;observing:number;distinctOrders?:number;distinctOpportunities?:number;distinctPaidOrders?:number};
 paymentTimeUnknown:number;unverifiedIntents:number;unverifiedTimeout:number;
 email?:Omit<ReturnType<typeof summarizeEmailChallenges>,'pendingRows'|'verifiedRows'|'requestedRows'>;
 opportunityStages?:{stage:string|null;count:number}[];
 opportunities?:Record<'new'|'withoutOrder'|'awaitingPayment'|'review'|'paid'|'closedOrders'|'noPaidHistory',SalesDailyBucket>;
 recovery?:Record<'messages'|'accepted'|'simulated'|'failed'|'unknown'|'queued'|'arrived'|'recovered'|'expired'|'proofAfter'|'paidAfter',SalesDailyBucket>;
 interests?:Record<'waitlist'|'preferences'|'private',SalesDailyBucket>;
 detail?:{section:string;metric:string;total:number;rows:SalesDailyRow[];next:number|null};
};
export type SalesDailyFacts={
 emailChallenges?:EmailChallengeFact[];
 opportunities?:{id:string;leadId:string;createdAt:string;stage:string|null;orderIds:string[]}[];
 recovery?:{messages:{id:string;orderId:string;at:string;state:string}[];visits:{orderId:string;at:string;outcome:'arrived'|'recovered'|'expired'}[]};
 interests?:{id:string;kind:'waitlist'|'preferences'|'private';leadId:string;createdAt:string}[];
 customers:{id:string;createdAt:string;pending:boolean}[];
 intents:EnrollmentIntentRecord[];pendingIntents:EnrollmentIntentRecord[];
 orders:{id:string;classId?:string;createdAt:string;paidAt:string|null;paidKnown:boolean;state:string;paymentDueAt:string|null;progress?:EnrollmentProgressState}[];
 proofs:{id:string;orderId:string;at:string}[];
 contacts:{id:string;leadId:string;at:string|null;dueAt:string|null}[];
 finance:{id:string;orderId:string;at:string|null;dueAt:string|null}[]|null;
};
const link=(tab:string,key:string,id:string)=>'/crm?'+new URLSearchParams({tab,[key]:id});
const orderLink=enrollmentPaymentPath;
/** One shared definition for dashboard, drilldown and newly generated digest snapshots. */
export function summarizeSalesDaily(f:SalesDailyFacts,start:number,end:number,now:number,finance:boolean):SalesDailyReport{
 const occurred=(v:string|null)=>!!v&&Date.parse(v)>=start&&Date.parse(v)<end&&Date.parse(v)<=now;
 const bucket=(rows:SalesDailyRow[],extra:Partial<SalesDailyBucket>={}):SalesDailyBucket=>{
  const unique=[...new Map(rows.slice().sort((a,b)=>(b.at??'').localeCompare(a.at??'')).map(r=>[r.id,r])).values()].sort((a,b)=>(a.at??'').localeCompare(b.at??'')||a.id.localeCompare(b.id));
  return {count:unique.length,rows:unique,oldest:unique.find(r=>r.at)?.at??null,...extra};
 };
 const intents=[...new Map(f.intents.filter(r=>r.state!=='superseded'&&occurred(r.createdAt)).map(r=>[r.id,r])).values()];
 const intentRow=(r:EnrollmentIntentRecord,at:string|null=r.createdAt)=>({id:r.id,href:'/crm?'+new URLSearchParams({tab:'leads',customerArea:'applications',intent:r.id,intentStage:'all'}),at});
 const orders=[...new Map(f.orders.map(r=>[r.id,r])).values()];
 const stage=(r:typeof orders[number])=>r.progress??enrollmentProgressState({id:r.id,kind:'order',state:r.state});
 const payable=orders.filter(r=>['awaiting_payment','partial'].includes(stage(r)));
 const reviewing=orders.filter(r=>['proof_review','partial_review','closed_review'].includes(stage(r)));
 const email=summarizeEmailChallenges(f.emailChallenges??emailChallengeFacts([...f.intents,...f.pendingIntents]),now,start,end);
 const {pendingRows,verifiedRows,requestedRows,...emailSummary}=email;
 const orderRow=(r:typeof orders[number],at:string|null=r.createdAt)=>({id:r.id,href:r.classId?'/crm?'+new URLSearchParams({tab:'enrollment-management',classId:r.classId,rosterOrder:r.id}):orderLink(r.id),at,deadline:r.paymentDueAt});
 const pending=[...new Map(f.pendingIntents.filter(emailCodePending).map(r=>[r.id,r])).values()];
 const firstContact=f.contacts.map(r=>({id:r.id,href:link('leads','lead',r.leadId),at:r.at,deadline:r.dueAt}));
 const cohort=enrollmentIntentCohort(intents,now);
 const day=(at:number)=>new Date(at+7*3600000).toISOString().slice(0,10);
 const opportunityRows=[...new Map((f.opportunities??[]).map(r=>[r.id,r])).values()];
 const opportunityRow=(r:typeof opportunityRows[number])=>({id:r.id,href:link('opportunities','opportunity',r.id),at:r.createdAt});
 const opportunities=Object.fromEntries((['new','withoutOrder','awaitingPayment','review','paid','closedOrders','noPaidHistory'] as const).map(key=>[key,bucket(opportunityRows.filter(r=>{
  const linked=orders.filter(o=>r.orderIds.includes(o.id));
  if(key==='new')return occurred(r.createdAt);
  if(key==='withoutOrder')return r.orderIds.length===0;
  if(key==='noPaidHistory')return linked.some(o=>o.paidKnown&&!o.paidAt);
  if(key==='paid')return linked.some(o=>o.paidAt);
  if(key==='awaitingPayment')return linked.some(o=>payable.includes(o));
  if(key==='review')return linked.some(o=>reviewing.includes(o));
  return linked.length>0&&linked.every(o=>['expired','ended','refunded','paid_cancelled'].includes(stage(o)));
 }).map(opportunityRow))])) as NonNullable<SalesDailyReport['opportunities']>;
 const messages=(f.recovery?.messages??[]).filter(r=>occurred(r.at)),visits=(f.recovery?.visits??[]).filter(r=>occurred(r.at));
 const recovery=Object.fromEntries((['messages','accepted','simulated','failed','unknown','queued','arrived','recovered','expired','proofAfter','paidAfter'] as const).map(key=>{
  if(['messages','accepted','simulated','failed','unknown','queued'].includes(key))return [key,bucket(messages.filter(r=>key==='messages'||(key==='failed'?['failed','rejected'].includes(r.state):key==='queued'?['queued','waiting'].includes(r.state):r.state===key)).map(r=>({id:r.id,href:orderLink(r.orderId),at:r.at})))];
  if(['arrived','recovered','expired'].includes(key))return [key,bucket(visits.filter(r=>r.outcome===key).map(r=>({id:r.orderId,href:orderLink(r.orderId),at:r.at})))];
  const arrivals=visits.filter(r=>r.outcome==='arrived');
  return [key,bucket(arrivals.filter(r=>key==='proofAfter'?f.proofs.some(p=>p.orderId===r.orderId&&p.at>=r.at&&Date.parse(p.at)<=now):orders.some(o=>o.id===r.orderId&&o.paidAt&&o.paidAt>=r.at&&Date.parse(o.paidAt)<end&&Date.parse(o.paidAt)<=now)).map(r=>({id:r.orderId,href:orderLink(r.orderId),at:r.at})))];
 })) as NonNullable<SalesDailyReport['recovery']>;
 if(!finance){delete (recovery as Partial<typeof recovery>).proofAfter;delete (recovery as Partial<typeof recovery>).paidAfter;}
 const stages=new Map<string|null,number>();for(const r of opportunityRows)stages.set(r.stage,(stages.get(r.stage)??0)+1);
 return {version:2,email:emailSummary,opportunityStages:[...stages].map(([stage,count])=>({stage,count})),opportunities,recovery,asOf:new Date(now).toISOString(),timezone:'Asia/Jakarta',from:day(start),to:day(Math.max(start,end-1)),
  progress:{
   customers:bucket(f.customers.filter(r=>!r.pending&&occurred(r.createdAt)).map(r=>({id:r.id,href:link('leads','lead',r.id),at:r.createdAt}))),
   submitted:bucket(intents.map(r=>intentRow(r))),
   verified:bucket(verifiedRows.map(r=>({id:r.id,href:r.href??'/crm?tab=leads&customerArea=applications',at:r.verifiedAt}))),
   opportunities:opportunities.new,
   orders:bucket(orders.filter(r=>occurred(r.createdAt)).map(r=>orderRow(r))),
   proofs:finance?bucket(f.proofs.filter(r=>occurred(r.at)).map(r=>({id:r.orderId+':'+r.id,href:orderLink(r.orderId),at:r.at})),{related:new Set(f.proofs.filter(r=>occurred(r.at)).map(r=>r.orderId)).size}):null,
   paid:finance?bucket(orders.filter(r=>occurred(r.paidAt)).map(r=>orderRow(r,r.paidAt))):null,
  },backlog:{
   booking:bucket([...new Map([...f.intents,...f.pendingIntents].filter(submittedWithoutOrder).map(r=>[r.id,r])).values()].map(r=>({...intentRow(r),href:r.leadId?link('leads','lead',r.leadId):intentRow(r).href}))),
   unverified:bucket(pendingRows.map(r=>({id:r.id,href:r.href??'/crm?tab=leads&customerArea=applications',at:r.at}))),
   firstContact:bucket(firstContact,{overdue:firstContact.filter(r=>r.deadline&&Date.parse(r.deadline)<now).length}),
   identity:bucket(f.customers.filter(r=>r.pending).map(r=>({id:r.id,href:link('leads','lead',r.id),at:r.createdAt}))),
   payment:bucket(payable.map(r=>orderRow(r)),{overdue:payable.filter(r=>r.paymentDueAt&&Date.parse(r.paymentDueAt)<now).length}),
   partial:bucket(payable.filter(r=>stage(r)==='partial').map(r=>orderRow(r))),
   reviewOrders:bucket(reviewing.map(r=>orderRow(r))),paused:bucket(orders.filter(r=>stage(r)==='payment_paused').map(r=>orderRow(r))),
   finance:finance&&f.finance?bucket(f.finance.map(r=>({id:r.orderId+':'+r.id,href:orderLink(r.orderId),at:r.at,deadline:r.dueAt})),{related:new Set(f.finance.map(r=>r.orderId)).size}):null,
  },interests:Object.fromEntries((['waitlist','preferences','private'] as const).map(kind=>[kind,bucket((f.interests??[]).filter(r=>r.kind===kind&&occurred(r.createdAt)).map(r=>({id:r.id,href:link('leads','lead',r.leadId),at:r.createdAt})))])) as SalesDailyReport['interests'],cohort:{...cohort,distinctOrders:new Set(intents.flatMap(r=>r.orderId?[r.orderId]:[])).size,distinctOpportunities:new Set(intents.flatMap(r=>r.opportunityId?[r.opportunityId]:[])).size,distinctPaidOrders:finance?new Set(intents.filter(r=>r.paidKnown||r.paidAt).flatMap(r=>r.orderId?[r.orderId]:[])).size:0,paid:finance?intents.filter(r=>r.paidKnown||r.paidAt).length:0,paidTimeUnknown:finance?intents.filter(r=>r.paidKnown&&!r.paidAt).length:0,observing:intents.length-cohort.matureSubmitted},
  paymentTimeUnknown:finance?orders.filter(r=>r.paidKnown&&!r.paidAt).length:0,
  unverifiedIntents:pending.length,unverifiedTimeout:email.expired};
}
/** Totals stay unbounded. Only record details are paginated; all figures share the read's asOf. */
export function pageSalesDaily(report:SalesDailyReport,section:string,metric:string,page=0):SalesDailyReport{
 const groups=section==='backlog'?report.backlog:section==='progress'?report.progress:section==='interests'?report.interests:section==='opportunities'?report.opportunities:section==='recovery'?report.recovery:null;
 const target=groups&&Object.hasOwn(groups,metric)?groups[metric as keyof typeof groups] as SalesDailyBucket|null:null;
 const offset=page*50;
 return {...report,progress:Object.fromEntries(Object.entries(report.progress).map(([k,v])=>[k,v?{...v,rows:[]}:null])) as SalesDailyReport['progress'],
  interests:report.interests?Object.fromEntries(Object.entries(report.interests).map(([k,v])=>[k,{...v,rows:[]}])) as SalesDailyReport['interests']:undefined,
  opportunities:report.opportunities?Object.fromEntries(Object.entries(report.opportunities).map(([k,v])=>[k,{...v,rows:[]}])) as SalesDailyReport['opportunities']:undefined,
  recovery:report.recovery?Object.fromEntries(Object.entries(report.recovery).map(([k,v])=>[k,{...v,rows:[]}])) as SalesDailyReport['recovery']:undefined,
  backlog:Object.fromEntries(Object.entries(report.backlog).map(([k,v])=>[k,v?{...v,rows:[]}:null])) as SalesDailyReport['backlog'],
  ...(target?{detail:{section,metric,total:target.count,rows:target.rows.slice(offset,offset+50),next:offset+50<target.count?page+1:null}}:{})};
}

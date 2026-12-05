import {enrollmentPaymentPath} from './financeNavigation.ts';
import {submittedWithoutOrder,emailCodePending} from './enrollmentSubmissionState.ts';
import {enrollmentIntentCohort,type EnrollmentIntentRecord} from './enrollmentIntent.ts';
export const salesDailyVersion=1;
export const salesDayMetrics=['customers','submitted','verified','orders','proofs','paid'] as const;
export type SalesDayMetric=typeof salesDayMetrics[number];
export type SalesDailyRow={id:string;href:string;at:string|null;kind?:string;deadline?:string|null};
export type SalesDailyBucket={count:number;rows:SalesDailyRow[];oldest:string|null;overdue?:number;related?:number};
export type SalesDailyReport={version:1;asOf:string;timezone:string;from:string;to:string;
 progress:Record<SalesDayMetric,SalesDailyBucket|null>;
 backlog:Record<'booking'|'unverified'|'firstContact'|'identity'|'payment'|'partial'|'finance',SalesDailyBucket|null>;
 cohort:ReturnType<typeof enrollmentIntentCohort>&{paid:number;paidTimeUnknown:number;observing:number};
 paymentTimeUnknown:number;unverifiedIntents:number;unverifiedTimeout:number;
 interests?:Record<'waitlist'|'preferences'|'private',SalesDailyBucket>;
 detail?:{section:string;metric:string;total:number;rows:SalesDailyRow[];next:number|null};
};
export type SalesDailyFacts={
 interests?:{id:string;kind:'waitlist'|'preferences'|'private';leadId:string;createdAt:string}[];
 customers:{id:string;createdAt:string;pending:boolean}[];
 intents:EnrollmentIntentRecord[];pendingIntents:EnrollmentIntentRecord[];
 orders:{id:string;classId?:string;createdAt:string;paidAt:string|null;paidKnown:boolean;state:string;paymentDueAt:string|null}[];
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
  const unique=[...new Map(rows.map(r=>[r.id,r])).values()].sort((a,b)=>(a.at??'').localeCompare(b.at??'')||a.id.localeCompare(b.id));
  return {count:unique.length,rows:unique,oldest:unique.find(r=>r.at)?.at??null,...extra};
 };
 const intents=[...new Map(f.intents.filter(r=>r.state!=='superseded'&&occurred(r.createdAt)).map(r=>[r.id,r])).values()];
 const intentRow=(r:EnrollmentIntentRecord,at:string|null=r.createdAt)=>({id:r.id,href:'/crm?'+new URLSearchParams({tab:'leads',customerArea:'applications',intent:r.id,intentStage:'all'}),at});
 const orders=[...new Map(f.orders.map(r=>[r.id,r])).values()];
 const payable=orders.filter(r=>['awaiting_payment','proof_review','partial'].includes(r.state));
 const orderRow=(r:typeof orders[number],at:string|null=r.createdAt)=>({id:r.id,href:r.classId?'/crm?'+new URLSearchParams({tab:'enrollment-management',classId:r.classId,rosterOrder:r.id}):orderLink(r.id),at,deadline:r.paymentDueAt});
 const pending=[...new Map(f.pendingIntents.filter(emailCodePending).map(r=>[r.id,r])).values()];
 const groups=new Map<string,EnrollmentIntentRecord>();
 for(const r of pending){const old=groups.get(r.customerId);if(!old||r.createdAt<old.createdAt)groups.set(r.customerId,r);}
 const firstContact=f.contacts.map(r=>({id:r.id,href:link('leads','lead',r.leadId),at:r.at,deadline:r.dueAt}));
 const cohort=enrollmentIntentCohort(intents,now);
 const day=(at:number)=>new Date(at+7*3600000).toISOString().slice(0,10);
 return {version:1,asOf:new Date(now).toISOString(),timezone:'Asia/Jakarta',from:day(start),to:day(Math.max(start,end-1)),
  progress:{
   customers:bucket(f.customers.filter(r=>!r.pending&&occurred(r.createdAt)).map(r=>({id:r.id,href:link('leads','lead',r.id),at:r.createdAt}))),
   submitted:bucket(intents.map(r=>intentRow(r))),
   verified:bucket([...f.intents,...f.pendingIntents].filter(r=>r.state!=='superseded'&&occurred(r.verifiedAt)).map(r=>intentRow(r,r.verifiedAt))),
   orders:bucket(orders.filter(r=>occurred(r.createdAt)).map(r=>orderRow(r))),
   proofs:finance?bucket(f.proofs.filter(r=>occurred(r.at)).map(r=>({id:r.orderId+':'+r.id,href:orderLink(r.orderId),at:r.at})),{related:new Set(f.proofs.filter(r=>occurred(r.at)).map(r=>r.orderId)).size}):null,
   paid:finance?bucket(orders.filter(r=>occurred(r.paidAt)).map(r=>orderRow(r,r.paidAt))):null,
  },backlog:{
   booking:bucket([...new Map([...f.intents,...f.pendingIntents].filter(submittedWithoutOrder).map(r=>[r.id,r])).values()].map(r=>({...intentRow(r),href:r.leadId?link('leads','lead',r.leadId):intentRow(r).href}))),
   unverified:bucket([...groups.values()].map(r=>({...intentRow(r),id:r.customerId}))),
   firstContact:bucket(firstContact,{overdue:firstContact.filter(r=>r.deadline&&Date.parse(r.deadline)<now).length}),
   identity:bucket(f.customers.filter(r=>r.pending).map(r=>({id:r.id,href:link('leads','lead',r.id),at:r.createdAt}))),
   payment:bucket(payable.map(r=>orderRow(r)),{overdue:payable.filter(r=>r.paymentDueAt&&Date.parse(r.paymentDueAt)<now).length}),
   partial:bucket(payable.filter(r=>r.state==='partial').map(r=>orderRow(r))),
   finance:finance&&f.finance?bucket(f.finance.map(r=>({id:r.orderId+':'+r.id,href:orderLink(r.orderId),at:r.at,deadline:r.dueAt})),{related:new Set(f.finance.map(r=>r.orderId)).size}):null,
  },interests:Object.fromEntries((['waitlist','preferences','private'] as const).map(kind=>[kind,bucket((f.interests??[]).filter(r=>r.kind===kind&&occurred(r.createdAt)).map(r=>({id:r.id,href:link('leads','lead',r.leadId),at:r.createdAt})))])) as SalesDailyReport['interests'],cohort:{...cohort,paid:finance?intents.filter(r=>r.paidKnown||r.paidAt).length:0,paidTimeUnknown:finance?intents.filter(r=>r.paidKnown&&!r.paidAt).length:0,observing:intents.length-cohort.matureSubmitted},
  paymentTimeUnknown:finance?orders.filter(r=>r.paidKnown&&!r.paidAt).length:0,
  unverifiedIntents:pending.length,unverifiedTimeout:[...groups.values()].filter(r=>Date.parse(r.createdAt)+86400000<=now).length};
}
/** Totals stay unbounded. Only record details are paginated; all figures share the read's asOf. */
export function pageSalesDaily(report:SalesDailyReport,section:string,metric:string,page=0):SalesDailyReport{
 const groups=section==='backlog'?report.backlog:section==='progress'?report.progress:section==='interests'?report.interests:null;
 const target=groups&&Object.hasOwn(groups,metric)?groups[metric as keyof typeof groups] as SalesDailyBucket|null:null;
 const offset=page*50;
 return {...report,progress:Object.fromEntries(Object.entries(report.progress).map(([k,v])=>[k,v?{...v,rows:[]}:null])) as SalesDailyReport['progress'],
  interests:report.interests?Object.fromEntries(Object.entries(report.interests).map(([k,v])=>[k,{...v,rows:[]}])) as SalesDailyReport['interests']:undefined,
  backlog:Object.fromEntries(Object.entries(report.backlog).map(([k,v])=>[k,v?{...v,rows:[]}:null])) as SalesDailyReport['backlog'],
  ...(target?{detail:{section,metric,total:target.count,rows:target.rows.slice(offset,offset+50),next:offset+50<target.count?page+1:null}}:{})};
}

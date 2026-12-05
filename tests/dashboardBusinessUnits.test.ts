import test from 'node:test';import assert from 'node:assert/strict';
import {summarizeSalesDaily,pageSalesDaily,type SalesDailyFacts} from '../src/utils/salesDailyReport.ts';
import {dailyDigestPreview} from '../src/utils/larkDailyDigest.ts';
import {emailChallengeFacts,summarizeEmailChallenges} from '../src/utils/enrollmentEmailDiagnostics.ts';
process.env.TRIAL_DATASET='synthetic';process.env.MYSQL_TRIAL_URL='mysql://unused:unused@localhost/uper_trial_dashboard_unit';
const {summarizeDashboardOrders}=await import('../server/portal/operationsDashboard.ts');
const start=Date.parse('2026-12-05T00:00:00+07:00'),end=start+86400000,now=end-1,at=(offset:number)=>new Date(start+offset).toISOString();
const empty=():SalesDailyFacts=>({customers:[],intents:[],pendingIntents:[],orders:[],proofs:[],contacts:[],finance:[]});
const order=(id:string,progress:any,extra={})=>({id,state:'partial',progress,createdAt:at(0),paidAt:null,paidKnown:false,paymentDueAt:at(100),...extra});
test('one OTP supporting three applications counts one actual request and one completed verification; guests are not failures',()=>{
 const history={challengeId:'challenge',at:at(2),verifiedAt:at(3),state:'accepted',expiresAt:at(10000)};
 const f=empty();f.intents=Array.from({length:3},(_,i)=>({id:'i'+i,email:'same@example.invalid',customerId:'c',createdAt:at(0),state:'ordered',verifiedAt:at(3),identityReadyAt:at(3),orderId:'one-order',opportunityId:'one-opp',mailHistory:[history],paidKnown:true})as any);
 const r=summarizeSalesDaily(f,start,end,now,true);assert.equal(r.progress.verified?.count,1);assert.equal(r.email?.requested,1);assert.equal(r.email?.completionRate,1);assert.equal(r.cohort.ordered,3);assert.equal(r.cohort.distinctOrders,1);assert.equal(r.cohort.distinctOpportunities,1);assert.equal(r.cohort.paid,3);assert.equal(r.cohort.distinctPaidOrders,1);
 for(const i of f.intents){i.mailHistory=[];i.verifiedAt=null;}const guest=summarizeSalesDaily(f,start,end,now,true);assert.equal(guest.email?.requested,0);assert.equal(guest.email?.completionRate,null);assert.equal(guest.email?.pending,0);assert.equal(guest.cohort.orderRate,1);
});
test('resend replaces latest pending challenge but does not rewrite prior request cohorts or verification time',()=>{
 const f=[{id:'a',at:at(-1000),state:'unknown',verifiedAt:null,expiresAt:at(0),contact:'shared'},{id:'b',at:at(5),state:'accepted',verifiedAt:at(10),expiresAt:at(100),contact:'shared'}];
 const r=summarizeEmailChallenges(f,now,start,end);assert.equal(r.requested,1);assert.equal(r.verified,1);assert.equal(r.medianSeconds,.005);assert.equal(r.pending,0);assert.equal(r.expired,0);
 assert.equal(emailChallengeFacts([{id:'i',email:'e',mailHistory:[]}]).length,0);
});
test('payment follow-up excludes pending proof, closed review and pause; overview uses the identical stages',()=>{
 const f=empty();f.orders=[order('a','awaiting_payment'),order('b','partial'),order('c','partial_review'),order('d','closed_review'),order('e','payment_paused'),order('f','expired'),order('g','proof_review')];
 const r=summarizeSalesDaily(f,start,end,now,true);assert.equal(r.backlog.payment?.count,2);assert.equal(r.backlog.partial?.count,1);assert.equal(r.backlog.reviewOrders?.count,3);assert.equal(r.backlog.paused?.count,1);assert.equal(r.backlog.payment?.overdue,2);
 const source={key:'unknown',kind:'unknown',source:'',medium:''}as const;const overview=summarizeDashboardOrders(f.orders.map(o=>({...o,learnerId:null,orderSource:source,learnerSource:source,mode:'self'})),{start,end},now).metrics;
 assert.equal(overview.awaiting,1);assert.equal(overview.partial,1);assert.equal(overview.review,3);assert.equal(overview.paused,1);assert.equal(overview.expired,1);
});
test('opportunities use IDs, retain historical multi-order overlap and never change sales stages when an order expires',()=>{
 const f=empty();f.orders=[order('a','partial_review'),order('b','awaiting_payment'),order('c','expired')];f.opportunities=[{id:'op',leadId:'c',createdAt:at(1),stage:'progress:unreached',orderIds:['a','b']},{id:'op2',leadId:'c',createdAt:at(2),stage:'progress:proposal',orderIds:['c']},{id:'op3',leadId:'c',createdAt:at(3),stage:null,orderIds:[]}];
 const before=JSON.stringify(f),r=summarizeSalesDaily(f,start,end,now,true);assert.equal(r.progress.opportunities?.count,3);assert.equal(r.opportunities?.awaitingPayment.count,1);assert.equal(r.opportunities?.review.count,1);assert.equal(r.opportunities?.closedOrders.count,1);assert.equal(r.opportunities?.withoutOrder.count,1);assert.equal(r.opportunityStages?.find(s=>s.stage==='progress:proposal')?.count,1);assert.equal(JSON.stringify(f),before);
 assert.equal(pageSalesDaily(r,'opportunities','review').detail?.rows[0].href,'/crm?tab=opportunities&opportunity=op');
});
test('mail receipt counts differ from unique order arrivals, subsequent proof and payment remain bounded and finance scoped',()=>{
 const f=empty();f.orders=[order('a','paid',{paidAt:at(20),paidKnown:true}),order('b','awaiting_payment')];f.proofs=[{id:'p',orderId:'a',at:at(15)}];f.recovery={messages:[{id:'mail1',orderId:'a',at:at(1),state:'accepted'},{id:'mail2',orderId:'a',at:at(2),state:'simulated'}],visits:[{orderId:'a',at:at(10),outcome:'arrived'},{orderId:'a',at:at(12),outcome:'arrived'},{orderId:'a',at:at(13),outcome:'recovered'},{orderId:'b',at:at(2),outcome:'expired'}]};
 const r=summarizeSalesDaily(f,start,end,now,true);assert.equal(r.recovery?.messages.count,2);assert.equal(r.recovery?.accepted.count,1);assert.equal(r.recovery?.simulated.count,1);assert.equal(r.recovery?.arrived.count,1);assert.equal(r.recovery?.arrived.rows[0].at,at(10));assert.equal(r.recovery?.proofAfter.count,1);assert.equal(r.recovery?.paidAfter.count,1);assert.equal(r.recovery?.expired.count,1);
 const denied=pageSalesDaily(summarizeSalesDaily(f,start,end,now,false),'recovery','paidAfter');assert.equal(denied.recovery?.paidAfter,undefined);assert.equal(denied.detail,undefined);assert.equal(r.progress.customers?.count,0);assert.equal(r.progress.orders?.count,2);
});
test('new v6 summary has no identities or detail rows and preserves explicit legacy v4/v5 snapshots',()=>{
 const f=empty();f.customers=[{id:'PRIVATE-CUSTOMER-ID',createdAt:at(1),pending:false}];const r=pageSalesDaily(summarizeSalesDaily(f,start,end,now,true),'','');
 for(const language of ['zh','en','id']as const){const v6=dailyDigestPreview({language,counts:[],contentVersion:6,salesDaily:r});assert(v6.note.startsWith('V6'));assert(!JSON.stringify(v6).includes('PRIVATE-CUSTOMER-ID'));const v1={...r,version:1 as const};for(const v of [4,5]){const old=dailyDigestPreview({language,counts:[],contentVersion:v,salesDaily:v1});assert(!old.note.startsWith('V6'));assert.notEqual(old.rows[1].label,v6.rows[1].label);}}
});

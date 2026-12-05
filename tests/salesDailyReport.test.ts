import test from 'node:test';import assert from 'node:assert/strict';
import {summarizeSalesDaily,pageSalesDaily,type SalesDailyFacts} from '../src/utils/salesDailyReport.ts';
import {dailyDigestPreview} from '../src/utils/larkDailyDigest.ts';
import {notificationConfigurationIssues,notificationIssueWindow,readNotificationIssues} from '../server/portal/notificationIssues.ts';
const start=Date.parse('2026-12-05T00:00:00+07:00'),end=start+86400000,now=end+1000,at=(n:number)=>new Date(start+n).toISOString();
const intent=(id:string,extra={})=>({id,customerId:'contact',createdAt:at(100),updatedAt:at(100),verifiedAt:null,identityReadyAt:null,orderId:null,state:'pending',...extra}) as any;
const empty=():SalesDailyFacts=>({customers:[],intents:[],pendingIntents:[],orders:[],proofs:[],contacts:[],finance:[]});
test('operating-day bounds reject impossible/future dates and use Jakarta midnight',()=>{assert.equal(notificationIssueWindow('2026-12-05',now).start.getTime(),start);assert.throws(()=>notificationIssueWindow('2026-02-30',now));assert.throws(()=>notificationIssueWindow('2027-01-01',now));});
test('six activities are independent; dedupe, exact boundaries and canonical customer creation',()=>{
 const f=empty();f.customers=[{id:'a',createdAt:at(0),pending:false},{id:'a',createdAt:at(0),pending:false},{id:'pending',createdAt:at(2),pending:true},{id:'next',createdAt:at(86400000),pending:false}];
 f.intents=[intent('i1'),intent('i1'),intent('i2',{state:'superseded'}),intent('old',{createdAt:at(-1),verifiedAt:at(3)})];
 f.orders=[{id:'o',createdAt:at(5),paidAt:at(10),paidKnown:true,state:'refunded',paymentDueAt:at(8)},{id:'o',createdAt:at(5),paidAt:at(10),paidKnown:true,state:'refunded',paymentDueAt:at(8)},{id:'partial',createdAt:at(-1),paidAt:null,paidKnown:false,state:'partial',paymentDueAt:at(9)}];
 f.proofs=[{id:'same-digest',orderId:'o',at:at(5)},{id:'same-digest',orderId:'o',at:at(5)}];const r=summarizeSalesDaily(f,start,end,now,true);
 assert.equal(r.progress.customers?.count,1);assert.equal(r.progress.submitted?.count,1);assert.equal(r.progress.verified?.count,0);assert.equal(r.progress.orders?.count,1);assert.equal(r.progress.proofs?.count,1);assert.equal(r.progress.paid?.count,1);assert.equal(r.backlog.partial?.count,1);assert.equal(r.backlog.payment?.count,1);
 assert.equal(r.cohort.verified,0);assert.equal(r.cohort.submitted,r.progress.submitted?.count);
});
test('backlog contact groups differ from intents, deadlines are not invented, historical dates remain current stock',()=>{
 const f=empty();f.pendingIntents=[intent('a',{createdAt:at(-90000000),attempts:1}),intent('b',{attempts:2}),intent('skip',{state:'superseded'})];f.contacts=[{id:'c',leadId:'l',at:null,dueAt:null}];
 const r=summarizeSalesDaily(f,start,end,now,true);assert.equal(r.backlog.unverified?.count,0);assert.equal(r.unverifiedIntents,2);assert.equal(r.unverifiedTimeout,0);assert.equal(r.backlog.firstContact?.overdue,0);assert.equal(r.backlog.firstContact?.rows[0].deadline,null);
});
test('unknown historic payment time is never invented; cohort can retain known payment fact',()=>{
 const f=empty();f.intents=[intent('a',{orderId:'paid',paidKnown:true,paidAt:null})];f.orders=[{id:'paid',createdAt:at(5),paidAt:null,paidKnown:true,state:'paid',paymentDueAt:null}];
 const r=summarizeSalesDaily(f,start,end,now,true);assert.equal(r.progress.paid?.count,0);assert.equal(r.cohort.paid,1);assert.equal(r.paymentTimeUnknown,1);assert.equal(r.cohort.paidTimeUnknown,1);
 const denied=summarizeSalesDaily(f,start,end,now,false);assert.equal(denied.progress.paid,null);assert.equal(denied.progress.proofs,null);assert.equal(denied.backlog.finance,null);assert.equal(denied.cohort.paid,0);
});
test('detail pagination preserves full totals and exposes only selected authorized page',()=>{const f=empty();f.customers=Array.from({length:205},(_,n)=>({id:String(n),createdAt:at(n),pending:false}));const r=pageSalesDaily(summarizeSalesDaily(f,start,end,now,true),'progress','customers',3);assert.equal(r.progress.customers?.count,205);assert.equal(r.progress.customers?.rows.length,0);assert.equal(r.detail?.rows.length,50);assert.equal(r.detail?.next,4);assert.equal(pageSalesDaily(summarizeSalesDaily(f,start,end,now,true),'progress','customers',4).detail?.rows.length,5);});
test('configuration groups collapse channel+reason; disabled references and simulation are not faults',()=>{const rows=notificationConfigurationIssues({businessContext:{enabled:false,isolated:false},missingReferences:[{id:'a',channel:'missing',enabled:true},{id:'b',channel:'missing',enabled:true},{id:'off',channel:'off',enabled:false}],channels:[{id:'sim',mode:'simulation',businessDelivery:{configurationIssues:['missing_webhook']}},{id:'live',mode:'live',policies:[],businessDelivery:{configurationIssues:['missing_webhook']}}]});assert.equal(rows.length,2);assert.equal(rows[0].policies.length,2);});
test('issue pagination SQL counts all matching records and keeps unknowns independent of date',async()=>{const sqls:string[]=[];const client={query:async(sql:string)=>{sqls.push(sql);if(sql.includes('GROUP BY'))return{rows:[{state:'unknown',channel:'lark',recipient:'g',reason:'timeout',jobs:250,attempts:350,timeUnknown:0}]};if(sql.includes('AS total'))return{rows:[{total:250}]};return{rows:Array.from({length:51},(_,i)=>({id:'job'+i,attempts:1}))};}};const r=await readNotificationIssues(client,{channels:[],missingReferences:[],businessContext:{enabled:false,isolated:false}},new URLSearchParams({day:'2026-12-05',view:'unknown'}),now);assert.equal(r.unknown,250);assert.equal(r.rows.length,50);assert.equal(r.total,250);assert.equal(r.next,'job49');assert.match(sqls[0],/j.state='unknown' OR/);assert(!sqls[0].includes('LIMIT'));});
test('new digest uses immutable report counts without personal data; old snapshot keeps old definitions',()=>{const f=empty();f.intents=[intent('a',{customerName:'PRIVATE-TEST-NAME',email:'private@example.invalid',phone:'+12025550101'})];const report=pageSalesDaily(summarizeSalesDaily(f,start,end,now,true),'','');for(const language of ['zh','en','id'] as const){const fresh=dailyDigestPreview({language,counts:[],salesDaily:{...report,version:1},contentVersion:4});assert.equal(fresh.rows.length,14);assert(fresh.rows.some(r=>r.value==='1'));assert(!JSON.stringify(fresh).includes('PRIVATE-TEST-NAME'));assert(!JSON.stringify(fresh).includes('private@example.invalid'));const old=dailyDigestPreview({language,counts:[{stage:'progress:unreached',count:5}],salesDaily:report});assert.notEqual(old.title,fresh.title);assert(old.rows.some(r=>r.value==='5'));}});

test('guest email verification stays auxiliary and first requests stay separate from orders',()=>{
 const f=empty();f.pendingIntents=[intent('paid',{orderId:'paid',attempts:0}),intent('optional',{attempts:0})];
 f.interests=[{id:'w',kind:'waitlist',leadId:'c',createdAt:at(3)},{id:'w',kind:'waitlist',leadId:'c',createdAt:at(3)},{id:'p',kind:'private',leadId:'c',createdAt:at(4)}];
 const r=summarizeSalesDaily(f,start,end,now,true);assert.equal(r.backlog.unverified?.count,0);assert.equal(r.interests?.waitlist.count,1);assert.equal(r.interests?.private.count,1);assert.equal(r.progress.orders?.count,0);
 const fresh=dailyDigestPreview({language:'en',counts:[],salesDaily:{...r,version:1},contentVersion:5});
 assert(!fresh.rows.some(row=>['First email verification','Unverified contacts now'].includes(row.label)));assert(fresh.rows.some(row=>row.label==='Waitlist submissions'&&row.value==='1'));
 assert.equal(pageSalesDaily(r,'interests','waitlist').detail?.rows[0].id,'w');
});

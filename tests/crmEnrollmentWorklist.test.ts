import test from 'node:test';import assert from 'node:assert/strict';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
import {customerEnrollmentProgress,enrollmentBusinessProgress,type EnrollmentProgressRecord} from '../src/utils/crmEnrollmentProgress';
import {CrmCustomerEnrollmentProgress,CrmEnrollmentProgressStates} from '../src/components/crm/CrmEnrollmentProgress';import {crmUiText} from '../src/utils/crmUiText';
const op=(id:string,open=true,stage='progress:unreached')=>({id,level:'HSK 1',open,stage});
const row=(id:string,state:string,extra:Partial<EnrollmentProgressRecord>={}):EnrollmentProgressRecord=>({id,kind:'order',state,opportunityId:id,class:{id:'class-'+id,level:'HSK 1',format:'standard',firstLesson:'2026-12-09T19:00',timeZone:'Asia/Jakarta'},...extra});
const render=(records:EnrollmentProgressRecord[],ops=records.map(r=>op(r.opportunityId!)),lang='zh')=>renderToStaticMarkup(React.createElement(CrmCustomerEnrollmentProgress,{progress:customerEnrollmentProgress(records,ops),customerId:'contact',lang}));
test('current review/payment lead the display; clean ended records move to a linked history summary after real sales stage',()=>{
 const rows=[row('review','proof_review'),row('waiting','awaiting_payment',{class:{level:'HSK 1',format:'small',firstLesson:'2027-12-09T19:00',timeZone:'Asia/Jakarta'}}),row('old','expired'),row('refund','refunded')];const html=render(rows,[op('review'),op('waiting'),op('old',false),op('refund',false)]);
 assert.match(html,/凭证待财务核实/);assert.match(html,/待付款/);assert.match(html,/2026/);assert.match(html,/2027/);assert.match(html,/标准班/);assert.match(html,/小班/);assert.match(html,/历史已结束订单 2/);
 assert.doesNotMatch(html,/付款超时 · 订单终止|退款已完成/);assert(html.indexOf('凭证待财务核实')<html.indexOf('销售跟进'));assert(html.indexOf('销售跟进')<html.indexOf('历史已结束订单'));assert.match(html,/customerId=contact/);assert.match(html,/opportunityStatus=all/);assert.match(html,/opportunity=review/);
});
test('closed orders with proof or received funds, cancelled paid classes and refunds in progress stay current',()=>{
 const rows=[row('late','expired',{pendingProof:true}),row('money','ended',{received:100}),row('cancelled','paid',{classCancelled:true,received:100}),row('refund','refunding'),row('partial','partial',{pendingProof:true})];const p=customerEnrollmentProgress(rows,rows.map(r=>op(r.id,false)));
 assert.deepEqual(p.worklist!.current.map(r=>r.state),['closed_review','closed_balance','paid_cancelled','partial_review','refunding']);assert.equal(p.worklist!.historyOrders,0);assert.equal(p.worklist!.confirmed,0);assert.match(render(rows),/款项待核对/);
});
test('unknown status is never treated as clean history; full refunds do not look like outstanding funds',()=>{
 const p=customerEnrollmentProgress([row('unknown','new-unknown',{received:0}),row('refunded','refunded',{received:100})],[]);assert.deepEqual(p.worklist!.current.map(r=>r.state),['unknown']);assert.equal(p.worklist!.historyOrders,1);
});
test('past order expiry does not close or hide an open opportunity with no valid order',()=>{
 const p=customerEnrollmentProgress([row('old','expired',{opportunityId:'open'})],[op('open')]);assert.equal(p.worklist!.current[0].state,'no_order');assert.equal(p.worklist!.current[0].opportunityId,'open');assert.equal(p.worklist!.historyOrders,1);assert.match(render([row('old','expired',{opportunityId:'open'})],[op('open')]),/当前无有效订单/);
 const historical=render([row('old','expired')],[op('old',false)]);assert.match(historical,/当前无待处理报名/);assert.doesNotMatch(historical,/当前无有效订单/);
});
test('new need without an order remains visible, while closed needs do not invent unfinished enrollment',()=>{
 assert.equal(customerEnrollmentProgress([],[op('new')]).worklist!.current[0].state,'no_order');assert.equal(customerEnrollmentProgress([],[op('closed',false)]).worklist!.current.length,0);
 assert.match(render([],[]),/尚未生成订单/);assert.doesNotMatch(render([],[]),/待付款/);
});
test('full payment stays a confirmation, never course completion or an invented sales conversation',()=>{
 const html=render([row('paid','paid')],[op('paid',false)]);assert.match(html,/已付清 · 报名确认/);assert.match(html,/待建立沟通/);assert.doesNotMatch(html,/课程已完成|已建立沟通|当前无有效订单/);
 const mixed=customerEnrollmentProgress([row('paid','paid'),row('pending','proof_review')],[op('paid',false),op('pending',true,'progress:proposal')]);assert.equal(mixed.worklist!.confirmed,1);assert.equal(mixed.worklist!.current.length,1);assert.deepEqual(mixed.salesStages,[{stage:'progress:proposal',count:1}]);
});
test('display only two current groups; disclose all other items without losing counts or historical totals',()=>{
 const rows=[row('a','proof_review'),row('b','awaiting_payment'),row('c','partial'),row('d','refunding')];const p=customerEnrollmentProgress(rows,rows.map(r=>op(r.id)));assert.equal(p.worklist!.current.length,4);const html=render(rows);assert.equal((html.match(/class="crm-enrollment-current-row"/g)??[]).length,2);assert.match(html,/其他待处理事项 2/);assert.equal(p.orderCount,4);
});
test('deduplication keeps class/opportunity distinctions, and the aggregate used by financial reports stays unchanged',()=>{
 const rows=[row('a','proof_review'),row('a','proof_review'),row('b','ended'),{id:'b',kind:'waitlist',state:'converted'}];const ops=[op('a'),op('b',false)];const original=JSON.stringify({rows,ops});const {worklist,...legacy}=customerEnrollmentProgress(rows,ops);assert.deepEqual(legacy,enrollmentBusinessProgress(rows,ops));assert.equal(worklist!.current[0].count,1);assert.equal(worklist!.historyOrders,1);assert.equal(worklist!.historyRequests,1);assert.equal(JSON.stringify({rows,ops}),original);
 const full=renderToStaticMarkup(React.createElement(CrmEnrollmentProgressStates,{progress:legacy,lang:'zh'}));assert.match(full,/订单已结束/);
});
test('identity-pending unlinked records stay visible without fabricating a customer conversation',()=>{
 const html=render([row('pending','proof_review',{opportunityId:null})],[]);assert.match(html,/凭证待财务核实/);assert.match(html,/未记录销售跟进/);assert.doesNotMatch(html,/opportunity=pending|待建立沟通/);
});
test('fixed current/history labels have complete English and Indonesian translations',()=>{
 for(const key of ['当前报名进展','当前无有效订单','订单已结束 · 款项待核对','当前无待处理报名','其他待处理事项','已确认报名','历史已结束订单','已结束候补／需求','查看该客户的全部商机和订单'])for(const lang of ['en','id'])assert.notEqual(crmUiText(key,lang),key,key+' '+lang);
});

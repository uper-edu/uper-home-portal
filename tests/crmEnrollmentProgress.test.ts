import test from 'node:test';import assert from 'node:assert/strict';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
import {enrollmentBusinessProgress,enrollmentProgressState,enrollmentProgressLabels,enrollmentProgressStates} from '../src/utils/crmEnrollmentProgress';
import {CrmCustomerEnrollmentProgress,CrmEnrollmentProgressStates} from '../src/components/crm/CrmEnrollmentProgress';
import {crmUiText} from '../src/utils/crmUiText';

test('one HSK1 opportunity keeps standard proof review and small-class payment as independent orders',()=>{
 const records=[{id:'standard',kind:'order',state:'proof_review'},{id:'small',kind:'order',state:'awaiting_payment'}];
 const opportunities=[{id:'opportunity',level:'HSK 1',stage:'progress:unreached',open:true}];const before=JSON.stringify({records,opportunities});
 const summary=enrollmentBusinessProgress(records,opportunities);
 assert.equal(summary.orderCount,2);assert.deepEqual(summary.counts,{proof_review:1,awaiting_payment:1});assert.deepEqual(summary.salesStages,[{stage:'progress:unreached',count:1}]);
 const html=renderToStaticMarkup(React.createElement(CrmCustomerEnrollmentProgress,{progress:summary,customerId:'customer',lang:'zh'}));
 assert.match(html,/凭证待财务核实/);assert.match(html,/待付款/);assert.match(html,/待建立沟通/);assert.match(html,/销售跟进/);assert.match(html,/订单数量 2/);assert.match(html,/opportunityStatus=all/);
 assert.ok(html.indexOf('凭证待财务核实')<html.indexOf('销售跟进'));assert.equal(JSON.stringify({records,opportunities}),before);
});
test('all unique orders count, including ended/expired/refunded; converted requests are not extra orders',()=>{
 const records=[{id:'a',kind:'order',state:'paid'},{id:'a',kind:'order',state:'paid'},{id:'b',kind:'order',state:'ended'},{id:'c',kind:'order',state:'expired'},{id:'d',kind:'order',state:'refunded'},{id:'d',kind:'waitlist',state:'converted'}];
 const summary=enrollmentBusinessProgress(records,[]);assert.equal(summary.orderCount,4);assert.equal(summary.recordCount,5);assert.deepEqual(summary.counts,{paid:1,ended:1,expired:1,refunded:1,request_closed:1});
});
test('a settled course never hides another opportunity waiting for verification; money does not invent a conversation',()=>{
 const s=enrollmentBusinessProgress([{id:'a',kind:'order',state:'paid'},{id:'b',kind:'order',state:'partial',pendingProof:true}], [{id:'x',level:'HSK 1',stage:'progress:unreached',open:false},{id:'y',level:'HSK 2',stage:'progress:proposal',open:true}]);
 assert.deepEqual(s.counts,{paid:1,partial_review:1});assert.equal(s.opportunityCount,2);assert.equal(s.onlyOpportunity,undefined);assert.deepEqual(s.salesStages,[{stage:'progress:proposal',count:1}]);
 const paidOnly=enrollmentBusinessProgress([{id:'a',kind:'order',state:'paid'}],[{id:'x',level:'HSK 1',stage:'progress:unreached',open:false}]);assert.deepEqual(paidOnly.salesStages,[{stage:'progress:unreached',count:1}]);
});
test('partial proof, paused payments, closed late proof and cancelled class keep their actual meanings',()=>{
 for(const [input,want]of [[{state:'partial',pendingProof:true},'partial_review'],[{state:'partial'},'partial'],[{state:'awaiting_payment',paymentPaused:true},'payment_paused'],[{state:'expired',pendingProof:true},'closed_review'],[{state:'ended',pendingProof:true},'closed_review'],[{state:'awaiting_payment',classCancelled:true},'ended'],[{state:'paid',classCancelled:true},'paid_cancelled'],[{state:'refunded',pendingProof:true},'refunded'],[{state:'invalid'},'unknown']] as const)assert.equal(enrollmentProgressState({id:'o',kind:'order',...input}),want);
});
test('unlinked pending-identity orders remain visible while an unknown human stage stays unknown',()=>{
 const s=enrollmentBusinessProgress([{id:'orphan',kind:'order',state:'proof_review'}],[]);assert.equal(s.orderCount,1);assert.equal(s.opportunityCount,0);assert.deepEqual(s.salesStages,[]);
 const html=renderToStaticMarkup(React.createElement(CrmCustomerEnrollmentProgress,{progress:s,customerId:'pending',lang:'zh'}));assert.match(html,/凭证待财务核实/);assert.match(html,/未记录销售跟进/);assert.doesNotMatch(html,/待建立沟通|已建立沟通/);
});
test('fixed summary labels have complete English and Indonesian entries; no records does not imply payment pending',()=>{
 for(const key of [...enrollmentProgressStates.map(s=>enrollmentProgressLabels[s]),'尚未生成订单','订单数量','销售跟进','未记录销售跟进'])for(const lang of ['en','id'])assert.notEqual(crmUiText(key,lang),key,key+' missing '+lang);
 const html=renderToStaticMarkup(React.createElement(CrmEnrollmentProgressStates,{progress:enrollmentBusinessProgress([],[]),lang:'zh'}));assert.match(html,/尚未生成订单/);assert.doesNotMatch(html,/待付款/);
});

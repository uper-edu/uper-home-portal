import assert from 'node:assert/strict';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import {EnrollmentOrderAftercare} from '../src/components/EnrollmentOrderAftercare';
import {EnrollmentOrderResult} from '../src/components/EnrollmentOrderResult';
import {EnrollmentPayment} from '../src/components/EnrollmentPayment';

// A custom picker must retain the payment form's required choice and busy guards.
test('proof transfer choice preserves new/earlier transfer fields and blocks unselected or busy submission',()=>{
 const render=(transferId?:string,busy=false,hasEarlierTransfer=true)=>renderToStaticMarkup(createElement(EnrollmentPayment,{
  order:{id:'order',classId:'class',status:'proof_review',restored:false,price:920000,received:0,deadline:'2027-12-02T00:00:00Z',
   transfers:hasEarlierTransfer?[{id:'earlier',submittedAt:'2026-12-01T10:00:00Z',amount:20000}]:[]},
  language:'en',status:'Payment under review',canUpload:true,busy,file:new File(['proof'],'proof.png',{type:'image/png'}),
  proofTransfer:{amount:'',reference:'',transferId},setFile(){},onProofTransferChange(){},upload(){},
 }));
 const submit=(html:string)=>html.match(/<button[^>]*type="submit"[^>]*>/)?.[0]??'';
 const empty=render();
 assert.match(empty,/Select a transfer/);assert.match(empty,/Add to an earlier transfer/);
 assert.match(submit(empty),/disabled/);assert.doesNotMatch(empty,/name="reportedAmount"/);
 const earlier=render('earlier');
 assert.doesNotMatch(submit(earlier),/disabled/);assert.doesNotMatch(earlier,/name="reportedAmount"/);
 const fresh=render('new');
 assert.doesNotMatch(submit(fresh),/disabled/);assert.match(fresh,/<input\b(?=[^>]*name="reportedAmount")(?=[^>]*required)[^>]*>/);
 const busy=render('new',true);
 assert.match(submit(busy),/disabled/);assert.match(busy,/<summary[^>]*aria-disabled="true"[^>]*tabindex="-1"/);
 assert.equal((busy.match(/type="button" disabled="" aria-pressed=/g)||[]).length,3);
 const first=render(undefined,false,false);
 assert.doesNotMatch(first,/Select a transfer/);assert.match(first,/<input\b(?=[^>]*name="reportedAmount")(?=[^>]*required)[^>]*>/);
});

test('settled orders expose the proof upload in order and transfer details and hide new-payment fields',()=>{
 const order={id:'order',classId:'class',status:'paid',restored:false,price:920000,received:920000,deadline:'2027-12-02T00:00:00Z',
  canSupplementReceipt:true,canSupplementUnlinkedReceipt:true,
  transfers:[{id:'earlier',submittedAt:'2026-12-01T10:00:00Z',amount:20000,verifiedAmount:20000,proofCount:1}]};
 const proofPath='/enrollment/payment?order=order&proof=upload';
 const details={originalClassState:'published',currentClass:{firstLesson:'2027-12-03T15:00'},transfers:[],invitations:[],
  transferHistory:[{source_class_id:'older',target_class_id:order.classId,created_at:'2026-12-02'}],refund:{mode:'none'}};
 const route=(child:ReturnType<typeof createElement>)=>renderToStaticMarkup(createElement(MemoryRouter,{initialEntries:['/enrollment/mine?order=order']},child));
 const result=route(createElement(EnrollmentOrderResult,{order,language:'zh',busy:false,enrollmentDetail:true,uploadPath:proofPath}));
 const aftercare=route(createElement(EnrollmentOrderAftercare,{order,details,language:'zh',busy:false,enrollmentDetail:true,
  catalog:new Map(),search:new URLSearchParams(),searchBase:new URLSearchParams(),proofPath,onTransfer(){},onEnablePriority(){}}));
 for(const html of [result,aftercare]){
  assert.match(html,/href="\/enrollment\/payment\?order=order&amp;proof=upload&amp;returnToOrder=1"[^>]*>补交已转账凭证/);
 }
 const payment=(transferId:string|undefined,previousTransfers=order.transfers)=>renderToStaticMarkup(createElement(EnrollmentPayment,{
  order:{...order,transfers:previousTransfers},language:'zh',status:'报名成功',canUpload:true,busy:false,existingTransferOnly:true,
  file:new File(['proof'],'proof.png',{type:'image/png'}),proofTransfer:{amount:'',reference:'',transferId},
  setFile(){},onProofTransferChange(){},upload(){},
 }));
 for(const html of [payment('earlier'),payment('receipt'),payment(undefined,[])]){
  assert.doesNotMatch(html,/name="(?:reportedAmount|bankReference)"|新一笔已完成的转账/);
  assert.doesNotMatch(html.match(/<button[^>]*type="submit"[^>]*>/)?.[0]??'',/disabled/);
 }
 assert.match(payment('new').match(/<button[^>]*type="submit"[^>]*>/)?.[0]??'',/disabled/);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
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

import test from 'node:test';
import assert from 'node:assert/strict';
import {metaReceiptDiagnostic} from '../server/portal/metaReceipt.ts';
import {metaReceiptFields} from '../src/utils/metaReceipt.ts';
import {metaDiagnosticLabel} from '../src/utils/metaDiagnosticLabels.ts';

test('Meta technical warnings preserve diagnostic categories and trace IDs, never response text',()=>{
 const receipt=metaReceiptDiagnostic({events_received:1,fbtrace_id:'AfixtureTrace123',
  messages:['test_event_code "TEST_FIXTURE" does not match an active Test Events session for this dataset and the action source of these events. These events were received, but will not appear in Test Events.'],
  user_data:{em:['personal-hash']},access_token:'EAA-private'});
 assert.deepEqual(receipt,{eventsReceived:1,warning:'test_event_session_mismatch',warningCount:1,codes:[],traceId:'AfixtureTrace123'});
 assert.doesNotMatch(JSON.stringify(receipt),/TEST_FIXTURE|personal-hash|EAA-private|messages|user_data/);
});

test('unknown, mixed and oversized notices remain bounded and do not leak personal values',()=>{
 const receipt=metaReceiptDiagnostic({events_received:1,messages:Array.from({length:2000},(_,i)=>({code:i,message:'private@example.invalid +12025550199 EAAsecret',data:{secret:'private'}})),error:{code:190,error_subcode:463},fbtrace_id:'not-an-email@example.invalid'});
 assert.equal(receipt.warning,'provider_warning');assert.equal(receipt.warningCount,1000);assert.equal(receipt.codes.length,10);assert.equal(receipt.errorSubcode,463);assert.equal(receipt.traceId,undefined);
 assert.ok(JSON.stringify(receipt).length<500);assert.doesNotMatch(JSON.stringify(receipt),/example|1202555|secret|data/);
 for(const trace of ['12025550199','a'.repeat(64),'EAA'+'x'.repeat(30),'https://private.invalid'])assert.equal(metaReceiptDiagnostic({fbtrace_id:trace}).traceId,undefined);
});

test('empty and malformed provider data does not become a false warning or a processing claim',()=>{
 for(const body of [null,undefined,'private',[],{messages:[]},{messages:['',null,false]}]){
  const result=metaReceiptDiagnostic(body);assert.equal(result.warning,null);assert.equal(result.warningCount,0);assert.equal((result as any).processed,undefined);
 }
 assert.equal(metaReceiptDiagnostic({events_received:-1}).eventsReceived,null);
 assert.equal(metaReceiptDiagnostic({events_received:'1'}).eventsReceived,null);
 assert.deepEqual(metaReceiptDiagnostic({error:{code:190,fbtrace_id:'AerrorTrace123'}}).codes,[190]);
});

test('the existing admin summary explains warning and no-warning receipts in all three languages',()=>{
 const warned=metaReceiptDiagnostic({events_received:1,messages:[{code:100,message:'test_event_code does not match an active Test Events session'}],fbtrace_id:'AtraceSummary123'});
 for(const lang of ['zh','en','id'] as const){
  const rows=metaReceiptFields(warned,lang);assert.equal(rows[0][1],metaDiagnosticLabel('test_event_session_mismatch',lang));assert.ok(rows.some(row=>row[1]==='AtraceSummary123'));assert.ok(rows.some(row=>row[1]==='100'));
  const clean=metaReceiptFields(metaReceiptDiagnostic({events_received:1,messages:[]}),lang);assert.match(clean[0][1],/Processed/);
 }
});


test('WhatsApp click expiry and unavailable click diagnostics have precise labels in all languages',()=>{
 for(const lang of ['zh','en','id'] as const){
  for(const reason of ['ctwa_click_expired','ctwa_click_unavailable']){
   assert.notEqual(metaDiagnosticLabel(reason,lang),metaDiagnosticLabel('unknown_reason',lang));
   assert.match(metaDiagnosticLabel(reason,lang),/WhatsApp/);
  }
 }
 assert.match(metaDiagnosticLabel('ctwa_click_expired','zh'),/点击标识已过期/);
 assert.match(metaDiagnosticLabel('ctwa_click_unavailable','zh'),/无法核实/);
});

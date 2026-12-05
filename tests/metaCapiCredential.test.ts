import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {verifyMetaCapiCredential} from '../server/portal/metaCapiCredential.ts';

const target=()=>({datasetId:'1234567890',testEventCode:'TEST_FIXTURE',environment:'dev',requestId:randomUUID()});
const denied=()=>new Response(JSON.stringify({error:{code:100,message:'Missing Permission'}}),{status:400});
test('CAPI connection test rejects missing code, non-website App and invalid environment before any request',async()=>{
  let calls=0;const request=async()=>{calls++;throw Error('must not call');};
  for(const value of [{...target(),testEventCode:''},{...target(),datasetId:'1473811624874204'},{...target(),environment:'unknown'}]){
    assert.ok('kind' in await verifyMetaCapiCredential(value,'synthetic-key',request));
  }
  assert.equal(calls,0);
});
test('restricted upload token succeeds without metadata read permission and sends exactly one synthetic custom event',async()=>{
  const input=target();let calls=0;
  const result=await verifyMetaCapiCredential(input,'synthetic-key',async(url,init)=>{
    calls++;assert.ok(String(url).startsWith('https://graph.facebook.com/v25.0/'+input.datasetId));assert.equal(init?.redirect,'error');
    if(init?.method==='GET')return denied();
    assert.equal(init?.method,'POST');
    const body=JSON.parse(init.body as string);assert.equal(body.test_event_code,input.testEventCode);assert.equal(body.data.length,1);
    const event=body.data[0];assert.equal(event.event_name,'UPERConnectionCheck');assert.equal(event.event_id,'uper_dev_connection_'+input.requestId);
    assert.equal(event.action_source,'other');assert.ok(Math.abs(event.event_time-Date.now()/1000)<2);
    assert.deepEqual(Object.keys(event.user_data),['em']);assert.match(event.user_data.em[0],/^[a-f0-9]{64}$/);
    assert.equal(event.custom_data.integration_check,true);assert.equal(event.custom_data.value,undefined);
    return new Response(JSON.stringify({events_received:1}));
  });
  assert.equal(calls,2);assert.ok('metaCapi' in result);if('metaCapi' in result){assert.equal(result.metaCapi.metadataRead,'permission_denied');assert.equal(result.metaCapi.datasetId,input.datasetId);}
  assert.doesNotMatch(JSON.stringify(result),/synthetic-key|example.com/);
});
test('readable metadata never substitutes for accepted upload; mismatched metadata stops the probe',async()=>{
  for(const match of [true,false]){
    let uploads=0;
    const result=await verifyMetaCapiCredential(target(),'fake',async(_url,init)=>{
      if(init?.method==='GET')return new Response(JSON.stringify({id:match?'1234567890':'9999999999',is_created_by_business:true}));
      uploads++;return new Response(JSON.stringify({error:{code:190,message:'secret must not escape fake'}}),{status:401});
    });
    assert.deepEqual(result,{kind:match?'capi_token_rejected':'capi_target_mismatch'});assert.equal(uploads,match?1:0);
  }
});

test('accepted connection checks retain safe warning details and never claim Test Events processing',async()=>{
 let uploads=0;
 const result=await verifyMetaCapiCredential(target(),'synthetic-private-key',async(_url,init)=>{
  if(init?.method==='GET')return denied();uploads++;
  return new Response(JSON.stringify({events_received:1,fbtrace_id:'AcredentialTrace123',messages:[{code:100,message:'test_event_code TEST_PRIVATE does not match an active Test Events session; private@example.invalid synthetic-private-key'}]}));
 });
 assert.equal(uploads,1);assert.ok('metaCapi' in result);
 if('metaCapi' in result){assert.equal(result.metaCapi.providerReceipt?.warning,'test_event_session_mismatch');assert.equal(result.metaCapi.providerReceipt?.traceId,'AcredentialTrace123');}
 assert.doesNotMatch(JSON.stringify(result),/TEST_PRIVATE|private@example|synthetic-private-key/);
});
test('CAPI verification distinguishes rejection, limits and unknown receipt; never retries a POST',async()=>{
  const variants=[
    {status:403,body:{error:{code:10}},kind:'capi_permission_denied'},
    {status:400,body:{error:{code:200}},kind:'capi_permission_denied'},
    {status:429,body:{error:{code:4}},kind:'capi_rate_limited'},
    {status:400,body:{error:{code:100}},kind:'capi_rejected'},
    {status:200,body:{events_received:0},kind:'capi_result_unknown'},
    {status:200,body:{events_received:1,error:{code:100}},kind:'capi_rejected'},
    {kind:'capi_result_unknown'},
  ];
  for(const variant of variants){let uploads=0;
    const result=await verifyMetaCapiCredential(target(),'fake',async(_url,init)=>{
      if(init?.method==='GET')return denied();uploads++;
      if(!('status' in variant))throw Error('synthetic timeout after possible receipt');
      return new Response(JSON.stringify(variant.body),{status:variant.status});
    });
    assert.deepEqual(result,{kind:variant.kind});assert.equal(uploads,1);
  }
});

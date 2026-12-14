import test from 'node:test';
import assert from 'node:assert/strict';
import {stubModules} from './helpers/moduleStubs.mjs';
import {deliveryBursts,senderType,waitingReceipt} from '../src/utils/deliveryHealth.ts';
import {freshReviewedTurn,recoveryCandidate} from '../server/portal/whatsappRecovery.ts';
import {advanceDelivery} from '../src/utils/whatsapp.ts';
import {receptionServicePolicy} from '../src/utils/receptionService.ts';
const hooks=stubModules(new Map([['/cloud/mysql/runtime.mjs',`const deny=()=>{throw Error('Unexpected real database access');};export const pool={query:deny};export const tx=deny;export const id=deny;export const connection=deny;export const initialize=deny;export const event=deny;`]]));
const {sendWhatsApp}=await import('../server/portal/whatsappDelivery.ts');
const {whatsAppMessageProjection}=await import('../server/portal/whatsappAttribution.ts');
hooks.deregister();

test('bursts use 3 distinct messages on one account in 120 seconds, merging overlapping evidence only',()=>{
 const point=(id:string,time:number,numberId='a1234')=>({id,time,numberId});
 const group=(...points:ReturnType<typeof point>[])=>deliveryBursts(points).map(g=>g.map(p=>p.id));
 const a=point('a',0),b=point('b',30000),c=point('c',68000);
 assert.deepEqual(group(c,a,b,a,b),[['a','b','c']]);
 assert.deepEqual(group(a,b,point('c',120001),point('d',350000)),[]);
 assert.deepEqual(group(a,b,point('c',68000,'b1234'),point('d',20000,'')),[]);
 assert.deepEqual(group(a,b,point('c',120000),point('d',120001),point('e',300000),point('f',300050),point('g',300051)),
   [['a','b','c','d'],['e','f','g']]);
});

test('waiting for a receipt is distinct from uncertainty, and late events cannot downgrade delivery',()=>{
 assert.deepEqual(['sent','accepted','unknown','failed','read','delivered'].map(waitingReceipt),[true,true,false,false,false,false]);
 assert.deepEqual(['employee1','system','service','ai','enrollment'].map(senderType),['staff','service','service','ai','enrollment']);
 assert.equal(advanceDelivery('failed','sent'),'failed');
 assert.equal(advanceDelivery('failed','delivered'),'delivered');
 assert.equal(advanceDelivery('delivered','failed'),'delivered');
 assert.equal(advanceDelivery('read','sent'),'read');
});

test('no unconfirmed response authorizes another attempt, provider diagnostics stay private',async()=>{
 const invoke=async(request:typeof fetch)=>{
  const evidence:any={};
  const outcome=await sendWhatsApp({mode:'test',testRecipients:[],phoneNumberId:'mock',apiVersion:'v27.0'},
   {accessToken:'synthetic'},{waId:'00000000'},{id:'message',kind:'text',body:'fixture'},request,evidence);
  assert.ok(evidence.startedAt&&evidence.requestMs>=0);
  return {outcome,evidence};
 };
 const {outcome,evidence}=await invoke(async()=>Response.json({error:{code:112,error_subcode:98,fbtrace_id:'only-test',message:'not public'}},{status:503}));
 assert.deepEqual(outcome,{state:'unknown',reason:'provider_result_unknown'});
 assert.equal(evidence.httpStatus,503);
 assert.equal(evidence.providerCode,112);
 assert.equal(evidence.subcode,98);
 assert.equal(evidence.trace,'only-test');
 assert.ok(!JSON.stringify(evidence).includes('not public'));
 const publicData=whatsAppMessageProjection({data:{dispatchHistory:[{...evidence,instance:'internal',queueMs:35}]}}).data;
 const attempt=publicData.dispatchHistory[0];
 for(const key of ['providerCode','instance','trace','subcode','httpStatus'])assert.ok(!(key in attempt));
 assert.equal(attempt.queueMs,35);
 assert.deepEqual((await invoke(async()=>{throw Error('injected')})).outcome,{state:'unknown',reason:'transport_result_unknown'});
 assert.equal((await invoke(async()=>new Response('invalid'))).outcome.reason,'response_unreadable');
 assert.equal((await invoke(async()=>Response.json({}))).outcome.state,'unknown');
 assert.equal((await invoke(async()=>Response.json({error:{code:42}},{status:429}))).outcome.retryable,true);
 assert.equal((await invoke(async()=>Response.json({messages:[{id:'mock'}]}))).outcome.state,'accepted');
});

test('technical recovery rejects a handoff, contact stop, unrelated fault or outstanding customer request',()=>{
 const paused={kind:'delivery_unknown',messageId:'target'};
 const thread:any={mode:'auto',conversation_id:'conv',data:{automation:{paused}}};
 const source={id:'conv',control:'waiting',lead_id:'customer'};
 assert.ok(recoveryCandidate(thread,source));
 for(const change of [{owner_id:'agent'},{control:'human'},{id:'different'},{lead_id:null}])
   assert.ok(!recoveryCandidate(thread,{...source,...change}));
 assert.ok(!recoveryCandidate({...thread,owner_id:'agent'},source));
 for(const data of [{whatsappContactStoppedAt:'2026-12-13T03:01:00Z'},{automation:{paused:{kind:'contact_stopped'}}},
   ...['human_requested','customer_message','delivery_failure','business_action'].map(category=>({help:{issues:[{category,status:'open',evidenceId:'other'}]}}))])
   assert.ok(!recoveryCandidate({...thread,data:{...thread.data,...data}},source));
});

test('only new, reviewed customer text with matching pending jobs may form a recovery turn',()=>{
 const barrier='2026-12-13T08:30:00Z',created_at='2026-12-13T08:30:01Z';
 const handling={version:receptionServicePolicy,state:'pending'};
 const data={handling,contactReview:{state:'reviewed'}};
 const message={id:'in',kind:'text',body:'Question',direction:'in',created_at,data};
 const jobs=[{message_id:'in',created_at}];
 const check=(changes:object,work=jobs)=>freshReviewedTurn([{...message,...changes}],work,barrier,new Date('2026-12-13T08:31:00Z'));
 assert.ok(check({}));
 assert.ok(!check({},[{...jobs[0],created_at:barrier}]));
 assert.ok(!check({},[]));
 for(const changes of [{id:'other'},{created_at:barrier},{created_at:'2026-12-14T00:00:00Z'},{kind:'audio'},{direction:'out'},
    {body:' '},{data:{...data,contactReview:{state:'pending'}}},{data:{...data,purpose:'notice'}},
    {data:{...data,handling:{...handling,replyMessageId:'already-answered'}}}])assert.ok(!check(changes));
});

import './helpers/mockPortalDatabase.mjs';
import {stubModules} from './helpers/moduleStubs.mjs';
import {receptionServicePolicy} from '../src/utils/receptionService.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {replyTiming,summarizeTimings} from '../src/utils/whatsappTiming.ts';
import {webhookClock} from '../server/observability/whatsappWebhook.ts';

const at=(seconds:number)=>new Date(1800000000000+seconds*1000).toISOString();
const row={ad:true,actor:'ai',event:at(0),webhook:at(42),
  generation:{startedAt:at(43),generatedAt:at(48),queuedAt:at(48.25)},
  attempt:{startedAt:at(48.5),requestMs:500}};

test('event lag, app time, AI, last dispatch and delivered receipt are independent',()=>{
  const t=replyTiming({...row,state:'read',delivered:at(51)});
  assert.equal(t.status,'delivered');
  assert.deepEqual(t.seconds,{arrival:42,beforeAi:1,generation:5,reply:48,processing:6,
    prepare:.25,dispatch:.25,request:.5,delivery:2.5,total:51});
  assert.equal(replyTiming({...row,state:'sent'}).status,'waiting');
  assert.equal(replyTiming({...row,state:'accepted'}).status,'waiting');
  assert.equal(replyTiming({...row,state:'unknown'}).status,'unknown');
  assert.equal(replyTiming({...row,state:'read'}).status,'readOnly');
  assert.equal(replyTiming({...row,state:'delivered'}).status,'noTimestamp');
  assert.deepEqual(replyTiming({...row,actor:'staff',delivered:at(51)}).seconds,{arrival:42});
});

test('missing and inverted times do not contribute zeroes, true zeroes count, only delivered timestamps enter total',()=>{
  const base={event:at(0),ad:false,actor:'ai'};
  const samples=[...([0,5,9,34].map(v=>replyTiming({...base,delivered:at(v)}))),
    replyTiming({...base,state:'read'}),replyTiming({...base,delivered:at(-1)}),
    replyTiming({...row,state:'accepted'}),replyTiming({...base,webhook:'bad'})];
  const results=summarizeTimings(samples);
  assert.deepEqual(results[0],{stage:'total',n:4,min:0,max:34,median:7,mean:12,p95:34});
  assert.equal(results.find(r=>r.stage==='generation')?.n,1);
  assert.equal(results.find(r=>r.stage==='arrival')?.n,1);
  assert.deepEqual(summarizeTimings([]),[]);
  const subsecond=replyTiming({...row,delivered:at(48)});
  assert.equal(subsecond.seconds.delivery,undefined);
  assert.equal(subsecond.seconds.total,48);
});

test('batch phases accumulate, transaction is measured separately and close cannot double count',()=>{
  let ms=0;
  const clock=webhookClock(()=>ms);
  ms=5;clock.change('transaction');
  ms=11;clock.change('identity_lock');
  ms=55;clock.change('identity_lookup');
  ms=61;clock.change('identity_lock');
  ms=71;clock.change('commit');
  ms=81;clock.change('publish');
  ms=83;
  assert.deepEqual(clock.finish(),{durationMs:83,transactionMs:76,
    phases:{body:5,transaction:6,identity_lock:54,identity_lookup:6,commit:10,publish:2}});
  assert.equal(clock.finish(),undefined);
});

test('monitor separates arrival, pending AI and receipt delays with exact threshold boundaries',async()=>{
  const hooks=stubModules([
    ['/server/portal/whatsappSettings.ts',`export const waEnvironment=()=> 'dev',readWhatsAppSettings=()=>{throw Error('no settings access')},whatsAppCredential=()=>{},whatsAppVerifySource=()=>{},waSettingsKey=()=>'',waCredentialTarget=()=>'',waVerifyTarget='',saveWhatsAppSettings=()=>{throw Error('no settings write')}`],
    ['/server/portal/receptionList.ts',`
    export async function* receptionIndex(){
      yield {channel:'whatsapp',id:'test',name:'Synthetic',service:{canGenerate:true}};
    }`]]);
  const {readConsultationMonitor}=await import('../server/portal/consultationMonitor.ts').finally(()=>hooks.deregister());
  const sender={conversation_id:'test',direction:'out',actor:'ai',state:'accepted',created_at:at(0)};
  const incoming={conversation_id:'test',direction:'in',created_at:at(0),webhook_at:at(10),reply_actor:'ai',
    handling:{version:receptionServicePolicy,state:'queued'},reply_state:'accepted',referral_type:'ad'};
  const messages=[
    {...incoming,id:'first',first_inbound:1},
    {...incoming,id:'again',webhook_at:at(9),reply_state:'sent'},
    {...incoming,id:'arrived',webhook_at:at(399),reply_state:undefined,reply_actor:undefined,
      handling:{version:receptionServicePolicy,state:'pending'}},
    {...incoming,id:'sim',webhook_at:at(29),reply_mode:'simulation'},
    {...sender,id:'waiting',submitted_at:at(340)},
    {...sender,id:'recent',state:'sent',submitted_at:at(341)},
    {...sender,id:'overdue',submitted_at:at(100)},
    {...sender,id:'other',state:'unknown'},
  ];
  const run=(metric?:'receipt_late'|'wa_ad_first')=>readConsultationMonitor(
    {query:async sql=>({rows:sql.includes('FROM whatsapp_messages m LEFT JOIN')?messages:[]})},
    {id:'manager',scope:'all',permissions:['crm.read']} as any,
    {channel:'whatsapp',mode:'runtime',from:Date.parse(at(0)),to:Date.parse(at(401))},
    'replies',Date.parse(at(400)),metric);
  const report=await run();
  const count=(id:string)=>report.metrics.find(m=>m.id===id)?.value;
  assert.equal(count('wa_inbound_late'),2);
  assert.equal(count('wa_ad_first'),1);
  assert.equal(count('reply_pending'),0);
  assert.equal(count('reply_late'),0);
  assert.equal(count('receipt_wait'),3);
  assert.equal(count('receipt_late'),2);
  assert.equal(count('delivery_unknown'),1);
  assert.equal(report.issues.find(i=>i.code==='receipt_late')?.severity,'danger');
  assert.deepEqual((await run('receipt_late')).details?.map(p=>p.message),['overdue','waiting']);
  assert.equal((await run('wa_ad_first')).details?.[0].evidence?.timing?.status,'waiting');
  messages.splice(6,1);
  assert.equal((await run()).issues.find(i=>i.code==='receipt_late')?.severity,'warning');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeWhatsAppOrders,summarizeFirstReplies} from '../src/utils/whatsappMetrics.ts';
import {receptionHistoryCursor} from '../server/portal/receptionHistory.ts';
import {receptionDeliveryLabel} from '../src/components/crm/ReceptionDiagnostics.tsx';
test('order metrics count unique current work, excluding cancelled proof and zero-price paid rows',()=>{
 const order=(id:string,state:string,received=0,pending=false,price=100)=>({kind:'order',record_id:id,state,received,price,pending_proof:pending,opportunity_id:'op-'+id});
 const paid=order('paid','paid',100);
 assert.deepEqual(summarizeWhatsAppOrders([order('awaiting','awaiting_payment'),order('partial','partial',40),order('review','partial',20,true),order('closed','ended',0,true),paid,paid,order('refund','refunded',100),order('zero','paid',0,false,0)]),{orders:7,opportunities:7,awaitingPayment:2,proofReview:1,fullyPaid:1});
});
test('first reply statistics expose unanswered cohort and nearest-rank P95, not zero or negative samples',()=>{
 const at='2026-12-08T00:00:00Z';const rows=[1,2,3,100].map(n=>({first_inbound:at,first_reply:new Date(Date.parse(at)+n*1000)}));
 const result=summarizeFirstReplies([...rows,{first_inbound:at,first_reply:null},{first_inbound:at,first_reply:'2026-12-07T23:59:59Z'}]);
 assert.deepEqual(result,{firstReplySeconds:27,firstReplyP95Seconds:100,repliedConversations:4,unansweredConversations:2});
 assert.equal(summarizeFirstReplies([]).firstReplySeconds,null);
});
test('history cursors preserve microseconds and bind channel and conversation',()=>{
 const value={channel:'web',thread:'one',at:'2026-12-08T00:00:00.123456Z',key:'n:note'},cursor=Buffer.from(JSON.stringify(value)).toString('base64url');
 assert.deepEqual(receptionHistoryCursor('web','one',cursor),value);
 for(const [channel,id,c]of [['whatsapp','one',cursor],['web','other',cursor],['web','one','invalid'],['web','one','!']])assert.throws(()=>receptionHistoryCursor(channel,id,c),/cursor_invalid/);
 assert.equal(receptionHistoryCursor('web','one',undefined),null);
});
test('conversion copy distinguishes API acceptance, rejection and unknown in all supported languages',()=>{
 for(const lang of ['zh','en','id'] as const){assert.ok(receptionDeliveryLabel('accepted',lang));assert.notEqual(receptionDeliveryLabel('accepted',lang),receptionDeliveryLabel('unknown',lang));assert.notEqual(receptionDeliveryLabel('accepted',lang),receptionDeliveryLabel('rejected',lang));assert.doesNotMatch(receptionDeliveryLabel('accepted',lang),/Processed/);}
});

test('following an unseen older candidate after another thread becomes manual does not jump backwards',async()=>{const {receptionFollowTarget}=await import('../src/utils/reception.ts');const r={channel:'web',id:'old',mode:'auto',lastAutoReplyId:'older-reply',lastAutoReplyAt:'2026-12-08T00:00:00Z'};assert.equal(receptionFollowTarget([r],new Map(),Date.parse('2026-12-08T00:01:00Z')),undefined);assert.equal(receptionFollowTarget([r])?.id,'old');});

test('expanded history bridges a burst larger than the latest page without losing intervening messages',async()=>{
 const {bridgeReceptionHistory}=await import('../src/utils/receptionHistory.ts'),m=(n:number)=>({id:String(n),direction:'in'}),previous=Array.from({length:50},(_,i)=>m(i)),latest={messages:Array.from({length:50},(_,i)=>m(i+110)),nextBefore:'110'};let reads=0;
 const result=await bridgeReceptionHistory(previous,latest,async cursor=>{reads++;const end=Number(cursor),start=Math.max(0,end-50);return {messages:Array.from({length:end-start},(_,i)=>m(i+start)),nextBefore:start?String(start):null};});
 const merged=new Map([...previous,...result].map(m=>[m.id,m]));assert.equal(merged.size,160);assert.equal(reads,2);for(let i=0;i<160;i++)assert.ok(merged.has(String(i)));
});
test('ordinary overlapping refresh needs no history request and a repeated cursor cannot loop forever',async()=>{
 const {bridgeReceptionHistory}=await import('../src/utils/receptionHistory.ts'),m={id:'seen',direction:'in'};assert.deepEqual(await bridgeReceptionHistory([m],{messages:[m],nextBefore:'old'},async()=>{throw Error('No extra read expected');}),[m]);
 await assert.rejects(bridgeReceptionHistory([m],{messages:[{id:'new'}],nextBefore:'repeat'},async()=>({messages:[],nextBefore:'repeat'})),/cursor_repeated/);
});

import test from 'node:test';import assert from 'node:assert/strict';import {createHash,randomUUID} from 'node:crypto';
import {createMarketingCapture} from '../src/services/marketingCapture.ts';import {metaSource,metaSourceFromHeader} from '../src/utils/metaConversions.ts';
function fixture(){const data=new Map<string,string>(),sent:any[]=[],clock=Date.now(),state={scope:'a'.repeat(64),fail:false};let sessionCalls=0;
 const options={storage:()=>({getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);}}),session:async()=>{sessionCalls++;return {cacheScope:state.scope};},scope:()=>state.scope,request:async(_url:any,init:any)=>{sent.push({headers:init.headers,body:JSON.parse(init.body)});if(state.fail)throw Error('offline');return Response.json({state:'saved',receipt:randomUUID()});},uuid:randomUUID,hash:async(value:string)=>createHash('sha256').update(value).digest('hex'),clock:()=>clock};
 return {data,sent,state,clock,options,queue:()=>createMarketingCapture(options),sessionCalls:()=>sessionCalls};}
test('capture reuses the verified visitor, encryptable clicks are not put in browser storage, repeat and reload are stable',async()=>{
 const f=fixture(),source={...metaSource('utm_source=google&google_ad_id=600'),observedAt:new Date(f.clock-1000).toISOString()},clicks={gclid:'PRIVATE_GOOGLE_CLICK'},q=f.queue();
 await Promise.all([q.capture(source,clicks),q.capture(source,clicks)]);assert.equal(f.sent.length,1);assert.equal(f.sent[0].headers['X-Visitor-Scope'],f.state.scope);assert.equal(f.sent[0].body.clicks.gclid,clicks.gclid);
 assert.ok(!JSON.stringify([...f.data.values()]).includes(clicks.gclid));await f.queue().capture({...source,observedAt:new Date(f.clock).toISOString()},clicks);assert.equal(f.sent.length,1);assert.equal(metaSourceFromHeader(f.sent[0].body.source).observedAt,source.observedAt);
});
test('a distinct click on the same ad has a separate capture ID and original time',async()=>{
 const f=fixture(),source={...metaSource('utm_source=google&google_ad_id=600'),observedAt:new Date(f.clock-1000).toISOString()},q=f.queue();await q.capture(source,{gclid:'CLICK_A'});await q.capture({...source,observedAt:new Date(f.clock).toISOString()},{gclid:'CLICK_B'});
 assert.equal(f.sent.length,2);assert.notEqual(f.sent[0].body.captureId,f.sent[1].body.captureId);assert.notEqual(metaSourceFromHeader(f.sent[0].body.source).observedAt,metaSourceFromHeader(f.sent[1].body.source).observedAt);
});
test('a failed capture can retry its original request ID without refreshing the touch time',async()=>{
 const f=fixture(),q=f.queue(),source={...metaSource('meta_ad_id=300'),observedAt:new Date(f.clock-1000).toISOString()};f.state.fail=true;await assert.rejects(q.capture(source,{}));f.state.fail=false;await q.capture(source,{});assert.equal(f.sent[0].body.captureId,f.sent[1].body.captureId);assert.equal(f.sent[0].body.source,f.sent[1].body.source);
});
test('a visitor change does not reuse another visitor receipt or grant customer access',async()=>{
 const f=fixture(),q=f.queue(),source={...metaSource('meta_ad_id=300'),observedAt:new Date(f.clock).toISOString()};await q.capture(source,{});f.state.scope='b'.repeat(64);await q.capture(source,{});assert.equal(f.sent.length,2);assert.equal(f.sent[1].headers['X-Visitor-Scope'],f.state.scope);assert.equal(f.sent[1].body.customerId,undefined);assert.equal(f.sent[1].body.orderId,undefined);
});

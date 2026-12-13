import test from 'node:test';import assert from 'node:assert/strict';
import {billingFee,billingPricing,billingEntryPath,billingPreview,billingMonth,billingMonthBounds,billingRate,billingDefaults,validBillingConfig,billingCountry,billingMoney,billingStoredMessageProjection,billingOfficialCounts} from '../src/utils/whatsappBilling.ts';
import {readWhatsAppFreeEntryWindow,whatsAppWindowState} from '../src/utils/whatsappWindow.ts';
const now=new Date('2026-12-10T12:00:00Z'),seconds=now.getTime()/1000;
test('Meta classification needs delivery and pricing; missing fields never mean free',()=>{
 assert.equal(billingFee(undefined,true),'unknown');assert.equal(billingFee({type:'regular',category:'service'},false),'unknown');assert.equal(billingFee({type:'regular',category:'service'},true),'paid');assert.equal(billingFee({type:'free_customer_service',category:'service'},true),'unknown');assert.equal(billingFee({type:'free_customer_service',category:'service',subtype:'free_tier'},true),'free_tier');assert.equal(billingFee({type:'free_customer_service',category:'service',subtype:'paid_exempt'},true),'paid_exempt');assert.equal(billingFee({type:'free_entry_point',category:'utility'},true),'free_entry_point');assert.equal(billingFee(undefined,false,'simulated'),'simulation');assert.equal(billingFee(undefined,false,'failed'),'not_delivered');assert.equal(billingPricing({type:'bad',category:'service',billable:false}),undefined);
});
for(const path of ['/chat','/enrollment','/enrollment/11111111-1111-4111-8111-111111111111'])test('advertising through '+path+' preserves source without opening an FEP',()=>{
 const source={first:{kind:'first_party_entry',landingPath:path,parameters:{utm_source:'meta',fbclid:'synthetic',meta_ad_id:'123'}}};const before=structuredClone(source);assert.equal(billingEntryPath(source),path==='/chat'?'chat':'enrollment');assert.deepEqual(source,before);
 assert.equal(billingPreview({mode:'test',lastInboundAt:now.toISOString(),now:now.getTime(),knownFreeUsed:0}).state,'quota_unknown');assert.equal(readWhatsAppFreeEntryWindow({source,pricing:{billable:false},timestamp:seconds},now),undefined);
});
test('a later website handoff neither grants nor clears a real prior Meta FEP',()=>{
 const free=readWhatsAppFreeEntryWindow({id:'id',status:'sent',timestamp:String(seconds),pricing:{type:'free_entry_point'},conversation:{id:'real-window',expiration_timestamp:String(seconds+6*86400)}},now)!;
 assert.equal(billingEntryPath({first:{source_type:'ad'},last:{kind:'first_party_entry',landingPath:'/chat'}}),'chat');assert.equal(billingPreview({mode:'test',lastInboundAt:now.toISOString(),freeEntryWindow:free,now:now.getTime()}).state,'free_entry_point');assert.equal(whatsAppWindowState(now.toISOString(),free,now.getTime()+4*86400).freeEntry.state,'open');assert.equal(billingPreview({mode:'test',lastInboundAt:now.toISOString(),freeEntryWindow:free,now:now.getTime()+25*3600000}).state,'template_required');assert.equal(billingPreview({mode:'test',category:'utility',lastInboundAt:now.toISOString(),freeEntryWindow:free,now:now.getTime()+25*3600000}).state,'free_entry_point');
});
test('monthly allowance is never promised using a partial local counter',()=>{
 assert.equal(billingPreview({mode:'test',lastInboundAt:now.toISOString(),knownFreeUsed:0,now:now.getTime()}).state,'quota_unknown');assert.equal(billingPreview({mode:'test',lastInboundAt:now.toISOString(),knownFreeUsed:999,now:now.getTime()}).state,'free_tier_estimate');assert.equal(billingPreview({mode:'test',lastInboundAt:now.toISOString(),knownFreeUsed:1000,now:now.getTime()}).state,'paid');assert.equal(billingPreview({mode:'simulation',lastInboundAt:now.toISOString(),knownFreeUsed:1000,now:now.getTime()}).state,'simulation');
});
test('regular templates can be charged in the 24h reply window; missing rate is not zero',()=>{
 const result=billingPreview({mode:'test',category:'utility',lastInboundAt:now.toISOString(),now:now.getTime()});assert.equal(result.state,'paid');assert.equal(result.unitPrice,undefined);assert.equal(billingMoney(undefined,'IDR'),'—');
});
test('billing month uses the account timezone and handles year boundary and DST',()=>{
 assert.equal(billingMonth(new Date('2026-12-31T17:00:00Z'),'Asia/Jakarta'),'2027-01');assert.equal(billingMonthBounds('2026-12','Asia/Jakarta').start.toISOString(),'2026-11-30T17:00:00.000Z');assert.equal(billingMonthBounds('2026-12','Asia/Jakarta').end.toISOString(),'2026-12-31T17:00:00.000Z');assert.equal(billingMonthBounds('2026-03','America/Vancouver').start.toISOString(),'2026-03-01T08:00:00.000Z');assert.equal(billingMonthBounds('2026-03','America/Vancouver').end.toISOString(),'2026-04-01T07:00:00.000Z');assert.throws(()=>billingMonthBounds('2026-13','UTC'));
});
test('country and time-specific published rate snapshots do not guess a universal price',()=>{
 const config=validBillingConfig({...billingDefaults(),currency:'IDR',rates:[{countries:['ID'],category:'service',unitPrice:'123.450000',effectiveFrom:'2026-10-01T00:00:00+07:00',effectiveUntil:'2027-01-01T00:00:00+07:00',source:'https://developers.facebook.com/example'}]});assert.equal(billingCountry('6281110061317'),'ID');assert.equal(billingRate(config,'ID','service',now)?.unitPrice,'123.450000');assert.equal(billingRate(config,'CA','service',now),undefined);assert.equal(billingRate(config,'ID','utility',now),undefined);assert.equal(billingRate(config,'ID','service',new Date('2027-01-02')),undefined);assert.throws(()=>validBillingConfig({...config,rates:[...config.rates,...config.rates]}));assert.throws(()=>validBillingConfig({...config,timeZone:'fake'}));
});

test('retained signed receipts classify historical replies without a ledger row or write',()=>{
 const make=()=>({id:'old',direction:'out',state:'read',data:{receipt:{status:'read',pricing:{type:'free_customer_service',subtype:'free_tier',billable:false,category:'service',pricing_model:'PMP'}}}});
 const m=make(),before=structuredClone(m),fee=billingStoredMessageProjection(m)!;assert.equal(fee.state,'free_tier');assert.equal(fee.source,'stored_receipt');assert.equal(fee.estimatedAmount,'0');assert.deepEqual(m,before);
 assert.equal(billingStoredMessageProjection({...m,direction:'in'}),undefined);assert.equal(billingStoredMessageProjection({...m,data:{}}),undefined);
 assert.equal(billingStoredMessageProjection({...m,state:'accepted',data:{receipt:{status:'sent',pricing:m.data.receipt.pricing}}})?.state,'unknown');
 assert.equal(billingStoredMessageProjection({...m,data:{receipt:{status:'read',pricing:{type:'regular',category:'service'}}}})?.amountMissingReason,'historical_rate');
 assert.equal(billingStoredMessageProjection({...m,data:{receipt:{status:'read',pricing:{billable:false,category:'service'}}}}),undefined);
});

test('official billable and free counts do not require prices or infer free from zero cost',()=>{
 const points=[{type:'REGULAR',volume:7},{type:'FREE_CUSTOMER_SERVICE',volume:187},{type:'free_entry_point',volume:3},{type:'future_type',volume:2},{type:'regular',volume:-1}],before=structuredClone(points);
 assert.deepEqual(billingOfficialCounts(points),{paid:7,free:190,unknown:2,total:199});assert.deepEqual(points,before);
 assert.deepEqual(billingOfficialCounts([]),{paid:0,free:0,unknown:0,total:0});
});
import {sendCharge} from '../src/utils/whatsappBilling.ts';
test('charge confirmation depends on the individual message and current window',()=>{
 const billing={previews:[{category:'marketing',state:'paid',unitPrice:'120',currency:'IDR'},{category:'service',state:'free_entry_point',expiresAt:new Date(1000).toISOString()}]};
 assert.deepEqual(sendCharge(billing,'marketing',999),{paid:true,amount:'120 IDR'});
 assert.equal(sendCharge(billing,'service',999),null);
 assert.equal(sendCharge(billing,'service',1000),null);
 assert.equal(sendCharge(undefined,'utility'),null);
 for(const state of ['quota_unknown','free_tier_estimate','unknown','simulation','free_tier','paid_exempt'])assert.equal(sendCharge({previews:[{category:'service',state}]},'service'),null);
});

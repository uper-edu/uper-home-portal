import test from 'node:test';import assert from 'node:assert/strict';
import {readWhatsAppFreeEntryWindow,mergeWhatsAppFreeEntryWindow,whatsAppWindowState} from '../src/utils/whatsappWindow.ts';
const clock=new Date('2026-12-09T12:00:00Z'),at=clock.getTime()/1000;
const receipt=(extra:Record<string,unknown>={})=>({id:'provider-message',status:'sent',timestamp:String(at),pricing:{type:'free_entry_point'},conversation:{id:'window-1',expiration_timestamp:String(at+2*86400),origin:{type:'referral_conversion'}},...extra});
test('only a complete actual FEP sent receipt provides a future deadline',()=>{
 assert.equal(readWhatsAppFreeEntryWindow(receipt(),clock)?.expiresAt,'2026-12-11T12:00:00.000Z');
 for(const s of [receipt({status:'delivered'}),receipt({pricing:{type:'regular'}}),receipt({conversation:{id:'window-1'}}),receipt({conversation:null}),receipt({timestamp:String(at+1000)}),receipt({conversation:{id:'window-1',expiration_timestamp:String(at-1)}})])assert.equal(readWhatsAppFreeEntryWindow(s,clock),undefined);
});
test('advertising origin or a free pricing flag alone never fabricates a seven-day deadline',()=>{
 assert.equal(readWhatsAppFreeEntryWindow({referral:{source_type:'ad',ctwa_clid:'click'},timestamp:String(at)},clock),undefined);
 assert.equal(readWhatsAppFreeEntryWindow(receipt({conversation:undefined}),clock),undefined);
 assert.equal(whatsAppWindowState(clock.toISOString(),undefined,clock.getTime()).freeEntry.state,'unconfirmed');
});
test('ordinary-reply permission and fee window expire independently',()=>{
 const free=readWhatsAppFreeEntryWindow(receipt(),clock)!;
 const later=clock.getTime()+25*3600000,state=whatsAppWindowState(clock.toISOString(),free,later);
 assert.equal(state.service.state,'closed');assert.equal(state.service.remainingMs,0);assert.equal(state.freeEntry.state,'open');
 const freshInbound=whatsAppWindowState(new Date(later).toISOString(),free,later);assert.equal(freshInbound.service.remainingMs,86400000);assert.deepEqual(freshInbound.freeEntry,state.freeEntry);
 const expired=whatsAppWindowState(new Date(later).toISOString(),free,later+2*86400000);assert.equal(expired.freeEntry.state,'expired');assert.equal(expired.freeEntry.remainingMs,0);
});
test('duplicate, sparse and late receipts cannot erase a newer confirmed window',()=>{
 const original=readWhatsAppFreeEntryWindow(receipt(),clock)!;
 assert.equal(mergeWhatsAppFreeEntryWindow(original,undefined),original);
 const old={...original,id:'older',observedAt:'2026-12-08T12:00:00Z'};assert.equal(mergeWhatsAppFreeEntryWindow(original,old),original);
 const newer={...original,id:'newer',observedAt:'2026-12-09T12:01:00Z'};assert.equal(mergeWhatsAppFreeEntryWindow(original,newer),newer);
});
test('unknown or implausibly future customer timestamps never open a service window',()=>{
 for(const input of [undefined,'not-a-time','2026-12-10T12:00:00Z'])assert.equal(whatsAppWindowState(input,undefined,clock.getTime()).service.state,'unknown');
 assert.equal(whatsAppWindowState(clock.toISOString(),undefined,clock.getTime()+86400000).service.state,'closed');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {receptionQualification,receptionWorkspaceAttention,receptionRegistrationGroups,receptionRecordDestination,receptionCountdown} from '../src/utils/receptionCustomerWorkspace.ts';
import {whatsAppWindowState,readWhatsAppFreeEntryWindow,mergeWhatsAppFreeEntryWindow} from '../src/utils/whatsappWindow.ts';

test('qualification comes only from the shared consultation, independently of identity and channel',()=>{
 for(const language of ['zh','en','id'] as const){
  assert.equal(receptionQualification(null,language).state,'uncertain');
  assert.equal(receptionQualification({qualification:'qualified'},language).tone,'success');
  assert.equal(receptionQualification({qualification:'withdrawn'},language).state,'withdrawn');
  assert.equal(receptionQualification({qualification:'not_qualified'},language).tone,'neutral');
 }
 assert.equal(receptionQualification({whatsappQualification:'qualified'},'zh').state,'uncertain');
});
test('clean ended and confirmed registrations go to history; money and proof problems stay actionable',()=>{
 const records=[{kind:'order',id:'ended',state:'ended',received:0},{kind:'order',id:'balance',state:'ended',received:100},{kind:'order',id:'proof',state:'expired',pendingProof:true},{kind:'order',id:'paid',state:'paid'},{kind:'order',id:'pending',state:'awaiting_payment',opportunityId:'second'},{kind:'order',id:'pending',state:'awaiting_payment',opportunityId:'second'}];
 const groups=receptionRegistrationGroups(records);
 assert.deepEqual(groups.current.map(r=>r.id),['proof','balance','pending']);
 assert.deepEqual(groups.history.map(r=>r.id),['ended','paid']);
 assert.equal(records.length,6);
});
test('attention separates help, finance, identity/contact and failed delivery without flagging unknown free pricing',()=>{
 const detail={thread:{profile:{identityLifecycle:'pending'},help:{issues:[{id:'a',status:'open'}]}},consultation:{recognitionIssues:['missing']},customerProgress:{records:[{id:'a',kind:'order',state:'proof_review'}]},conversions:{counts:{unknown:1,accepted:8}}};
 const a=receptionWorkspaceAttention(detail);
 assert.equal(a.overview,3);assert.equal(a.enrollment,1);assert.equal(a.history,1);assert.equal(a.followup,0);
 assert.equal(receptionWorkspaceAttention({thread:{freeEntryWindow:null}}).history,0);
});
test('record destinations use the existing CRM query contract and safely encode record identities',()=>{
 const customer=new URL(receptionRecordDestination('customer','a&b')!,'https://example.invalid');
 assert.equal(customer.pathname,'/crm');assert.equal(customer.searchParams.get('lead'),'a&b');
 const opportunity=new URL(receptionRecordDestination('opportunity','second','first')!,'https://example.invalid');
 assert.equal(opportunity.searchParams.get('customerId'),'first');assert.equal(opportunity.searchParams.get('opportunity'),'second');
 assert.equal(receptionRecordDestination('customer',''),undefined);
});
test('actual Meta ad expiry remains authoritative and never extends the 24-hour reply permission',()=>{
 const clock=new Date('2026-12-10T12:00:00Z'),at=clock.getTime()/1000;
 const free=readWhatsAppFreeEntryWindow({id:'out-1',status:'sent',timestamp:at,pricing:{type:'free_entry_point'},conversation:{id:'same-window',expiration_timestamp:at+7*86400}},clock)!;
 assert.equal(whatsAppWindowState(clock.toISOString(),free,clock.getTime()).freeEntry.remainingMs,168*3600000);
 const later=clock.getTime()+25*3600000,state=whatsAppWindowState(clock.toISOString(),free,later);
 assert.equal(state.service.state,'closed');assert.equal(state.freeEntry.remainingMs,143*3600000);
 assert.equal(whatsAppWindowState(new Date(later).toISOString(),free,clock.getTime()+168*3600000).freeEntry.state,'expired');
 assert.equal(whatsAppWindowState(clock.toISOString(),{...free,expiresAt:new Date(clock.getTime()+3600000).toISOString()},clock.getTime()).freeEntry.remainingMs,3600000);
 const next={...free,observedAt:new Date(later).toISOString(),startedAt:new Date(later).toISOString()};
 const merged=mergeWhatsAppFreeEntryWindow(free,next)!;
 assert.equal(merged.startedAt,free.startedAt);assert.equal(whatsAppWindowState(clock.toISOString(),merged,later).freeEntry.remainingMs,143*3600000);
 assert.equal(whatsAppWindowState(clock.toISOString(),undefined,later).freeEntry.state,'unconfirmed');
});
test('countdowns clamp at expiry, retain seconds and do not roll 72 hours into a new day',()=>{
 assert.equal(receptionCountdown(72*3600000),'72:00:00');assert.equal(receptionCountdown(1),'00:00:01');assert.equal(receptionCountdown(-1),'00:00:00');
});

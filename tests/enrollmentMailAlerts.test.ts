import {test} from 'node:test';
import assert from 'node:assert/strict';
import {boundAccountAlertEvent,boundAccountResumedEvent,createBoundAccountAlerts,recipientDigest} from '../server/portal/enrollmentMailAlerts.ts';

const setup=(options={})=>{
  let clock=1_000_000;
  const warnings:[string,Record<string,unknown>][]=[],infos:[string,Record<string,unknown>][]=[];
  const alerts=createBoundAccountAlerts({now:()=>clock,warn:(e,f)=>warnings.push([e,f]),info:(e,f)=>infos.push([e,f]),repeatMs:60_000,...options});
  return {alerts,warnings,infos,tick:(ms:number)=>{clock+=ms;}};
};
const detail={environment:'prod',eventKey:'email:payment_confirmed:o1:',recipient:' Student@Example.com ',
  account:'admission@uperedu.com',cause:'daily_quota' as const,pool:'production',
  used:{daily:450,external:12,monthly:900},limits:{daily:450,external:200,monthly:null}};

test('logs a business alert once when mail starts waiting and repeats only after the interval',()=>{
  const {alerts,warnings,tick}=setup();
  alerts.waiting(detail);
  tick(15_000);alerts.waiting(detail);
  tick(15_000);alerts.waiting(detail);
  assert.equal(warnings.length,1);
  const [event,fields]=warnings[0];
  assert.equal(event,boundAccountAlertEvent);
  assert.equal(fields.category,'business');
  assert.equal(fields.alert,'enrollment_mail_bound_account_blocked');
  assert.equal(fields.cause,'daily_quota');
  assert.equal(fields.account,'admission@uperedu.com');
  assert.equal(fields.recipientHash,recipientDigest('student@example.com'));
  assert.equal(fields.waitingMs,0);
  assert.equal(fields.repeat,false);
  assert.ok(!JSON.stringify(fields).toLowerCase().includes('student@example.com'),'recipient address must not be logged');
  tick(30_000);alerts.waiting(detail);
  assert.equal(warnings.length,2);
  assert.equal(warnings[1][1].repeat,true);
  assert.equal(warnings[1][1].waitingMs,60_000);
});

test('a changed cause is reported immediately',()=>{
  const {alerts,warnings,tick}=setup();
  alerts.waiting(detail);
  tick(5_000);alerts.waiting({...detail,cause:'credential_unavailable'});
  assert.deepEqual(warnings.map(([,f])=>f.cause),['daily_quota','credential_unavailable']);
});

test('reports how long the mail waited once it leaves the queue, and ignores mail that never waited',()=>{
  const {alerts,infos,tick}=setup();
  alerts.settled('prod','other',  'accepted','x@uperedu.com');
  assert.equal(infos.length,0);
  alerts.waiting(detail);
  tick(90_000);
  alerts.settled('prod',detail.eventKey,'accepted','admission@uperedu.com');
  assert.equal(infos.length,1);
  assert.equal(infos[0][0],boundAccountResumedEvent);
  assert.equal(infos[0][1].waitedMs,90_000);
  assert.equal(infos[0][1].lastCause,'daily_quota');
  assert.equal(alerts.size(),0);
  alerts.settled('prod',detail.eventKey,'accepted');
  assert.equal(infos.length,1);
});

test('memory stays bounded',()=>{
  const {alerts,tick}=setup({maxEntries:3,forgetMs:10_000});
  for(const key of ['a','b','c','d'])alerts.waiting({...detail,eventKey:key});
  assert.equal(alerts.size(),3);
  tick(20_000);
  alerts.waiting({...detail,eventKey:'e'});
  assert.equal(alerts.size(),1);
});

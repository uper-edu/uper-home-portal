import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {defaultRules,validate} from '../server/portal/policy.ts';
import {notificationGroupIds} from '../src/utils/notificationGroupTargets.ts';
import {policyLarkRecipients} from '../server/portal/notificationGroupChannels.ts';

const sales=['lead.created','handoff.requested','booking.requested','enrollment.requested'];
const personal=['assessment.completed','conversation.reactivated','task.overdue','ai.failed'];
const rule=(event:string)=>defaultRules.find(r=>r.event===event)!;

test('four inbound sales defaults share the existing group and retain independent private/in-app routes',async()=>{
 const db={query:async(_sql:string,args:unknown[])=>({rows:(args[0] as string[]).map(id=>({id,config:{}}))})};
 for(const event of sales){
  const r=rule(event);validate(r);
  assert.deepEqual(r.channels,['inapp','lark_group','lark_personal']);
  assert.deepEqual(notificationGroupIds(r),['lark-group-default']);
  assert.deepEqual(await policyLarkRecipients(db,r,'lark_group','owner'),['lark-group-default']);
  assert.deepEqual(await policyLarkRecipients(db,r,'lark_personal','owner'),['personal:owner']);
  assert.deepEqual(await policyLarkRecipients(db,r,'lark_personal'),[]);
 }
});

test('five formerly broadcast defaults and the in-app-only update keep no dormant group references',async()=>{
 const noGroupDb={query:async()=>assert.fail('Private routing must not load a group')};
 for(const event of personal){
  const r=rule(event);validate(r);assert.deepEqual(r.channels,['inapp','lark_personal']);
  assert.equal(r.group,'');assert.deepEqual(r.groupIds,[]);assert.deepEqual(notificationGroupIds(r),[]);
  assert.deepEqual(await policyLarkRecipients(noGroupDb,r,'lark_personal','eligible-owner'),['personal:eligible-owner']);
  assert.deepEqual(await policyLarkRecipients(noGroupDb,r,'lark_personal'),[]);
 }
 for(const event of ['notification.failed','conversation.updated']){
  const r=rule(event);validate(r);assert.deepEqual(r.channels,['inapp']);
  assert.equal(r.group,'');assert.deepEqual(r.groupIds,[]);assert.deepEqual(notificationGroupIds(r),[]);
 }
});

test('clean defaults retain assignment, enrollment, calendar cadence and operational recipient boundaries',()=>{
 for(const r of defaultRules){validate(r);assert(!['sales','ops'].includes(r.group));}
 assert.equal(rule('assessment.completed').timing,'digest');
 assert.equal(rule('ai.failed').recipient,'managers');
 assert.equal(rule('notification.failed').recipient,'managers');
 assert.equal(rule('lead.assigned').recipient,'owner');
 assert.deepEqual(rule('lead.assigned').channels,['inapp','lark_personal']);
 for(const event of ['enrollment.order_created','enrollment.proof_received']){
  const r=rule(event);assert.deepEqual(r.channels,['inapp','lark_group','lark_personal']);assert.equal(r.recipient,'owner');assert.equal(r.dedupeMinutes,0);
  assert.deepEqual(notificationGroupIds(r),['lark-group-default']);
 }
 for(const event of ['enrollment.email_verified']){
  assert.deepEqual(rule(event).channels,['lark_group']);
  assert.equal(rule(event).recipient,'managers');
  assert.deepEqual(notificationGroupIds(rule(event)),['lark-group-default']);
 }
 assert.deepEqual(rule('daily.digest').channels,['inapp','lark_group']);
});

test('manual route increments are symmetric, guarded and preserve existing delivery history',()=>{
 const file='v20261205053208_notification_routes.sql';
 for(const environment of ['dev','test','prod']){
  const folder=new URL('../releases/v20261205032613/'+environment+'/sql/',import.meta.url);
  const increment=readFileSync(new URL('increments/'+file,folder),'utf8');
  assert.match(increment,new RegExp("@uper_expected_environment='"+environment+"'"));
  assert.match(increment,/START TRANSACTION/);assert.match(increment,/FOR UPDATE/);
  assert.match(increment,/UPDATE notification_rules/);assert.match(increment,/rule_versions/);
  assert.match(increment,/manual-sql/);assert.match(increment,/effective_at=UTC_TIMESTAMP\(6\)/);
  assert.match(increment,/lark_delivery:/);assert.match(increment,/j.state IN \('pending','sending','unknown'\)/);
  assert.doesNotMatch(increment,/DELETE FROM|UPDATE notification_jobs|INSERT INTO outbox|UPDATE portal_settings|FOREIGN KEY|CREATE PROCEDURE|DELIMITER/i);
  const plan=JSON.parse(increment.match(/SET @uper_route_plan=CAST\('([^']+)' AS JSON\)/)![1]);
  assert.equal(plan.length,10);
  for(const entry of plan){
   assert.deepEqual(entry.new_channels,rule(entry.id).channels);
   assert.equal(entry.new_group,rule(entry.id).group);
  }
  const increments=new URL('increments/',folder);
  const concatenated=Buffer.concat(readdirSync(increments).sort().map(f=>readFileSync(new URL(f,increments))));
  assert.deepEqual(readFileSync(new URL('full.sql',folder)),concatenated);
 }
});

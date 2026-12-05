import test from 'node:test';
import assert from 'node:assert/strict';
import {queueEnrollmentNotification,readEnrollmentNotificationSource,enrollmentNoticeId} from '../server/portal/enrollmentNotifications.ts';
import {enrollmentNotificationKinds,enrollmentNotificationPath,enrollmentNotificationHelp} from '../src/utils/enrollmentNotification.ts';
import {larkNotificationPreview} from '../src/utils/larkNotificationPresentation.ts';
import {larkNotificationSample} from '../src/utils/larkNotificationSamples.ts';
import {allowsLarkPersonal,LARK_GROUP} from '../src/utils/notificationGroupTargets.ts';
import {validate,defaults} from '../server/portal/policy.ts';
import {standardLarkCard} from '../server/portal/notificationDelivery.ts';
import {crmDeliveryResult} from '../src/utils/crmLanguage.ts';
import {notificationPlanningSummary} from '../src/utils/notificationPlanning.ts';

test('stable business notice keys retain separate orders/proofs and repeated enqueue keeps the same event',async()=>{
  const events=new Map<string,unknown>();
  const db={async query(sql:string,p:any[]=[]){assert.match(sql,/INSERT INTO outbox/);assert.match(sql,/ON DUPLICATE KEY UPDATE id=id/);if(!events.has(p[0]))events.set(p[0],p);return {rows:[]};}};
  await Promise.all(Array.from({length:8},()=>queueEnrollmentNotification(db,'enrollment.order_created','order-a',{orderId:'order-a'})));
  await queueEnrollmentNotification(db,'enrollment.order_created','order-b',{orderId:'order-b'});
  await queueEnrollmentNotification(db,'enrollment.proof_received','order-a:digest-a',{orderId:'order-a',proofDigest:'a'.repeat(64)});
  await queueEnrollmentNotification(db,'enrollment.proof_received','order-a:digest-b',{orderId:'order-a',proofDigest:'b'.repeat(64)});
  assert.equal(events.size,4);
  assert.notEqual(enrollmentNoticeId('enrollment.order_created','order-a'),enrollmentNoticeId('enrollment.email_verified','order-a'));
  const recorded=[...events.values()] as any[];
  assert.ok(recorded.every(row=>row[2].notificationPolicyVersion===2&&row[2].notificationContentVersion===3));
  assert.ok(recorded.every(row=>!('email'in row[2])&&!('phone'in row[2])));
});

test('verification source must be the verified, current intent; a submitted email is not proof',async()=>{
  let verified:any=null,state='pending';
  const db={async query(sql:string,p:any[]=[]){assert.match(sql,/WHERE i.environment=:p1 AND i.id=:p2/);assert.equal(p[1],'intent-a');return {rows:[{id:'intent-a',name:'Fixture applicant',state,verified_at:verified,data:{classTitle:'Saved class'},class_data:{level:'HSK 1',format:'small',firstLesson:'2030-01-08T19:00',timeZone:'Asia/Jakarta'},lead_id:'lead-a',profile:{identityLifecycle:'pending'}}]};}};
  const payload={enrollmentNotice:{intentId:'intent-a'}};
  assert.equal(await readEnrollmentNotificationSource(db,'enrollment.email_verified',payload),null);
  verified='2030-01-06T07:00:00Z';state='verified';
  const source=await readEnrollmentNotificationSource(db,'enrollment.email_verified',payload);
  assert.equal(source?.identityPending,true);assert.equal(source?.intentId,'intent-a');
  assert.match(enrollmentNotificationPath(source!),/intent=intent-a/);
  state='superseded';assert.equal(await readEnrollmentNotificationSource(db,'enrollment.email_verified',payload),null);
});

test('proof card reads its own saved proof and current order state; verified payment is not inferred from the upload',async()=>{
  let proofExists=true;
  const db={async query(sql:string,p:any[]=[]){
    if(sql.includes('FROM enrollment_orders o')){assert.equal(p[1],'order-a');return {rows:[{id:'order-a',state:'paid',price:1000000,received:1000000,data:{name:'Fixture learner'},created_at:'2030-01-06T07:00:00Z',class_data:{level:'HSK 1',format:'small',firstLesson:'2030-01-08T19:00'},class_state:'published',opportunity_id:'opportunity-a'}]};}
    assert.match(sql,/WHERE order_id=:p1 AND digest=:p2/);assert.deepEqual(p,['order-a','a'.repeat(64)]);
    return {rows:proofExists?[{id:'proof-a',created_at:'2030-01-06T07:05:00Z',transfer_details:{amount:1000000,reference:'PRIVATE-BANK-REFERENCE'}}]:[]};
  }};
  const source=await readEnrollmentNotificationSource(db,'enrollment.proof_received',{enrollmentNotice:{orderId:'order-a',proofDigest:'a'.repeat(64)}});
  assert.equal(source?.state,'paid');assert.equal(source?.received,1000000);assert.equal(source?.occurredAt,'2030-01-06T07:05:00.000Z');
  const card=standardLarkCard({kind:'enrollment.proof_received',language:'en',name:source!.name,enrollment:source!},undefined,undefined,new Date('2030-01-06T07:06:00Z'));
  assert.match(JSON.stringify(card),/Enrollment confirmed/);assert.doesNotMatch(JSON.stringify(card),/PRIVATE-BANK-REFERENCE/);
  assert.match(card.card.elements[1].actions[0].url,/\/finance\?enrollmentOrder=order-a$/);
  proofExists=false;assert.equal(await readEnrollmentNotificationSource(db,'enrollment.proof_received',{enrollmentNotice:{orderId:'order-a',proofDigest:'a'.repeat(64)}}),null);
});

test('new enrollment policies use group-only record deduplication; customer filters cannot silently drop operational notices',()=>{
  for(const event of enrollmentNotificationKinds){
    const rule={...defaults,event,channels:[LARK_GROUP],group:'fixture',sources:[],tiers:[],states:[],dedupeMinutes:0};
    assert.doesNotThrow(()=>validate(rule));assert.equal(allowsLarkPersonal(event),false);
    assert.throws(()=>validate({...rule,channels:['inapp']}),/enrollment_notification_policy/);
    assert.throws(()=>validate({...rule,dedupeMinutes:15}),/enrollment_notification_policy/);
    assert.throws(()=>validate({...rule,tiers:['Hot']}),/enrollment_notification_policy/);
  }
});

for(const language of ['zh','en','id']as const)test(`enrollment previews share localized titles, safe content and exact authenticated destinations in ${language}`,()=>{
  for(const kind of enrollmentNotificationKinds){
    const input=larkNotificationSample(kind,language),preview=larkNotificationPreview(input),card=standardLarkCard(input,undefined,undefined,new Date('2030-01-06T07:00:00Z'));
    assert.ok(preview.title.length>3);assert.ok(enrollmentNotificationHelp(kind,language).length>20);
    assert.equal(card.card.header.title.content.endsWith(preview.title),true);
    const url=new URL(card.card.elements[1].actions[0].url);
    assert.ok(['/crm','/finance'].includes(url.pathname));
    assert.doesNotMatch(JSON.stringify(card),/otp|verification_code|PRIVATE-BANK|@example/);
    assert.notEqual(crmDeliveryResult('Enrollment source missing or unverified','cancelled',language),'Enrollment source missing or unverified');
    assert.doesNotMatch(notificationPlanningSummary({jobCount:1,exclusions:[{ruleId:'duplicate',reason:'business_record_already_planned'}]},language),/business_record_already_planned/);
  }
});

test('the new-customer card includes verification once without claiming an existing customer is new',()=>{
  const e=larkNotificationSample('enrollment.email_verified','en');
  const preview=larkNotificationPreview({...e,kind:'lead.created'});
  assert.equal(preview.title,'New lead · enrollment email verified');
  assert.match(JSON.stringify(preview),/Enrollment email verified/);
  assert.doesNotMatch(larkNotificationPreview(e).title,/New lead/);
  const order=larkNotificationSample('enrollment.order_created','en');order.enrollment!.opportunityId='opportunity-a';
  const card=standardLarkCard(order,undefined,undefined,new Date());
  assert.equal(card.card.elements[1].actions.length,2);
  assert.match(card.card.elements[1].actions[1].url,/opportunity=opportunity-a/);
});

test('assisted verification requires its committed verification fact and opens only the linked opportunity',async()=>{
  let exists=false;
  const db={async query(sql:string,p:any[]=[]){assert.match(sql,/JOIN outbox o ON o.id=:p1 AND o.type='enrollment.email_verified'/);assert.equal(p[0],enrollmentNoticeId('enrollment.email_verified','assistance:offer-a'));return {rows:exists?[{id:'offer-a',data:{name:'Fictional learner'},customer_id:'lead-a',opportunity_id:'opp-a',class_data:{level:'HSK 1',format:'standard'},profile:{},verified_at:'2030-01-06T07:00:00Z'}]:[]};}};
  const payload={enrollmentNotice:{assistanceId:'offer-a'}};
  assert.equal(await readEnrollmentNotificationSource(db,'enrollment.email_verified',payload),null);exists=true;
  const source=await readEnrollmentNotificationSource(db,'enrollment.email_verified',payload);assert.equal(source?.assistanceId,'offer-a');assert.match(enrollmentNotificationPath(source!),/opportunity=opp-a/);
  const card=standardLarkCard({kind:'enrollment.email_verified',language:'en',name:source!.name,enrollment:source!},undefined,undefined,new Date());assert.equal(card.card.elements[1].actions[0].text.content,'View linked opportunity');
});

test('assistance source distinguishes unknown/no-order and cancels obsolete or duplicate-order notices',async()=>{
 let row:any={id:'intent',data:{classTitle:'Fictional class',orderOutcome:{state:'unknown',at:'2030-01-06T07:00:00Z',reason:'enrollment_order_unconfirmed'}},profile:{},name:'Fictional',order_id:null,state:'pending'};
 const db={query:async()=>({rows:[row]})},payload={enrollmentNotice:{intentId:'intent'}};
 const unknown=await readEnrollmentNotificationSource(db,'enrollment.application_needs_help',payload);assert.equal(unknown?.orderOutcome,'unknown');
 assert.match(enrollmentNotificationPath(unknown!),/customerArea=applications/);
 row={...row,order_id:'committed'};assert.equal(await readEnrollmentNotificationSource(db,'enrollment.application_needs_help',payload),null);
 row={...row,order_id:null,data:{...row.data,orderOutcome:{state:'not_created',reason:'enrollment_already_has_seat'}}};assert.equal(await readEnrollmentNotificationSource(db,'enrollment.application_needs_help',payload),null);
});

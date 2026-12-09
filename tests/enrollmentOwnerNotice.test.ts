import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {readEnrollmentOwnerRoute} from '../server/portal/enrollmentOwnerNotice.ts';
import {inboxDestination} from '../server/portal/inappInbox.ts';
import {defaultRules} from '../server/portal/policy.ts';
import {notificationPlanningSummary} from '../src/utils/notificationPlanning.ts';

const customerLookup='SELECT id,profile FROM portal_leads WHERE id=:p1';
const order={id:'order-a',state:'proof_review',price:1000000,received:0,data:{name:'Fixture learner'},created_at:'2030-01-06T07:00:00Z',class_data:{level:'HSK 1'},class_state:'published',lead_id:'lead-a',opportunity_id:'opp-a'};
/** A database holding one order with its proof and customer. Each case changes one fact only. */
function database(facts:{order?:any|null;proof?:boolean;leads?:Record<string,any>}={}){
  const leads=facts.leads??{},queries:{sql:string;params:unknown[]}[]=[];
  return {queries,async query(sql:string,params:unknown[]=[]){
    queries.push({sql,params});
    if(sql.includes('FROM enrollment_orders o'))return {rows:facts.order===null?[]:[facts.order??order]};
    if(sql.includes('FROM enrollment_proofs'))return {rows:facts.proof===false?[]:[{id:'proof-a',created_at:'2030-01-06T07:05:00Z',transfer_details:{amount:1000000}}]};
    if(sql===customerLookup){const id=params[0] as string;return {rows:leads[id]?[{id,profile:leads[id]}]:[]};}
    throw Error('Unexpected query: '+sql);
  }};
}
const proof={enrollmentNotice:{orderId:'order-a',proofDigest:'a'.repeat(64)}};
const created={enrollmentNotice:{orderId:'order-a'}};

test('owner routing uses the order customer and the surviving identity after a merge',async()=>{
  const db=database({leads:{'lead-a':{owner:'owner-a',fullName:'Fixture learner'}}});
  assert.deepEqual(await readEnrollmentOwnerRoute(db,'enrollment.proof_received',proof),{customer:{id:'lead-a',profile:{owner:'owner-a',fullName:'Fixture learner'}}});
  assert.deepEqual(db.queries.find(query=>query.sql===customerLookup)?.params,['lead-a']);
  const merged=database({leads:{'lead-a':{identityMergedInto:'lead-b'},'lead-b':{owner:'owner-b'}}});
  assert.deepEqual(await readEnrollmentOwnerRoute(merged,'enrollment.proof_received',proof),{customer:{id:'lead-b',profile:{owner:'owner-b'}}});
  assert.equal((await readEnrollmentOwnerRoute(database({leads:{'lead-a':{owner:'owner-a'}}}),'enrollment.order_created',created)).customer?.id,'lead-a');
});

test('owner routing reports a missing source, an unlinked customer or a pending identity instead of choosing another customer',async()=>{
  assert.deepEqual(await readEnrollmentOwnerRoute(database({order:null}),'enrollment.proof_received',proof),{reason:'enrollment_source_missing'});
  assert.deepEqual(await readEnrollmentOwnerRoute(database({proof:false}),'enrollment.proof_received',proof),{reason:'enrollment_source_missing'});
  const unlinked={...order,lead_id:null,opportunity_id:null};
  assert.deepEqual(await readEnrollmentOwnerRoute(database({order:unlinked}),'enrollment.order_created',created),{reason:'enrollment_customer_unavailable'});
  assert.deepEqual(await readEnrollmentOwnerRoute(database({leads:{}}),'enrollment.proof_received',proof),{reason:'enrollment_customer_unavailable'});
  assert.deepEqual(await readEnrollmentOwnerRoute(database({leads:{'lead-a':{identityMergedInto:'lead-missing'}}}),'enrollment.proof_received',proof),{reason:'enrollment_customer_unavailable'});
  assert.deepEqual(await readEnrollmentOwnerRoute(database({leads:{'lead-a':{identityMergedInto:'lead-b'},'lead-b':{identityMergedInto:'lead-a'}}}),'enrollment.proof_received',proof),{reason:'enrollment_customer_unavailable'});
  assert.deepEqual(await readEnrollmentOwnerRoute(database({leads:{'lead-a':{identityLifecycle:'pending'}}}),'enrollment.proof_received',proof),{reason:'identity_pending'});
});

test('an unrelated database failure is never reported as an unroutable customer',async()=>{
  await assert.rejects(readEnrollmentOwnerRoute({query:async()=>{throw Error('connection lost')}},'enrollment.proof_received',proof),/connection lost/);
  const base=database();
  const failing={async query(sql:string,params:unknown[]=[]){if(sql===customerLookup)throw Error('connection lost');return base.query(sql,params);}};
  await assert.rejects(readEnrollmentOwnerRoute(failing,'enrollment.proof_received',proof),/connection lost/);
});

test('owner inbox items open the opportunity currently linked to the order, otherwise the customer',async()=>{
  let linked=true;const lookups:unknown[][]=[];
  const c={async query(sql:string,params:unknown[]=[]){assert.match(sql,/FROM enrollment_customer_records WHERE kind='order' AND record_id=:p1 AND \(lead_id=:p2 OR lead_id IN/);lookups.push(params);return {rows:linked?[{opportunity_id:'opp-a'}]:[]};}};
  const row={leadId:'lead-a',snapshot:{event:'enrollment.proof_received',payload:proof}};
  assert.equal(await inboxDestination(c,row),'/crm?tab=opportunities&opportunity=opp-a');
  linked=false;
  assert.equal(await inboxDestination(c,row),'/crm?tab=leads&lead=lead-a');
  assert.equal(await inboxDestination(c,{leadId:'lead-a',snapshot:{event:'enrollment.order_created',payload:created}}),'/crm?tab=leads&lead=lead-a');
  assert.deepEqual(lookups,[['order-a','lead-a'],['order-a','lead-a'],['order-a','lead-a']]);
});

test('group-only enrollment records and invalid references keep their existing inbox behavior',async()=>{
  const unused={query:async()=>assert.fail('No order lookup for a record without an owner route')};
  assert.equal(await inboxDestination(unused,{leadId:'lead-a',snapshot:{event:'enrollment.email_verified',payload:created}}),null);
  assert.equal(await inboxDestination(unused,{snapshot:{event:'enrollment.order_created',payload:created}}),null);
  assert.equal(await inboxDestination(unused,{leadId:'lead-a',snapshot:{event:'enrollment.order_created',payload:{enrollmentNotice:{orderId:'a\norder'}}}}),'/crm?tab=leads&lead=lead-a');
});

test('planning explains every skipped owner route in three languages without leaking reason codes',()=>{
  for(const lang of ['en','id','zh'] as const)for(const reason of ['enrollment_source_missing','enrollment_customer_unavailable','identity_pending','business_record_already_planned']){
    const text=notificationPlanningSummary({jobCount:0,reason:'evaluated',exclusions:[{ruleId:'enrollment.order_created',reason}]},lang);
    assert.ok(!text.includes(reason),text);assert.ok(text.includes('enrollment.order_created'));
  }
  assert.match(notificationPlanningSummary({jobCount:0,exclusions:[{ruleId:'r',reason:'identity_pending'}]},'zh'),/客户身份待核对/);
  assert.match(notificationPlanningSummary({jobCount:0,exclusions:[{ruleId:'r',reason:'business_record_already_planned'}]},'en'),/for this recipient/);
  assert.doesNotMatch(notificationPlanningSummary({jobCount:0,exclusions:[{ruleId:'r',reason:'business_record_already_planned'}]},'en'),/group/);
});

test('owner-notice increment is symmetric, guarded and leaves custom or already-updated routes alone',()=>{
  const file='v20261209155407_enrollment_owner_notices.sql',environments=['dev','test','prod'] as const;
  const texts=environments.map(environment=>readFileSync(new URL(`../releases/v20261209155407/${environment}/sql/increments/${file}`,import.meta.url),'utf8'));
  // Apart from the header, the environment name and the planned channels, the three files are identical.
  const plans={dev:"JSON_ARRAY('inapp','lark_group')",test:"JSON_ARRAY('inapp','lark_group','lark_personal')",prod:"JSON_ARRAY('inapp','lark_group','lark_personal')"};
  const body=(text:string,environment:'dev'|'test'|'prod')=>text.slice(text.indexOf('SELECT DATABASE()')).replaceAll(environment,'ENV').replace(plans[environment],'CHANNEL_PLAN');
  for(const [index,environment] of environments.entries())assert.equal(body(texts[index],environment),body(texts[2],'prod'),environment);
  for(const [index,environment] of environments.entries()){
    const increment=texts[index];
    assert.match(increment,new RegExp(`@uper_expected_environment='${environment}'`));
    assert.match(increment,/START TRANSACTION/);assert.match(increment,/FOR UPDATE/);assert.match(increment,/COMMIT/);
    assert.match(increment,/UPDATE notification_rules/);assert.match(increment,/rule_versions/);assert.match(increment,/manual-sql/);assert.match(increment,/effective_at=UTC_TIMESTAMP\(6\)/);
    assert.doesNotMatch(increment,/DELETE FROM|UPDATE notification_jobs|INSERT INTO outbox|UPDATE portal_settings|UPDATE notification_channels|UPDATE access_state|enabled=TRUE|FOREIGN KEY|CREATE PROCEDURE|DELIMITER/i);
    const folder=new URL(`../releases/v20261209155407/${environment}/sql/`,import.meta.url),increments=new URL('increments/',folder);
    const concatenated=Buffer.concat(readdirSync(increments).sort().map(name=>readFileSync(new URL(name,increments))));
    assert.deepEqual(readFileSync(new URL('full.sql',folder)),concatenated);
  }
  // dev sends no Lark notice for this feature: it keeps the saved group and gains only the in-app route.
  assert.match(texts[0],/JSON_OBJECT\('channels',JSON_ARRAY\('inapp','lark_group'\),'recipient','owner'\)/);
  assert.doesNotMatch(texts[0],/lark_personal/);
  const increment=texts[2];
  // Only the untouched group-only route qualifies; an applied, customized or retired route is selected by no statement.
  assert.match(increment,/r\.config->'\$\.channels'=JSON_ARRAY\('lark_group'\)/);
  assert.match(increment,/Rule identity conflict/);assert.match(increment,/needs routing review/);assert.match(increment,/version history conflicts/);
  // A user variable holds JSON as text; the cast keeps the audited change list a queryable array.
  assert.match(increment,/'changes',CAST\(@uper_owner_changes AS JSON\)/);
  const channels=increment.match(/JSON_OBJECT\('channels',JSON_ARRAY\(([^)]*)\),'recipient','owner'\)/)![1];
  const plan=JSON.parse('['+channels.replace(/'/g,'"')+']');
  for(const event of ['enrollment.order_created','enrollment.proof_received']){
    const rule=defaultRules.find(candidate=>candidate.event===event)!;
    assert.deepEqual(plan,rule.channels);assert.equal(rule.recipient,'owner');
  }
});

import test,{after,before} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {metaSource,metaSourceHeader,metaSourceFromHeader,metaAdLink,emptyMetaSettings,metaRetentionMs} from '../src/utils/metaConversions.ts';
import {metaEventId,metaContact,sealMetaData,openMetaData,queueMetaEvent,verifyMetaSource,metaTimestamp,usableMetaIdentifier} from '../server/portal/metaConversions.ts';
import {saveMetaSettings,metaCredentialTarget,automaticMetaGeneration} from '../server/portal/metaConversionSettings.ts';
import {dispatchMetaConversions,metaResponseOutcome} from '../server/portal/metaConversionDispatch.ts';
import {makeCredentialVersion,credentialSlot} from '../server/portal/integrationCredentials.ts';

const oldEnv=process.env.PORTAL_ENV,oldRing=process.env.PORTAL_CREDENTIAL_KEYRING_FILE;
let directory:string;
before(()=>{
  directory=mkdtempSync(join(tmpdir(),'uper-capi-unit-'));const ring=join(directory,'keyring.json');
  writeFileSync(ring,JSON.stringify({environment:'dev',active:'fixture',keys:{fixture:'a'.repeat(64)}}),{mode:0o600});
  process.env.PORTAL_ENV='dev';process.env.PORTAL_CREDENTIAL_KEYRING_FILE=ring;
});
after(()=>{if(oldEnv===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=oldEnv;if(oldRing===undefined)delete process.env.PORTAL_CREDENTIAL_KEYRING_FILE;else process.env.PORTAL_CREDENTIAL_KEYRING_FILE=oldRing;rmSync(directory,{recursive:true,force:true});});
const clock=()=>new Date();
function fixture(){
  const at=clock(),settings={...emptyMetaSettings(),revision:1,enabled:true,mode:'simulation' as 'simulation'|'test_events'|'live',generation:'generation-1',enabledAt:new Date(at.getTime()-3600000).toISOString(),datasetId:'1234567890',testEventCode:'TEST_FIXTURE'};
  const consent:any={id:'consent-1',choice:'accepted',accepted_at:new Date(at.getTime()-10000),expires_at:new Date(at.getTime()+metaRetentionMs),policy_version:'2026-12-03',payload:sealMetaData('dev','consent-1',{userAgent:'Synthetic unit browser',fbp:'fb.1.1796270000000.123'})};
  const touch={id:'touch-1',consent_id:consent.id,payload:sealMetaData('dev','touch-1',{...metaContact({email:'FAKE@example.invalid'}),userAgent:'Synthetic unit browser',fbp:'fb.1.1796270000000.123'}),last_source:metaSource('meta_ad_id=123','/enrollment')};
  const events=new Map<string,any>(),attempts:any[]=[],queries:string[]=[],audit:any[]=[],identity={profile:{identityLifecycle:'independent'},conflict:0};
  const credential={managed:true,revision:1,active:makeCredentialVersion(credentialSlot('meta-capi','default'),metaCredentialTarget(settings.datasetId),{key:'synthetic-token'})};
  const db={query:async(sql:string,p:any[]=[])=>{
    queries.push(sql);let rows:any[]=[];
    if(sql.startsWith('SELECT t.lead_id,l.profile')||sql.startsWith('SELECT l.id lead_id'))rows=[{lead_id:'contact',profile:identity.profile,canonical_profile:identity.profile,conflict:identity.conflict}];
    else if(sql==='SELECT id FROM portal_leads WHERE id=:p1 FOR UPDATE')rows=[{id:p[0]}];
    else if(sql.startsWith('SELECT e.id FROM consultation_acquisitions'))rows=[];
    else if(sql.includes("JOIN portal_leads l ON e.business_key"))rows=[...events.values()].filter(e=>e.event_name==='LeadSubmitted'&&e.business_key==='lead:'+p[1]&&['pending','sending','accepted','unknown'].includes(e.state));
    else if(sql.startsWith('SELECT id FROM meta_conversion_consents'))rows=[];
    else if(sql.startsWith('INSERT INTO portal_settings')){Object.assign(settings,p[1]);}
    else if(sql.startsWith('SELECT value FROM portal_settings'))rows=p[0]==='meta_conversions_v1:dev'?[{value:settings}]:[];
    else if(sql.startsWith('SELECT MIN(started_at)'))rows=[{started_at:attempts[0]?.started_at??at}];
    else if(sql.startsWith('SELECT state FROM integration_credentials'))rows=[{state:credential}];
    else if(sql.startsWith('SELECT id FROM meta_conversion_events FORCE')||sql.startsWith('SELECT id,attempt_id FROM meta_conversion_events FORCE'))rows=[];
    else if(sql.startsWith('SELECT id,payload,last_source FROM meta_conversion_touches'))rows=[];
    else if(sql.startsWith('SELECT * FROM meta_conversion_consents'))rows=[consent];
    else if(sql.startsWith('INSERT INTO meta_conversion_events')){if(!events.has(p[1]))events.set(p[1],{id:p[1],event_name:p[2],business_key:p[3],touch_id:p[4],consent_id:p[5],generation:p[6],dataset_id:p[7],mode:p[8],occurred_at:p[9],state:p[10],reason:p[11],payload:p[12],created_at:at,next_at:at,attempts:0});}
    else if(sql.startsWith('SELECT * FROM meta_conversion_events'))rows=[...events.values()].filter(e=>e.state==='pending');
    else if(sql.startsWith('SELECT state,attempt_id FROM meta_conversion_events'))rows=events.has(p[1])?[events.get(p[1])]:[];
    else if(sql.startsWith('UPDATE meta_conversion_events SET state=\'sending\'')){const e=events.get(p[1]);Object.assign(e,{state:'sending',claimed_at:p[2],attempt_id:p[3],attempts:e.attempts+1});}
    else if(sql.startsWith('INSERT INTO meta_conversion_attempts'))attempts.push({id:p[1],started_at:p[3]});
    else if(sql.startsWith('UPDATE meta_conversion_events SET state=:p3'))Object.assign(events.get(p[1]),{state:p[2],reason:p[3],next_at:p[4],payload:p[5]});
    else if(sql.startsWith('UPDATE meta_conversion_attempts SET finished_at'))Object.assign(attempts.find(a=>a.id===p[1]),{outcome:p[3],http_status:p[4],reason:p[5]});
    else if(sql==='INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)')audit.push({actor:p[0],action:p[1],data:p[2]});
    else if(sql.startsWith('UPDATE meta_conversion_events SET reason=')){const e=events.get(p[1]);Object.assign(e,{reason:p[2],next_at:p[3]});}
    else if(sql.startsWith('UPDATE meta_conversion_')){/* maintenance SQL is verified separately against MySQL */}
    else throw Error('Unexpected query: '+sql);
    return {rows};
  }};
  return {db,settings,consent,touch,events,attempts,queries,audit,at,identity};
}
test('ad source preserves declared IDs without requiring CRM p; fbclid alone proves no platform',()=>{
  const source=metaSource('meta_campaign_id=1&meta_adset_id=2&meta_ad_id=3&utm_source=ig&utm_medium=paid_social');
  assert.equal(source.platform,'meta');assert.equal(source.status,'reported');assert.equal(source.parameters.p,undefined);
  assert.deepEqual(metaSourceFromHeader(metaSourceHeader(source)),source);
  assert.equal(metaSource('fbclid=click').platform,undefined);
  assert.equal(metaSource('meta_ad_id=1&meta_ad_id=2').status,'conflict');
  assert.equal(metaSource('meta_ad_id=not-an-id').parameters.meta_ad_id,undefined);
  assert.ok(metaAdLink('/chat','id').includes('{{ad.id}}'));assert.ok(!metaAdLink('/enrollment','en').includes('p='));
});
test('source verification requires matching account and ad hierarchy',async()=>{
  const db={query:async(sql:string)=>({rows:sql.includes('integration_credentials')?[{state:{active:{metaAds:{accountId:'account'}}}}]:[{value:{accountId:'account',ads:[{adId:'3',adsetId:'2',campaignId:'1'}]}}]})};
  const source=metaSource('meta_ad_id=3&meta_adset_id=2&meta_campaign_id=1');
  assert.equal((await verifyMetaSource(db,'dev',source)).status,'verified');
  assert.equal((await verifyMetaSource(db,'dev',metaSource('meta_ad_id=3&meta_adset_id=99'))).status,'conflict');
});
test('source evidence retains conflicting raw IDs and fits a bounded ASCII header',()=>{
  const invalid=metaSource('meta_ad_id=not-valid&meta_ad_id=other');
  const roundTrip=metaSourceFromHeader(metaSourceHeader(invalid));assert.equal(roundTrip.status,'conflict');assert.deepEqual(roundTrip.evidence,invalid.evidence);
  const large=metaSource(new URLSearchParams(Array.from({length:4},()=>['utm_content','中文'.repeat(150)])));
  const header=metaSourceHeader(large);assert.ok(header.length<8192);assert.equal(metaSourceFromHeader(header).status,'conflict');
});
test('MySQL UTC timestamps do not depend on the computer timezone; browser IDs retain their real age',()=>{
  assert.equal(metaTimestamp('2026-12-03 07:54:31.039000'),Date.parse('2026-12-03T07:54:31.039Z'));
  const now=Date.now();assert.ok(usableMetaIdentifier('fb.1.'+(now-1000)+'.ClickCaseSensitive','fbc',now));
  assert.ok(!usableMetaIdentifier('fb.1.'+(now-91*86400000)+'.old','fbc',now));assert.ok(!usableMetaIdentifier('fb.1.'+(now+120000)+'.future','fbc',now));
});
test('matching excludes names, sensitive fields, known children and normalizes Indonesian phone',()=>{
  const contact=metaContact({email:' FAKE@EXAMPLE.INVALID ',phone:'081234567890'});
  assert.equal(contact.em?.length,64);assert.equal(contact.ph?.length,64);assert.equal(metaContact({phone:'081234567890'}).ph,metaContact({phone:'+6281234567890'}).ph);
  assert.deepEqual(metaContact({email:'fake@example.invalid',age:12}),{});
  assert.deepEqual(metaContact({email:'fake@example.invalid',age:17}),{});
  assert.equal(metaContact({email:'fake@example.invalid',phone:'+6281234567890',verifiedEmailOnly:true}).ph,undefined);
});
test('event IDs are stable per business entity and environment; ciphertext cannot cross records',()=>{
  assert.equal(metaEventId('dev','Purchase','order:1'),metaEventId('dev','Purchase','order:1'));
  assert.notEqual(metaEventId('dev','Purchase','order:1'),metaEventId('prod','Purchase','order:1'));
  const sealed=sealMetaData('dev','a',{em:'hash'});assert.deepEqual(openMetaData('dev','a',sealed),{em:'hash'});assert.throws(()=>openMetaData('dev','b',sealed));
});
test('queue uses canonical amount, original time and no page query or student profile',async()=>{
  const f=fixture();await queueMetaEvent(f.db,'Purchase','order:one',f.touch,{amount:920000,courseId:'hsk1',occurredAt:f.at});
  await queueMetaEvent(f.db,'Purchase','order:one',f.touch,{amount:999999,occurredAt:new Date()});
  assert.equal(f.events.size,1);const event=[...f.events.values()][0];assert.equal(event.state,'pending');
  const payload=JSON.parse(openMetaData('dev',event.id,event.payload).event);
  assert.equal(payload.custom_data.value,920000);assert.equal(payload.custom_data.currency,'IDR');
  assert.equal(payload.event_time,Math.floor(f.at.getTime()/1000));assert.equal(payload.event_source_url,'https://uperedu.com/enrollment');
  assert.deepEqual(Object.keys(payload.user_data).sort(),['client_user_agent','em','fbp']);
});
test('legacy choice and switches do not block new events; matching data remains required',async()=>{
 for(const choice of ['unknown','rejected','revoked']){const f=fixture();f.consent.choice=choice;f.settings.enabled=false;f.settings.pixelEnabled=false;await queueMetaEvent(f.db,'Lead','lead:auto',f.touch);assert.equal([...f.events.values()][0].state,'pending');}
 const f=fixture();await queueMetaEvent(f.db,'Lead','lead:no-contact',{...f.touch,payload:null});assert.equal([...f.events.values()][0].reason,'no_contact');
});

test('automatic delivery uses test events in dev and never repeats accepted events',async()=>{
 const f=fixture();await queueMetaEvent(f.db,'Lead','lead:one',f.touch);let calls=0;
 const run=()=>dispatchMetaConversions({transaction:w=>w(f.db),environment:'dev',request:async(_url,init)=>{calls++;const body=JSON.parse(String(init?.body));assert.equal(body.test_event_code,'TEST_FIXTURE');return new Response(JSON.stringify({events_received:1}));}});
 assert.equal(await run(),'accepted');await run();assert.equal(calls,1);
});

test('accepted events retain sanitized Meta warnings without retrying or changing business IDs',async()=>{
 const f=fixture();await queueMetaEvent(f.db,'Purchase','order:warned',f.touch,{amount:920000});let calls=0;
 const response={events_received:1,fbtrace_id:'AunitTrace_123',messages:[{code:100,message:'test_event_code TEST_PRIVATE does not match an active Test Events session; private@example.invalid synthetic-token'}],user_data:{em:['private-hash']}};
 const run=()=>dispatchMetaConversions({transaction:w=>w(f.db),environment:'dev',request:async()=>{calls++;return new Response(JSON.stringify(response));}});
 assert.equal(await run(),'accepted');await run();assert.equal(calls,1);assert.equal(f.events.size,1);
 const row=[...f.events.values()][0];assert.equal(row.reason,'test_event_session_mismatch');assert.equal(row.payload,null);assert.equal(f.attempts[0].reason,row.reason);
 assert.equal(f.audit.length,1);assert.equal(f.audit[0].action,'meta.conversion.receipt');assert.equal(f.audit[0].data.eventId,row.id);assert.equal(f.audit[0].data.attemptId,f.attempts[0].id);
 assert.equal(f.audit[0].data.receipt.traceId,'AunitTrace_123');assert.deepEqual(f.audit[0].data.receipt.codes,[100]);
 assert.doesNotMatch(JSON.stringify(f.audit),/PRIVATE|private@example|synthetic-token|private-hash|user_data|messages/);
});

test('a clean API receipt is recorded without claiming Processed or changing rejection and retry policy',async()=>{
 const f=fixture();await queueMetaEvent(f.db,'Lead','lead:receipt',f.touch);
 await dispatchMetaConversions({transaction:w=>w(f.db),environment:'dev',request:async()=>new Response(JSON.stringify({events_received:1,messages:[],fbtrace_id:'AtraceClean123'}))});
 assert.equal(f.audit[0].data.receipt.warning,null);assert.equal(f.audit[0].data.receipt.eventsReceived,1);assert.equal(f.audit[0].data.receipt.traceId,'AtraceClean123');
 assert.equal([...f.events.values()][0].reason,null);assert.equal(f.audit[0].data.processed,undefined);
 const rejected=metaResponseOutcome(401,{error:{code:190,message:'private-token',fbtrace_id:'AtraceError123'}},1);
 assert.equal(rejected.state,'rejected');assert.equal(rejected.reason,'token_rejected');assert.deepEqual(rejected.providerReceipt?.codes,[190]);
 assert.equal(metaResponseOutcome(429,{error:{code:4},messages:['private retry details']},1).state,'pending');
 assert.equal(metaResponseOutcome(200,{events_received:0,messages:['private unknown details']},1).state,'unknown');
});

test('dispatcher serializes public customer IP and all available match keys without substitution',async()=>{
 const f=fixture(),now=Date.now(),matching={...metaContact({email:'fake@example.invalid',phone:'+6281234567890'}),userAgent:'Customer browser',clientIp:'198.51.100.9',fbp:'fb.1.'+now+'.123',fbc:'fb.1.'+now+'.FictionalClick',external_id:'d'.repeat(64)};f.touch.payload=sealMetaData('dev',f.touch.id,matching);await queueMetaEvent(f.db,'Lead','lead:all-keys',f.touch);let sent:any;
 assert.equal(await dispatchMetaConversions({transaction:w=>w(f.db),environment:'dev',request:async(_url,init)=>{sent=JSON.parse(String(init?.body)).data[0];return new Response(JSON.stringify({events_received:1}));}}),'accepted');assert.deepEqual(Object.keys(sent.user_data).sort(),['client_ip_address','client_user_agent','em','external_id','fbc','fbp','ph']);assert.equal(sent.user_data.client_ip_address,matching.clientIp);assert.equal(sent.user_data.fbc,matching.fbc);assert.equal(sent.user_data.ph,matching.ph);
});

test('sending rechecks target generation after claiming',async()=>{
  for(const change of ['generation']){
    const f=fixture();await queueMetaEvent(f.db,'Lead','lead:one',f.touch,{occurredAt:f.at});let transactions=0,calls=0;
    const transaction=async<T>(work:(db:typeof f.db)=>Promise<T>)=>{transactions++;if(transactions===2){if(change==='withdrawal')f.consent.choice='revoked';else f.settings.generation='new-target';}return work(f.db);};
    assert.equal(await dispatchMetaConversions({transaction,environment:'dev',clock:f.at,request:async()=>{calls++;throw Error('must not send');}}),'cancelled');assert.equal(calls,0);
  }
});
test('CAPI timeout becomes unknown and is never automatically replayed',async()=>{
  const f=fixture();f.settings.mode='test_events';await queueMetaEvent(f.db,'Lead','lead:one',f.touch,{occurredAt:f.at});let calls=0;
  const run=()=>dispatchMetaConversions({transaction:work=>work(f.db),environment:'dev',clock:f.at,request:async()=>{calls++;throw Error('synthetic timeout');}});
  assert.equal(await run(),'unknown');await run();assert.equal(calls,1);assert.equal(f.attempts[0].outcome,'unknown');
});
test('first delivery uses the seven-day event window; retries stop 47 hours after the first attempt',async()=>{
  for(const retry of [false,true]){
    const f=fixture();f.settings.mode='test_events';f.settings.enabledAt=new Date(f.at.getTime()-5*86400000).toISOString();f.consent.accepted_at=new Date(f.at.getTime()-5*86400000);
    const occurred=new Date(f.at.getTime()-3*86400000);await queueMetaEvent(f.db,'Lead','lead:aged',f.touch,{occurredAt:occurred});
    const event=[...f.events.values()][0];let calls=0;
    if(retry){event.attempts=1;f.attempts.push({id:'previous-attempt',started_at:new Date(f.at.getTime()-48*3600000)});}
    const outcome=await dispatchMetaConversions({transaction:work=>work(f.db),environment:'dev',clock:f.at,request:async(_url,init)=>{calls++;assert.equal(JSON.parse(init!.body as string).data[0].event_time,Math.floor(occurred.getTime()/1000));return new Response(JSON.stringify({events_received:1}),{status:200});}});
    assert.equal(outcome,retry?'failed':'accepted');assert.equal(calls,retry?0:1);if(retry)assert.equal(event.reason,'retry_window_closed');
  }
});
test('definite rejection is distinct from retry and API acceptance',()=>{
  assert.equal(metaResponseOutcome(200,{events_received:1},1).state,'accepted');
  assert.equal(metaResponseOutcome(429,{error:{code:4}},1).state,'pending');
  assert.equal(metaResponseOutcome(500,{error:{code:1}},5).state,'failed');
  assert.equal(metaResponseOutcome(401,{error:{code:190}},1).reason,'token_rejected');
  assert.equal(metaResponseOutcome(200,{unexpected:'body'},1).state,'unknown');
});
test('connection revisions and production target separation remain enforced',async()=>{
 const f=fixture();await assert.rejects(()=>saveMetaSettings(f.db,{...f.settings,revision:99},'dev'),/conflict/);
 await assert.rejects(()=>saveMetaSettings(f.db,{...f.settings,datasetId:'1473811624874204'},'dev'),/website_dataset_required/);
 const db={query:async(sql:string,p:any[]=[])=>p[0]==='meta_conversions_v1:prod'?{rows:[{value:{...emptyMetaSettings(),datasetId:f.settings.datasetId}}]}:f.db.query(sql,p)};
 await assert.rejects(()=>saveMetaSettings(db,f.settings,'dev'),/environment_target_conflict/);
});
test('legacy off and simulation fields cannot disable or redirect automatic delivery',async()=>{
 const f=fixture(),next=await saveMetaSettings(f.db,{...f.settings,enabled:false,pixelEnabled:false,mode:'live'},'dev');assert.equal(next.enabled,true);assert.equal(next.pixelEnabled,true);assert.equal(next.mode,'test_events');
});
test('connection can be saved before token setup; missing token fails delivery without any external call',async()=>{
 const f=fixture();const db={query:async(sql:string,p:any[]=[])=>sql.startsWith('SELECT state FROM integration_credentials')?{rows:[]}:f.db.query(sql,p)};
 await queueMetaEvent(db,'Lead','lead:no-token',f.touch);let calls=0;
 assert.equal(await dispatchMetaConversions({transaction:w=>w(db),environment:'dev',request:async()=>{calls++;throw Error('Unexpected send');}}),'failed');assert.equal(calls,0);assert.equal([...f.events.values()][0].reason,'credential_unavailable');
});

test('automatic generations fit the existing VARCHAR(36) and remain stable after configuration persistence',()=>{const original='12345678-1234-1234-1234-123456789012';const next=automaticMetaGeneration(original);assert.ok(next.length<=36);assert.notEqual(next,original);assert.equal(automaticMetaGeneration(next),next);assert.equal(automaticMetaGeneration(original),next);});

test('an enqueued personal event waits for identity review without a send attempt, then retains its ID and real occurrence time',async()=>{
 const f=fixture();await queueMetaEvent(f.db,'Purchase','order:identity-review',f.touch,{amount:100000});
 const original=[...f.events.values()][0],id=original.id,time=original.occurred_at;f.identity.profile.identityLifecycle='pending';let sends=0;
 const request:typeof fetch=async()=>{sends++;return Response.json({events_received:1});};
 await dispatchMetaConversions({transaction:fn=>fn(f.db),request,clock:f.at});assert.equal(sends,0);assert.equal(f.attempts.length,0);assert.equal(original.reason,'identity_unconfirmed');assert.equal(original.state,'pending');
 f.identity.profile.identityLifecycle='independent';await dispatchMetaConversions({transaction:fn=>fn(f.db),request,clock:new Date(f.at.getTime()+61000)});
 assert.equal(sends,1);assert.equal(original.id,id);assert.equal(original.occurred_at,time);assert.equal(original.state,'accepted');
});

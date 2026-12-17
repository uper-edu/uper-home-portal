import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createPrivateFile} from '../server/privateFile.mjs';
import {metaRetentionMs} from '../src/utils/metaConversions.ts';
import {emptyWhatsAppSettings} from '../src/utils/whatsapp.ts';
import {queueWhatsAppLead,dispatchWhatsAppConversions} from '../server/portal/whatsappConversions.ts';
import {credentialSlot,makeCredentialVersion} from '../server/portal/integrationCredentials.ts';
import {waCredentialTarget} from '../server/portal/whatsappSettings.ts';
import {openMetaData,sealMetaData} from '../server/portal/metaConversions.ts';

const previous={env:process.env.PORTAL_ENV,ring:process.env.PORTAL_CREDENTIAL_KEYRING_FILE};
let directory:string;
before(()=>{
 directory=mkdtempSync(join(tmpdir(),'uper-wa-capi-dispatch-'));
 createPrivateFile(join(directory,'ring.json'),JSON.stringify({environment:'dev',active:'fixture',keys:{fixture:'c'.repeat(64)}}));
 process.env.PORTAL_ENV='dev';process.env.PORTAL_CREDENTIAL_KEYRING_FILE=join(directory,'ring.json');
});
after(()=>{
 if(previous.env===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=previous.env;
 if(previous.ring===undefined)delete process.env.PORTAL_CREDENTIAL_KEYRING_FILE;else process.env.PORTAL_CREDENTIAL_KEYRING_FILE=previous.ring;
 rmSync(directory,{recursive:true,force:true});
});
function fixture(){
 const now=new Date('2026-12-07T18:00:00Z');
 const settings={...emptyWhatsAppSettings(),revision:4,businessId:'100',appId:'200',wabaId:'300',phoneNumberId:'400',messagingDatasetId:'500',pageId:'600',mode:'test' as const,messagingTestCode:'TEST_SYNTHETIC'};
 const credential={managed:true,revision:1,active:makeCredentialVersion(credentialSlot('whatsapp','default'),waCredentialTarget(settings),{accessToken:'synthetic-access-token',appSecret:'synthetic-app-secret',verifyToken:'synthetic-verify-token'})};
 const lead={profile:{email:'synthetic@example.invalid',whatsapp:'+628000001234',identityLifecycle:'independent'}};
 const conversation={id:'conversation',source:{last:{source_type:'ad',source_id:'700',ctwa_clid:'CTWA_synthetic_original',observedAt:new Date(now.getTime()-60000).toISOString()}}};
 const state={events:[] as any[],attempts:[] as any[],audit:[] as any[],sent:[] as any[],settings,lead,conversation,now,requests:0,auditFailure:false};
 const db={query:async(sql:string,a:any[]=[])=>{
  let rows:any[]=[];
  if(sql.startsWith('SELECT l.id lead_id')||sql.startsWith('SELECT t.lead_id,l.profile'))rows=[{lead_id:'contact',profile:lead.profile,canonical_profile:lead.profile,conflict:0}];
  else if(sql.startsWith('SELECT value FROM portal_settings'))rows=[{value:settings}];
  else if(sql.startsWith('SELECT state FROM integration_credentials'))rows=[{state:credential}];
  else if(sql.startsWith('SELECT profile FROM portal_leads'))rows=[lead];
  else if(sql.startsWith('SELECT e.id FROM consultation_acquisitions'))rows=[];
  else if(sql.includes('JOIN portal_leads l ON e.business_key'))rows=[];
  else if(sql.startsWith("SELECT data->>'$.referral.ctwa_clid'"))rows=[];
  else if(sql.startsWith('INSERT INTO meta_conversion_events')){
   if(!state.events.some(e=>e.id===a[1]))state.events.push({id:a[1],event_name:'LeadSubmitted',business_key:a[2],generation:a[3],dataset_id:a[4],mode:a[5],occurred_at:a[6],state:a[7],reason:a[8],payload:a[9],attempts:0,next_at:a[6]});
  }else if(sql.startsWith('SELECT id FROM meta_conversion_events')){
   assert.match(sql,/event_name='LeadSubmitted'/);
   assert.doesNotMatch(sql,/FOR UPDATE/);
   rows=state.events.filter(event=>event.event_name==='LeadSubmitted'&&event.state==='sending'&&event.claimed_at<a[1]).map(event=>({id:event.id}));
  }else if(sql.startsWith('SELECT attempt_id FROM meta_conversion_events')){
   assert.match(sql,/FORCE INDEX \(PRIMARY\).*id=:p2.*state='sending'.*claimed_at<:p3.*FOR UPDATE SKIP LOCKED/s);
   rows=state.events.filter(event=>event.id===a[1]&&!event.locked&&event.state==='sending'&&event.claimed_at<a[2]);
  }else if(sql.startsWith("UPDATE meta_conversion_events SET state='unknown'")){
   assert.match(sql,/WHERE environment=:p1 AND id=:p2/);
   Object.assign(state.events.find(event=>event.id===a[1]),{state:'unknown',payload:null});
  }else if(sql.startsWith("UPDATE meta_conversion_attempts SET outcome='unknown'")){
   assert.match(sql,/WHERE environment=:p1 AND id=:p2 AND outcome='sending'/);
   Object.assign(state.attempts.find(attempt=>attempt.id===a[1]),{outcome:'unknown',finished_at:a[2]});
  }
  else if(sql.startsWith('SELECT * FROM meta_conversion_events'))rows=sql.includes('id=:p2')?state.events.filter(e=>e.id===a[1]):state.events.filter(e=>e.state==='pending'&&e.next_at<=a[1]).slice(0,1);
  else if(sql.startsWith("UPDATE meta_conversion_events SET state='sending'"))Object.assign(state.events.find(e=>e.id===a[1]),{state:'sending',claimed_at:a[2],attempt_id:a[3],attempts:state.events.find(e=>e.id===a[1]).attempts+1});
  else if(sql.startsWith('INSERT INTO meta_conversion_attempts'))state.attempts.push({id:a[1],event_id:a[2],outcome:'sending'});
  else if(sql.startsWith('UPDATE meta_conversion_events SET state=:p3'))Object.assign(state.events.find(e=>e.id===a[1]),{state:a[2],reason:a[3],payload:a[4],next_at:a[5]});
  else if(sql.startsWith('UPDATE meta_conversion_events SET reason='))Object.assign(state.events.find(e=>e.id===a[1]),{reason:a[2],next_at:a[3]});
  else if(sql.startsWith('UPDATE meta_conversion_attempts SET finished_at'))Object.assign(state.attempts.find(t=>t.id===a[1]),{outcome:a[3],reason:a[5]});
  else if(sql.startsWith('INSERT INTO portal_audit')){if(state.auditFailure)throw Error('synthetic audit write failure');state.audit.push(a[2]);}
  else throw Error('Unexpected WhatsApp sender fixture SQL: '+sql);
  return {rows:structuredClone(rows)};
 }};
 const request:typeof fetch=async(_url,init)=>{
  state.requests++;
  state.sent.push(JSON.parse(String(init?.body)));
  return {status:200,json:async()=>({events_received:1,fbtrace_id:'synthetic-trace'})} as Response;
 };
 const dispatch=(clock=now,override=request)=>dispatchWhatsAppConversions({transaction:fn=>fn(db),clock,request:override});
 const queue=()=>queueWhatsAppLead(db,'contact',conversation,now);
 return {state,db,queue,dispatch};
}
test('WhatsApp skips locked deliveries and retires stale attempts without resending',async()=>{
 const {state,queue,dispatch}=fixture();
 await queue();
 const event=state.events[0];
 Object.assign(event,{state:'sending',claimed_at:state.now,attempt_id:'active',locked:true});
 state.attempts.push({id:'active',outcome:'sending'});
 const expired=new Date(state.now.getTime()+61000);
 await dispatch(expired);
 assert.equal(event.state,'sending');
 event.locked=false;
 await dispatch(new Date(state.now.getTime()+60000));
 assert.equal(event.state,'sending');
 await dispatch(expired);
 assert.equal(event.state,'unknown');
 assert.equal(event.payload,null);
 assert.equal(state.attempts[0].outcome,'unknown');
 assert.deepEqual(state.attempts[0].finished_at,expired);
 assert.equal(state.requests,0);
});
test('WhatsApp keeps a delivery accepted between candidate selection and locking',async()=>{
 const {state,db,queue,dispatch}=fixture();
 await queue();
 const event=state.events[0];
 Object.assign(event,{state:'sending',claimed_at:state.now,attempt_id:'finishing'});
 state.attempts.push({id:'finishing',outcome:'sending'});
 const query=db.query;
 db.query=async(sql,args)=>{
  const result=await query(sql,args);
  if(sql.startsWith('SELECT id FROM meta_conversion_events')){
   assert.deepEqual(result.rows,[{id:event.id}]);
   event.state='accepted';
   state.attempts[0].outcome='accepted';
  }
  return result;
 };
 await dispatch(new Date(state.now.getTime()+61000));
 assert.equal(event.state,'accepted');
 assert.equal(state.attempts[0].outcome,'accepted');
 assert.equal(state.requests,0);
});
test('WhatsApp actual sender retains valid CTWA and original event time without private snapshot fields',async()=>{
 const f=fixture();await f.queue();
 const result=await f.dispatch();assert.equal(result?.state,'accepted');assert.equal(f.state.requests,1);
 const sent=f.state.sent[0];assert.equal(sent.test_event_code,'TEST_SYNTHETIC');
 assert.equal(sent.data[0].event_name,'LeadSubmitted');assert.equal(sent.data[0].action_source,'business_messaging');
 assert.equal(sent.data[0].event_time,Math.floor(f.state.now.getTime()/1000));
 assert.equal(sent.data[0].user_data.ctwa_clid,'CTWA_synthetic_original');
 assert.equal(sent.data[0].user_data.ctwaObservedAt,undefined);assert.equal(sent.data[0].ctwaObservedAt,undefined);
 assert.equal(f.state.events[0].payload,null);
 await f.dispatch();assert.equal(f.state.requests,1);
});
test('click expiring in queue falls back to valid hashed contact and Page without extending click or event time',async()=>{
 const f=fixture();f.state.conversation.source.last.observedAt=new Date(f.state.now.getTime()-metaRetentionMs+500).toISOString();
 await f.queue();assert.ok(JSON.parse(openMetaData('dev',f.state.events[0].id,f.state.events[0].payload).event).user_data.ctwa_clid);
 const result=await f.dispatch(new Date(f.state.now.getTime()+1000));assert.equal(result?.state,'accepted');
 const event=f.state.sent[0].data[0];assert.equal(event.user_data.ctwa_clid,undefined);assert.equal(event.user_data.page_id,'600');
 assert.ok(event.user_data.em);assert.ok(event.user_data.ph);assert.equal(event.event_time,Math.floor(f.state.now.getTime()/1000));
 assert.equal(JSON.stringify(f.state.audit).includes('CTWA_synthetic_original'),false);
});
test('expired click without valid fallback never leaves the process',async()=>{
 const f=fixture();f.state.settings.pageId='';f.state.conversation.source.last.observedAt=new Date(f.state.now.getTime()-metaRetentionMs+500).toISOString();
 await f.queue();const result=await f.dispatch(new Date(f.state.now.getTime()+1000));
 assert.equal(result?.state,'expired');assert.equal(result?.reason,'ctwa_click_expired');assert.equal(f.state.requests,0);assert.equal(f.state.events[0].payload,null);
});
test('legacy snapshot without click observation cannot borrow the event time as the click time',async()=>{
 const f=fixture();await f.queue();const row=f.state.events[0],sealed=openMetaData('dev',row.id,row.payload);delete sealed.ctwaObservedAt;
 row.payload=sealMetaData('dev',row.id,sealed);await f.dispatch();
 assert.equal(f.state.sent[0].data[0].user_data.ctwa_clid,undefined);assert.equal(f.state.sent[0].data[0].user_data.page_id,'600');
});
test('unknown receipt stops real sender retry; configuration change cancels queued payload',async()=>{
 const f=fixture();await f.queue();let calls=0;
 const request:typeof fetch=async()=>{calls++;throw Error('synthetic lost response');};
 assert.equal((await f.dispatch(f.state.now,request))?.state,'unknown');await f.dispatch(f.state.now,request);assert.equal(calls,1);
 const changed=fixture();await changed.queue();changed.state.settings.revision++;
 assert.equal((await changed.dispatch())?.state,'cancelled');assert.equal(changed.state.requests,0);
});

test('temporary rejection retains only sanitized retry data and never restores an expired click',async()=>{
 const f=fixture();f.state.conversation.source.last.observedAt=new Date(f.state.now.getTime()-metaRetentionMs+500).toISOString();await f.queue();
 let first:any;const temporary:typeof fetch=async(_url,init)=>{first=JSON.parse(String(init?.body));return {status:429,json:async()=>({error:{code:4}})} as Response;};
 const afterExpiry=new Date(f.state.now.getTime()+1000);assert.equal((await f.dispatch(afterExpiry,temporary))?.state,'pending');
 assert.equal(first.data[0].user_data.ctwa_clid,undefined);const row=f.state.events[0],saved=openMetaData('dev',row.id,row.payload);
 assert.equal(saved.ctwaObservedAt,undefined);assert.equal(JSON.parse(saved.event).user_data.ctwa_clid,undefined);assert.equal(row.attempts,1);
 assert.equal((await f.dispatch(row.next_at))?.state,'accepted');assert.equal(f.state.sent[0].data[0].user_data.ctwa_clid,undefined);assert.equal(row.attempts,2);
});
test('unreadable snapshot fails before transmission, and seven-day old business events expire',async()=>{
 const broken=fixture();await broken.queue();broken.state.events[0].payload='synthetic-invalid-ciphertext';
 assert.equal((await broken.dispatch())?.state,'failed');assert.equal(broken.state.events[0].reason,'payload_unavailable');assert.equal(broken.state.requests,0);
 const stale=fixture();await stale.queue();assert.equal((await stale.dispatch(new Date(stale.state.now.getTime()+7*86400000+1)))?.state,'expired');
 assert.equal(stale.state.events[0].reason,'event_too_old');assert.equal(stale.state.requests,0);
});

test('audit write failure propagates before transmission rather than masquerading as a broken snapshot',async()=>{
 const f=fixture();f.state.conversation.source.last.observedAt=new Date(f.state.now.getTime()-metaRetentionMs+500).toISOString();await f.queue();f.state.auditFailure=true;
 await assert.rejects(f.dispatch(new Date(f.state.now.getTime()+1000)),/synthetic audit write failure/);assert.equal(f.state.requests,0);
});

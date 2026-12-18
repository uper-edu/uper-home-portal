import test,{before,after} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {createPrivateFile} from '../server/privateFile.mjs';
import {metaSource,metaSourceHeader,emptyMetaSettings,metaRetentionMs} from '../src/utils/metaConversions.ts';
import {usableCtwaMatching,preserveCtwaMatching,whatsAppMetaSource} from '../src/utils/metaWhatsApp.ts';
import {readWhatsAppConversionAttribution,mergeWhatsAppAcquisition} from '../server/portal/whatsappConversionAttribution.ts';
import {metaRequestContext,metaContact,recordMetaApplicationIntent,recordMetaCustomer,recordMetaOrder,queueMetaPurchase,queueMetaEvent,openMetaData,sealMetaData,verifyMetaSource} from '../server/portal/metaConversions.ts';
import {dispatchMetaConversions} from '../server/portal/metaConversionDispatch.ts';
import {makeCredentialVersion,credentialSlot} from '../server/portal/integrationCredentials.ts';
import {metaCredentialTarget} from '../server/portal/metaConversionSettings.ts';
import {recordConsultationAcquisition} from '../server/portal/consultationAcquisition.ts';
import {releaseWhatsAppLead,queueWhatsAppLead} from '../server/portal/whatsappConversions.ts';import {claimedMetaLead} from '../server/portal/metaLeadDelivery.ts';
import {whatsAppSourceProjection,whatsAppPublicSource,whatsAppMessageProjection} from '../server/portal/whatsappAttribution.ts';
const old={env:process.env.PORTAL_ENV,ring:process.env.PORTAL_CREDENTIAL_KEYRING_FILE};let directory:string;
before(()=>{directory=mkdtempSync(join(tmpdir(),'uper-ctwa-'));createPrivateFile(join(directory,'ring.json'),JSON.stringify({environment:'dev',active:'fixture',keys:{fixture:'a'.repeat(64)}}));process.env.PORTAL_ENV='dev';process.env.PORTAL_CREDENTIAL_KEYRING_FILE=join(directory,'ring.json');});
after(()=>{if(old.env===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=old.env;if(old.ring===undefined)delete process.env.PORTAL_CREDENTIAL_KEYRING_FILE;else process.env.PORTAL_CREDENTIAL_KEYRING_FILE=old.ring;rmSync(directory,{recursive:true,force:true});});
const phone='+628000001234',email='synthetic@example.invalid',token='t'.repeat(43);
function fixture(){
 const now=new Date(),observed=new Date(now.getTime()-60000).toISOString(),referral={source_type:'ad',source_id:'300',ctwa_clid:'CTWA_synthetic_unique',observedAt:observed};
 const source={first:{...referral},last:{...referral}},lead={id:'contact',profile:{fullName:'Synthetic Contact',email,whatsapp:phone,identityLifecycle:'independent',whatsappQualification:'qualified'}};
 const settings={...emptyMetaSettings(),revision:1,datasetId:'1234567890',mode:'test_events',generation:'site:1',testEventCode:'TEST_SYNTHETIC'},wa={revision:1,wabaId:'9876543210',messagingDatasetId:settings.datasetId,mode:'test',messagingTestCode:'TEST_SYNTHETIC',pageId:'111'};
 const acquisitions=new Map<string, {id:string;leadId:string;eventId:string}>();
 const state={source,lead,acquisitions,registered:false,record:null as any,other:null as any,conflicts:[] as any[],identityPhone:'628000001234',touches:new Map<string,any>(),events:new Map<string,any>(),queries:[] as string[],audit:[] as any[],contextAvailable:true,wa,settings,now,attempts:[] as any[]};
 const order={id:'order',lead_id:lead.id,email,data:{name:'Learner',phone},price:100000,meta_class_id:'class',meta_course_id:'course',meta_class_data:{level:'HSK 1',format:'small',teacherType:'local'}};
 const db={query:async(sql:string,a:any[]=[])=>{state.queries.push(sql);let rows:any[]=[];
  if(sql.startsWith('SELECT t.lead_id,l.profile')||sql.startsWith('SELECT l.id lead_id'))rows=[{lead_id:lead.id,profile:lead.profile,canonical_profile:lead.profile,conflict:state.conflicts.length}];
  else if(sql.startsWith('SELECT value FROM portal_settings'))rows=a[0]==='meta_conversions_v1:dev'?[{value:settings}]:a[0]==='whatsapp_v1:dev'?[{value:wa}]:sql.includes('LIKE')?[{value:{accountId:'account',ads:[{adId:'300',adsetId:'200',campaignId:'100'}]}}]:[];
  else if(sql.startsWith('SELECT state FROM integration_credentials'))rows=a[1]==='meta-capi'?[{state:{managed:true,revision:1,active:makeCredentialVersion(credentialSlot('meta-capi','default'),metaCredentialTarget(settings.datasetId),{key:'synthetic-token'})}}]:[{state:{active:{metaAds:{accountId:'account'}}}}];
  else if(sql.includes('FROM whatsapp_enrollment_contexts'))rows=state.contextAvailable?[{conversation_id:'conversation',source}]:[];
  else if(sql.startsWith('SELECT conversation_id,source FROM whatsapp_enrollment_links'))rows=[{conversation_id:'conversation',source}];
  else if(sql.startsWith('SELECT c.id,c.lead_id,c.source,i.data FROM whatsapp_conversations'))rows=[{id:'conversation',lead_id:lead.id,source,data:{waId:state.identityPhone}}];
  else if(sql.includes('FROM whatsapp_conversations c JOIN whatsapp_identities'))rows=[{lead_id:lead.id,data:{waId:state.identityPhone}}];
  else if(sql.startsWith('SELECT id,profile FROM portal_leads'))rows=a[0]===lead.id?[lead]:state.other?.id===a[0]?[state.other]:[];
  else if(sql.startsWith('SELECT profile FROM portal_leads'))rows=[{profile:lead.profile}];
  else if(sql.startsWith('SELECT id FROM portal_leads'))rows=[{id:a[0]}];
  else if(sql.startsWith('SELECT e.id FROM consultation_acquisitions'))rows=[...acquisitions.values()].filter(v=>(v.leadId===a[1]||v.leadId===state.other?.id&&state.other.profile.identityMergedInto===a[1])&&v.id!==a[2]);
  else if(sql.startsWith('SELECT l.id FROM portal_leads l WHERE'))rows=state.registered?[{id:lead.id}]:[];
  else if(sql.startsWith('INSERT INTO consultation_acquisitions')){if(!acquisitions.has(a[2]))acquisitions.set(a[2],{id:a[1],leadId:a[4],eventId:a[5]});}
  else if(sql.startsWith('SELECT id FROM consultation_acquisitions'))rows=acquisitions.has(a[1])?[acquisitions.get(a[1])]:[];
  else if(sql.startsWith('SELECT c.* FROM whatsapp_conversations'))rows=[{id:'conversation',lead_id:lead.id,source}];
  else if(sql.startsWith('SELECT * FROM consultation_records'))rows=state.record?[state.record]:[];
  else if(sql.startsWith('UPDATE portal_leads SET profile=JSON_SET'))Object.assign(lead.profile,{whatsappQualification:'qualified'});
  else if(sql.includes('FROM identity_candidates'))rows=state.conflicts;
  else if(sql.includes('JOIN portal_leads l ON e.business_key'))rows=[...state.events.values()].filter(e=>e.business_key==='lead:'+a[1]&&['Lead','LeadSubmitted'].includes(e.event_name)&&(['pending','sending','accepted','unknown'].includes(e.state)||e.mode==='live'));
  else if(sql.startsWith('SELECT * FROM meta_conversion_touches'))rows=state.touches.has(a[1]+':'+a[2])?[state.touches.get(a[1]+':'+a[2])]:[];
  else if(sql.startsWith('INSERT INTO meta_conversion_touches')){const k=a[2]+':'+a[3],prior=state.touches.get(k);state.touches.set(k,{id:a[1],business_kind:a[2],business_id:a[3],lead_id:a[4],first_source:prior?.first_source??a[5],last_source:a[6],payload:a[8]});}
  else if(sql.startsWith('INSERT INTO meta_conversion_events')){
   const waEvent=sql.includes("VALUES(:p1,:p2,'LeadSubmitted'");if(!state.events.has(a[1]))state.events.set(a[1],waEvent?{id:a[1],event_name:'LeadSubmitted',business_key:a[2],state:a[7],payload:a[9]}:{id:a[1],event_name:a[2],business_key:a[3],touch_id:a[4],state:a[10],payload:a[12],generation:a[6],dataset_id:a[7],mode:a[8],occurred_at:a[9],attempts:0,next_at:now});
  }
  else if(sql.startsWith('SELECT t.* FROM meta_conversion_touches t JOIN portal_leads l'))rows=[...state.touches.values()];
  else if(sql.startsWith('SELECT id,payload,last_source FROM meta_conversion_touches'))rows=[...state.touches.values()].filter(t=>t.payload&&t.last_source.whatsappMatchingExpiresAt&&t.last_source.whatsappMatchingExpiresAt<=a[1]);
  else if(sql.startsWith('SELECT id,attempt_id FROM meta_conversion_events FORCE')||sql.startsWith('SELECT id FROM meta_conversion_events FORCE'))rows=[];
  else if(sql.startsWith('SELECT * FROM meta_conversion_events'))rows=structuredClone([...state.events.values()].filter(e=>e.event_name!=='LeadSubmitted'&&e.state==='pending').slice(0,1));
  else if(sql.startsWith('SELECT state,attempt_id FROM meta_conversion_events'))rows=state.events.has(a[1])?[state.events.get(a[1])]:[];
  else if(sql.startsWith("UPDATE meta_conversion_events SET state='sending'")){const e=state.events.get(a[1]);Object.assign(e,{state:'sending',attempt_id:a[3],attempts:(e.attempts??0)+1});}
  else if(sql.startsWith('SELECT MIN(started_at)'))rows=[{started_at:state.attempts[0]?.started_at??now}];
  else if(sql.startsWith('INSERT INTO meta_conversion_attempts'))state.attempts.push({id:a[1],started_at:a[3]});
  else if(sql.startsWith('UPDATE meta_conversion_events SET state=:p3'))Object.assign(state.events.get(a[1]),{state:a[2],reason:a[3],next_at:a[4],payload:a[5]});
  else if(sql.startsWith('UPDATE meta_conversion_events SET reason='))Object.assign(state.events.get(a[1]),{reason:a[2],next_at:a[3]});
  else if(sql.startsWith('UPDATE meta_conversion_attempts SET finished_at'))Object.assign(state.attempts.find(x=>x.id===a[1]),{outcome:a[3]});
  else if(sql.startsWith('UPDATE meta_conversion_touches SET payload=:p3')){const t=[...state.touches.values()].find(t=>t.id===a[1]);Object.assign(t,{payload:a[2],last_source:a[3]});}
  else if(sql.startsWith('UPDATE meta_conversion_consents')||sql.startsWith('UPDATE meta_conversion_touches SET payload=NULL')){}
  else if(sql.startsWith('SELECT o.*'))rows=[order];
  else if(sql.startsWith('INSERT INTO portal_audit'))state.audit.push(a[2]);
  else throw Error('Unexpected fixture SQL: '+sql);
  return {rows};
 }};
 const request=async(work:()=>Promise<unknown>,query='')=>new Promise((resolve,reject)=>metaRequestContext({path:'/api/enrollment/application-intents',ip:'203.0.113.5',headers:{cookie:`_fbp=fb.1.${Date.now()}.123`},get:(key:string)=>key.toLowerCase()==='user-agent'?'Synthetic browser':key==='X-Marketing-Source'?metaSourceHeader(metaSource(query,'/enrollment')):undefined} as any,{} as any,()=>{Promise.resolve(work()).then(resolve,reject);}));
 const event=(name:string)=>{const row=[...state.events.values()].find(e=>e.event_name===name);assert.ok(row,name+' was enqueued');return JSON.parse(openMetaData('dev',row.id,row.payload).event);};
 return {db,state,lead,order,request,event};
}
function enquiry(f:ReturnType<typeof fixture>,channel:'web'|'whatsapp'='whatsapp'){
 const record={environment:'dev',id:'record',channel,conversation_id:'conversation',visitor_scope:null,lead_id:'contact',
   qualification:'qualified',first_qualified_at:f.state.now,latest_message_id:'m',revision:1,data:{subject:'contact'},created_at:f.state.now,updated_at:f.state.now};
 f.state.record=record;
 return ()=>recordConsultationAcquisition(f.db,record,{id:'conversation',lead_id:'contact',source:channel==='web'?'chat':f.state.source},f.state.now);
}
test('first qualified contact wins across web chat, website registration and WhatsApp even when delivery fails',async()=>{
 for(const channel of ['web','whatsapp'] as const){
  const f=fixture(),first=enquiry(f,channel);
  await f.request(first);
  assert.equal(f.state.acquisitions.size,1);
  assert.equal(f.state.events.size,1);
  const event=[...f.state.events.values()][0];
  assert.equal(event.event_name,channel==='web'?'Lead':'LeadSubmitted');
  event.state='failed';
  await f.request(enquiry(f,channel==='web'?'whatsapp':'web'));
  await f.request(()=>recordMetaCustomer(f.db,'contact',{email,phone,isNew:true,pending:false}));
  assert.equal(f.state.events.size,1);
  assert.equal(f.state.acquisitions.size,1);
 }
});
test('a confirmed WhatsApp enquirer can ask before naming the learner, but uncertain intent never qualifies',async()=>{
 const f=fixture(),ask=enquiry(f);
 f.state.record.data.subject='uncertain';
 f.state.record.qualification='uncertain';
 await ask();
 assert.equal(f.state.acquisitions.size,0);
 f.state.record.qualification='qualified';
 await ask();await ask();
 assert.equal(f.state.acquisitions.size,1);
 assert.equal(f.event('LeadSubmitted').event_name,'LeadSubmitted');
 const pending=fixture();enquiry(pending);
 pending.state.record.data.subject='uncertain';
 await releaseWhatsAppLead(pending.db,'contact');
 assert.equal(pending.state.acquisitions.size,1);
 const website=fixture(),chat=enquiry(website,'web');
 website.state.record.data.subject='uncertain';
 await website.request(chat);
 assert.equal(website.state.acquisitions.size,0);
});
test('a failed live website registration is still the first acquisition without a chat record',async()=>{
 const f=fixture();
 f.state.events.set('registration',{event_name:'Lead',business_key:'lead:contact',mode:'live',state:'failed'});
 await enquiry(f)();
 assert.equal(f.state.acquisitions.size,0);
 assert.deepEqual([...f.state.events.keys()],['registration']);
});
test('a registered customer or a merged acquisition cannot be claimed again, but a contact alone can',async()=>{
 const existing=fixture();existing.state.registered=true;await enquiry(existing)();
 assert.equal(existing.state.events.size,0);
 const merged=fixture();merged.state.other={id:'alias',profile:{identityMergedInto:'contact'}};
 merged.state.acquisitions.set('alias',{id:'old',leadId:'alias',eventId:'old-event'});
 await enquiry(merged)();assert.equal(merged.state.events.size,0);
 const fresh=fixture();await enquiry(fresh)();assert.equal(fresh.state.events.size,1);
});
test('identity release uses qualified consultation evidence and the original time once',async()=>{
 const f=fixture();const later=new Date(f.state.now.getTime()+30000);
 await releaseWhatsAppLead(f.db,'contact',later);
 assert.equal(f.state.events.size,0);
 enquiry(f);await releaseWhatsAppLead(f.db,'contact',later);await releaseWhatsAppLead(f.db,'contact',later);
 assert.equal(f.state.acquisitions.size,1);
 assert.equal(f.event('LeadSubmitted').event_time,Math.floor(f.state.now.getTime()/1000));
 const web=fixture();await web.request(()=>recordMetaCustomer(web.db,'contact',{email,phone,isNew:true,pending:false}));
 enquiry(web);await releaseWhatsAppLead(web.db,'contact',later);
 assert.equal(web.state.acquisitions.size,0);
 assert.deepEqual([...web.state.events.values()].map(e=>e.event_name),['Lead']);
});
test('CTWA source resolves only to the canonical non-conflicting submitting contact, without a CRM promotion link',async()=>{
 const f=fixture(),matched=await readWhatsAppConversionAttribution(f.db,{query:'wa_context='+token,leadId:'contact',phoneHash:metaContact({phone}).ph});
 assert.equal(matched?.status,'confirmed');assert.equal(matched?.matching.ctwa_clid,f.state.source.last.ctwa_clid);assert.equal(matched?.last.parameters.meta_ad_id,'300');assert.equal(matched?.last.parameters.p,undefined);
 const verified=await verifyMetaSource(f.db,'dev',matched!.last,true);assert.deepEqual(verified.parameters,{utm_source:'meta',utm_medium:'paid_social',meta_ad_id:'300',meta_campaign_id:'100',meta_adset_id:'200'});
 for(const variation of ['other_customer','changed_phone','pending','shared','child','expired','invalid_context']){
  const f=fixture();if(variation==='other_customer')f.state.other={id:'other',profile:{...f.lead.profile}};if(variation==='changed_phone')f.state.identityPhone='628000009999';if(variation==='pending')f.lead.profile.identityLifecycle='pending';if(variation==='child')(f.lead.profile as any).age=12;if(variation==='shared')f.state.conflicts=[{decision:'shared'}];if(variation==='expired')f.state.source.last.observedAt=f.state.source.first.observedAt=new Date(Date.now()-metaRetentionMs-1).toISOString();if(variation==='invalid_context')f.state.contextAvailable=false;
  const linked=await readWhatsAppConversionAttribution(f.db,{query:'wa_context='+token,leadId:variation==='other_customer'?'other':'contact',phoneHash:metaContact({phone}).ph});assert.ok(!linked||!linked.matching.ctwa_clid,variation);
 }
});
test('intent → contact → order → finance event retains CTWA and browser identifiers, with website channel and one Purchase',async()=>{
 const f=fixture();await f.request(async()=>{
  await queueWhatsAppLead(f.db,'contact',{id:'conversation',source:f.state.source},f.state.now);
  await recordMetaApplicationIntent(f.db,'intent',metaSource(''),{courseId:'course',classId:'class'},{leadId:'contact',phone,source:'wa_context='+token});
  await recordMetaCustomer(f.db,'contact',{email,phone,isNew:false,pending:false,intentId:'intent'});
  await recordMetaOrder(f.db,'order','wa_context='+token,{contactSubmission:true});
 });
 for(const event of ['SubmitApplication','InitiateCheckout']){const payload=f.event(event);assert.equal(payload.action_source,'website');assert.equal(payload.user_data.ctwa_clid,'CTWA_synthetic_unique');assert.equal(payload.user_data.whatsapp_business_account_id,'9876543210');assert.equal(payload.user_data.client_ip_address,'203.0.113.5');assert.ok(payload.user_data.fbp);}
 await queueMetaPurchase(f.db,'order','order',100000,undefined,f.state.now);await queueMetaPurchase(f.db,'order','order',100000,undefined,f.state.now);
 const purchase=f.event('Purchase');assert.equal(purchase.action_source,'website');assert.equal(purchase.user_data.ctwa_clid,'CTWA_synthetic_unique');assert.equal(purchase.user_data.ph,metaContact({phone}).ph);assert.equal(purchase.user_data.em,metaContact({email}).em);assert.equal(purchase.custom_data.value,100000);assert.equal(purchase.custom_data.currency,'IDR');
 assert.equal([...f.state.events.values()].filter(e=>e.event_name==='Purchase').length,1);assert.equal([...f.state.events.values()].filter(e=>e.event_name==='LeadSubmitted'||e.event_name==='Lead').length,1);
 assert.equal(f.state.touches.get('order:order').first_source.parameters.meta_campaign_id,'100');assert.equal(JSON.stringify(f.state.audit).includes('CTWA_synthetic_unique'),false);
});
test('legacy rows without a business claim or live delivery block only confirmed, inflight or unknown leads',async()=>{
 for(const status of ['pending','sending','accepted','unknown','suppressed','failed','cancelled','expired','rejected','simulated']){
  const f=fixture();f.state.events.set('old',{id:'old',event_name:'LeadSubmitted',business_key:'lead:contact',state:status,payload:null});
  const blocked=['pending','sending','accepted','unknown'].includes(status);assert.equal(await claimedMetaLead(f.db,'dev','contact'),blocked);
  const touch={id:'lead-touch',payload:sealMetaData('dev','lead-touch',{...metaContact({email,phone}),userAgent:'Synthetic browser'}),last_source:metaSource('')};
  await queueMetaEvent(f.db,'Lead','lead:contact',touch);assert.equal([...f.state.events.values()].some(e=>e.event_name==='Lead'),!blocked);assert.equal(f.state.events.get('old').state,status);assert.equal(f.state.events.get('old').payload,null);
 }
});
test('direct return keeps own original click time; changed contact, expiry and forwarded context cannot leak a click',()=>{
 const at=new Date().toISOString(),previous={...metaContact({email,phone}),ctwa_clid:'CTWA_synthetic_unique',ctwa_phone_hash:metaContact({phone}).ph,ctwa_observed_at:at,whatsapp_business_account_id:'9876543210'};
 const current={...metaContact({email,phone})};preserveCtwaMatching(current,previous);assert.equal(current.ctwa_observed_at,at);assert.equal(usableCtwaMatching(current),true);
 const other={...metaContact({email:'other@example.invalid',phone:'+628000009999'})};preserveCtwaMatching(other,previous);assert.equal(other.ctwa_clid,undefined);
 const fresh={...metaContact({email,phone})};preserveCtwaMatching(fresh,previous,Date.parse(at)+metaRetentionMs);assert.equal(fresh.ctwa_clid,undefined);
 const publicSource=whatsAppSourceProjection({first:{ctwa_clid:'secret-click',source_type:'ad',source_id:'300'}},new Map());assert.equal(publicSource.first.ctwa_clid,undefined);assert.equal(publicSource.first.hasAdClick,true);assert.equal(whatsAppMetaSource({source_type:'post',source_id:'300'}).platform,undefined);
});

test('actual CAPI sender posts CTWA website data to the configured test dataset once, with no private snapshot fields',async()=>{
 const f=fixture();await f.request(()=>recordMetaOrder(f.db,'order','',{contactSubmission:true}));let sent:any,calls=0;
 const result=await dispatchMetaConversions({transaction:fn=>fn(f.db),environment:'dev',clock:f.state.now,request:async(input,init)=>{calls++;assert.match(String(input),/\/1234567890\/events$/);sent=JSON.parse(String(init?.body));return {status:200,json:async()=>({events_received:1})} as Response;}});
 assert.equal(result,'accepted');assert.equal(calls,1);assert.equal(sent.test_event_code,'TEST_SYNTHETIC');assert.equal(sent.data[0].action_source,'website');assert.equal(sent.data[0].user_data.ctwa_clid,'CTWA_synthetic_unique');assert.equal(sent.data[0].user_data.ctwa_phone_hash,undefined);assert.equal(sent.data[0].user_data.ctwa_observed_at,undefined);
 await dispatchMetaConversions({transaction:fn=>fn(f.db),environment:'dev',request:async()=>{throw Error('Accepted event cannot repeat');}});assert.equal(calls,1);
});
test('expiry or messaging target change before sending removes only the click, retains website Purchase and original event time',async()=>{
 for(const change of ['expired','target']){
  const f=fixture();f.state.source.first.observedAt=f.state.source.last.observedAt=new Date(f.state.now.getTime()-metaRetentionMs+5000).toISOString();
  await f.request(()=>recordMetaOrder(f.db,'order','',{contactSubmission:true}));
  for(const e of f.state.events.values())e.state='accepted';
  await queueMetaPurchase(f.db,'order','order',100000,undefined,f.state.now);if(change==='target')f.state.wa.messagingDatasetId='other-dataset';let sent:any;
  await dispatchMetaConversions({transaction:fn=>fn(f.db),environment:'dev',clock:new Date(f.state.now.getTime()+6000),request:async(_input,init)=>{sent=JSON.parse(String(init?.body)).data[0];return {status:200,json:async()=>({events_received:1})} as Response;}});
  assert.equal(sent.event_name,'Purchase');assert.equal(sent.action_source,'website');assert.equal(sent.event_time,Math.floor(f.state.now.getTime()/1000));assert.equal(sent.user_data.ctwa_clid,undefined);assert.equal(sent.user_data.whatsapp_business_account_id,undefined);assert.equal(sent.user_data.ph,metaContact({phone}).ph);assert.equal(sent.custom_data.value,100000);
  if(change==='expired'){const touch=f.state.touches.get('order:order');assert.equal(openMetaData('dev',touch.id,touch.payload).ctwa_clid,undefined);}
 }
});
test('ambiguous CAPI response stops delivery and is never replayed automatically',async()=>{
 const f=fixture();await f.request(()=>recordMetaOrder(f.db,'order','',{contactSubmission:true}));let calls=0;const request:typeof fetch=async()=>{calls++;throw Error('synthetic connection loss');};
 assert.equal(await dispatchMetaConversions({transaction:fn=>fn(f.db),environment:'dev',clock:f.state.now,request}),'unknown');
 await dispatchMetaConversions({transaction:fn=>fn(f.db),environment:'dev',clock:f.state.now,request});assert.equal(calls,1);assert.equal(f.state.attempts.length,1);
});

test('CRM projections preserve actionable source evidence without click or prefill secrets',()=>{
 const source={first:{source_type:'ad',source_id:'300',ctwa_clid:'secret'},last:{kind:'direct'}};
 const message={body:'Hello',data:{referral:source.first,interactive:{type:'list'},enrollmentBrowseContext:{source,tokenHash:'private',expiresAt:'2037-01-01'}}};
 const projected=whatsAppMessageProjection(message);
 assert.equal(projected.data.referral.ctwa_clid,undefined);assert.equal(projected.data.referral.source_id,'300');assert.equal(projected.data.enrollmentBrowseContext.tokenHash,undefined);assert.equal(projected.data.enrollmentBrowseContext.source.first.hasAdClick,true);
 assert.equal(whatsAppPublicSource(source).first.ctwa_clid,undefined);assert.equal(message.data.referral.ctwa_clid,'secret');
});

test('forwarded WhatsApp context keeps link provenance without claiming the recipient clicked the original ad',async()=>{
 const f=fixture();f.state.other={id:'other',profile:{...f.lead.profile}};
 const linked=await readWhatsAppConversionAttribution(f.db,{query:'wa_context='+token,leadId:'other',phoneHash:metaContact({phone}).ph});assert.ok(linked);
 const acquisition=mergeWhatsAppAcquisition(metaSource(''),linked);
 assert.equal(acquisition.first,undefined);assert.equal(acquisition.last.parameters.utm_source,'whatsapp');assert.equal(acquisition.last.parameters.utm_medium,'referral');assert.equal(acquisition.last.parameters.meta_ad_id,undefined);
 assert.equal((acquisition.last as any).referralSource.first.parameters.meta_ad_id,'300');assert.equal(linked.matching.ctwa_clid,undefined);
 const newer=mergeWhatsAppAcquisition(metaSource('utm_source=google&utm_medium=cpc'),linked);assert.equal(newer.last.parameters.utm_source,'google');
});
test('course preference registration resolves its native WhatsApp source before the first Lead, without needing an order',async()=>{
 const f=fixture();
 await new Promise<void>((resolve,reject)=>metaRequestContext({path:'/api/enrollment/guest-interests',body:{source:'wa_context='+token},ip:'203.0.113.5',headers:{},get:(key:string)=>key==='user-agent'?'Synthetic browser':undefined} as any,{} as any,()=>{
  recordMetaCustomer(f.db,'contact',{email,phone,isNew:true,pending:false,course:{level:'HSK 2'}}).then(()=>resolve(),reject);
 }));
 const lead=f.event('Lead');assert.equal(lead.user_data.ctwa_clid,'CTWA_synthetic_unique');assert.equal(lead.user_data.ph,metaContact({phone}).ph);assert.equal(lead.custom_data.hsk_level,'HSK 2');assert.equal(lead.custom_data.class_id,undefined);
 assert.equal(f.state.touches.get('lead:contact').first_source.parameters.meta_campaign_id,'100');assert.equal([...f.state.events.values()].some(e=>e.event_name==='InitiateCheckout'),false);
});

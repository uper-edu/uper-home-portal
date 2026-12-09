import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';import express from 'express';import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {recordMetaApplicationIntent,metaRequestContext,metaClientIp,metaContact,metaContactId,recordMetaCustomer,recordMetaOrder,releaseMetaCustomer,queueMetaPurchase,snapshotMetaProject,snapshotMetaAssistedOrder,openMetaData} from '../server/portal/metaConversions.ts';
import {emptyMetaSettings} from '../src/utils/metaConversions.ts';
const saved={env:process.env.PORTAL_ENV,ring:process.env.PORTAL_CREDENTIAL_KEYRING_FILE};let directory:string;
before(()=>{directory=mkdtempSync(join(tmpdir(),'uper-meta-match-'));const ring=join(directory,'keys.json');writeFileSync(ring,JSON.stringify({environment:'dev',active:'fixture',keys:{fixture:'c'.repeat(64)}}),{mode:0o600});process.env.PORTAL_ENV='dev';process.env.PORTAL_CREDENTIAL_KEYRING_FILE=ring;});
after(()=>{for(const [key,value]of[['PORTAL_ENV',saved.env],['PORTAL_CREDENTIAL_KEYRING_FILE',saved.ring]])if(value===undefined)delete process.env[key!];else process.env[key!]=value;rmSync(directory,{recursive:true,force:true});});
const email='contact@example.invalid',phone='+6281234567890';
const course={courseId:'course-1',templateId:'template-1',classId:'class-1',level:'HSK 3',format:'small' as const,teacherOrigin:'china' as const};
const commercial={content_ids:['course-1'],content_type:'product',course_id:'course-1',template_id:'template-1',class_id:'class-1',hsk_level:'HSK 3',class_format:'small',teacher_origin:'china'};
function fixture(){const touches=new Map<string,any>(),events=new Map<string,any>(),order={id:'order',email,lead_id:'student',data:{phone},price:100000,meta_class_id:'class-1',meta_course_id:'course-1',meta_class_data:{templateId:'template-1',level:'HSK 3',format:'small',teacherType:'foreign'}};
const profile:any={email,whatsapp:phone};
const channel:any={source:null,conflict:false};
const db={async query(sql:string,p:any[]=[]){let rows:any[]=[];
if(sql.startsWith('SELECT value FROM portal_settings'))rows=p[0]==='meta_conversions_v1:dev'?[{value:{...emptyMetaSettings(),revision:1,datasetId:'1234567890',generation:'fixture'}}]:p[0]==='whatsapp_v1:dev'?[{value:{wabaId:'9876543210',messagingDatasetId:'1234567890'}}]:[];
else if(sql==='SELECT id FROM portal_leads WHERE id=:p1 FOR UPDATE')rows=[{id:p[0]}];
else if(sql.includes("event_name='LeadSubmitted'"))rows=[...events.values()].filter(e=>e.event==='LeadSubmitted'&&e.key==='lead:'+p[1]);
else if(sql==='SELECT profile FROM portal_leads WHERE id=:p1')rows=[{profile}];
else if(sql==='SELECT id,profile FROM portal_leads WHERE id=:p1')rows=[{id:p[0],profile}];
else if(sql.startsWith('SELECT DISTINCT v.id FROM visitor_sessions')||sql.startsWith('SELECT e.id FROM consultation_acquisitions'))rows=[];
else if(sql.startsWith('UPDATE consultation_acquisitions')||sql.startsWith('UPDATE consultation_records')){}
else if(sql.startsWith('SELECT lead_id,candidate_id FROM identity_candidates'))rows=channel.conflict?[{lead_id:p[0]}]:[];
else if(sql.startsWith('SELECT c.id,c.lead_id,c.source,i.data FROM whatsapp_conversations'))rows=channel.source?[{id:'conversation',lead_id:p[1],source:channel.source,data:{waId:phone.slice(1)}}]:[];
else if(sql.startsWith('SELECT c.lead_id,i.data FROM whatsapp_conversations'))rows=[{lead_id:'lead',data:{waId:phone.slice(1)}}];
else if(sql.startsWith('SELECT state FROM integration_credentials'))rows=[];
else if(sql.startsWith('SELECT t.* FROM meta_conversion_touches t JOIN portal_leads l'))rows=[...touches.values()].filter(t=>['lead','visitor_source','demand','waitlist','source'].includes(t.business_kind));
else if(sql.startsWith('INSERT INTO portal_audit')){}
else if(sql.startsWith('SELECT conversation_id,source FROM whatsapp_enrollment_links'))rows=[];
else if(sql.startsWith('SELECT o.*,r.lead_id'))rows=[order];
else if(sql.startsWith('SELECT e.id FROM meta_conversion_events'))rows=[...events.values()].filter(e=>e.event==='Lead');
else if(sql.startsWith('SELECT * FROM meta_conversion_touches')){const key=sql.includes("business_kind='lead'")?'lead:'+p[1]:sql.includes("business_kind='intent'")?'intent:'+p[1]:p[1]+':'+p[2];rows=touches.has(key)?[touches.get(key)]:[];}
else if(sql.startsWith('INSERT INTO meta_conversion_touches'))touches.set(p[2]+':'+p[3],{id:p[1],business_kind:p[2],business_id:p[3],lead_id:p[4],first_source:p[5],last_source:p[6],payload:p[8]});
else if(sql.startsWith('INSERT INTO meta_conversion_events')){if(!events.has(p[1]))events.set(p[1],{id:p[1],event:p[2],key:p[3],payload:p[12],state:p[10],reason:p[11]});}
else throw Error('Unexpected SQL '+sql);return {rows};}};
return {db,profile,channel,touches,events,order,matching:(key:string)=>{const t=touches.get(key);return openMetaData('dev',t.id,t.payload);},event:(name:string)=>{const e=[...events.values()].find(e=>e.event===name);return JSON.parse(openMetaData('dev',e.id,e.payload).event);}};}
function request(work:()=>Promise<unknown>,options:{path?:string;peer?:string;forwarded?:string;trusted?:boolean;cookie?:string}={}){
const app=express();app.set('trust proxy',(ip:string)=>options.trusted===true&&ip==='127.0.0.1');
const req=Object.assign(Object.create(express.request),{app,url:options.path??'/api/portal/register',headers:{'user-agent':'Fixture customer browser',cookie:options.cookie??'',...(options.forwarded?{'x-forwarded-for':options.forwarded}:{})},socket:{remoteAddress:options.peer??'198.51.100.8'}});
return new Promise((resolve,reject)=>metaRequestContext(req,{}as any,()=>{work().then(resolve,reject);}));}
const cookies=()=>`_fbc=fb.1.${Date.now()-1000}.RealisticCaseSensitiveClick; _fbp=fb.1.${Date.now()-1000}.123456789`;
test('Lead, checkout and Purchase retain the same cookies and contact identity in encrypted snapshots',async()=>{const f=fixture(),cookie=cookies();
await request(()=>recordMetaCustomer(f.db,'lead',{email,phone,isNew:true,pending:false}),{cookie});
await request(()=>recordMetaOrder(f.db,'order','',{selfEnrollment:true}),{cookie});
await request(()=>queueMetaPurchase(f.db,'order','order',100000,'course'),{path:'/api/crm/finance',peer:'198.51.100.200'});
const values=['Lead','InitiateCheckout','Purchase'].map(n=>f.event(n).user_data);
for(const v of values){assert.equal(v.em,metaContact({email}).em);assert.equal(v.ph,metaContact({phone}).ph);assert.equal(v.client_ip_address,'198.51.100.8');assert.equal(v.client_user_agent,'Fixture customer browser');assert.equal(v.external_id,metaContactId('dev',metaContact({email})));assert.equal(v.fbc,cookie.split(';')[0].slice(5));assert.ok(v.fbp);assert.equal(v.lead_id,undefined);}
assert.deepEqual(values[0],values[1]);assert.deepEqual(values[1],values[2]);assert.ok(!f.touches.get('order:order').payload.includes('RealisticCaseSensitiveClick'));});
test('delegate and legacy orders use the verified contact email, never learner phone or customer ID',async()=>{for(const options of[{}, {selfEnrollment:false}]){const f=fixture();await request(()=>recordMetaOrder(f.db,'order','',options),{cookie:cookies()});const v=f.event('InitiateCheckout').user_data;assert.equal(v.ph,undefined);assert.equal(v.external_id,metaContactId('dev',metaContact({email})));}});
test('direct return does not erase a still-valid click; contact changes never inherit another person cookies',async()=>{const f=fixture();await request(()=>recordMetaCustomer(f.db,'lead',{email,phone,isNew:true,pending:false}),{cookie:cookies()});const first=f.matching('lead:lead');await request(()=>recordMetaCustomer(f.db,'lead',{email,phone,isNew:false,pending:false}));assert.equal(f.matching('lead:lead').fbc,first.fbc);assert.equal(f.matching('lead:lead').fbp,first.fbp);
await request(()=>recordMetaCustomer(f.db,'lead',{email:'other@example.invalid',phone,isNew:false,pending:false}));assert.equal(f.matching('lead:lead').fbc,undefined);assert.equal(f.matching('lead:lead').fbp,undefined);});
test('historical CRM projects preserve submitting contact identifiers and never capture finance employee IP',async()=>{const f=fixture();await request(()=>recordMetaCustomer(f.db,'lead',{email,phone,isNew:true,pending:false}),{cookie:cookies()});await request(()=>snapshotMetaProject(f.db,'lead','project'),{path:'/api/crm/payments',peer:'198.51.100.200'});await request(()=>queueMetaPurchase(f.db,'project','project',100000,'course'),{path:'/api/crm/finance',peer:'198.51.100.200'});const e=f.event('Purchase');assert.equal(e.action_source,'other');assert.equal(e.user_data.client_ip_address,undefined);assert.equal(e.user_data.external_id,f.event('Lead').user_data.external_id);assert.equal(e.user_data.fbc,f.event('Lead').user_data.fbc);});
test('trusted proxy resolution supplies customer IP; forged headers cannot choose it',async()=>{for(const trusted of[false,true]){const f=fixture();await request(()=>recordMetaCustomer(f.db,'lead',{email,phone,isNew:true,pending:false}),{peer:'127.0.0.1',forwarded:'198.51.100.9',trusted});assert.equal(f.event('Lead').user_data.client_ip_address,trusted?'198.51.100.9':undefined);}});
test('IP validation omits invalid, private, loopback, link-local and multicast addresses',()=>{for(const ip of['bad','1.2.3.4, 5.6.7.8','127.0.0.1','10.1.2.3','172.16.0.1','192.168.1.1','100.64.0.1','169.254.1.1','224.0.0.1','::','::1','fc00::1','fe80::1','ff02::1','::ffff:127.0.0.1'])assert.equal(metaClientIp(ip),undefined,ip);assert.equal(metaClientIp('::ffff:198.51.100.7'),'198.51.100.7');assert.equal(metaClientIp('2606:4700:4700::1111'),'2606:4700:4700::1111');});
test('contact external ID is stable across formatting and orders, separated by environment and excludes known children',()=>{const a=metaContact({email:' CONTACT@EXAMPLE.INVALID ',phone:'081234567890'}),b=metaContact({email,phone});assert.deepEqual(a,b);assert.equal(metaContactId('dev',a),metaContactId('dev',b));assert.notEqual(metaContactId('dev',a),metaContactId('test',a));assert.equal(metaContactId('dev',{}),undefined);assert.equal(metaContactId('dev',metaContact({email,phone,age:12})),undefined);});

test('verified same-contact checkout inherits saved click identifiers if cookies are no longer available',async()=>{const f=fixture();f.order.lead_id='lead';await request(()=>recordMetaCustomer(f.db,'lead',{email,phone,isNew:true,pending:false}),{cookie:cookies()});await request(()=>recordMetaOrder(f.db,'order','',{selfEnrollment:true}));assert.equal(f.event('InitiateCheckout').user_data.fbc,f.event('Lead').user_data.fbc);assert.equal(f.event('InitiateCheckout').user_data.fbp,f.event('Lead').user_data.fbp);});

test('selected Lead, checkout and Purchase carry identical course/template/class meanings',async()=>{
 const f=fixture();await request(()=>recordMetaCustomer(f.db,'lead',{email,phone,isNew:true,pending:false,course}));
 await request(()=>recordMetaOrder(f.db,'order','',{selfEnrollment:true}));
 await request(()=>queueMetaPurchase(f.db,'order','order',100000,'course-1'),{path:'/api/crm/finance'});
 assert.deepEqual(f.event('Lead').custom_data,commercial);
 for(const event of ['InitiateCheckout','Purchase'])assert.deepEqual(f.event(event).custom_data,{...commercial,currency:'IDR',value:100000});
 assert.equal(f.event('Lead').custom_data.value,undefined);
 assert.equal(f.event('Lead').user_data.course_id,undefined);
});
test('ordinary Lead does not invent course details; delayed identity release uses captured interest once',async()=>{
 const ordinary=fixture();await request(()=>recordMetaCustomer(ordinary.db,'lead',{email,isNew:true,pending:false}));assert.equal(ordinary.event('Lead').custom_data,undefined);
 const f=fixture();await request(()=>recordMetaCustomer(f.db,'lead',{email,isNew:true,pending:true,course}));assert.equal(f.events.size,0);
 await releaseMetaCustomer(f.db,'lead');assert.deepEqual(f.event('Lead').custom_data,commercial);await releaseMetaCustomer(f.db,'lead');assert.equal(f.events.size,1);
});
test('order commercial snapshot survives later class edits and repeated purchase verification',async()=>{
 const f=fixture();await request(()=>recordMetaOrder(f.db,'order','',{selfEnrollment:true}));
 f.order.meta_class_data={templateId:'later-template',level:'HSK 4',format:'standard',teacherType:'local'};f.order.meta_class_id='later-class';
 await queueMetaPurchase(f.db,'order','order',100000,'course-1');const first=f.event('Purchase');
 await queueMetaPurchase(f.db,'order','order',120000,'changed-course');assert.deepEqual(f.event('Purchase'),first);assert.deepEqual(first.custom_data,{...commercial,currency:'IDR',value:100000});
});
test('CRM project uses its selected course and never inherits enquiry class or invents one from project ID',async()=>{
 for(const actual of [undefined,{courseId:'course-2',level:'HSK 2'}]){
  const f=fixture();await request(()=>recordMetaCustomer(f.db,'lead',{email,isNew:true,pending:false,course}));
  await snapshotMetaProject(f.db,'lead','project',actual);await queueMetaPurchase(f.db,'project','project',100000,actual?.courseId);
  const data=f.event('Purchase').custom_data;assert.equal(data.class_id,undefined);assert.equal(data.template_id,undefined);
  assert.deepEqual(data,actual?{content_ids:['course-2'],content_type:'product',course_id:'course-2',hsk_level:'HSK 2',currency:'IDR',value:100000}:{currency:'IDR',value:100000});
 }
});

test('SubmitApplication is anonymous and stable; only verified Lead adds contact matching and inherits the saved click',async()=>{
 const f=fixture(),cookie=cookies();
 await request(()=>recordMetaApplicationIntent(f.db,'intent-1',{parameters:{},conflicts:[],status:'declared',landingPath:'/enrollment'} as any,course),{cookie});
 await request(()=>recordMetaApplicationIntent(f.db,'intent-1',{parameters:{},conflicts:[],status:'declared',landingPath:'/enrollment'} as any,course),{cookie});
 const submit=f.event('SubmitApplication');assert.equal(f.events.size,1);assert.deepEqual(submit.custom_data,commercial);
 assert.equal(submit.user_data.em,undefined);assert.equal(submit.user_data.ph,undefined);assert.equal(submit.user_data.external_id,undefined);assert.ok(submit.user_data.fbc);
 await request(()=>recordMetaCustomer(f.db,'lead',{email,phone,isNew:true,pending:false,course,intentId:'intent-1'}));
 const lead=f.event('Lead');assert.equal(lead.user_data.fbc,submit.user_data.fbc);assert.equal(lead.user_data.fbp,submit.user_data.fbp);assert.ok(lead.user_data.em);assert.ok(lead.user_data.ph);assert.ok(lead.user_data.external_id);
});
test('a missing anonymous browser context records suppression, never invents matching contacts',async()=>{
 const f=fixture();await request(()=>recordMetaApplicationIntent(f.db,'intent-1',{parameters:{},conflicts:[],status:'declared',landingPath:'/enrollment'} as any,course),{peer:'127.0.0.1'});
 assert.equal([...f.events.values()][0].state,'suppressed');
});

test('guest contact is processable without OTP; legacy provisional contact stays suppressed',async()=>{const f=fixture();Object.assign(f.profile,{enrollmentEmailPending:true});await request(()=>recordMetaCustomer(f.db,'guest',{email,phone,isNew:true,pending:false}),{cookie:cookies()});assert.equal(f.events.size,0);f.profile.enrollmentGuestSubmission=true;await request(()=>recordMetaCustomer(f.db,'guest',{email,phone,isNew:true,pending:false}),{cookie:cookies()});await request(()=>recordMetaCustomer(f.db,'guest',{email,phone,isNew:true,pending:false}),{cookie:cookies()});assert.equal(f.events.size,1);assert.equal(f.event('Lead').user_data.em,metaContact({email}).em);assert.ok(f.event('Lead').user_data.ph);});

test('V2 delegate contact phone belongs to the explicitly labelled contact, while an unresolved identity uses browser-only Checkout',async()=>{
 const parent=fixture();await request(()=>recordMetaOrder(parent.db,'order','',{contactSubmission:true}),{cookie:cookies()});assert.equal(parent.event('InitiateCheckout').user_data.ph,metaContact({phone}).ph);
 const pending=fixture();pending.profile.identityLifecycle='pending';await request(()=>recordMetaOrder(pending.db,'order','',{contactSubmission:true}),{cookie:cookies()});const data=pending.event('InitiateCheckout').user_data;assert.ok(data.fbc&&data.fbp);assert.equal(data.em,undefined);assert.equal(data.ph,undefined);assert.equal(data.external_id,undefined);
});

function nativeEnquiry(f:ReturnType<typeof fixture>){
 const touch={source_type:'ad',source_id:'300',ctwa_clid:'NativeObservedClick',observedAt:new Date(Date.now()-60000).toISOString()};
 f.channel.source={first:{...touch},last:{...touch}};f.order.lead_id='lead';return touch;
}
test('WhatsApp-only CRM customer can create an offline order and Purchase without a website Lead snapshot',async()=>{
 const f=fixture(),origin=nativeEnquiry(f);assert.equal(f.touches.size,0);
 await request(()=>snapshotMetaAssistedOrder(f.db,'order'),{path:'/api/crm/enrollment/insert',cookie:cookies(),peer:'198.51.100.200'});
 const checkout=f.event('InitiateCheckout');assert.equal(checkout.action_source,'other');
 assert.equal(checkout.user_data.ctwa_clid,origin.ctwa_clid);assert.equal(checkout.user_data.ph,metaContact({phone}).ph);assert.equal(checkout.user_data.em,metaContact({email}).em);
 assert.equal(checkout.user_data.client_ip_address,undefined);assert.equal(checkout.user_data.client_user_agent,undefined);assert.equal(checkout.user_data.fbc,undefined);
 await queueMetaPurchase(f.db,'order','order',100000,'course-1');await snapshotMetaAssistedOrder(f.db,'order');await queueMetaPurchase(f.db,'order','order',100000,'course-1');
 const purchase=f.event('Purchase');assert.equal(purchase.action_source,'other');assert.deepEqual(purchase.user_data,checkout.user_data);
 assert.equal([...f.events.values()].filter(e=>e.event==='InitiateCheckout').length,1);assert.equal([...f.events.values()].filter(e=>e.event==='Purchase').length,1);
 assert.equal([...f.events.values()].filter(e=>e.event==='Lead'||e.event==='LeadSubmitted').length,0);
});
test('existing independent project resolves native channel evidence and freezes its own financial snapshot',async()=>{
 const f=fixture(),origin=nativeEnquiry(f);await snapshotMetaProject(f.db,'lead','legacy-project',{courseId:'course-2'});
 const first=f.matching('project:legacy-project');assert.equal(first.ctwa_clid,origin.ctwa_clid);
 f.profile.email='changed@example.invalid';f.channel.source.last.ctwa_clid='LaterClick';await snapshotMetaProject(f.db,'lead','legacy-project',{courseId:'different-course'});
 assert.deepEqual(f.matching('project:legacy-project'),first);
 await queueMetaPurchase(f.db,'project','legacy-project',100000,'course-2');const e=f.event('Purchase');assert.equal(e.user_data.em,metaContact({email}).em);assert.equal(e.custom_data.course_id,'course-2');
});
test('assisted customer confirmation uses the matching known contact phone but excludes an unobserved staff-entered phone',async()=>{
 for(const known of [phone,undefined,'+628000009999']){
  const f=fixture();nativeEnquiry(f);f.profile.whatsapp=known;
  await request(()=>recordMetaOrder(f.db,'order','',{assistedConfirmation:true}),{cookie:cookies()});
  const e=f.event('InitiateCheckout');assert.equal(e.action_source,'website');assert.equal(e.user_data.em,metaContact({email}).em);
  assert.equal(e.user_data.ph,known===phone?metaContact({phone}).ph:undefined);assert.equal(e.user_data.ctwa_clid,known===phone?'NativeObservedClick':undefined);
 }
});
test('pending, shared and known-child CRM contacts cannot use native identity for offline conversion matching',async()=>{
 for(const condition of ['pending','shared','child']){
  const f=fixture();nativeEnquiry(f);if(condition==='pending')f.profile.identityLifecycle='pending';if(condition==='shared')f.channel.conflict=true;if(condition==='child')f.profile.age=12;
  await snapshotMetaAssistedOrder(f.db,'order');await queueMetaPurchase(f.db,'order','order',100000,'course-1');
  for(const e of f.events.values()){assert.equal(e.state,'suppressed');assert.equal(e.payload,null);}
 }
});
test('a confirmed same-contact direct return retains native WhatsApp evidence without an old URL token',async()=>{
 const f=fixture();nativeEnquiry(f);
 await request(()=>recordMetaCustomer(f.db,'lead',{email,phone,isNew:true,pending:false}));
 await request(()=>recordMetaOrder(f.db,'order','',{contactSubmission:true}));
 for(const name of ['Lead','InitiateCheckout'])assert.equal(f.event(name).user_data.ctwa_clid,'NativeObservedClick');
});

test('identity resolved before full verification enriches only the new Purchase using the original customer browser',async()=>{
 const f=fixture();f.profile.identityLifecycle='pending';
 await request(()=>recordMetaCustomer(f.db,'lead',{email,phone,isNew:true,pending:true}));
 await request(()=>recordMetaOrder(f.db,'order','',{contactSubmission:true}));
 const checkout=f.event('InitiateCheckout');assert.equal(checkout.user_data.em,undefined);assert.equal(checkout.user_data.ph,undefined);
 f.profile.identityLifecycle='independent';
 await request(()=>queueMetaPurchase(f.db,'order','order',100000,'course'),{path:'/api/crm/enrollment/finance/order/receipts',cookie:'_fbc=fb.1.'+Date.now()+'.EMPLOYEE_ONLY'});
 const purchase=f.event('Purchase');assert.ok(purchase.user_data.em&&purchase.user_data.ph);assert.notEqual(purchase.user_data.fbc?.split('.').at(-1),'EMPLOYEE_ONLY');
 assert.equal(f.event('InitiateCheckout').user_data.em,undefined);assert.equal(purchase.action_source,'website');
});

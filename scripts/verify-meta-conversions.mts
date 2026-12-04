/** Explicit, authorized acceptance client. SQL must already have been applied manually.
 * No application/worker is started. Every provider request is replaced with a synthetic response.
 * Never use a business/production connection file here. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseArgs} from 'node:util';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import mysql from 'mysql2/promise';
import {readPrivateFile} from '../server/privateFile.mjs';
import {bindSql} from '../cloud/mysql/sql.mjs';
import {metaSource,metaSourceHeader,metaRetentionMs} from '../src/utils/metaConversions.ts';
import {builtInRoles} from '../src/utils/accessControl.ts';
import {recordMetaCustomer,recordMetaOrder,releaseMetaCustomer,queueMetaEvent,queueMetaPurchase,mountMetaPublic,metaRequestContext,openMetaData,snapshotMetaAssistedOrder} from '../server/portal/metaConversions.ts';
import {readMetaSettings,saveMetaSettings,metaCredentialTarget} from '../server/portal/metaConversionSettings.ts';
import {dispatchMetaConversions,maintainMetaPrivacy} from '../server/portal/metaConversionDispatch.ts';
import {credentialSlot,credentialState,credentialSource,makeCredentialVersion} from '../server/portal/integrationCredentials.ts';

const {values}=parseArgs({options:{config:{type:'string'},keyring:{type:'string'},report:{type:'string'}}});
if(!values.config||!values.keyring||!values.report)throw Error('Explicit --config, --keyring and --report paths required');
const config=JSON.parse(readPrivateFile(values.config,'meta_test_connection_permissions').toString());
assert.match(config.database,/^uper_trial_capi_acceptance_\d{14}$/);
assert.ok(config.socketPath||['127.0.0.1','localhost'].includes(config.host));
process.env.PORTAL_ENV='dev';process.env.PORTAL_CREDENTIAL_KEYRING_FILE=resolve(values.keyring);
process.env.PORTAL_DATABASE_DRIVER='mysql';process.env.TRIAL_DATASET='synthetic';process.env.PLATFORM_MODE='local';
process.env.APP_ENV='local';process.env.PORTAL_DEPLOYMENT='local-dev';
process.env.MYSQL_TRIAL_SOCKET=config.socketPath??'';
process.env.MYSQL_TRIAL_URL=`mysql://${encodeURIComponent(config.user)}:${encodeURIComponent(config.password)}@localhost/${config.database}`;
const runtime=await import('../cloud/mysql/runtime.mjs');
const pool=runtime.pool,db=pool;
const tx=<T>(work:(db:any)=>Promise<T>)=>runtime.tx(work,{isolation:'READ COMMITTED'}) as Promise<T>;
const sendMeta=(options:any)=>dispatchMetaConversions({transaction:tx,environment:'dev',clock:new Date(Date.now()+1000),...options});
const cases:string[]=[];
const check=async(name:string,work:()=>Promise<void>)=>{await work();cases.push(name);console.log('PASS '+name);};
const eventCount=async(event:string,key:string)=>Number((await db.query('SELECT COUNT(*) AS n FROM meta_conversion_events WHERE event_name=:p1 AND business_key=:p2',[event,key])).rows[0].n);
const routes=new Map<string,Function>();
const app={get:(path:string,handler:Function)=>routes.set('GET '+path,handler),post:(path:string,handler:Function)=>routes.set('POST '+path,handler)};
mountMetaPublic(app as any,{pool:db,tx,wrap:fn=>fn});
const source=metaSource('meta_campaign_id=100&meta_adset_id=200&meta_ad_id=300&utm_source=ig&utm_medium=paid_social','/enrollment');
function request(cookie='',body:any={},method='POST',path='/api/portal/register'){
  const headers:Record<string,string>={cookie,host:'localhost:3000',origin:'http://localhost:3000','content-type':'application/json','user-agent':'Synthetic CAPI acceptance browser','x-marketing-source':metaSourceHeader(source),'x-marketing-first-source':metaSourceHeader(source)};
  return {headers,body,method,path,protocol:'http',secure:false,socket:{remoteAddress:'127.0.0.1'},get:(key:string)=>headers[key.toLowerCase()],is:()=>true};
}
function inRequest<T>(q:any,work:()=>Promise<T>){return new Promise<T>((resolve,reject)=>metaRequestContext(q,{} as any,()=>{void work().then(resolve,reject);}));}
async function choice(cookie:string,value:string){
  let nextCookie=cookie,result:any;
  const q=request(cookie,{choice:value,policyVersion:'2026-12-03'},'POST','/api/portal/marketing/consent');
  const response={set:()=>response,cookie:(name:string,token:string)=>{nextCookie=name+'='+token;return response;},json:(data:any)=>{result=data;return response;}};
  await routes.get('POST /api/portal/marketing/consent')!(q,response);assert.equal(result.choice,value);return nextCookie;
}
async function addLead(id:string,email:string,pending=false){
  await db.query('INSERT INTO portal_leads(id,profile) VALUES(:p1,:p2)',[id,{id,fullName:'Fictional test contact',email,owner:'sales',team:'sales',currentStage:'progress:proposal',tier:'Warm',submittedAt:new Date().toISOString(),identityLifecycle:pending?'pending':'independent'}]);
}
let nativePool:any;
try{
  const identity=(await db.query('SELECT DATABASE() AS name,@@socket AS socket')).rows[0];assert.equal(identity.name,config.database);assert.equal(identity.socket,config.socketPath);
  await check('manual SQL initialized four tables; repeated application kept one audit and delivery disabled',async()=>{
    const tables=(await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name LIKE 'meta_conversion_%'")).rows;assert.equal(tables.length,4);
    assert.equal(Number((await db.query("SELECT COUNT(*) AS n FROM portal_audit WHERE action='schema.meta_conversions_v1'")).rows[0].n),1);
    assert.ok(!(await readMetaSettings(db)).enabled);
  });
  await check('manual SQL refuses a wrong database/environment and incompatible pre-existing columns',async()=>{
    const sql=fs.readFileSync(new URL('../releases/v20261203071737/dev/sql/full.sql',import.meta.url),'utf8');
    const connection=await mysql.createConnection(config);
    try{
      await connection.query("SET @uper_expected_database='not_the_target',@uper_expected_environment='dev'");await assert.rejects(()=>connection.query(sql));
      await connection.query("SET @uper_expected_database=?,@uper_expected_environment='test'",[config.database]);await assert.rejects(()=>connection.query(sql));
      await connection.query("SET @uper_expected_database=?,@uper_expected_environment='dev'",[config.database]);
      await connection.query('ALTER TABLE meta_conversion_events MODIFY reason VARCHAR(65) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL');
      try{await assert.rejects(()=>connection.query(sql));}finally{await connection.query('ALTER TABLE meta_conversion_events MODIFY reason VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL');}
      await connection.query(sql);assert.equal(Number((await db.query("SELECT COUNT(*) AS n FROM portal_audit WHERE action='schema.meta_conversions_v1'")).rows[0].n),1);
    }finally{await connection.end();}
  });
  const settings=await readMetaSettings(db);await tx(c=>saveMetaSettings(c,{...settings,enabled:true,mode:'simulation',datasetId:'1234567890'},'dev'));
  let cookie=await choice('','accepted');
  await check('first contact produces one Lead; repeated business submission preserves first source',async()=>{
    await addLead('capi-lead','actor@example.invalid');
    await inRequest(request(cookie),()=>tx(c=>recordMetaCustomer(c,'capi-lead',{email:'actor@example.invalid',isNew:true,pending:false})));
    await inRequest(request(cookie),()=>tx(c=>recordMetaCustomer(c,'capi-lead',{email:'actor@example.invalid',isNew:false,pending:false})));
    assert.equal(await eventCount('Lead','lead:capi-lead'),1);assert.equal((await db.query("SELECT state FROM meta_conversion_events WHERE business_key='lead:capi-lead'")).rows[0].state,'pending');
    const touch=(await db.query("SELECT * FROM meta_conversion_touches WHERE business_kind='lead' AND business_id='capi-lead'")).rows[0];assert.equal(touch.first_source.parameters.meta_ad_id,'300');assert.equal(touch.last_source.status,'reported');
  });
  await check('same browser cannot apply the first contact consent to a different contact',async()=>{
    await addLead('capi-other','someone-else@example.invalid');
    await inRequest(request(cookie),()=>tx(c=>recordMetaCustomer(c,'capi-other',{email:'someone-else@example.invalid',isNew:true,pending:false})));
    const event=(await db.query("SELECT state,payload,reason FROM meta_conversion_events WHERE business_key='lead:capi-other'")).rows[0];assert.equal(event.state,'suppressed');assert.equal(event.payload,null);
  });
  await check('pending identity waits for activation and releases only one Lead',async()=>{
    const pendingCookie=await choice('','accepted');await addLead('capi-pending','pending@example.invalid',true);
    await inRequest(request(pendingCookie),()=>tx(c=>recordMetaCustomer(c,'capi-pending',{email:'pending@example.invalid',isNew:true,pending:true})));
    assert.equal(await eventCount('Lead','lead:capi-pending'),0);
    await tx(c=>releaseMetaCustomer(c,'capi-pending'));await tx(c=>releaseMetaCustomer(c,'capi-pending'));assert.equal(await eventCount('Lead','lead:capi-pending'),1);
  });
  await check('a rolled-back business transaction leaves no contact touch or conversion',async()=>{
    await assert.rejects(()=>inRequest(request(cookie),()=>tx(async c=>{
      await c.query('INSERT INTO portal_leads(id,profile) VALUES(:p1,:p2)',['capi-rollback',{id:'capi-rollback'}]);
      await recordMetaCustomer(c,'capi-rollback',{email:'actor@example.invalid',isNew:true,pending:false});throw Error('intentional rollback');
    })),/intentional rollback/);
    assert.equal(Number((await db.query("SELECT COUNT(*) AS n FROM portal_leads WHERE id='capi-rollback'")).rows[0].n),0);assert.equal(await eventCount('Lead','lead:capi-rollback'),0);
  });
  await check('real enrollment payment transition queues Purchase only at first full verification',async()=>{
    const {updateEnrollmentPayment}=await import('../server/portal/enrollmentPaymentCredits.ts');
    nativePool=(await import('../server/portal/store.ts')).pool;
    const now=new Date(),data={level:'HSK 1',format:'standard',teacherType:'local',timeZone:'Asia/Jakarta',minimumPaid:10,firstLesson:new Date(now.getTime()+7*86400000).toISOString(),period:'weekday-evening',sessions:23,minutes:45,schedule:'Tue, Thu 20:00–20:45',name:'Fictional class'};
    await db.query("INSERT INTO enrollment_classes(id,revision,state,course_id,first_lesson_at,enrollment_closes_at,data,updated_at) VALUES('capi-class',1,'published','capi-course',:p1,:p2,:p3,UTC_TIMESTAMP(6))",[new Date(now.getTime()+7*86400000),new Date(now.getTime()+2*86400000),data]);
    await db.query("INSERT INTO enrollment_orders(id,class_id,email,request_id,fingerprint,state,price,payment_due_at,created_at,data) VALUES('capi-order','capi-class','actor@example.invalid','capi-order-request','capi-fingerprint','awaiting_payment',920000,:p1,UTC_TIMESTAMP(6),:p2)",[new Date(now.getTime()+86400000),{name:'Fictional learner',phone:'+6281234567890'}]);
    await db.query("INSERT INTO enrollment_customer_records(kind,record_id,lead_id,created_at) VALUES('order','capi-order','capi-lead',UTC_TIMESTAMP(6))");
    await inRequest(request(cookie),()=>tx(c=>recordMetaOrder(c,'capi-order','meta_campaign_id=100&meta_adset_id=200&meta_ad_id=300&utm_source=ig')));
    assert.equal(await eventCount('InitiateCheckout','order:capi-order'),1);
    const cohort={id:'capi-class',course_id:'capi-course',state:'published',data};
    let order=(await db.query("SELECT * FROM enrollment_orders WHERE id='capi-order'")).rows[0];
    await tx(c=>updateEnrollmentPayment(c,{order,cohort},500000,'partial'));assert.equal(await eventCount('Purchase','order:capi-order'),0);
    order=(await db.query("SELECT * FROM enrollment_orders WHERE id='capi-order'")).rows[0];
    await tx(c=>updateEnrollmentPayment(c,{order,cohort},1000000,'paid'));assert.equal(await eventCount('Purchase','order:capi-order'),1);
    const purchase=(await db.query("SELECT id,state,payload FROM meta_conversion_events WHERE event_name='Purchase' AND business_key='order:capi-order'")).rows[0];assert.equal(purchase.state,'pending');assert.equal(JSON.parse(openMetaData('dev',purchase.id,purchase.payload).event).custom_data.value,920000);
    await tx(c=>updateEnrollmentPayment(c,{order,cohort},1000000,'paid'));assert.equal(await eventCount('Purchase','order:capi-order'),1);
  });
  await check('real CRM financial commands preserve partial balance and queue one full-value Purchase',async()=>{
    for(const role of ['sales','finance'])await db.query('INSERT INTO access_roles(id,config) VALUES(:p1,:p2)',[role,builtInRoles[role as 'sales'|'finance']]);
    for(const role of ['sales','finance'])await db.query("INSERT INTO crm_users(id,login_id,display_name,password_hash,roles,teams) VALUES(:p1,:p1,:p1,'synthetic',:p2,'[]')",[role,JSON.stringify([role])]);
    await db.query("INSERT INTO crm_courses(id,revision,value) VALUES('capi-crm-course',1,:p1)",[{name:'Fictional HSK course',sessions:23,price:1000000,active:true,maxDiscountBps:0,maxDiscountAmount:null,history:[]}]);
    const {enrollCourse}=await import('../server/portal/courseCatalog.ts'),{savePayment}=await import('../server/portal/payments.ts');
    const project=await tx(c=>enrollCourse(c,'capi-lead','sales',{courseId:'capi-crm-course',courseRevision:1,discountMode:'none',discountValue:'',confirmed:true},{reason:'Fictional enrollment evidence'},randomUUID()));
    const receipt=(revision:number,amount:number)=>({action:'receive',revision,requestId:randomUUID(),projectId:project.projectId,amount,receivedAt:new Date(Date.now()-60000).toISOString(),method:'bank_transfer',provider:'BCA',account:'SYNTHETIC-ACCOUNT',reference:randomUUID(),evidence:'Fictional bank verification'});
    await tx(c=>savePayment(c,'capi-lead','finance',receipt(1,500000)));assert.equal(await eventCount('Purchase','project:'+project.projectId),0);
    const full=receipt(2,500000);await tx(c=>savePayment(c,'capi-lead','finance',full));await tx(c=>savePayment(c,'capi-lead','finance',full));assert.equal(await eventCount('Purchase','project:'+project.projectId),1);
    await tx(c=>queueMetaPurchase(c,'project',project.projectId,1000000,'capi-crm-course'));assert.equal(await eventCount('Purchase','project:'+project.projectId),1);
    await tx(c=>savePayment(c,'capi-lead','finance',{...receipt(3,100000),action:'refund'}));
    await tx(c=>savePayment(c,'capi-lead','finance',receipt(4,100000)));
    assert.equal(await eventCount('Purchase','project:'+project.projectId),1);
  });
  await check('assisted orders retain customer consent and source; manual channels and linked sales do not fabricate website purchases',async()=>{
    await db.query("INSERT INTO enrollment_orders(id,class_id,email,request_id,fingerprint,state,price,payment_due_at,created_at,data) SELECT 'capi-staff-order',class_id,email,'capi-staff-request',fingerprint,state,price,payment_due_at,created_at,data FROM enrollment_orders WHERE id='capi-order'");
    await db.query("INSERT INTO enrollment_customer_records(kind,record_id,lead_id,created_at) VALUES('order','capi-staff-order','capi-lead',UTC_TIMESTAMP(6))");
    await inRequest(request('employee-cookie',{},'POST','/api/admin/enrollment/orders'),()=>tx(c=>snapshotMetaAssistedOrder(c,'capi-staff-order')));
    const original=(await db.query("SELECT * FROM meta_conversion_touches WHERE business_kind='lead' AND business_id='capi-lead'")).rows[0];
    const assisted=(await db.query("SELECT * FROM meta_conversion_touches WHERE business_kind='order' AND business_id='capi-staff-order'")).rows[0];
    assert.deepEqual(assisted.first_source,original.first_source);assert.equal(assisted.consent_id,original.consent_id);
    assert.deepEqual(openMetaData('dev',assisted.id,assisted.payload),openMetaData('dev',original.id,original.payload));
    assert.equal(await eventCount('InitiateCheckout','order:capi-staff-order'),0);
    await tx(c=>queueMetaPurchase(c,'order','capi-staff-order',920000,'capi-course'));
    await tx(c=>queueMetaPurchase(c,'project','explicitly-linked-project',920000,'capi-course',new Date(),'capi-staff-order'));
    const events=(await db.query("SELECT * FROM meta_conversion_events WHERE event_name='Purchase' AND business_key='order:capi-staff-order'")).rows;assert.equal(events.length,1);
    const payload=JSON.parse(openMetaData('dev',events[0].id,events[0].payload).event);assert.equal(payload.action_source,'other');assert.equal(payload.event_source_url,undefined);
  });
  await check('concurrent inserts of the same conversion are deduplicated by MySQL',async()=>{
    const touch=(await db.query("SELECT * FROM meta_conversion_touches WHERE business_kind='lead' AND business_id='capi-lead'")).rows[0];
    await Promise.all([tx(c=>queueMetaEvent(c,'Purchase','project:concurrent',touch,{amount:1000000,actionSource:'other'})),tx(c=>queueMetaEvent(c,'Purchase','project:concurrent',touch,{amount:1000000,actionSource:'other'}))]);
    assert.equal(await eventCount('Purchase','project:concurrent'),1);
  });
  await check('concurrent dispatchers claim one event and simulation never performs external IO',async()=>{
    await db.query("UPDATE meta_conversion_events SET state='cancelled',payload=NULL WHERE business_key<>'project:concurrent'");let calls=0;
    await Promise.all([sendMeta({request:async()=>{calls++;throw Error('must not send');}}),sendMeta({request:async()=>{calls++;throw Error('must not send');}})]);
    assert.equal(calls,0);const event=(await db.query("SELECT state,attempts FROM meta_conversion_events WHERE business_key='project:concurrent'")).rows[0];assert.equal(event.state,'simulated');assert.equal(event.attempts,1);
  });
  await check('withdrawal clears matching data, cancels queued events, and does not delete business records',async()=>{
    const touch=(await db.query("SELECT * FROM meta_conversion_touches WHERE business_kind='lead' AND business_id='capi-lead'")).rows[0];await tx(c=>queueMetaEvent(c,'Purchase','project:withdrawal',touch,{amount:1000000,actionSource:'other'}));
    cookie=await choice(cookie,'revoked');const event=(await db.query("SELECT state,payload FROM meta_conversion_events WHERE business_key='project:withdrawal'")).rows[0];assert.equal(event.state,'cancelled');assert.equal(event.payload,null);
    assert.equal((await db.query("SELECT payload FROM meta_conversion_touches WHERE business_kind='lead' AND business_id='capi-lead'")).rows[0].payload,null);
    assert.equal(Number((await db.query("SELECT COUNT(*) AS n FROM enrollment_orders WHERE id='capi-order'")).rows[0].n),1);
  });
  const networkCookie=await choice('','accepted');await addLead('capi-network','network@example.invalid');
  await inRequest(request(networkCookie),()=>tx(c=>recordMetaCustomer(c,'capi-network',{email:'network@example.invalid',isNew:true,pending:false})));
  const networkTouch=(await db.query("SELECT * FROM meta_conversion_touches WHERE business_kind='lead' AND business_id='capi-network'")).rows[0];
  const current=await readMetaSettings(db),slot=credentialSlot('meta-capi','default','dev');
  await db.query('INSERT INTO integration_credentials(environment,kind,resource,state) VALUES(:p1,:p2,:p3,:p4)',
    ['dev','meta-capi','default',{managed:true,revision:1,active:makeCredentialVersion(slot,metaCredentialTarget(current.datasetId),{key:'synthetic-event-token'})}]);
  await tx(c=>saveMetaSettings(c,{...current,mode:'test_events',testEventCode:'FICTIONAL_TEST'},'dev'));
  await check('definite API rejection retries with the original ID/time; API acceptance is separate from attribution',async()=>{
    await tx(c=>queueMetaEvent(c,'Purchase','project:retry',networkTouch,{amount:1000000,actionSource:'other'}));
    const sent:any[]=[];let count=0;const send:typeof fetch=async(_url,init)=>{
      sent.push(JSON.parse(String(init?.body)));count++;return count===1?new Response(JSON.stringify({error:{code:4}}),{status:429}):new Response(JSON.stringify({events_received:1}));
    };
    assert.equal(await sendMeta({request:send}),'pending');
    assert.equal(await sendMeta({request:send,clock:new Date(Date.now()+120000)}),'accepted');
    assert.equal(sent.length,2);assert.equal(sent[0].test_event_code,'FICTIONAL_TEST');assert.equal(sent[0].data[0].event_id,sent[1].data[0].event_id);assert.equal(sent[0].data[0].event_time,sent[1].data[0].event_time);
  });
  await check('network timeout is unknown and is never automatically replayed',async()=>{
    await tx(c=>queueMetaEvent(c,'Purchase','project:timeout',networkTouch,{amount:1000000,actionSource:'other'}));let calls=0;
    const send:typeof fetch=async()=>{calls++;throw Error('synthetic network timeout');};
    assert.equal(await sendMeta({request:send}),'unknown');
    await sendMeta({request:send,clock:new Date(Date.now()+120000)});assert.equal(calls,1);
  });
  await check('expired credentials stop delivery without an automatic repeat',async()=>{
    await tx(c=>queueMetaEvent(c,'Purchase','project:unauthorized',networkTouch,{amount:1000000,actionSource:'other'}));let calls=0;
    const send:typeof fetch=async()=>{calls++;return new Response(JSON.stringify({error:{code:190}}),{status:401});};
    assert.equal(await sendMeta({request:send}),'rejected');await sendMeta({request:send});assert.equal(calls,1);
  });
  await check('an interrupted sending process becomes unknown without replay',async()=>{
    await tx(c=>queueMetaEvent(c,'Purchase','project:interrupted',networkTouch,{amount:1000000,actionSource:'other'}));
    const attempt=randomUUID();await db.query("UPDATE meta_conversion_events SET state='sending',claimed_at=:p1,attempt_id=:p2,attempts=1 WHERE business_key='project:interrupted'",[new Date(Date.now()-120000),attempt]);
    await db.query("INSERT INTO meta_conversion_attempts(environment,id,event_id,started_at,outcome) SELECT environment,:p1,id,:p2,'sending' FROM meta_conversion_events WHERE business_key='project:interrupted'",[attempt,new Date(Date.now()-120000)]);
    let calls=0;await sendMeta({request:async()=>{calls++;throw Error('must not send');}});assert.equal(calls,0);
    assert.equal((await db.query("SELECT state FROM meta_conversion_events WHERE business_key='project:interrupted'")).rows[0].state,'unknown');
  });
  await check('disabling and re-enabling cancels old generations without backfill',async()=>{
    await tx(c=>queueMetaEvent(c,'Purchase','project:old-generation',networkTouch,{amount:1000000,actionSource:'other'}));
    const old=await readMetaSettings(db),off=await tx(c=>saveMetaSettings(c,{...old,enabled:false},'dev'));await tx(c=>saveMetaSettings(c,{...off,enabled:true},'dev'));
    assert.equal((await db.query("SELECT state FROM meta_conversion_events WHERE business_key='project:old-generation'")).rows[0].state,'cancelled');
    let calls=0;await sendMeta({request:async()=>{calls++;throw Error('must not send');}});assert.equal(calls,0);
  });
  await check('admin diagnostics enforce login, role and origin, and settings writes have idempotent receipts',async()=>{
    const {mountIntegrationCredentials}=await import('../server/portal/integrationCredentialAdmin.ts');
    const admin={id:'fixture-admin',roles:['access_admin'],permissions:['access.read','access.users','access.roles','access.sessions','access.audit'],teams:[],scope:'all' as const,active:true};
    mountIntegrationCredentials(app as any,{pool:db,tx,authenticate:async(q:any)=>q.headers['x-fixture-user']==='admin'?admin:q.headers['x-fixture-user']==='sales'?{...admin,id:'sales',roles:['sales'],permissions:['crm.read']}:null});
    const invoke=(method:string,path:string,user?:string,body?:any,query?:any,origin=true)=>new Promise<{status:number;data:any}>((resolve,reject)=>{
      const q:any=request('',body??{},method,path);q.query=query??{};q.params={};q.headers['x-fixture-user']=user||'';if(!origin)delete q.headers.origin;
      const timer=setTimeout(()=>reject(Error('handler did not respond')),5000);let status=200;
      const r:any={set:()=>r,status:(code:number)=>{status=code;return r;},json:(data:any)=>{clearTimeout(timer);resolve({status,data});return r;}};
      try{routes.get(method+' '+path)!(q,r);}catch(error){clearTimeout(timer);reject(error);}
    });
    const path='/api/admin/integration-credentials/meta-conversions';assert.equal((await invoke('GET',path)).status,401);assert.equal((await invoke('GET',path,'sales')).status,403);
    const state=await invoke('GET',path,'admin');assert.equal(state.status,200);assert.ok(!JSON.stringify(state.data).includes('synthetic-event-token'));assert.ok(!JSON.stringify(state.data.events).includes('payload'));
    const requestId=randomUUID(),body={requestId,settings:{...state.data.settings,enabled:false}};
    assert.equal((await invoke('POST',path,'admin',body,undefined,false)).status,403);
    const first=await invoke('POST',path,'admin',body),second=await invoke('POST',path,'admin',body);assert.equal(first.status,200);assert.deepEqual(first.data,second.data);
    assert.equal((await invoke('GET',path+'/result','admin',undefined,{id:requestId})).data.saved,true);
  });
  await check('real credential transactions require target confirmation, encrypt accepted uploads and preserve keys on unknown results',async()=>{
    const {mountIntegrationCredentials}=await import('../server/portal/integrationCredentialAdmin.ts');
    const admin={id:'fixture-admin',roles:['access_admin'],permissions:['access.read','access.users','access.roles','access.sessions','access.audit'],teams:[],scope:'all' as const,active:true};
    let uploads=0,timeout=false,changeTarget=false;
    mountIntegrationCredentials(app as any,{pool:db,tx,authenticate:async(q:any)=>q.headers['x-fixture-user']==='admin'?admin:null,metaRequest:async(_url,init)=>{
      if(init?.method==='GET')return new Response(JSON.stringify({error:{code:100}}),{status:400});
      uploads++;assert.equal(JSON.parse(String(init?.body)).data[0].event_name,'UPERConnectionCheck');
      if(timeout)throw Error('synthetic timeout');
      if(changeTarget)await tx(async c=>saveMetaSettings(c,{...await readMetaSettings(c),testEventCode:'CHANGED'},'dev'));
      return new Response(JSON.stringify({events_received:1}));
    }});
    const route='/api/admin/integration-credentials/:kind/:resource';
    const invoke=(method:string,body:any={},id?:string)=>new Promise<{status:number;data:any}>((resolve,reject)=>{
      const q:any=request('',body,method,route);q.params={kind:'meta-capi',resource:'default',id};q.headers['x-fixture-user']='admin';
      let status=200;const timer=setTimeout(()=>reject(Error('credential handler did not respond')),10000);
      const r:any={set:()=>r,status:(value:number)=>{status=value;return r;},json:(data:any)=>{clearTimeout(timer);resolve({status,data});return r;}};
      routes.get(method+' '+route+(id?'/results/:id':''))!(q,r);
    });
    const input=async()=>{const settings=await readMetaSettings(db);return {action:'set',revision:(await credentialState(db,slot)).revision,requestId:randomUUID(),confirmed:true,targetContext:[settings.datasetId,settings.testEventCode,'dev'],values:{key:'new-synthetic-credential'}};};
    const currentKey=async()=>credentialSource(await credentialState(db,slot),slot,metaCredentialTarget((await readMetaSettings(db)).datasetId),()=>undefined).value?.key;
    const first=await input();assert.equal((await invoke('POST',{...first,confirmed:false})).status,403);
    assert.equal((await invoke('POST',{...first,targetContext:['9999999999','WRONG','dev']})).status,403);assert.equal(uploads,0);
    const accepted=await invoke('POST',first);assert.equal(accepted.data.outcome,'verified');assert.equal(uploads,1);
    assert.equal(await currentKey(),'new-synthetic-credential');
    assert.deepEqual((await invoke('POST',first)).data,accepted.data);assert.equal(uploads,1);
    const read=await invoke('GET');assert.equal(read.data.metaCapi.metadataRead,'permission_denied');assert.doesNotMatch(JSON.stringify(read),/new-synthetic-credential|sealed/);
    assert.equal((await invoke('GET',{},first.requestId)).data.state,'committed');
    const raw=(await db.query("SELECT state FROM integration_credentials WHERE environment='dev' AND kind='meta-capi' AND resource='default'")).rows[0].state;
    assert.doesNotMatch(JSON.stringify(raw),/new-synthetic-credential/);assert.ok(raw.active.sealed);
    timeout=true;const unknown=await input(),result=await invoke('POST',unknown);assert.equal(result.data.diagnostic.kind,'capi_result_unknown');
    assert.equal(await currentKey(),'new-synthetic-credential');assert.deepEqual((await invoke('POST',unknown)).data,result.data);assert.equal(uploads,2);
    timeout=false;changeTarget=true;const interrupted=await input();assert.equal((await invoke('POST',interrupted)).status,503);
    assert.equal((await invoke('GET',{},interrupted.requestId)).data.state,'unconfirmed');assert.equal(await currentKey(),'new-synthetic-credential');
    assert.equal((await invoke('POST',interrupted)).data.diagnostic.kind,'capi_result_unknown');assert.equal(uploads,3);
    const receipt=(await db.query('SELECT result FROM access_operations WHERE actor_id=:p1 AND operation_id=:p2',[admin.id,'integration:'+interrupted.requestId])).rows[0].result;
    assert.ok(receipt.probeClaim);assert.equal(receipt.diagnostic.kind,'capi_result_unknown');
    const settings=await readMetaSettings(db);assert.equal(settings.enabled,false);
    await tx(c=>saveMetaSettings(c,{...settings,testEventCode:'FICTIONAL_TEST'},'dev'));
  });
  await check('concurrent financial queuing and consent withdrawal keep a consistent lock order',async()=>{
    const sameActor=await choice('','accepted');
    await inRequest(request(sameActor),()=>tx(c=>recordMetaOrder(c,'capi-order','meta_ad_id=300')));
    await Promise.all([tx(c=>queueMetaPurchase(c,'order','capi-order',920000,'capi-course')),choice(sameActor,'revoked')]);
    const touch=(await db.query("SELECT payload,consent_id FROM meta_conversion_touches WHERE business_kind='order' AND business_id='capi-order'")).rows[0];assert.equal(touch.payload,null);assert.equal(touch.consent_id,null);
    assert.equal(await eventCount('Purchase','order:capi-order'),1);
  });
  await check('180-day cleanup removes matching material while preserving audit and financial facts',async()=>{
    await tx(c=>maintainMetaPrivacy(c,'dev',new Date(Date.now()+metaRetentionMs+1000)));
    assert.equal(Number((await db.query('SELECT COUNT(*) AS n FROM meta_conversion_consents WHERE payload IS NOT NULL OR actor_key IS NOT NULL')).rows[0].n),0);
    assert.equal(Number((await db.query('SELECT COUNT(*) AS n FROM meta_conversion_touches WHERE payload IS NOT NULL')).rows[0].n),0);
    assert.equal(Number((await db.query("SELECT COUNT(*) AS n FROM enrollment_orders WHERE id='capi-order'")).rows[0].n),1);
  });
  fs.writeFileSync(values.report,JSON.stringify({platform:process.platform,database:config.database,passed:cases.length,cases,externalRequests:0,at:new Date().toISOString()},null,2),{mode:0o600});
  console.log(JSON.stringify({passed:cases.length,externalRequests:0}));
}finally{await pool.end();}

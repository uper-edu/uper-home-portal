import test,{after,before} from 'node:test';
import assert from 'node:assert/strict';import express from 'express';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {randomUUID} from 'node:crypto';
import {createElement} from 'react';import {renderToStaticMarkup} from 'react-dom/server';
import {emptyMetaSettings,parseMetaBrowserView} from '../src/utils/metaConversions.ts';
import {recordMetaBrowserEvent,metaRequestContext,mountMetaPublic,openMetaData} from '../server/portal/metaConversions.ts';
import {dispatchMetaConversions} from '../server/portal/metaConversionDispatch.ts';
import {mountIntegrationCredentials} from '../server/portal/integrationCredentialAdmin.ts';
import {makeCredentialVersion,credentialSlot} from '../server/portal/integrationCredentials.ts';
import {metaCredentialTarget} from '../server/portal/metaConversionSettings.ts';
import {ignoreServerRenderStyles} from './helpers/serverRenderStyles.ts';

ignoreServerRenderStyles();
const {MetaConversionDiagnostics} = await import('../src/components/MetaConversionsPanel.tsx');
await import('./helpers/mockPortalDatabase.mjs');
const saved={env:process.env.PORTAL_ENV,ring:process.env.PORTAL_CREDENTIAL_KEYRING_FILE};let directory:string;
before(()=>{directory=mkdtempSync(join(tmpdir(),'uper-meta-views-'));const ring=join(directory,'keys.json');writeFileSync(ring,JSON.stringify({environment:'dev',active:'fixture',keys:{fixture:'d'.repeat(64)}}),{mode:0o600});process.env.PORTAL_ENV='dev';process.env.PORTAL_CREDENTIAL_KEYRING_FILE=ring;});
after(()=>{for(const [key,value] of [['PORTAL_ENV',saved.env],['PORTAL_CREDENTIAL_KEYRING_FILE',saved.ring]])if(value===undefined)delete process.env[key!];else process.env[key!]=value;rmSync(directory,{recursive:true,force:true});});
const viewId=()=>randomUUID();
const cookies=()=>`_fbp=fb.1.${Date.now()-1000}.1234567890; _fbc=fb.1.${Date.now()-1000}.FixtureClick`;
function fixture(){
 const settings={...emptyMetaSettings(),revision:1,enabled:true,mode:'test_events' as const,generation:'generation-1',enabledAt:new Date().toISOString(),datasetId:'1234567890',testEventCode:'TEST_FIXTURE'};
 const events=new Map<string,any>(),attempts:any[]=[],audit:any[]=[],queries:string[]=[];let classes:any[]=[];
 const credential={managed:true,revision:1,active:makeCredentialVersion(credentialSlot('meta-capi','default'),metaCredentialTarget(settings.datasetId),{key:'synthetic-token'})};
 const db={query:async(sql:string,p:any[]=[])=>{
  queries.push(sql);let rows:any[]=[];
  if(sql.startsWith('SELECT value FROM portal_settings'))rows=p[0]==='meta_conversions_v1:dev'?[{value:settings}]:[];
  else if(sql.includes('SELECT e.id,e.revision,e.state'))rows=classes;
  else if(sql.startsWith('INSERT INTO meta_conversion_events')){if(!events.has(p[1]))events.set(p[1],{id:p[1],event_name:p[2],business_key:p[3],touch_id:p[4],consent_id:p[5],generation:p[6],dataset_id:p[7],mode:p[8],occurred_at:p[9],state:p[10],reason:p[11],payload:p[12],created_at:new Date(),next_at:new Date(),attempts:0});}
  else if(sql.startsWith('SELECT MIN(started_at)'))rows=[{started_at:attempts[0]?.started_at??new Date()}];
  else if(sql.startsWith('SELECT state FROM integration_credentials'))rows=[{state:credential}];
  else if(sql.startsWith('SELECT id FROM meta_conversion_events FORCE')||sql.startsWith('SELECT id,attempt_id FROM meta_conversion_events FORCE'))rows=[];
  else if(sql.includes("whatsappMatchingExpiresAt"))rows=[];
  else if(sql.startsWith('SELECT * FROM meta_conversion_events'))rows=[...events.values()].filter(e=>e.state==='pending');
  else if(sql.startsWith('SELECT state,attempt_id FROM meta_conversion_events'))rows=events.has(p[1])?[events.get(p[1])]:[];
  else if(sql.startsWith("UPDATE meta_conversion_events SET state='sending'")){const e=events.get(p[1]);Object.assign(e,{state:'sending',claimed_at:p[2],attempt_id:p[3],attempts:e.attempts+1});}
  else if(sql.startsWith('INSERT INTO meta_conversion_attempts'))attempts.push({id:p[1],started_at:p[3]});
  else if(sql.startsWith('UPDATE meta_conversion_events SET state=:p3'))Object.assign(events.get(p[1]),{state:p[2],reason:p[3],next_at:p[4],payload:p[5]});
  else if(sql.startsWith('UPDATE meta_conversion_attempts SET finished_at'))Object.assign(attempts.find(a=>a.id===p[1]),{outcome:p[3],http_status:p[4],reason:p[5]});
  else if(sql==='INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)')audit.push({actor:p[0],action:p[1],data:p[2]});
  else if(!sql.startsWith('UPDATE meta_conversion_'))throw Error('Unexpected query: '+sql);
  return {rows};
 }};
 return {db,settings,events,attempts,audit,queries,classes:(rows:any[])=>{classes=rows;},payload:(id:string)=>JSON.parse(openMetaData('dev',id,events.get(id).payload).event)};
}
function request(work:()=>Promise<unknown>,options:{path?:string;peer?:string;cookie?:string}={}){
 const app=express();app.set('trust proxy',()=>false);
 const req=Object.assign(Object.create(express.request),{app,url:options.path??'/api/portal/marketing/view',headers:{'user-agent':'Fixture customer browser',cookie:options.cookie??''},socket:{remoteAddress:options.peer??'198.51.100.8'}});
 return new Promise((resolve,reject)=>metaRequestContext(req,{}as any,()=>{work().then(resolve,reject);}));
}
function endpoint(f:ReturnType<typeof fixture>){
 const handlers=new Map<string,Function>();
 mountMetaPublic({get:(p:string,h:Function)=>handlers.set('GET '+p,h),post:(p:string,h:Function)=>handlers.set('POST '+p,h)} as any,{pool:f.db as any,tx:(work:any)=>work(f.db),wrap:(fn:any)=>fn});
 const send=(body:unknown,ip='198.51.100.8')=>new Promise<{status:number;body:any;ended:boolean}>((resolve,reject)=>{
  let status=200,payload:any,ended=false;const r={set:()=>r,status:(value:number)=>{status=value;return r;},json:(data:any)=>{payload=data;return r;},end:()=>{ended=true;return r;}};
  void handlers.get('POST /api/portal/marketing/view')!({body,ip},r).then(()=>resolve({status,body:payload,ended}),reject);
 });
 return {send};
}
const pageView=(id=viewId(),path='/')=>({eventId:id,event:'PageView',path});

test('only well-formed public views are accepted from the browser',()=>{
 const id=viewId();
 for(const path of ['/','/chat','/enrollment','/hsk','/hsk/1','/hsk/4','/enrollment/class_A-1'])assert.deepEqual(parseMetaBrowserView({eventId:id,event:'PageView',path}),{eventId:id,event:'PageView',path},path);
 assert.deepEqual(parseMetaBrowserView({eventId:id,event:'ViewContent',path:'/enrollment/class_A-1',classId:'class_A-1'}),{eventId:id,event:'ViewContent',path:'/enrollment/class_A-1',classId:'class_A-1'});
 const rejected:unknown[]=[undefined,null,'',7,true,[],{},'{"eventId":"x"}',
  ...[{eventId:id,event:'PageView'},{eventId:id,event:'PageView',path:'/enrollment/mine'},{eventId:id,event:'PageView',path:'/enrollment/payment'},
     {eventId:id,event:'PageView',path:'/enrollment/assist'},{eventId:id,event:'PageView',path:'/enrollment/help'},{eventId:id,event:'PageView',path:'/enrollment/recover'},{eventId:id,event:'PageView',path:'/enrollment/'},
     {eventId:id,event:'PageView',path:'/hsk/5'},{eventId:id,event:'PageView',path:'/hsk/3/day'},{eventId:id,event:'PageView',path:'/crm'},{eventId:id,event:'PageView',path:'/system'},
     {eventId:id,event:'PageView',path:'/enrollment?order=private'},{eventId:id,event:'PageView',path:'/enrollment/%2e'},{eventId:id,event:'PageView',path:'/'+ 'a'.repeat(512)},
     {eventId:id,event:'PageView',path:'//enrollment'},{eventId:id,event:'PageView',path:1},
     {eventId:'',event:'PageView',path:'/'},{eventId:id.toUpperCase(),event:'PageView',path:'/'},{eventId:'00000000-0000-0000-0000-00000000000g',event:'PageView',path:'/'},{eventId:'{'+id+'}',event:'PageView',path:'/'},
     {eventId:id,event:'Lead',path:'/'},{eventId:id,event:'Purchase',path:'/'},{eventId:id,event:'pageview',path:'/'},{eventId:id,path:'/'},{eventId:id,event:'PageView',path:'/',foo:1},
     {eventId:id,event:'PageView',path:'/',classId:'class-1'},{eventId:id,event:'ViewContent',path:'/enrollment/class-1'},{eventId:id,event:'ViewContent',path:'/enrollment/class-1',classId:1},
     {eventId:id,event:'ViewContent',path:'/enrollment/class-1',classId:'class-2'},{eventId:id,event:'ViewContent',path:'/',classId:'class-1'},{eventId:id,event:'ViewContent',path:'/hsk/2',classId:'class-1'},
     {eventId:id,event:'ViewContent',path:'/enrollment/class 1',classId:'class 1'},{eventId:id,event:'ViewContent',path:'/enrollment/../x',classId:'../x'},
     {eventId:id,event:'ViewContent',path:'/enrollment/'+'a'.repeat(101),classId:'a'.repeat(101)}]];
 for(const body of rejected)assert.equal(parseMetaBrowserView(body),undefined,'accepted '+JSON.stringify(body));
});

test('the public view endpoint rejects malformed bodies and rate limits each visitor and window',async()=>{
 const f=fixture(),{send}=endpoint(f),id=viewId();
 for(const body of [undefined,null,'x',[],{},pageView(id,'/enrollment/mine'),{eventId:id,event:'ViewContent',path:'/enrollment/class-1'},{...pageView(id),extra:true}]){
  const first=await send(body);assert.equal(first.status,400,JSON.stringify(body));assert.deepEqual(first.body,{error:'meta_view_invalid'});
 }
 assert.equal(f.events.size,0);
 const realNow=Date.now;let now=realNow();Date.now=()=>now;
 try{
  const limited=fixture(),busy=endpoint(limited);
  const accepted=await send(pageView());assert.equal(accepted.status,202);assert.equal(accepted.ended,true);assert.equal(accepted.body,undefined);
  for(const [ip,count] of [['203.0.113.5',300],['203.0.113.6',300],['203.0.113.7',300],['203.0.113.8',100]] as const)
   for(let i=0;i<count;i++)assert.equal((await busy.send(pageView(),ip)).status,202,ip+' '+i);
  assert.equal((await busy.send(pageView(),'203.0.113.5')).status,429);
  assert.equal((await busy.send(pageView(),'203.0.113.9')).status,429);
  assert.equal(limited.events.size,1000);
  now+=600_001;
  assert.equal((await busy.send(pageView(),'203.0.113.5')).status,202);
  assert.equal((await busy.send(pageView(),'203.0.113.9')).status,202);
  assert.equal(limited.events.size,1002);
  assert.equal((await busy.send({...pageView(),event:'Lead'})).status,400);
 }finally{Date.now=realNow;}
 assert.equal(f.events.size,1);
});

test('a shared PageView is queued under the browser event ID with browser-only matching data',async()=>{
 const f=fixture(),id=viewId(),before=Date.now();
 await request(()=>recordMetaBrowserEvent(f.db,{eventId:id,event:'PageView',path:'/hsk/3'}),{cookie:cookies()});
 const row=[...f.events.values()][0];
 assert.equal(f.events.size,1);assert.equal(row.id,id);assert.equal(row.event_name,'PageView');assert.equal(row.business_key,'view:'+id);
 assert.equal(row.touch_id,null);assert.equal(row.consent_id,null);assert.equal(row.state,'pending');assert.equal(row.reason,null);
 assert.equal(row.dataset_id,'1234567890');assert.equal(row.mode,'test_events');assert.ok(Math.abs(new Date(row.occurred_at).getTime()-before)<5000);
 const payload=f.payload(id);
 assert.equal(payload.event_id,id);assert.equal(payload.event_name,'PageView');assert.equal(payload.action_source,'website');assert.equal(payload.event_source_url,'https://uperedu.com/hsk/3');
 assert.equal(payload.custom_data,undefined);assert.ok(Math.abs(payload.event_time-before/1000)<5);
 assert.deepEqual(Object.keys(payload.user_data).sort(),['client_ip_address','client_user_agent','fbc','fbp']);
 assert.equal(payload.user_data.client_ip_address,'198.51.100.8');assert.equal(payload.user_data.client_user_agent,'Fixture customer browser');
 assert.doesNotMatch(JSON.stringify(payload),/external_id|"em"|"ph"/);
 assert.ok(!f.queries.some(sql=>sql.startsWith('INSERT INTO meta_conversion_touches')));
});

test('ViewContent resolves the public class on the server and keeps one row per event ID',async()=>{
 const f=fixture(),id=viewId();
 f.classes([{id:'class-1',revision:1,state:'published',data:{courseId:'course-1',templateId:'template-1',level:'HSK 3',format:'small',teacherType:'foreign'},opened:0,seats:null}]);
 for(let i=0;i<2;i++)await request(()=>recordMetaBrowserEvent(f.db,{eventId:id,event:'ViewContent',path:'/enrollment/class-1',classId:'class-1'}),{cookie:cookies(),path:'/enrollment/class-1'});
 assert.equal(f.events.size,1);
 const payload=f.payload(id);
 assert.equal(payload.event_name,'ViewContent');assert.equal(payload.event_source_url,'https://uperedu.com/enrollment/class-1');
 assert.deepEqual(payload.custom_data,{content_ids:['course-1'],content_type:'product',course_id:'course-1',template_id:'template-1',class_id:'class-1',hsk_level:'HSK 3',class_format:'small',teacher_origin:'china'});
 const hidden=fixture(),other=viewId();
 await request(()=>recordMetaBrowserEvent(hidden.db,{eventId:other,event:'ViewContent',path:'/enrollment/class-9',classId:'class-9'}),{cookie:cookies()});
 assert.equal([...hidden.events.values()][0].state,'pending');assert.equal(hidden.payload(other).custom_data,undefined);
});

test('a view without browser context is suppressed honestly and uninstalled Meta never queues',async()=>{
 const f=fixture(),id=viewId();
 await request(()=>recordMetaBrowserEvent(f.db,pageView(id)),{peer:'127.0.0.1'});
 const row=[...f.events.values()][0];
 assert.equal(row.state,'suppressed');assert.equal(row.reason,'browser_context_missing');assert.equal(row.payload,null);
 const staff=fixture();
 await request(()=>recordMetaBrowserEvent(staff.db,pageView()),{cookie:cookies(),path:'/api/crm/leads'});
 assert.equal([...staff.events.values()][0].reason,'browser_context_missing');
 const uninstalled=fixture();Object.assign(uninstalled.settings,emptyMetaSettings(),{revision:0});
 await request(()=>recordMetaBrowserEvent(uninstalled.db,pageView()),{cookie:cookies()});
 assert.equal(uninstalled.events.size,0);assert.ok(!uninstalled.queries.some(sql=>sql.startsWith('INSERT')));
 const targetless=fixture();Object.assign(targetless.settings,{datasetId:''});
 await request(()=>recordMetaBrowserEvent(targetless.db,pageView()),{cookie:cookies()});
 assert.equal([...targetless.events.values()][0].reason,'target_missing');
});

test('the dispatcher sends the view copy under the same event ID and writes no audit row for it',async()=>{
 const f=fixture(),id=viewId();
 await request(()=>recordMetaBrowserEvent(f.db,pageView(id)),{cookie:cookies()});
 let sent:any,calls=0;
 const run=()=>dispatchMetaConversions({transaction:work=>work(f.db),environment:'dev',request:async(_url,init)=>{calls++;sent=JSON.parse(String(init?.body));return new Response(JSON.stringify({events_received:1}));}});
 assert.equal(await run(),'accepted');
 assert.equal(calls,1);assert.equal(sent.test_event_code,'TEST_FIXTURE');assert.equal(sent.data[0].event_id,id);assert.equal(sent.data[0].event_name,'PageView');
 assert.equal(f.attempts.length,1);assert.equal(f.attempts[0].outcome,'accepted');assert.equal(f.audit.length,0);
 assert.ok(f.queries.some(sql=>sql.includes("ORDER BY event_name IN ('PageView','ViewContent'),created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED")));
 await run();assert.equal(calls,1);
});

test('a view is suppressed with an honest reason when matching encryption is unavailable',async()=>{
 const f=fixture(),id=viewId(),ring=process.env.PORTAL_CREDENTIAL_KEYRING_FILE;
 process.env.PORTAL_CREDENTIAL_KEYRING_FILE=join(directory,'missing.json');
 try{await request(()=>recordMetaBrowserEvent(f.db,pageView(id)),{cookie:cookies()});}
 finally{process.env.PORTAL_CREDENTIAL_KEYRING_FILE=ring;}
 const row=[...f.events.values()][0];
 assert.equal(row.id,id);assert.equal(row.state,'suppressed');assert.equal(row.reason,'matching_unavailable');assert.equal(row.payload,null);
});

test('the admin summary lists business events and view copies apart',async()=>{
 const settings={...emptyMetaSettings(),revision:1,datasetId:'1234567890',testEventCode:'TEST_FIXTURE'};
 const db={async query(sql:string){let rows:any[]=[];
  if(sql.includes('SELECT value FROM portal_settings'))rows=[{value:settings}];
  else if(sql.includes("event_name NOT IN ('PageView','ViewContent')")&&sql.startsWith('SELECT state,COUNT(*)'))rows=[{state:'accepted',count:3}];
  else if(sql.includes("event_name NOT IN ('PageView','ViewContent')"))rows=[{id:'b'.repeat(64),event_name:'Lead',business_key:'lead:one',occurred_at:'2026-12-09 10:00:00.000000',state:'accepted',reason:null,attempts:1}];
  else if(sql.includes("event_name IN ('PageView','ViewContent')")&&sql.startsWith('SELECT state,COUNT(*)'))rows=[{state:'accepted',count:7},{state:'suppressed',count:2}];
  else if(sql.includes("event_name IN ('PageView','ViewContent')"))rows=[{id:'11111111-2222-4333-8444-555555555555',event_name:'PageView',occurred_at:'2026-12-09 10:00:00.000000',state:'accepted',reason:null,attempts:1}];
  else if(sql.includes('FROM meta_conversion_touches'))rows=[];
  else throw Error('Unexpected query: '+sql);
  return {rows};}};
 const routes=new Map<string,Function>();
 mountIntegrationCredentials({get:(p:string,h:Function)=>routes.set('GET '+p,h),post:()=>{}} as any,{pool:db as any,tx:async(work:any)=>work(db),authenticate:async(q:any)=>q.actor});
 const admin={id:'fixture-admin',roles:['access_admin'],permissions:['access.read','access.users','access.roles','access.sessions','access.audit'],teams:[],scope:'all',active:true};
 const read=(actor:any)=>new Promise<any>(resolve=>{let status=200;const r={set:()=>r,status:(value:number)=>{status=value;return r;},json:(body:any)=>resolve({status,body})};routes.get('GET /api/admin/integration-credentials/meta-conversions')!({method:'GET',actor,headers:{}},r);});
 const data=(await read(admin)).body;
 assert.equal(data.environment,'dev');assert.deepEqual(data.counts,[{state:'accepted',count:3}]);
 assert.deepEqual(data.viewCounts,[{state:'accepted',count:7},{state:'suppressed',count:2}]);
 assert.deepEqual(data.events.map((event:any)=>event.event_name),['Lead']);assert.deepEqual(data.views.map((view:any)=>view.event_name),['PageView']);
 assert.deepEqual(await read({...admin,roles:['sales']}),{status:403,body:{error:'credential_forbidden'}});
});

test('the diagnostics panel explains business events and view copies in three languages and tolerates older payloads',()=>{
 const data={counts:[{state:'accepted',count:3}],events:[{id:'b'.repeat(64),event_name:'Lead',business_key:'lead:one',occurred_at:'2026-12-09 10:00:00.000000',state:'accepted',reason:null,attempts:1}],
  viewCounts:[{state:'accepted',count:7},{state:'suppressed',count:2}],views:[{id:'11111111-2222-4333-8444-555555555555',event_name:'PageView',occurred_at:'2026-12-09 10:00:00.000000',state:'suppressed',reason:'browser_context_missing',attempts:0}]};
 const html=renderToStaticMarkup(createElement(MetaConversionDiagnostics,{data,lang:'zh'}));
 for(const text of ['回传记录与排查','业务事件','页面与课程浏览回传','事件编号','11111111-2222-4333-8444-555555555555','PageView','Lead','缺少网站浏览器信息','最近 50 条业务事件','最近 20 条'])assert.ok(html.includes(text),text);
 assert.equal((html.match(/<table/g)??[]).length,2);
 assert.doesNotMatch(html,/payload|undefined|NaN|synthetic/);
 for(const [lang,titles] of [
  ['en',['Delivery records and troubleshooting','Business events','Page and course view copies','Event ID','Website browser context missing']],
  ['id',['Catatan pengiriman dan pemecahan masalah','Peristiwa bisnis','Salinan kunjungan halaman dan kelas','ID peristiwa','Konteks browser situs tidak tersedia']],
 ] as const){
  const translated=renderToStaticMarkup(createElement(MetaConversionDiagnostics,{data,lang}));
  for(const title of titles)assert.ok(translated.includes(title),lang+' '+title);
  assert.ok(!translated.includes('业务事件'));
 }
 const legacy=renderToStaticMarkup(createElement(MetaConversionDiagnostics,{data:{counts:[],events:[]},lang:'zh'}));
 assert.equal((legacy.match(/暂无符合条件的记录。/g)??[]).length,2);assert.doesNotMatch(legacy,/undefined|NaN/);
});

import './helpers/mockPortalDatabase.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readLarkBusinessSettings,saveLarkBusinessSettings,larkBusinessSendAllowed,requireLarkBusinessSend,LARK_BUSINESS_STOPPED} from '../server/portal/larkBusinessSettings.ts';
import {mountIntegrationCredentials} from '../server/portal/integrationCredentialAdmin.ts';
import {LarkApp} from '../server/portal/larkApp.ts';

const env={PORTAL_ENV:'test',PORTAL_DEPLOYMENT:'company-trial'};
function fixture(){
  let now='2026-12-05T17:00:00.123456Z';
  const state={settings:new Map<string,any>(),receipts:new Map<string,any>(),audit:[] as any[],events:new Map<string,string>()};
  let failAudit=false;
  const queries:string[]=[];
  const db={async query(sql:string,args:any[]=[]):Promise<{rows:any[]}>{
    queries.push(sql);
    if(sql.includes('FROM portal_settings'))return {rows:state.settings.has(args[0])?[{value:structuredClone(state.settings.get(args[0]))}]:[]};
    if(sql.includes('DATE_FORMAT(UTC_TIMESTAMP(6)'))return {rows:[{now}]};
    if(sql.startsWith('INSERT INTO portal_settings'))state.settings.set(args[0],structuredClone(args[1]));
    else if(sql.includes('FROM outbox')){
      const at=state.events.get(args[0]);return {rows:at&&at.replace('T',' ').slice(0,-1)>args[1]?[{id:args[0]}]:[]};
    }else if(sql.includes('FROM access_operations'))return {rows:state.receipts.has(args.slice(0,2).join('/'))?[state.receipts.get(args.slice(0,2).join('/'))]:[]};
    else if(sql.includes('INSERT INTO access_operations'))state.receipts.set(args.slice(0,2).join('/'),{fingerprint:args[3],result:structuredClone(args[4])});
    else if(sql.includes('INSERT INTO portal_audit')){if(failAudit)throw Error('audit_fixture_failure');state.audit.push(args);}
    else if(!sql.includes('FROM access_state')&&!sql.includes('FROM crm_users'))assert.fail('Unexpected query '+sql);
    return {rows:[]};
  }};
  let tail=Promise.resolve();
  const tx=<T>(fn:(c:typeof db)=>Promise<T>):Promise<T>=>{
    const operation=tail.then(async()=>{
      const old=structuredClone(state);
      try{return await fn(db);}catch(e){Object.assign(state,old);throw e;}
    });tail=operation.then(()=>{},()=>{});return operation;
  };
  return {db,state,queries,tx,clock:(v:string)=>{now=v;},failAudit:()=>{failAudit=true;}};
}
test('switch reads never write, missing configuration is off, and environments stay separate',async()=>{
  const f=fixture();assert.deepEqual(await readLarkBusinessSettings(f.db,env),{enabled:false,revision:0});
  assert(f.queries.every(q=>q.startsWith('SELECT')));
  await saveLarkBusinessSettings(f.db,{enabled:true,revision:0},'admin',true,env);
  assert.equal((await readLarkBusinessSettings(f.db,{PORTAL_ENV:'prod'})).enabled,false);
  assert.equal((await readLarkBusinessSettings(f.db,env)).enabled,true);
});
test('confirmation, strict metadata, current revision and isolated runtime gates are required',async()=>{
  const f=fixture();
  for(const input of [{enabled:'true',revision:0},{enabled:true,revision:-1},{enabled:true,revision:0,liveAfter:'forged'},{enabled:true,revision:0,environment:'prod'}])
    await assert.rejects(saveLarkBusinessSettings(f.db,input,'admin',true,env));
  await assert.rejects(saveLarkBusinessSettings(f.db,{enabled:true,revision:0},'admin',false,env),/confirmation/);
  await assert.rejects(saveLarkBusinessSettings(f.db,{enabled:true,revision:0},'admin',true,{PORTAL_ENV:'dev',TRIAL_DATASET:'synthetic'}),/confirmation/);
  await assert.rejects(saveLarkBusinessSettings(f.db,{enabled:true,revision:0},'admin',true,{}),/environment/);
  await assert.rejects(saveLarkBusinessSettings(f.db,{enabled:true,revision:7},'admin',true,env),/conflict/);
  assert.equal(f.state.settings.size,0);
  await saveLarkBusinessSettings(f.db,{enabled:false,revision:0},'admin',false,env);
  assert.equal(f.state.settings.size,0,'same-mode save must not initialize settings');
});
test('only events strictly after DB activation time send; backlog, missing sources and microsecond boundaries do not',async()=>{
  const f=fixture();await saveLarkBusinessSettings(f.db,{enabled:true,revision:0},'admin',true,env);
  for(const [id,time] of [['old','2026-12-05T17:00:00.123455Z'],['equal','2026-12-05T17:00:00.123456Z'],['new','2026-12-05T17:00:00.123457Z']])f.state.events.set(id,time);
  for(const id of ['old','equal','missing'])assert.equal(await larkBusinessSendAllowed(f.db,{eventId:id},env),false);
  assert.equal(await larkBusinessSendAllowed(f.db,{eventId:'new'},env),true);
  assert.equal(await larkBusinessSendAllowed(f.db,{recordedAt:'2026-12-05T17:00:00.123455Z'},env),false);
  assert.equal(await larkBusinessSendAllowed(f.db,{recordedAt:'2026-12-05T17:00:00.123457Z'},env),true);
  assert.equal(await larkBusinessSendAllowed(f.db,{},env),false);
  assert.equal(await larkBusinessSendAllowed(f.db,{eventId:'new'},{PORTAL_ENV:'test',TRIAL_DATASET:'synthetic'}),false);
});
test('disable and re-enable cannot replay pending jobs from the previous live period',async()=>{
  const f=fixture();await saveLarkBusinessSettings(f.db,{enabled:true,revision:0},'admin',true,env);
  f.state.events.set('previous-period','2026-12-05T17:01:00.000000Z');
  assert.equal(await larkBusinessSendAllowed(f.db,{eventId:'previous-period'},env),true);
  await saveLarkBusinessSettings(f.db,{enabled:false,revision:1},'admin',false,env);
  await assert.rejects(requireLarkBusinessSend(f.db,{eventId:'previous-period'},env),new RegExp(LARK_BUSINESS_STOPPED));
  f.clock('2026-12-05T18:00:00.000000Z');await saveLarkBusinessSettings(f.db,{enabled:true,revision:2},'admin',true,env);
  assert.equal(await larkBusinessSendAllowed(f.db,{eventId:'previous-period'},env),false);
  assert(!f.queries.some(q=>/^(UPDATE|DELETE|INSERT).*\b(outbox|notification_jobs|notification_rules|notification_channels)\b/.test(q)));
});
test('legacy enabled settings remain enabled; incomplete modern activation metadata fails closed',async()=>{
  const f=fixture();f.state.settings.set('lark_delivery:test',{enabled:true});
  assert.equal(await larkBusinessSendAllowed(f.db,{eventId:'legacy'},env),true);
  f.state.settings.set('lark_delivery:test',{enabled:true,revision:1});
  assert.equal(await larkBusinessSendAllowed(f.db,{eventId:'legacy'},env),false);
});
test('personal transport checks again after resolving its token and never sends after pause',async()=>{
  const f=fixture();await saveLarkBusinessSettings(f.db,{enabled:true,revision:0},'admin',true,env);
  f.state.events.set('new','2026-12-05T17:01:00.000000Z');const requests:string[]=[];
  const app=new LarkApp({},async url=>{
    requests.push(String(url));assert(String(url).includes('tenant_access_token'));
    await saveLarkBusinessSettings(f.db,{enabled:false,revision:1},'admin',false,env);
    return Response.json({code:0,tenant_access_token:'fixture-only',expire:7200});
  },async()=>({appId:'fixture',key:'fake'}));
  await assert.rejects(app.send('ou_fixture',{msg_type:'interactive',card:{}},randomUUID(),'live','fixture',()=>requireLarkBusinessSend(f.db,{eventId:'new'},env)),new RegExp(LARK_BUSINESS_STOPPED));
  assert.equal(requests.length,1);assert(!requests.some(v=>v.includes('/im/')));
});
test('administrator API: permissions, origin, idempotence, concurrent revision, receipts and rollback',async t=>{
  const previous={PORTAL_ENV:process.env.PORTAL_ENV,PORTAL_DEPLOYMENT:process.env.PORTAL_DEPLOYMENT};
  Object.assign(process.env,env);t.after(()=>{for(const [k,v]of Object.entries(previous))if(v===undefined)delete process.env[k];else process.env[k]=v;});
  const f=fixture(),routes=new Map<string,Function>();
  mountIntegrationCredentials({get:(p:string,fn:Function)=>routes.set('GET '+p,fn),post:(p:string,fn:Function)=>routes.set('POST '+p,fn)} as any,
    {pool:f.db,tx:f.tx,authenticate:async(q:any)=>q.actor});
  const path='/api/admin/integration-credentials/lark-business-delivery';
  const admin={id:'admin',active:true,roles:['access_admin'],permissions:['access.read','access.users','access.roles','access.sessions','access.audit'],teams:[],scope:'all'};
  const operator={...admin,id:'sales',roles:['sales'],permissions:['notifications.manage']};
  const call=(method:string,body?:any,actor:any=admin,origin='http://localhost:3000',id?:string)=>new Promise<{status:number;data:any}>(resolve=>{
    let status=200;routes.get(method+' '+path+(id?'/results/:id':''))!({method,body,actor,params:{id},headers:{origin},protocol:'http',get:()=> 'localhost:3000',is:()=>true},
      {set:()=>{},status:(s:number)=>{status=s;return {json:(data:any)=>resolve({status,data})};},json:(data:any)=>resolve({status,data})});
  });
  assert.equal((await call('GET',undefined,null)).status,401);
  for(const method of ['GET','POST'])assert.equal((await call(method,{},operator)).status,403);
  assert.equal((await call('POST',{},admin,'https://wrong.invalid')).status,403);
  assert.deepEqual((await call('GET')).data.settings,{enabled:false,revision:0});assert.equal(f.state.settings.size,0);
  const requestId=randomUUID(),body={requestId,settings:{enabled:true,revision:0},confirmed:true};
  const results=await Promise.all(Array.from({length:10},()=>call('POST',body)));
  assert(results.every(v=>v.status===200&&v.data.settings.revision===1));assert.equal(f.state.audit.length,1);
  assert.equal(f.state.receipts.size,1);assert.equal((await call('GET',undefined,admin,undefined,requestId)).data.state,'committed');
  assert.equal((await call('GET',undefined,operator,undefined,requestId)).status,403);
  assert.equal((await call('GET',undefined,admin,undefined,randomUUID())).data.state,'unconfirmed');
  assert.equal((await call('POST',{...body,settings:{enabled:false,revision:1}})).status,409);
  const disable={requestId:randomUUID(),settings:{enabled:false,revision:1},confirmed:true};
  assert.equal((await call('POST',disable)).status,200);
  const concurrent=await Promise.all([call('POST',{requestId:randomUUID(),settings:{enabled:true,revision:2},confirmed:true}),call('POST',{requestId:randomUUID(),settings:{enabled:true,revision:2},confirmed:true})]);
  assert.deepEqual(concurrent.map(v=>v.status),[200,409]);
  const before=structuredClone(f.state);f.failAudit();
  assert.equal((await call('POST',{requestId:randomUUID(),settings:{enabled:false,revision:3},confirmed:true})).status,503);
  assert.deepEqual(f.state,before,'settings, receipt and audit must roll back together');
});

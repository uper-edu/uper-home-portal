import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createPrivateFile} from '../server/privateFile.mjs';
import {mountIntegrationCredentials} from '../server/portal/integrationCredentialAdmin.ts';
import {credentialSlot,credentialSource} from '../server/portal/integrationCredentials.ts';
import {waCredentialTarget} from '../server/portal/whatsappSettings.ts';
import {emptyWhatsAppSettings} from '../src/utils/whatsapp.ts';
import {canReplaceCurrentCredential} from '../src/utils/integrationCredentialPolicy.ts';

test('WhatsApp updates individual encrypted credentials without revoking or overwriting other values',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'uper-wa-credentials-')),file=join(directory,'keyring.json');
  createPrivateFile(file,JSON.stringify({environment:'dev',active:'fixture',keys:{fixture:'a'.repeat(64)}}));
  const oldEnv={PORTAL_ENV:process.env.PORTAL_ENV,PORTAL_CREDENTIAL_KEYRING_FILE:process.env.PORTAL_CREDENTIAL_KEYRING_FILE};
  process.env.PORTAL_ENV='dev';process.env.PORTAL_CREDENTIAL_KEYRING_FILE=file;
  t.after(()=>{for(const [key,value] of Object.entries(oldEnv))if(value===undefined)delete process.env[key];else process.env[key]=value;rmSync(directory,{recursive:true,force:true});});
  const settings={...emptyWhatsAppSettings(),businessId:'10001',appId:'10002',wabaId:'10003',phoneNumberId:'10004',mode:'test' as const,testRecipients:['628000000001']};
  let state:any={revision:0};const receipts=new Map<string,any>(),audit:any[]=[];
  let failWrite=false;
  const db={async query(sql:string,params:any[]=[]){
    let rows:any[]=[];
    if(sql.includes('SELECT value FROM portal_settings'))rows=[{value:structuredClone(settings)}];
    if(sql.includes('SELECT state FROM integration_credentials'))rows=[{state:structuredClone(state)}];
    if(sql.startsWith('UPDATE integration_credentials')){
      if(failWrite&&params[3].active?.id!==state.active?.id)throw Error('synthetic write failure');
      state=structuredClone(params[3]);
    }
    const op=params.slice(0,2).join('/');
    if(sql.includes('FROM access_operations')&&receipts.has(op))rows=[structuredClone(receipts.get(op))];
    if(sql.startsWith('INSERT INTO access_operations'))receipts.set(op,{fingerprint:params[3],result:structuredClone(params[4])});
    if(sql.startsWith('INSERT INTO portal_audit'))audit.push(structuredClone(params[2]));
    return {rows};
  }};
  let tail=Promise.resolve();
  const tx=<T>(work:(client:typeof db)=>Promise<T>)=>{
    const next=tail.then(async()=>{
      const before=structuredClone(state),beforeReceipts=structuredClone(receipts),beforeAudit=structuredClone(audit);
      try{return await work(db);}catch(error){state=before;receipts.clear();beforeReceipts.forEach((v,k)=>receipts.set(k,v));audit.splice(0,audit.length,...beforeAudit);throw error;}
    });
    tail=next.then(()=>undefined,()=>undefined);return next;
  };
  const routes=new Map<string,Function>();
  const app={get:(path:string,fn:Function)=>routes.set('GET '+path,fn),post:(path:string,fn:Function)=>routes.set('POST '+path,fn)};
  const admin={id:'fixture-admin',active:true,roles:['access_admin'],scope:'all',teams:[],permissions:['access.read','access.users','access.roles','access.sessions','access.audit']};
  mountIntegrationCredentials(app as any,{pool:db,tx,authenticate:async(q:any)=>q.actor});
  const route='/api/admin/integration-credentials/:kind/:resource';
  const call=(method:string,body:object={},actor:any=admin,origin='http://localhost:3000',operation?:string)=>new Promise<{status:number;data:any}>(resolve=>{
    let status=200;const response:any={set:()=>response,status:(n:number)=>{status=n;return response;},json:(data:any)=>resolve({status,data})};
    routes.get(method+' '+route+(operation?'/results/:id':''))!({method,body,actor,params:{kind:'whatsapp',resource:'default',id:operation},
      headers:{origin},protocol:'http',get:()=> 'localhost:3000',is:()=>true},response);
  });
  const input=(values:object)=>({action:'set',revision:state.revision,requestId:randomUUID(),confirmed:true,values});
  const slot=credentialSlot('whatsapp','default','dev');
  const current=()=>credentialSource(state,slot,waCredentialTarget(settings),()=>undefined).value;
  const original={accessToken:'synthetic-access-token-0001',appSecret:'synthetic-app-secret-0001',verifyToken:'synthetic-verify-token-0001'};
  assert.equal(canReplaceCurrentCredential('whatsapp'),true);
  assert.equal((await call('POST',input({accessToken:original.accessToken}))).status,400);
  assert.equal((await call('POST',{...input(original),confirmed:false})).status,403);
  assert.equal((await call('POST',input(original),null)).status,401);
  assert.equal((await call('POST',input(original),{...admin,roles:['sales'],permissions:['crm.read']})).status,403);
  assert.equal((await call('POST',input(original),admin,'https://other.invalid')).status,403);
  assert.equal((await call('POST',input(original))).data.outcome,'verified');
  assert.deepEqual({...current()},original);
  const expected={...original};
  for(const field of Object.keys(original) as (keyof typeof original)[]){
    expected[field]=original[field]+'-updated';
    const body=input({accessToken:'',appSecret:'',verifyToken:'',[field]:expected[field]});
    const result=await call('POST',body);
    assert.equal(result.status,200);assert.equal(result.data.outcome,'verified');
    assert.deepEqual({...current()},expected);
    const revision=state.revision,count=audit.length;
    assert.deepEqual((await call('POST',body)).data,result.data);
    assert.equal(state.revision,revision);assert.equal(audit.length,count);
    assert.equal((await call('POST',{...body,values:{[field]:expected[field]+'different'}})).status,409);
    assert.equal((await call('GET',{},admin,undefined,body.requestId)).data.state,'committed');
  }
  for(const values of [{},{accessToken:''},{appSecret:'   '},{extra:'synthetic'},{accessToken:null},{accessToken:42},{accessToken:'x'.repeat(4097)},{accessToken:'bad\nvalue'}]){
    const revision=state.revision;
    assert.equal((await call('POST',input(values))).status,400);assert.equal(state.revision,revision);
    assert.deepEqual({...current()},expected);
  }
  const rejected=await call('POST',input({accessToken:'too-short'}));
  assert.equal(rejected.data.outcome,'failed');assert.deepEqual({...current()},expected);
  const stale=input({accessToken:original.accessToken}),other={...input({appSecret:original.appSecret}),revision:stale.revision};
  const concurrent=await Promise.all([call('POST',stale),call('POST',other)]);
  assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
  expected.accessToken=original.accessToken;assert.deepEqual({...current()},expected);
  // Failed persistence leaves the currently usable encrypted version untouched.
  failWrite=true;const active=state.active.id;
  assert.equal((await call('POST',input({accessToken:original.accessToken+'-rollback'}))).status,503);
  assert.equal(state.active.id,active);assert.deepEqual({...current()},expected);
  failWrite=false;delete state.setup;
  settings.phoneNumberId='10005';
  assert.equal((await call('GET')).data.source,'target_changed');
  assert.equal((await call('POST',input({accessToken:original.accessToken}))).status,400);
  assert.equal((await call('POST',input(original))).data.outcome,'verified');
  assert.deepEqual({...current()},original);
  const readableState=structuredClone(state);
  state.active.sealed='invalid-fixture';
  assert.equal((await call('GET')).data.source,'unavailable');
  assert.equal((await call('POST',input({accessToken:original.accessToken}))).status,400);
  state=readableState;
  const read=await call('GET');assert.equal(read.data.source,'managed');
  assert.doesNotMatch(JSON.stringify([read.data,[...receipts.values()],audit]),/synthetic-access-token|synthetic-app-secret|synthetic-verify-token|sealed/);
  assert.equal(settings.mode,'test');assert.deepEqual(settings.testRecipients,['628000000001']);
  assert.equal((await call('POST',{action:'revoke',revision:state.revision,requestId:randomUUID()})).status,200);
  assert.equal(current(),undefined);
  assert.equal((await call('POST',input({accessToken:original.accessToken}))).status,400);
});

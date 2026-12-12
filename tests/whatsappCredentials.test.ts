import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createPrivateFile} from '../server/privateFile.mjs';
import {mountIntegrationCredentials} from '../server/portal/integrationCredentialAdmin.ts';
import {credentialSlot,credentialSource,makeCredentialVersion} from '../server/portal/integrationCredentials.ts';
import {whatsAppChallenge} from '../server/portal/whatsappProtocol.ts';
import {waCredentialTarget,whatsAppCredential,whatsAppVerifySource,waVerifyTarget} from '../server/portal/whatsappSettings.ts';
import {emptyWhatsAppSettings} from '../src/utils/whatsapp.ts';
import {canReplaceCurrentCredential} from '../src/utils/integrationCredentialPolicy.ts';

test('WhatsApp updates individual encrypted credentials without revoking or overwriting other values',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'uper-wa-credentials-')),file=join(directory,'keyring.json');
  createPrivateFile(file,JSON.stringify({environment:'dev',active:'fixture',keys:{fixture:'a'.repeat(64)}}));
  const oldEnv={PORTAL_ENV:process.env.PORTAL_ENV,PORTAL_CREDENTIAL_KEYRING_FILE:process.env.PORTAL_CREDENTIAL_KEYRING_FILE};
  process.env.PORTAL_ENV='dev';process.env.PORTAL_CREDENTIAL_KEYRING_FILE=file;
  t.after(()=>{for(const [key,value] of Object.entries(oldEnv))if(value===undefined)delete process.env[key];else process.env[key]=value;rmSync(directory,{recursive:true,force:true});});
  const settings={...emptyWhatsAppSettings(),businessId:'10001',appId:'10002',wabaId:'10003',phoneNumberId:'10004',mode:'test' as const,testRecipients:['628000000001']};
  let state:any={revision:0},webhook:any={revision:0};const receipts=new Map<string,any>(),audit:any[]=[];
  let failWrite=false,blockOtherConfig=false;
  const db={async query(sql:string,params:any[]=[]){
    let rows:any[]=[];
    if(blockOtherConfig&&(sql.includes('portal_settings')||sql.includes('integration_credentials')&&params[2]!=='webhook'))
      throw Error('Webhook must not access other configuration');
    if(sql.includes('SELECT value FROM portal_settings'))rows=[{value:structuredClone(settings)}];
    if(sql.includes('SELECT state FROM integration_credentials'))rows=[{state:structuredClone(params[2]==='webhook'?webhook:state)}];
    if(sql.startsWith('UPDATE integration_credentials')){
      if(failWrite&&params[3].active?.id!==state.active?.id)throw Error('synthetic write failure');
      if(params[2]==='webhook')webhook=structuredClone(params[3]);
      else state=structuredClone(params[3]);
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
      const before=structuredClone(state),priorWebhook=structuredClone(webhook),beforeReceipts=structuredClone(receipts),beforeAudit=structuredClone(audit);
      try{return await work(db);}catch(error){state=before;webhook=priorWebhook;receipts.clear();beforeReceipts.forEach((v,k)=>receipts.set(k,v));audit.splice(0,audit.length,...beforeAudit);throw error;}
    });
    tail=next.then(()=>undefined,()=>undefined);return next;
  };
  const routes=new Map<string,Function>();
  const app={get:(path:string,fn:Function)=>routes.set('GET '+path,fn),post:(path:string,fn:Function)=>routes.set('POST '+path,fn)};
  const admin={id:'fixture-admin',active:true,roles:['access_admin'],scope:'all',teams:[],permissions:['access.read','access.users','access.roles','access.sessions','access.audit']};
  mountIntegrationCredentials(app as any,{pool:db,tx,authenticate:async(q:any)=>q.actor});
  const route='/api/admin/integration-credentials/:kind/:resource';
  const call=(method:string,body:object={},actor:any=admin,origin='http://localhost:3000',operation?:string,resource='default')=>new Promise<{status:number;data:any}>(resolve=>{
    let status=200;const response:any={set:()=>response,status:(n:number)=>{status=n;return response;},json:(data:any)=>resolve({status,data})};
    routes.get(method+' '+route+(operation?'/results/:id':''))!({method,body,actor,params:{kind:'whatsapp',resource,id:operation},
      headers:{origin},protocol:'http',get:()=> 'localhost:3000',is:()=>true},response);
  });
  const context=()=>[settings.businessId,settings.appId,settings.wabaId,settings.phoneNumberId];
  const input=(values:object)=>({action:'set',targetContext:context(),revision:state.revision,requestId:randomUUID(),confirmed:true,values});
  const slot=credentialSlot('whatsapp','default','dev');
  const current=()=>credentialSource(state,slot,waCredentialTarget(settings),()=>undefined).value;
  const original={accessToken:'synthetic-access-token-0001',appSecret:'synthetic-app-secret-0001'};
  const token='synthetic-verify-token-0001',replacement=token+'-new';
  const verify=async()=> (await whatsAppVerifySource(db)).value?.verifyToken;
  const writeToken=(value:string)=>({action:'set',requestId:randomUUID(),confirmed:true,values:{verifyToken:value},revision:webhook.revision});
  const webhookCall=(body?:object,actor:any=admin)=>call(body?'POST':'GET',body,actor,undefined,undefined,'webhook');
  const revokeToken=()=>webhookCall({action:'revoke',requestId:randomUUID(),revision:webhook.revision});
  const configured={...settings};
  Object.assign(settings,emptyWhatsAppSettings());
  blockOtherConfig=true;
  assert.equal((await webhookCall()).data.source,'missing');
  assert.equal((await webhookCall(writeToken(token))).data.outcome,'verified');
  assert.equal(webhook.active.target,waVerifyTarget);
  const challenge=async(value:string)=>whatsAppChallenge({'hub.mode':'subscribe','hub.verify_token':value,'hub.challenge':'empty-ok'},await verify());
  assert.equal(await challenge(token),'empty-ok');
  assert.equal((await webhookCall(writeToken(replacement))).data.outcome,'verified');
  assert.equal(await challenge(token),undefined);
  assert.equal(await challenge(replacement),'empty-ok');
  assert.equal((await revokeToken()).status,200);assert.equal(await verify(),undefined);
  blockOtherConfig=false;Object.assign(settings,configured);
  assert.equal(canReplaceCurrentCredential('whatsapp'),true);
  assert.deepEqual((await webhookCall()).data.fields,['verifyToken']);
  assert.deepEqual((await call('GET')).data.fields,['accessToken','appSecret']);
  assert.equal((await webhookCall(writeToken(token),null)).status,401);
  assert.equal((await webhookCall(writeToken(token),{...admin,roles:['sales'],permissions:['crm.read']})).status,403);
  assert.deepEqual((await webhookCall()).data.context,[]);
  assert.equal((await webhookCall({...writeToken(token),confirmed:false})).status,403);
  assert.equal((await webhookCall({...writeToken(token),values:{verifyToken:token,...original}})).status,400);
  assert.equal((await call('POST',input({...original,verifyToken:token}))).status,400);
  assert.equal((await webhookCall(writeToken(''))).status,400);
  assert.equal((await webhookCall(writeToken('short'))).data.outcome,'failed');
  assert.equal(await verify(),undefined);
  const first=writeToken(token);
  assert.equal((await webhookCall(first)).data.outcome,'verified');
  assert.equal((await webhookCall(first)).data.outcome,'verified');
  assert.equal((await webhookCall({...first,requestId:randomUUID()})).status,409);
  assert.equal(await verify(),token);
  assert.equal(await whatsAppCredential(db,settings),undefined);
  assert.equal((await call('GET')).data.source,'missing');
  const handshake=async(value:string)=>whatsAppChallenge({'hub.mode':'subscribe','hub.verify_token':value,'hub.challenge':'abc'},await verify());
  assert.equal(await handshake(token),'abc');
  assert.equal(await handshake('wrong'),undefined);
  assert.equal(await handshake('中'+token.slice(1)),undefined);
  assert.equal(whatsAppChallenge({'hub.mode':'other','hub.verify_token':token,'hub.challenge':'abc'},token),undefined);
  assert.equal((await webhookCall(writeToken(replacement))).data.outcome,'verified');
  assert.equal(await handshake(token),undefined);
  assert.equal(await handshake(replacement),'abc');
  assert.equal((await webhookCall(writeToken('short'))).data.outcome,'failed');
  assert.equal(await verify(),replacement);
  assert.equal((await webhookCall()).data.source,'managed');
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
    const body=input({accessToken:'',appSecret:'',[field]:expected[field]});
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
  assert.equal(await verify(),replacement);
  settings.phoneNumberId='10005';
  assert.equal(await verify(),replacement);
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
  assert.doesNotMatch(JSON.stringify([read.data,(await webhookCall()).data,[...receipts.values()],audit]),/synthetic-access-token|synthetic-app-secret|synthetic-verify-token|sealed/);
  assert.equal(settings.mode,'test');assert.deepEqual(settings.testRecipients,['628000000001']);
  const revokeMessaging=()=>call('POST',{action:'revoke',revision:state.revision,requestId:randomUUID(),targetContext:context()});
  assert.equal((await revokeMessaging()).status,200);
  assert.equal(current(),undefined);
  assert.equal((await call('POST',input({accessToken:original.accessToken}))).status,400);
  assert.equal(await verify(),replacement);
  // Existing dedicated versions survive a change of account. A combined
  // messaging record cannot silently enable or restore handshake verification.
  state={revision:1,managed:true,active:makeCredentialVersion(slot,waCredentialTarget(settings),{...original,verifyToken:token})};
  const pair=structuredClone(state);
  webhook={revision:0};
  assert.equal(await verify(),undefined);
  webhook={revision:1,managed:true,active:makeCredentialVersion(credentialSlot('whatsapp','webhook','dev'),waCredentialTarget(settings),{verifyToken:replacement})};
  assert.equal(await verify(),replacement);
  assert.equal((await webhookCall()).data.source,'managed');
  const saved=structuredClone(webhook);
  webhook.active.sealed='unreadable';assert.equal(await verify(),undefined);
  webhook=saved;assert.equal((await revokeToken()).status,200);
  assert.equal(await verify(),undefined);assert.deepEqual(state,pair);
  assert.equal((await call('POST',input(original))).data.outcome,'verified');
  assert.equal(await verify(),undefined);
  assert.doesNotMatch(JSON.stringify([webhook,state,[...receipts.values()],audit]),/synthetic-(verify|access|app)/);
});

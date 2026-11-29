import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {createPrivateFile} from '../server/privateFile.mjs';
import {verifyMetaAdsCredential,metaAdsCredentialTarget} from '../server/portal/metaAdsCredential.ts';
import {mountIntegrationCredentials} from '../server/portal/integrationCredentialAdmin.ts';
import {credentialSlot,credentialSource,type CredentialClient} from '../server/portal/integrationCredentials.ts';
import type {Employee} from '../server/portal/identity.ts';

const accountId='123456789012345';
const token='mock-meta-token-do-not-use';
const account={id:`act_${accountId}`,account_id:accountId,name:'Mock UPER ads',currency:'IDR',timezone_name:'Asia/Jakarta',account_status:1};
const now=Date.parse('2026-11-29T16:00:00Z');
function response(body:unknown,status=200){return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});}

test('Meta check uses only fixed-host GETs with header authentication and accepts an empty ad report',async()=>{
  const calls:URL[]=[];
  const request:typeof fetch=async(input,init)=>{
    const url=new URL(String(input));calls.push(url);
    assert.equal(url.origin,'https://graph.facebook.com');
    assert.equal(url.pathname.startsWith('/v25.0/'),true);
    assert.equal(init?.method,'GET');assert.equal(init?.redirect,'error');
    assert.equal((init?.headers as Record<string,string>).Authorization,`Bearer ${token}`);
    assert.equal(url.toString().includes(token),false);
    assert.ok(init?.signal);
    if(url.pathname.endsWith('/insights')){
      assert.equal(url.searchParams.get('level'),'ad');assert.equal(url.searchParams.get('limit'),'1');
      return response({data:[]});
    }
    return response(account);
  };
  assert.deepEqual(await verifyMetaAdsCredential({accountId:'act_'+accountId,key:token},request,now),{
    metaAds:{accountId,name:account.name,currency:'IDR',timezone:'Asia/Jakarta',accountStatus:1,
      verifiedAt:new Date(now).toISOString(),expirySource:'unknown'},
  });
  assert.equal(calls.length,2);
});

test('Meta rejects mismatched accounts, invalid metadata, malformed reports, permission failures and expired tokens without exposing errors',async()=>{
  for(const [body,status,kind] of [
    [{error:{code:190,error_subcode:463,message:token}},400,'meta_expired'],
    [{error:{code:190,message:token}},400,'meta_auth_rejected'],
    [{error:{code:200,message:token}},400,'meta_permission_denied'],
    [{error:{code:10}},400,'meta_permission_denied'],
    [{error:{code:4}},400,'meta_rate_limited'],
    [{error:{code:80004}},400,'meta_rate_limited'],
    [{},503,'meta_unavailable'],
    [{...account,account_id:'different'},200,'meta_response_invalid'],
    [{...account,timezone_name:'not-a-timezone'},200,'meta_response_invalid'],
    [{...account,currency:'unknown'},200,'meta_response_invalid'],
    [{...account,name:token},200,'meta_response_invalid'],
  ] as const){
    const result=await verifyMetaAdsCredential({accountId,key:token},async()=>response(body,status),now);
    assert.deepEqual(result,{kind});assert.equal(JSON.stringify(result).includes(token),false);
  }
  for(const report of [{},{data:null},{error:{code:200,message:token}}]){
    assert.deepEqual(await verifyMetaAdsCredential({accountId,key:token},async(input)=>
      response(String(input).includes('/insights?')?report:account),now),
      {kind:'error' in report?'meta_permission_denied':'meta_response_invalid'});
  }
  assert.deepEqual(await verifyMetaAdsCredential({accountId,key:token},async()=>{throw Error(token);},now),{kind:'meta_unavailable'});
  let calls=0;
  const noCall:typeof fetch=async()=>{calls++;throw Error('must not call');};
  for(const id of ['https://evil.invalid','12/insights','-12345','', '1234'])
    assert.deepEqual(await verifyMetaAdsCredential({accountId:id,key:token},noCall,now),{kind:'meta_response_invalid'});
  assert.deepEqual(await verifyMetaAdsCredential({accountId,key:token,expiresAt:'2026-11-28T00:00:00Z'},noCall,now),{kind:'meta_expired'});
  assert.deepEqual(await verifyMetaAdsCredential({accountId,key:token,expiresAt:'2027-01-01T00:00'},noCall,now),{kind:'meta_response_invalid'});
  assert.deepEqual(await verifyMetaAdsCredential({accountId,key:token,expiresAt:'2027-02-30T00:00:00Z'},noCall,now),{kind:'meta_response_invalid'});
  assert.equal(calls,0);
  const valid=await verifyMetaAdsCredential({accountId,key:token,expiresAt:'2027-01-01T00:00:00Z'},async(input)=>
    response(String(input).includes('/insights?')?{data:[]}:account),now);
  assert.ok('metaAds' in valid);assert.equal(valid.metaAds.expirySource,'administrator');
});

const admin:Employee={id:'mock-admin',active:true,roles:['access_admin'],scope:'all',teams:[],
  permissions:['access.read','access.users','access.roles','access.sessions','access.audit']};
const sales:Employee={id:'mock-sales',active:true,roles:['sales'],scope:'own',teams:[],permissions:['access.read']};

test('Meta vault routes enforce admin access, atomic replacement, idempotency, encrypted storage, environment separation and local revocation',{timeout:15000},async t=>{
  const directory=mkdtempSync(join(tmpdir(),'uper-meta-credential-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const file=join(directory,'keyring.json');
  createPrivateFile(file,JSON.stringify({environment:'dev',active:'test',keys:{test:randomBytes(32).toString('hex')}}));
  const previous=process.env;
  process.env={...previous,PORTAL_ENV:'dev',PORTAL_CREDENTIAL_KEYRING_FILE:file};
  t.after(()=>{process.env=previous;});
  let slots=new Map<string,any>(),operations=new Map<string,any>(),audit:any[]=[];
  const db:CredentialClient={async query(sql,p=[]){
    const slot=p.slice(0,3).join('/'),op=p.slice(0,2).join('/');
    if(sql.includes('INSERT INTO integration_credentials')&&!slots.has(slot))slots.set(slot,structuredClone(p[3]));
    if(sql.includes('UPDATE integration_credentials'))slots.set(slot,structuredClone(p[3]));
    if(sql.includes('INSERT INTO access_operations'))operations.set(op,{fingerprint:p[3],result:p[4]});
    if(sql.includes('INSERT INTO portal_audit'))audit.push(p[2]);
    return {rows:sql.includes('SELECT state FROM integration_credentials')&&slots.has(slot)?[{state:structuredClone(slots.get(slot))}]:
      sql.includes('FROM access_operations')&&operations.has(op)?[operations.get(op)]:[]};
  }};
  let failAudit=false;
  const tx=async<T>(work:(client:CredentialClient)=>Promise<T>)=>{
    const saved=structuredClone({slots,operations,audit});
    try{return await work({async query(sql,p){if(failAudit&&sql.includes('INSERT INTO portal_audit'))throw Error('mock write failure');return db.query(sql,p);}});}
    catch(error){({slots,operations,audit}=saved);throw error;}
  };
  let checks=0,deny=false,delay:Promise<void>|undefined;
  const metaRequest:typeof fetch=async(input)=>{
    checks++;await delay;
    return deny?response({error:{code:200,message:token}},400):response(String(input).includes('/insights?')?{data:[]}:account);
  };
  const routes=new Map<string,(q:any,r:any)=>void>();
  mountIntegrationCredentials({get:(path:string,fn:any)=>routes.set('GET '+path,fn),post:(path:string,fn:any)=>routes.set('POST '+path,fn)} as any,
    {pool:db,tx,authenticate:async(q:any)=>q.actor,metaRequest});
  const prefix='/api/admin/integration-credentials/:kind/:resource';
  function call(method:string,body?:any,actor:Employee|null=admin,origin='http://localhost:3000',operation?:string,resource='default'){
    return new Promise<{status:number;data:any}>(resolve=>{
      let status=200;
      const r={set:()=>{},status:(value:number)=>{status=value;return r;},json:(data:any)=>resolve({status,data})};
      routes.get(method+' '+prefix+(operation?'/results/:id':''))!({method,body,actor,params:{kind:'meta-ads',resource,id:operation},
        is:()=>true,get:()=> 'localhost:3000',protocol:'http',headers:{origin}},r);
    });
  }
  const body=(revision:number,extra:object={})=>({action:'set',revision,requestId:randomUUID(),values:{accountId,key:token},...extra});
  assert.equal((await call('GET',undefined,sales)).status,403);
  assert.equal((await call('POST',body(0),sales)).status,403);
  assert.equal((await call('GET',undefined,null)).status,401);
  assert.equal((await call('GET',undefined,{...admin,passwordChangeRequired:true})).status,401);
  assert.equal((await call('POST',body(0),admin,'https://evil.invalid')).status,403);
  assert.equal((await call('GET',undefined,admin,undefined,undefined,'wrong')).status,404);
  assert.equal(checks,0);assert.equal(slots.size,0);
  assert.equal((await call('GET')).data.source,'missing');
  const first=body(0);
  assert.equal((await call('POST',first)).data.outcome,'verified');
  const state=()=>slots.get('dev/meta-ads/default');
  const original=structuredClone(state().active);
  const read=(await call('GET')).data;
  assert.equal(read.source,'managed');assert.equal(read.metaAds.accountId,accountId);
  assert.equal(read.metaAds.expirySource,'unknown');
  assert.equal(JSON.stringify(read).includes(token),false);
  assert.equal(JSON.stringify({slots:[...slots],audit,operations:[...operations]}).includes(token),false);
  assert.equal(credentialSource(state(),credentialSlot('meta-ads','default'),metaAdsCredentialTarget(),()=>undefined).value?.key,token);
  const before=checks;
  assert.equal((await call('POST',first)).data.outcome,'verified');assert.equal(checks,before);assert.equal(audit.length,1);
  assert.equal((await call('POST',{...first,values:{accountId,key:'another-token'}})).status,409);
  assert.equal((await call('POST',body(0))).status,409);
  const lookup=await call('GET',undefined,admin,undefined,first.requestId);
  assert.equal(lookup.data.state,'committed');assert.equal(JSON.stringify(lookup.data).includes(token),false);
  deny=true;
  const failed=await call('POST',body(1));
  assert.equal(failed.data.outcome,'failed');assert.equal(failed.data.diagnostic.kind,'meta_permission_denied');
  assert.deepEqual(state().active,original);assert.equal(state().revision,2);
  // Failure of a final transactional write must leave the old encrypted version usable.
  deny=false;failAudit=true;
  assert.equal((await call('POST',body(2))).status,503);
  assert.deepEqual(state().active,original);assert.equal(state().revision,2);
  failAudit=false;
  let resume!:()=>void;delay=new Promise<void>(resolve=>{resume=resolve;});
  // Clear the failed operation's verification lease as if its timeout elapsed.
  state().setup.until=0;
  const running=call('POST',body(2));
  const deadline=Date.now()+3000;
  while(checks===before+3){assert.ok(Date.now()<deadline,'verification did not start');await new Promise(resolve=>setImmediate(resolve));}
  const conflict=await call('POST',body(2));assert.equal(conflict.status,409);
  assert.equal(conflict.data.error,'credential_verification_running');
  resume();delay=undefined;
  assert.equal((await running).data.outcome,'verified');
  process.env.PORTAL_ENV='test';assert.equal((await call('GET')).data.source,'missing');process.env.PORTAL_ENV='dev';
  const revoked=await call('POST',{action:'revoke',revision:3,requestId:randomUUID()});
  assert.equal(revoked.status,200);assert.equal((await call('GET')).data.source,'revoked');
  assert.equal(state().active,undefined);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MetaAdsSpendDashboard} from '../src/components/crm/MetaAdsSpendDashboard.tsx';
import {metaSyncFailureLabel,staleMetaSyncFailure} from '../src/utils/metaAdsSpend.ts';
import {mountIntegrationCredentials} from '../server/portal/integrationCredentialAdmin.ts';

test('Meta dashboard distinguishes zero and missing days and never uses CRM test payments for a real conversion cost',()=>{
  const data={from:'2026-11-22',to:'2026-11-23',settings:{revision:1,enabled:true},status:{through:'2026-11-22',lastSuccessAt:'2026-11-23T00:00:00Z'},
    days:[{date:'2026-11-22',accountId:'123456789',accountName:'Account',currency:'IDR',extractedAt:'2026-11-23T00:00:00Z',total:0,ads:[],digest:'fixture'}],
    crmTestPayments:999999};
  const html=renderToStaticMarkup(createElement(MetaAdsSpendDashboard,{data,lang:'zh',isLight:true}));
  assert.ok(html.includes('2026-11-22'));assert.ok(html.includes('2026-11-23'));
  assert.ok(html.includes('未同步'));assert.ok(html.includes('真实转化成本：不可计算'));
  assert.ok(html.includes('报名和付款均不作为真实转化分母'));assert.ok(!html.includes('999999'));
  for(const lang of ['en','id','zh'] as const){
    assert.notEqual(metaSyncFailureLabel('permission_denied',lang),metaSyncFailureLabel('report_mismatch',lang));
    assert.ok(metaSyncFailureLabel('unknown',lang));
  }
});

test('sync configuration and manual sync reject sales, anonymous, first-password and cross-origin requests before invoking sync',async()=>{
  const admin={id:'admin',active:true,roles:['access_admin'],scope:'all',teams:[],permissions:['access.read','access.users','access.roles','access.sessions','access.audit']};
  const sales={...admin,id:'sales',roles:['sales'],permissions:['access.read']};
  const routes=new Map<string,(q:any,r:any)=>void>();let runs=0,supported=true;
  const state=new Map<string,any>([['meta_ads_sync_v1:dev',{revision:0,enabled:true}]]);
  let audit=0;
  const db={async query(sql:string,p:any[]=[]){
    if(sql.startsWith('INSERT INTO portal_settings'))state.set(p[0],p[1]);
    if(sql.startsWith('INSERT INTO portal_audit'))audit++;
    if(sql.startsWith('SELECT value FROM portal_settings'))return {rows:state.has(p[0])?[{value:state.get(p[0])}]:[]};
    return {rows:[]};
  }};
  const previous=process.env.PORTAL_ENV;process.env.PORTAL_ENV='dev';
  try{
    mountIntegrationCredentials({get:(path:string,fn:any)=>routes.set('GET '+path,fn),post:(path:string,fn:any)=>routes.set('POST '+path,fn)} as any,
      {pool:db,tx:async work=>work(db),authenticate:async(q:any)=>q.actor,metaSyncSupported:()=>supported,
        metaSyncRun:async()=>{runs++;return {skipped:false,from:'2026-11-22',to:'2026-11-28',days:7,changedDays:7};}});
    function call(method:string,body?:object,actor:any=admin,origin='http://localhost:3000'){
      return new Promise<{status:number;data:any}>(resolve=>{
        let status=200;const r={set:()=>{},status:(next:number)=>{status=next;return r;},json:(data:any)=>resolve({status,data})};
        routes.get(method+' /api/admin/integration-credentials/meta-spend-sync')!({method,body,actor,protocol:'http',is:()=>true,get:()=> 'localhost:3000',headers:{origin}},r);
      });
    }
    for(const actor of [sales,null,{...admin,passwordChangeRequired:true}])assert.ok((await call('POST',{action:'run'},actor)).status>=401);
    assert.equal((await call('POST',{action:'run'},admin,'https://evil.invalid')).status,403);
    assert.equal(runs,0);assert.equal(audit,0);
    assert.equal((await call('GET',undefined,sales)).status,403);
    assert.equal((await call('GET')).data.credentialSavedAt,null,'no saved token means no newer credential');
    assert.equal((await call('POST',{action:'set',enabled:false,revision:0})).data.settings.enabled,false);assert.equal(audit,1);
    assert.equal((await call('POST',{action:'set',enabled:false,revision:0})).status,409);
    assert.equal((await call('POST',{action:'set',enabled:true,revision:1})).data.error,'credential_meta_key_required');
    assert.equal((await call('POST',{action:'run'})).data.changedDays,7);assert.equal(runs,1);
    supported=false;assert.equal((await call('POST',{action:'run'})).status,403);assert.equal(runs,1);
  }finally{if(previous===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=previous;}
});

test('a credential failure from before the current token was saved is not shown as the current problem',()=>{
  const failed={state:'failed' as const,attemptedAt:'2026-12-02T11:30:00.000Z',error:'credential_missing'};
  assert.equal(staleMetaSyncFailure(failed,'2026-12-02T11:39:21.279Z'),true);
  assert.equal(staleMetaSyncFailure(failed,'2026-12-02T11:20:00.000Z'),false,'a token saved before the failed run is still the cause');
  assert.equal(staleMetaSyncFailure(failed,null),false,'without a saved token the failure stays');
  assert.equal(staleMetaSyncFailure({...failed,error:'token_rejected'},'2026-12-02T11:39:21.279Z'),true);
  assert.equal(staleMetaSyncFailure({...failed,error:'report_mismatch'},'2026-12-02T11:39:21.279Z'),false,'account data problems are not fixed by a new token');
  assert.equal(staleMetaSyncFailure({...failed,attemptedAt:undefined},'2026-12-02T11:39:21.279Z'),true);
  assert.equal(staleMetaSyncFailure({state:'success'},'2026-12-02T11:39:21.279Z'),false);
});

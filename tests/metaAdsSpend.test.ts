import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createPrivateFile} from '../server/privateFile.mjs';
import {fetchMetaSpend,metaSyncSlot,syncMetaSpend,readMetaSpendDashboard,saveMetaSyncSettings,readMetaSyncStatus} from '../server/portal/metaAdsSpend.ts';
import {credentialSlot,makeCredentialVersion,type CredentialClient} from '../server/portal/integrationCredentials.ts';
import {metaAdsCredentialTarget} from '../server/portal/metaAdsCredential.ts';
import {groupMetaSpend} from '../src/utils/metaAdsSpend.ts';
import {salesWallboardSnapshot} from '../src/utils/salesWallboard.ts';

const accountId='123456789012345',campaignId='223456789012345',adsetId='323456789012345',adId='423456789012345';
const token='synthetic-meta-access-token';
const now=Date.parse('2026-11-29T05:11:00Z');
const since='2026-11-22',until='2026-11-28';
const account={id:'act_'+accountId,account_id:accountId,name:'Mock account',currency:'IDR',timezone_name:'Asia/Jakarta'};
function json(value:unknown,status=200){return new Response(JSON.stringify(value),{status});}
function graphFixture(){
  const calls:URL[]=[];
  let spend='123.1250',error=false;
  const request:typeof fetch=async(input,init)=>{
    const url=new URL(String(input));calls.push(url);
    assert.equal(url.origin,'https://graph.facebook.com');assert.equal(init?.method,'GET');assert.equal(init?.redirect,'error');
    assert.equal((init?.headers as Record<string,string>).Authorization,'Bearer '+token);
    assert.equal(url.toString().includes(token),false);
    if(error)return json({error:{code:200,message:'Provider reflected '+token}},403);
    if(!url.pathname.endsWith('/insights'))return json(account);
    const level=url.searchParams.get('level');
    assert.equal(url.searchParams.get('time_increment'),'1');
    const range=JSON.parse(url.searchParams.get('time_range')!);
    const row={account_id:accountId,date_start:range.until,date_stop:range.until,spend,
      ...(level!=='account'?{campaign_id:campaignId,campaign_name:'Mock campaign'}:{}),
      ...(['adset','ad'].includes(level!)?{adset_id:adsetId,adset_name:'Mock set'}:{}),
      ...(level==='ad'?{ad_id:adId,ad_name:'Mock ad'}:{})};
    return json({data:[row]});
  };
  return {request,calls,amount:(value:string)=>{spend=value;},fail:(value:boolean)=>{error=value;}};
}

test('Meta daily spend verifies independent totals, preserves decimal precision, and records real zero days',async()=>{
  const g=graphFixture(),days=await fetchMetaSpend(accountId,token,since,until,now,g.request);
  assert.equal(days.length,7);assert.equal(g.calls.length,5);
  assert.equal(days[0].total,0);assert.deepEqual(days[0].ads,[]);
  assert.equal(days.at(-1)!.total,1231250);
  assert.deepEqual(groupMetaSpend(days,'ad').map(row=>[row.campaignId,row.adsetId,row.adId,row.amount]),[[campaignId,adsetId,adId,1231250]]);
  for(const level of ['campaign','adset','ad'] as const)assert.equal(groupMetaSpend(days,level).reduce((sum,row)=>sum+row.amount,0),1231250);
  assert.equal(JSON.stringify(days).includes(token),false);
});

test('Meta daily spend rejects mismatches, duplicate rows, wrong dates/ownership, broken pagination, wrong timezone and provider errors',async()=>{
  for(const variant of ['money','parent','duplicate','date','pagination','timezone','token']){
    const base=graphFixture();
    const request:typeof fetch=async(input,init)=>{
      const url=new URL(String(input));
      const body=await (await base.request(input,init)).json();
      if(variant==='timezone'&&!url.pathname.endsWith('/insights'))body.timezone_name='America/Vancouver';
      if(variant==='token')return json({error:{code:190,message:token}},400);
      if(url.searchParams.get('level')==='ad'){
        if(variant==='money')body.data[0].spend='999.00';
        if(variant==='duplicate')body.data.push(body.data[0]);
        if(variant==='date')body.data[0].date_start='2026-11-29';
        if(variant==='pagination')body.paging={next:'https://evil.invalid/?access_token='+token};
      }
      if(variant==='parent'&&url.searchParams.get('level')==='adset')body.data[0].campaign_id='923456789012345';
      return json(body);
    };
    await assert.rejects(fetchMetaSpend(accountId,token,since,until,now,request),error=>{
      assert.equal(String(error).includes(token),false);
      return /report_mismatch|report_invalid|report_incomplete|account_timezone|token_rejected/.test(String(error));
    });
  }
  const g=graphFixture();g.fail(true);
  await assert.rejects(fetchMetaSpend(accountId,token,since,until,now,g.request),/permission_denied/);
  await assert.rejects(fetchMetaSpend(accountId,token,since,'2026-11-29',now,g.request),/complete Jakarta/);
});

test('Meta pagination follows only safe cursors on the original fixed-host query',async()=>{
  const g=graphFixture();let cursorCalls=0;
  const request:typeof fetch=async(input,init)=>{
    const url=new URL(String(input));
    if(url.searchParams.get('level')==='ad'){
      if(!url.searchParams.has('after'))return json({data:[],paging:{next:'https://evil.invalid/?access_token='+token,cursors:{after:'next-page'}}});
      assert.equal(url.searchParams.get('after'),'next-page');cursorCalls++;
    }
    return g.request(input,init);
  };
  assert.equal((await fetchMetaSpend(accountId,token,since,until,now,request)).length,7);assert.equal(cursorCalls,1);
});

test('WIB scheduler uses four daily slots independent of developer timezone',()=>{
  assert.equal(metaSyncSlot(Date.parse('2026-11-28T23:09:00Z')),undefined);
  assert.equal(metaSyncSlot(Date.parse('2026-11-28T23:10:00Z')),'2026-11-29 06:10');
  assert.equal(metaSyncSlot(Date.parse('2026-11-29T05:10:00Z')),'2026-11-29 12:10');
  assert.equal(metaSyncSlot(Date.parse('2026-11-29T11:10:00Z')),'2026-11-29 18:10');
  assert.equal(metaSyncSlot(Date.parse('2026-11-29T16:10:00Z')),'2026-11-29 23:10');
});

test('sync atomically stores seven initial days, refreshes three days, preserves on failure and has zero duplicate day writes',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'uper-meta-spend-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const file=join(directory,'keyring');createPrivateFile(file,JSON.stringify({environment:'dev',active:'test',keys:{test:randomBytes(32).toString('hex')}}));
  const previousEnv=process.env;process.env={...previousEnv,PORTAL_ENV:'dev',PORTAL_CREDENTIAL_KEYRING_FILE:file};
  t.after(()=>{process.env=previousEnv;});
  const slot=credentialSlot('meta-ads','default');
  let version={...makeCredentialVersion(slot,metaAdsCredentialTarget(),{accountId,key:token}),metaAds:{accountId}};
  let saved=new Map<string,any>(),dayWrites=0,failDayWrite=false;
  const queries:string[]=[];
  const db:CredentialClient={async query(sql,p=[]){
    queries.push(sql);
    assert.ok(!/enrollment_orders|enrollment_receipts|payment_analytics|outbox|notification_jobs/.test(sql),'must not read CRM denominators or send events');
    if(sql.includes('SELECT state FROM integration_credentials'))return {rows:[{state:{revision:1,managed:true,active:version}}]};
    if(sql.startsWith('SELECT value FROM portal_settings WHERE id='))return {rows:saved.has(p[0])?[{value:structuredClone(saved.get(p[0]))}]:[]};
    if(sql.startsWith('SELECT value FROM portal_settings WHERE id>='))return {rows:[...saved].filter(([id])=>id>=p[0]&&id<p[1]).map(([,value])=>({value:structuredClone(value)}))};
    if(sql.startsWith('INSERT INTO portal_settings')){
      if(String(p[0]).startsWith('meta_ads_daily_v1:')){if(failDayWrite)throw Error('fake transaction failure');dayWrites++;}
      saved.set(p[0],structuredClone(p[1]));
    }
    return {rows:[]};
  }};
  let beforeCommit:(()=>void)|undefined;
  const store={db,lock:async<T>(work:()=>Promise<T>)=>work(),transaction:async<T>(work:(c:CredentialClient)=>Promise<T>)=>{
    const snapshot=structuredClone(saved),writes=dayWrites;
    beforeCommit?.();
    try{return await work(db);}catch(error){saved=snapshot;dayWrites=writes;throw error;}
  }};
  const g=graphFixture();
  const options={clock:()=>now,request:g.request};
  assert.deepEqual(await syncMetaSpend(store,'dev',{...options,scheduled:true}),{skipped:true});assert.equal(saved.size,0);
  assert.deepEqual(await syncMetaSpend(store,'dev',options),{skipped:false,from:since,to:until,days:7,changedDays:7});assert.equal(dayWrites,7);
  assert.deepEqual(await syncMetaSpend(store,'dev',options),{skipped:false,from:'2026-11-26',to:until,days:3,changedDays:0});assert.equal(dayWrites,7);
  g.amount('200.00');await syncMetaSpend(store,'dev',options);assert.equal(dayWrites,8);
  const stable=structuredClone([...saved].filter(([key])=>key.startsWith('meta_ads_daily_v1:')));
  g.fail(true);assert.equal((await syncMetaSpend(store,'dev',options) as any).error,'permission_denied');
  assert.deepEqual([...saved].filter(([key])=>key.startsWith('meta_ads_daily_v1:')),stable);
  assert.ok((await readMetaSyncStatus(db,'dev')).lastSuccessAt);
  g.fail(false);g.amount('300.00');failDayWrite=true;
  assert.equal((await syncMetaSpend(store,'dev',options) as any).error,'sync_failed');
  assert.deepEqual([...saved].filter(([key])=>key.startsWith('meta_ads_daily_v1:')),stable);failDayWrite=false;
  beforeCommit=()=>{version={...makeCredentialVersion(slot,metaAdsCredentialTarget(),{accountId,key:token}),metaAds:{accountId}};};
  assert.equal((await syncMetaSpend(store,'dev',options) as any).error,'credential_changed');
  assert.deepEqual([...saved].filter(([key])=>key.startsWith('meta_ads_daily_v1:')),stable);beforeCommit=undefined;
  await saveMetaSyncSettings(db,'dev',true,0);
  assert.equal((await syncMetaSpend(store,'dev',{...options,scheduled:true}) as any).changedDays,1);
  const calls=g.calls.length;
  assert.deepEqual(await syncMetaSpend(store,'dev',{...options,scheduled:true}),{skipped:true});assert.equal(g.calls.length,calls);
  assert.equal((await readMetaSpendDashboard(db,'dev',since,until)).days.length,7);
  assert.equal((await readMetaSpendDashboard(db,'test',since,until)).days.length,0);
  await assert.rejects(saveMetaSyncSettings(db,'dev',false,0),/credential_conflict/);
  // A recovered process can safely resume an interrupted slot after its request deadline.
  const statusKey='meta_ads_sync_status_v1:dev';saved.set(statusKey,{...saved.get(statusKey),state:'running',attemptedAt:new Date(now-180000).toISOString()});
  assert.equal((await syncMetaSpend(store,'dev',{...options,scheduled:true}) as any).changedDays,0);
  assert.equal(JSON.stringify([...saved]).includes(token),false);
});

test('public wallboard projection does not expose private Meta account reports or sync controls',()=>{
  const result=salesWallboardSnapshot({metaAds:{privateAccount:'must-not-appear'},upcoming:[],reservationOutcomes:{entries:[]}} as any);
  assert.equal('metaAds' in result,false);assert.equal(JSON.stringify(result).includes('must-not-appear'),false);
});

test('company test uses only its own encrypted credential and report namespace, with three-day replay and failed-run preservation',async t=>{
 const directory=mkdtempSync(join(tmpdir(),'uper-meta-company-'));
 t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const file=join(directory,'keyring');createPrivateFile(file,JSON.stringify({environment:'test',active:'test',keys:{test:randomBytes(32).toString('hex')}}));
 const previous=process.env;process.env={...previous,PORTAL_ENV:'test',PORTAL_CREDENTIAL_KEYRING_FILE:file};t.after(()=>{process.env=previous;});
 const slot=credentialSlot('meta-ads','default','test');
 const active={...makeCredentialVersion(slot,metaAdsCredentialTarget(),{accountId,key:token}),metaAds:{accountId}};
 const untouched={fixture:'existing local report'};
 let saved=new Map<string,any>([['meta_ads_daily_v1:dev:2026-11-28:'+accountId,untouched],['meta_ads_sync_v1:test',{revision:1,enabled:true}]]);
 const db:CredentialClient={async query(sql,p=[]){
  if(sql.includes('SELECT state FROM integration_credentials')){assert.equal(p[0],'test');return {rows:[{state:{revision:1,managed:true,active}}]};}
  if(sql.startsWith('SELECT value FROM portal_settings WHERE id='))return {rows:saved.has(p[0])?[{value:structuredClone(saved.get(p[0]))}]:[]};
  if(sql.startsWith('INSERT INTO portal_settings')){assert.ok(String(p[0]).includes(':test'));saved.set(p[0],structuredClone(p[1]));}
  return {rows:[]};
 }};
 const store={db,lock:async<T>(work:()=>Promise<T>)=>work(),transaction:async<T>(work:(c:CredentialClient)=>Promise<T>)=>{
  const before=structuredClone(saved);try{return await work(db);}catch(error){saved=before;throw error;}
 }};
 const g=graphFixture();const options={clock:()=>now,request:g.request};
 assert.equal((await syncMetaSpend(store,'test',{...options,scheduled:true}) as any).changedDays,7);
 const replay=await syncMetaSpend(store,'test',options);assert.equal((replay as any).from,'2026-11-26');assert.equal((replay as any).changedDays,0);
 const before=structuredClone([...saved].filter(([key])=>key.startsWith('meta_ads_daily_v1:')));
 g.fail(true);assert.equal((await syncMetaSpend(store,'test',options) as any).error,'permission_denied');
 assert.deepEqual([...saved].filter(([key])=>key.startsWith('meta_ads_daily_v1:')),before);
 assert.deepEqual(saved.get('meta_ads_daily_v1:dev:2026-11-28:'+accountId),untouched);
 assert.equal((await readMetaSyncStatus(db,'test')).through,'2026-11-28');
});

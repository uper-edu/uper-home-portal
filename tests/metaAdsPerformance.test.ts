import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createPrivateFile} from '../server/privateFile.mjs';
import {assignReportedEvents,fetchMetaPerformance,metaPerformanceTodayFreshMs,missingMetaPerformanceSync,performanceSyncRange,performanceTodayDue,readMetaPerformance,readMetaPerformanceSelection,readMetaPerformanceToday,syncMetaPerformance,syncMetaPerformanceOpen,syncMetaPerformanceToday} from '../server/portal/metaAdsPerformance.ts';
import {credentialSlot,makeCredentialVersion,type CredentialClient} from '../server/portal/integrationCredentials.ts';
import {metaAdsCredentialTarget} from '../server/portal/metaAdsCredential.ts';
import {jakartaInstant,metaConversionColumnsConfirmed,metaPerformanceDefaultRange,metaPerformanceSelection,presentMetaPerformance} from '../src/utils/metaAdsPerformance.ts';

const accountId='123456789012345',campaignId='223456789012345',adsetId='323456789012345',adId='423456789012345',otherAd='523456789012345';
const token='synthetic-meta-access-token';
const now=Date.parse('2026-11-29T05:11:00Z');
const from='2026-11-01',to='2026-11-28';
const account={id:'act_'+accountId,account_id:accountId,name:'Mock account',currency:'IDR',timezone_name:'Asia/Jakarta'};

function json(value:unknown,status=200){return new Response(JSON.stringify(value),{status});}
function graphFixture(options:{accountSpend?:string;adSpend?:string;timezone?:string;duplicate?:boolean;paging?:boolean;draft?:boolean;since?:string;until?:string;emptyAccount?:boolean}={}){
  const calls:URL[]=[];
  const request:typeof fetch=async(input,init)=>{
    const url=new URL(String(input));calls.push(url);
    assert.equal(init?.method,'GET');assert.equal(init?.redirect,'error');
    assert.equal((init?.headers as Record<string,string>).Authorization,'Bearer '+token);
    assert.equal(url.toString().includes(token),false);
    if(url.pathname.endsWith('/ads'))return json({data:[{
      id:adId,name:'Enrollment ad',effective_status:'ACTIVE',campaign_id:campaignId,adset_id:adsetId,
      campaign:{id:campaignId,name:'Enrollment'},adset:{id:adsetId,name:'HSK',daily_budget:'24000'},
    },...(options.draft?[{id:otherAd,name:'Draft ad',effective_status:'IN_PROCESS',campaign_id:campaignId,adset_id:adsetId,
      campaign:{id:campaignId,name:'Enrollment'},adset:{id:adsetId,name:'HSK'}}]:[])]});
    if(url.pathname.endsWith('/insights')){
      const level=url.searchParams.get('level');
      const range=JSON.parse(url.searchParams.get('time_range')!);
      assert.equal(url.searchParams.get('time_increment'),null);
      const since=options.since??from,until=options.until??to;
      assert.equal(range.since,since);assert.equal(range.until,until);
      if(options.paging&&level==='ad')return json({data:[],paging:{next:'https://evil.invalid',cursors:{after:'cursor-1'}}});
      const actions=[
        {action_type:'landing_page_view',value:'8'},{action_type:'omni_landing_page_view',value:'10'},
        {action_type:'view_content',value:'3'},{action_type:'omni_view_content',value:'4'},
        {action_type:'lead',value:'2'},
        {action_type:'initiate_checkout',value:'7'},{action_type:'omni_initiated_checkout',value:'1'},
        {action_type:'purchase',value:'9'},{action_type:'omni_purchase',value:'3'},
        {action_type:'offsite_conversion.fb_pixel_purchase',value:'0'},
        {action_type:'onsite_conversion.messaging_conversation_started_7d',value:'2'},
      ];
      if(level==='account')return json({data:options.emptyAccount?[]:[{account_id:accountId,date_start:since,date_stop:until,spend:options.accountSpend??'500.5710',impressions:'37985',inline_link_clicks:'805',cpm:'13178.0000',inline_link_click_ctr:'2.120000',cost_per_inline_link_click:'622.0000',actions}]});
      const row={account_id:accountId,date_start:since,date_stop:until,campaign_id:campaignId,campaign_name:'Enrollment',adset_id:adsetId,adset_name:'HSK',ad_id:adId,ad_name:'Enrollment ad',spend:options.adSpend??'262.1130',impressions:'19966',inline_link_clicks:'395',cpm:'13128.0000',inline_link_click_ctr:'1.980000',cost_per_inline_link_click:'664.0000',actions};
      return json({data:options.duplicate?[row,row]:[row]});
    }
    return json({...account,timezone_name:options.timezone??account.timezone_name});
  };
  return {request,calls};
}

test('range report keeps account totals when ad spend differs, shows Ads Manager action totals, and leaves drafts without metrics',async()=>{
  assert.equal(metaConversionColumnsConfirmed,true);
  const g=graphFixture({accountSpend:'500.5710',adSpend:'262.1130',draft:true});
  const snapshot=await fetchMetaPerformance(accountId,token,from,to,now,g.request);
  assert.equal(snapshot.accountSpend,5005710);
  assert.equal(snapshot.ads[0].spend,2621130);
  assert.equal(snapshot.ads[0].budget,24000*10000);
  assert.equal(snapshot.ads[1].spend,null);
  assert.equal(snapshot.ads[1].delivery,'IN_PROCESS');
  const view=presentMetaPerformance(snapshot,{byAd:new Map(),unassigned:{leads:0,checkouts:0,purchases:0}});
  assert.equal(view.totals.landingPageViews,8);
  assert.equal(view.totals.contentViews,4);
  assert.equal(view.totals.leads,2);
  assert.equal(view.totals.checkouts,1);
  assert.equal(view.totals.messagingConversations,2);
  assert.equal(view.totals.purchases,0);
  assert.equal(view.rows[0].purchases,0);
  assert.equal(view.rows[0].messagingConversations,2);
  assert.equal(view.rows[1].purchases,null);
  assert.equal(presentMetaPerformance(snapshot,{byAd:new Map(),unassigned:{leads:0,checkouts:0,purchases:0}},{confirmed:false}).totals.purchases,null);
  assert.equal(presentMetaPerformance(snapshot,{byAd:new Map(),unassigned:{leads:0,checkouts:0,purchases:0}},{expected:{purchases:999}}).totals.purchases,null);
  assert.equal(JSON.stringify(snapshot).includes(token),false);
});

test('range report rejects a bad timezone, duplicate ads and incomplete pages without using daily increment',async()=>{
  await assert.rejects(fetchMetaPerformance(accountId,token,from,to,now,graphFixture({timezone:'America/Vancouver'}).request),/account_timezone/);
  await assert.rejects(fetchMetaPerformance(accountId,token,from,to,now,graphFixture({duplicate:true}).request),/report_invalid/);
  await assert.rejects(fetchMetaPerformance(accountId,token,from,to,now,graphFixture({paging:true}).request),/report_incomplete/);
});

test('reported events stay on the verified ad and drop test, conflict, boundary and unknown ads',()=>{
  const ads=[{campaignId,campaignName:'Enrollment',adsetId,adsetName:'HSK',adId,adName:'Enrollment ad',delivery:'ACTIVE',budget:null,budgetPeriod:null,spend:1,impressions:1,linkClicks:1,cpm:'1',ctr:'1',cpc:'1',actions:{}}];
  const start=jakartaInstant(from).getTime(),end=jakartaInstant(to,true).getTime();
  const source={status:'verified',conflicts:[],parameters:{meta_ad_id:adId,meta_campaign_id:campaignId,meta_adset_id:adsetId}};
  const assigned=assignReportedEvents(ads,[
    {id:'lead',eventName:'Lead',mode:'live',state:'accepted',occurredAt:start,source},
    {id:'lead',eventName:'Lead',mode:'live',state:'accepted',occurredAt:start,source},
    {id:'checkout',eventName:'InitiateCheckout',mode:'live',state:'accepted',occurredAt:end-1,source},
    {id:'purchase',eventName:'Purchase',mode:'live',state:'accepted',occurredAt:start+1000,source},
    {id:'early',eventName:'Lead',mode:'live',state:'accepted',occurredAt:start-1,source},
    {id:'late',eventName:'Purchase',mode:'live',state:'accepted',occurredAt:end,source},
    {id:'test',eventName:'Lead',mode:'test_events',state:'accepted',occurredAt:start,source},
    {id:'sim',eventName:'Purchase',mode:'simulation',state:'accepted',occurredAt:start,source},
    {id:'pending',eventName:'Lead',mode:'live',state:'pending',occurredAt:start,source},
    {id:'check',eventName:'UPERConnectionCheck',mode:'live',state:'accepted',occurredAt:start,source},
    {id:'conflict',eventName:'Lead',mode:'live',state:'accepted',occurredAt:start,source:{...source,conflicts:['meta_campaign_id']}},
    {id:'fbclid',eventName:'Lead',mode:'live',state:'accepted',occurredAt:start,source:{status:'reported',conflicts:[],parameters:{}}},
    {id:'missing',eventName:'Purchase',mode:'live',state:'accepted',occurredAt:start,source:{status:'verified',conflicts:[],parameters:{meta_ad_id:'923456789012345',meta_campaign_id:campaignId,meta_adset_id:adsetId}}},
  ],from,to);
  assert.deepEqual(assigned.byAd.get(adId),{leads:1,checkouts:1,purchases:1});
  assert.deepEqual(assigned.unassigned,{leads:2,checkouts:0,purchases:1});
});

test('sync stores one range snapshot, keeps it when Meta fails, and does not rewrite daily spend',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'uper-meta-performance-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const file=join(directory,'keyring');
  createPrivateFile(file,JSON.stringify({environment:'dev',active:'test',keys:{test:randomBytes(32).toString('hex')}}));
  const previous=process.env;process.env={...previous,PORTAL_ENV:'dev',PORTAL_CREDENTIAL_KEYRING_FILE:file};
  t.after(()=>{process.env=previous;});
  const slot=credentialSlot('meta-ads','default');
  const version={...makeCredentialVersion(slot,metaAdsCredentialTarget(),{accountId,key:token}),metaAds:{accountId}};
  const dailyKey='meta_ads_daily_v1:dev:2026-11-28:'+accountId;
  const saved=new Map<string,any>([[dailyKey,{total:1}]]);
  const db:CredentialClient={async query(sql,p=[]){
    if(sql.includes('SELECT state FROM integration_credentials'))return {rows:[{state:{revision:1,managed:true,active:version}}]};
    if(sql.startsWith('SELECT value FROM portal_settings'))return {rows:saved.has(p[0])?[{value:structuredClone(saved.get(p[0]))}]:[]};
    if(sql.startsWith('INSERT INTO portal_settings')){assert.equal(String(p[0]).startsWith('meta_ads_daily_v1:'),false);saved.set(p[0],structuredClone(p[1]));}
    if(sql.includes('meta_conversion_events'))return {rows:[]};
    return {rows:[]};
  }};
  const store={db,lock:async<T>(work:()=>Promise<T>)=>work(),transaction:async<T>(work:(client:CredentialClient)=>Promise<T>)=>work(db)};
  const g=graphFixture();
  const first=await syncMetaPerformance(store,'dev',{clock:()=>now,request:g.request,from,to});
  assert.equal(first.changed,true);
  const key=`meta_ads_range_v1:dev:${accountId}:${from}:${to}`;
  const stored=saved.get(key);
  const second=await syncMetaPerformance(store,'dev',{clock:()=>now,request:g.request,from,to});
  assert.equal(second.changed,false);
  assert.equal(saved.get(dailyKey).total,1);
  const failing:typeof fetch=async()=>{throw Error('down');};
  const failed=await syncMetaPerformance(store,'dev',{clock:()=>now,request:failing,from,to});
  assert.equal(failed.error,'provider_unavailable');
  assert.equal(saved.get(key).digest,stored.digest);
  const read=await readMetaPerformance(db,'dev',from,to);
  assert.equal(read.snapshot?.accountId,accountId);
  assert.equal(performanceSyncRange(now)?.from,'2026-11-01');
  assert.equal(performanceSyncRange(now)?.to,'2026-11-28');
});

test('today snapshot stays separate, refreshes after fifteen minutes, and keeps the previous copy when Meta fails',async t=>{
  const day='2026-11-29';
  assert.equal(performanceTodayDue(undefined,now),true);
  assert.equal(performanceTodayDue(new Date(now).toISOString(),now+metaPerformanceTodayFreshMs-1),false);
  assert.equal(performanceTodayDue(new Date(now).toISOString(),now+metaPerformanceTodayFreshMs),true);
  await assert.rejects(fetchMetaPerformance(accountId,token,day,day,now,graphFixture({since:day,until:day}).request),/complete Jakarta dates/);
  await assert.rejects(fetchMetaPerformance(accountId,token,from,from,now,graphFixture().request,{allowCurrentDay:true}),/report_invalid/);
  const quiet=await fetchMetaPerformance(accountId,token,day,day,now,graphFixture({since:day,until:day,emptyAccount:true}).request,{allowCurrentDay:true});
  assert.equal(quiet.accountSpend,0);
  assert.equal(quiet.from,day);assert.equal(quiet.to,day);
  const directory=mkdtempSync(join(tmpdir(),'uper-meta-today-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const file=join(directory,'keyring');
  createPrivateFile(file,JSON.stringify({environment:'dev',active:'test',keys:{test:randomBytes(32).toString('hex')}}));
  const previous=process.env;process.env={...previous,PORTAL_ENV:'dev',PORTAL_CREDENTIAL_KEYRING_FILE:file};
  t.after(()=>{process.env=previous;});
  const slot=credentialSlot('meta-ads','default');
  const version={...makeCredentialVersion(slot,metaAdsCredentialTarget(),{accountId,key:token}),metaAds:{accountId}};
  const rangeKey=`meta_ads_range_v1:dev:${accountId}:${from}:${to}`;
  const dailyKey='meta_ads_daily_v1:dev:'+day+':'+accountId;
  const saved=new Map<string,any>([[rangeKey,{digest:'closed'}],[dailyKey,{total:1}]]);
  const db:CredentialClient={async query(sql,p=[]){
    if(sql.includes('SELECT state FROM integration_credentials'))return {rows:[{state:{revision:1,managed:true,active:version}}]};
    if(sql.startsWith('SELECT value FROM portal_settings'))return {rows:saved.has(p[0])?[{value:structuredClone(saved.get(p[0]))}]:[]};
    if(sql.startsWith('INSERT INTO portal_settings')){assert.equal(String(p[0]).startsWith('meta_ads_today_v1:'),true);saved.set(p[0],structuredClone(p[1]));}
    if(sql.includes('meta_conversion_events'))return {rows:[]};
    return {rows:[]};
  }};
  const store={db,lock:async<T>(work:()=>Promise<T>)=>work(),transaction:async<T>(work:(client:CredentialClient)=>Promise<T>)=>work(db)};
  const g=graphFixture({since:day,until:day,accountSpend:'12.0000',adSpend:'12.0000'});
  const first=await syncMetaPerformanceToday(store,'dev',{clock:()=>now,request:g.request});
  assert.equal(first.changed,true);
  const key=`meta_ads_today_v1:dev:${accountId}:${day}`;
  assert.equal(saved.get(key).accountSpend,120000);
  assert.equal(saved.get(rangeKey).digest,'closed');
  assert.equal(saved.get(dailyKey).total,1);
  const calls=g.calls.length;
  const recent=await syncMetaPerformanceToday(store,'dev',{clock:()=>now+60_000,request:g.request});
  assert.equal(recent.skipped,true);
  assert.equal(g.calls.length,calls);
  const forced=await syncMetaPerformanceToday(store,'dev',{clock:()=>now+60_000,request:g.request,force:true});
  assert.equal(forced.changed,false);
  assert.equal(saved.get(key).extractedAt,new Date(now+60_000).toISOString());
  const failing:typeof fetch=async()=>{throw Error('down');};
  const failed=await syncMetaPerformanceToday(store,'dev',{clock:()=>now+60_000+metaPerformanceTodayFreshMs,request:failing});
  assert.equal(failed.error,'provider_unavailable');
  assert.equal(saved.get(key).accountSpend,120000);
  const read=await readMetaPerformanceToday(db,'dev',now+metaPerformanceTodayFreshMs);
  assert.equal(read.day,day);
  assert.equal(read.snapshot?.to,day);
  const view=presentMetaPerformance(read.snapshot,read.reported,{partial:true});
  assert.equal(view.partial,true);
  assert.equal(view.totals.spend,120000);
});

test('the first acquisition view syncs only a missing range or today snapshot',()=>{
  assert.deepEqual(missingMetaPerformanceSync({rangeReady:false,todayReady:false,from:'2026-12-01',to:'2026-12-07'}),{range:true,today:true});
  assert.deepEqual(missingMetaPerformanceSync({rangeReady:true,todayReady:true,from:'2026-12-01',to:'2026-12-07'}),{range:false,today:false});
  assert.deepEqual(missingMetaPerformanceSync({rangeReady:false,todayReady:false,from:'2026-12-08',to:'2026-12-07'}),{range:false,today:true});
});

test('a selected range can include today without replacing the saved completed range',async t=>{
  const openFrom='2026-11-23',openTo='2026-11-29';
  assert.equal(metaPerformanceSelection(openFrom,openTo,now).open,true);
  const builtIn=metaPerformanceDefaultRange(now);
  assert.equal(builtIn.from,'2026-11-23');
  assert.equal(builtIn.to,'2026-11-29');
  assert.equal(builtIn.open,true);
  assert.equal(metaPerformanceSelection(from,to,now).open,false);
  assert.throws(()=>metaPerformanceSelection(openTo,'2026-11-30',now),/report_invalid/);
  await assert.rejects(fetchMetaPerformance(accountId,token,openFrom,openTo,now,graphFixture({since:openFrom,until:openTo}).request),/complete Jakarta dates/);
  const directory=mkdtempSync(join(tmpdir(),'uper-meta-open-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const file=join(directory,'keyring');
  createPrivateFile(file,JSON.stringify({environment:'dev',active:'test',keys:{test:randomBytes(32).toString('hex')}}));
  const previous=process.env;process.env={...previous,PORTAL_ENV:'dev',PORTAL_CREDENTIAL_KEYRING_FILE:file};
  t.after(()=>{process.env=previous;});
  const slot=credentialSlot('meta-ads','default');
  const version={...makeCredentialVersion(slot,metaAdsCredentialTarget(),{accountId,key:token}),metaAds:{accountId}};
  const closedKey=`meta_ads_range_v1:dev:${accountId}:${from}:${to}`;
  const saved=new Map<string,any>([[closedKey,{digest:'closed',accountSpend:1}]]);
  const db:CredentialClient={async query(sql,p=[]){
    if(sql.includes('SELECT state FROM integration_credentials'))return {rows:[{state:{revision:1,managed:true,active:version}}]};
    if(sql.startsWith('SELECT value FROM portal_settings'))return {rows:saved.has(p[0])?[{value:structuredClone(saved.get(p[0]))}]:[]};
    if(sql.startsWith('INSERT INTO portal_settings')){assert.equal(String(p[0]).startsWith('meta_ads_open_v1:'),true);saved.set(p[0],structuredClone(p[1]));}
    if(sql.includes('meta_conversion_events'))return {rows:[]};
    return {rows:[]};
  }};
  const store={db,lock:async<T>(work:()=>Promise<T>)=>work(),transaction:async<T>(work:(client:CredentialClient)=>Promise<T>)=>work(db)};
  const g=graphFixture({since:openFrom,until:openTo,accountSpend:'20.0000',adSpend:'20.0000'});
  const first=await syncMetaPerformanceOpen(store,'dev',openFrom,openTo,{clock:()=>now,request:g.request});
  assert.equal(first.changed,true);
  const key=`meta_ads_open_v1:dev:${accountId}:${openFrom}:${openTo}`;
  assert.equal(saved.get(key).accountSpend,200000);
  assert.equal(saved.get(closedKey).digest,'closed');
  const calls=g.calls.length;
  const recent=await syncMetaPerformanceOpen(store,'dev',openFrom,openTo,{clock:()=>now+60_000,request:g.request});
  assert.equal(recent.skipped,true);
  assert.equal(g.calls.length,calls);
  const failing:typeof fetch=async()=>{throw Error('down');};
  const failed=await syncMetaPerformanceOpen(store,'dev',openFrom,openTo,{clock:()=>now+metaPerformanceTodayFreshMs,request:failing});
  assert.equal(failed.error,'provider_unavailable');
  assert.equal(saved.get(key).accountSpend,200000);
  assert.equal(saved.get(key).syncError,'provider_unavailable');
  const read=await readMetaPerformanceSelection(db,'dev',openFrom,openTo,now+metaPerformanceTodayFreshMs);
  assert.equal(read.open,true);
  assert.equal(read.snapshot?.accountSpend,200000);
  const view=presentMetaPerformance(read.snapshot,read.reported,{partial:true});
  assert.equal(view.partial,true);
  assert.equal(view.totals.purchases,0);
  assert.equal(view.totals.messagingConversations,2);
});


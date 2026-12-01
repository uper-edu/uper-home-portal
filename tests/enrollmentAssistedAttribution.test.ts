import assert from 'node:assert/strict';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {captureEnrollmentAssistedAttribution,recordEnrollmentAssistedAttribution,readEnrollmentAssistedAttribution} from '../server/portal/enrollmentAssistedAttribution';
import {CrmEnrollmentAttribution} from '../src/components/crm/CrmEnrollmentAttribution';

const now=Date.parse('2026-11-30T20:00:00Z');
const employee={id:'sales-session',displayName:'Sales A'};
const customer={id:'customer-1',profile:{campaignId:'first-campaign',campaign:'First campaign',promotionLinkId:'first-p',
  promotionLinkStatus:'verified',promotionSnapshot:{id:'first-p',name:'First touch',source:'website',medium:'social',landingPath:'/chat'}}};
const paid={promotionId:'paid-p',promotionName:'Enrollment ad',campaignId:'hsk',campaign:'HSK',source:'instagram',medium:'paid_social',
  landingPath:'/enrollment',verified:true,metaAds:{meta_campaign_id:'120000000000000003',meta_adset_id:'21',meta_ad_id:'22'}};
const request=(attribution:any=paid)=>({kind:'demand',record_id:'request-1',recorded_at:'2026-11-29T00:00:00Z',attribution});
function fixture(requests:any[]=[]){
  const orders=new Map<string,any>(),consultations=new Map<string,any>();
  let available=true,requestReads=0;
  const db={async query(sql:string,args:unknown[]=[]):Promise<{rows:any[]}>{
    if(sql.includes('FROM enrollment_customer_records r')){
      requestReads++;
      assert.deepEqual(args,['opportunity-1',customer.id]);
      assert.match(sql,/r\.opportunity_id=:p1/);
      assert.match(sql,/l\.id=:p2 OR l\.profile->>'\$\.identityMergedInto'=:p2/);
      assert.match(sql,/d\.state='active'/);
      assert.match(sql,/w\.state='waiting'/);
      assert.doesNotMatch(sql,/enrollment_orders/);
      return {rows:requests};
    }
    if(sql.startsWith('SELECT campaign_id FROM campaign_promotion_index'))return {rows:available?[{campaign_id:'hsk'}]:[]};
    if(sql.startsWith('SELECT id,code,config FROM trial_campaigns')){
      assert.match(sql,/FOR SHARE$/);
      return {rows:[{id:'hsk',code:'hsk',config:{promotionLinks:[{id:args[0]==='hsk'?'paid-p':args[0]}]}}]};
    }
    if(sql.includes("kind='consultation'"))return {rows:consultations.has(String(args[0]))?[{attribution:consultations.get(String(args[0]))}]:[]};
    if(sql.startsWith('INSERT INTO enrollment_record_attribution')){
      assert.match(sql,/VALUES\('order',:p1,:p2\)/);
      if(!orders.has(String(args[0])))orders.set(String(args[0]),structuredClone(args[1]));
      return {rows:[]};
    }
    if(sql.includes("kind='order'"))return {rows:orders.has(String(args[0]))?[{attribution:orders.get(String(args[0]))}]:[]};
    assert.fail('Unexpected attribution query: '+sql);
  }};
  return {db,orders,consultations,setAvailable:(value:boolean)=>{available=value;},reads:()=>requestReads};
}
const capture=(f:ReturnType<typeof fixture>)=>captureEnrollmentAssistedAttribution(f.db,customer,'opportunity-1',employee,now);

test('first acquisition is preserved as background and never fills an unknown current enrollment source',async()=>{
  const f=fixture(),original=structuredClone(customer);
  const snapshot=await capture(f);
  assert.equal(snapshot.acquisition.status,'recorded');
  assert.equal(snapshot.acquisition.promotionId,'first-p');
  assert.equal(snapshot.registration.status,'unknown');
  assert.equal(snapshot.registration.promotionId,undefined);
  assert.deepEqual(snapshot.assistedBy, {employeeId:employee.id,displayName:employee.displayName});
  assert.deepEqual(customer,original);
  assert.equal(snapshot.capturedAt,new Date(now).toISOString());
});

test('exact opportunity requests capture verified source, string Meta IDs and record evidence',async()=>{
  const f=fixture([request()]);
  const snapshot=await capture(f);
  assert.equal(snapshot.registration.status,'verified');
  assert.equal(snapshot.registration.promotionId,'paid-p');
  assert.deepEqual(snapshot.registration.metaAds,paid.metaAds);
  assert.equal(snapshot.registration.evidence[0].id,'request-1');
  assert.equal(snapshot.registration.evidence[0].verified,true);
  assert.equal(snapshot.registration.evidence[0].recordedAt,'2026-11-29T00:00:00Z');
  assert.equal(f.reads(),1);
});

test('matching sources agree regardless of Meta object order; different ads conflict instead of choosing the latest',async()=>{
  const reverse={meta_ad_id:'22',meta_adset_id:'21',meta_campaign_id:'120000000000000003'};
  const matching=fixture([request(),{...request({...paid,metaAds:reverse}),kind:'waitlist',record_id:'waitlist-1'}]);
  assert.equal((await capture(matching)).registration.status,'verified');
  const conflict=fixture([request(),{...request({...paid,metaAds:{...paid.metaAds,meta_ad_id:'23'}}),record_id:'request-2'}]);
  const result=(await capture(conflict)).registration;
  assert.equal(result.status,'conflicting');
  assert.equal(result.promotionId,undefined);
  assert.equal(result.evidence.length,2);
  assert.equal(result.evidence[1].source?.metaAds?.meta_ad_id,'23');
});

test('unrecorded source, missing promotion, mismatched campaign and mixed evidence stay unverified',async()=>{
  for(const attribution of [undefined,{...paid,verified:false},{...paid,campaignId:'other'}]){
    const f=fixture([{...request(),attribution}]);
    assert.equal((await capture(f)).registration.status,'unverified');
  }
  const missing=fixture([request()]);missing.setAvailable(false);
  assert.equal((await capture(missing)).registration.status,'unverified');
  assert.equal((await capture(fixture([request(),{...request(),record_id:'missing',attribution:null}]))).registration.status,'unverified');
});

test('consultation references must remain verified, unexpired and consistent; expired source is not credited',async()=>{
  for(const ref of [undefined,{verified:true,expiresAt:now-1,promotionId:'paid-p',campaignId:'hsk'},
    {verified:true,expiresAt:now+1,promotionId:'other',campaignId:'hsk'},
    {verified:false,expiresAt:now+1,promotionId:'paid-p',campaignId:'hsk'},
    {verified:true,expiresAt:now+1,promotionId:'paid-p',campaignId:'hsk'}]){
    const f=fixture([request({...paid,consultationReference:'consultation-1'})]);
    f.consultations.set('consultation-1',ref);
    const snapshot=await capture(f);
    assert.equal(snapshot.registration.status,ref?.verified&&ref.expiresAt>now&&ref.promotionId==='paid-p'?'verified':'unverified');
    assert.equal(snapshot.registration.evidence[0].consultationReference,'consultation-1');
  }
});

test('snapshots whitelist source fields and valid Meta IDs instead of retaining arbitrary URLs or private payload',async()=>{
  const f=fixture([request({...paid,landingPath:'https://untrusted.invalid',secret:'do-not-store',metaAds:{meta_ad_id:'{{ad.id}}',meta_adset_id:'21'}})]);
  const snapshot=await capture(f);
  assert.equal(snapshot.registration.landingPath,undefined);
  assert.deepEqual(snapshot.registration.metaAds,{meta_adset_id:'21'});
  assert.doesNotMatch(JSON.stringify(snapshot),/do-not-store|untrusted|ad\.id/);
});

test('order persistence uses original snapshot and is immutable on replay without entering the sales-link report',async()=>{
  const f=fixture([request()]);
  const snapshot=await capture(f);
  await recordEnrollmentAssistedAttribution(f.db,'order-1',snapshot);
  const captured=structuredClone(snapshot);
  snapshot.assistedBy.displayName='Changed afterwards';
  snapshot.registration.promotionId='changed';
  await recordEnrollmentAssistedAttribution(f.db,'order-1',snapshot);
  assert.deepEqual(await readEnrollmentAssistedAttribution(f.db,'order-1'),captured);
  const attribution=f.orders.get('order-1');
  assert.equal(attribution.verified,true);
  assert.equal(attribution.promotionId,'paid-p');
  assert.equal(attribution.salesAssistance,undefined);
});

test('unknown/conflicting evidence never credits acquisition as order source; old applications do not backfill',async()=>{
  const f=fixture();
  const snapshot=await capture(f);
  await recordEnrollmentAssistedAttribution(f.db,'unknown',snapshot);
  assert.equal(f.orders.get('unknown').verified,false);
  assert.equal(f.orders.get('unknown').promotionId,undefined);
  assert.equal(await recordEnrollmentAssistedAttribution(f.db,'legacy',undefined),false);
  assert.equal(f.orders.has('legacy'),false);
  assert.equal(await readEnrollmentAssistedAttribution(f.db,'legacy'),undefined);
});

test('attribution insert failures propagate to the caller transaction',async()=>{
  const snapshot=await capture(fixture());
  await assert.rejects(recordEnrollmentAssistedAttribution({query:async()=>{throw Error('fixture insert failed');}},'order',snapshot),/fixture insert failed/);
});

test('shared detail has all three labels and expandable evidence in ZH, EN and ID, including unknown/conflict/legacy',async()=>{
  const snapshot=await capture(fixture([request()]));
  for(const lang of ['zh','en','id'] as const){
    for(const status of ['verified','unknown','unverified','conflicting'] as const){
      const view={...snapshot,registration:{...snapshot.registration,status}};
      const html=renderToStaticMarkup(createElement(CrmEnrollmentAttribution,{snapshot:view,lang}));
      assert.match(html,/<details/);
      assert.match(html,/<summary/);
      assert.match(html,/sales-session/);
      assert.match(html,/120000000000000003/);
      assert.match(html,/<dt>/);
      assert.doesNotMatch(html,/undefined|NaN/);
      assert.match(html,status==='verified'?/data-tone="success"/:/data-tone="warning"/);
    }
    const legacy=renderToStaticMarkup(createElement(CrmEnrollmentAttribution,{lang}));
    assert.match(legacy,lang==='zh'?/历史申请/:lang==='en'?/historical application/:/pengajuan lama/);
  }
});

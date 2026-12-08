import test from 'node:test';import assert from 'node:assert/strict';
import {metaSource} from '../src/utils/metaConversions.ts';
import {conversionSourceProjection,extendConversionSourceProjection} from '../src/utils/conversionSourceProjection.ts';
test('Meta then Google retains independent provider IDs, original times and evidence references',()=>{
 const a={...metaSource('meta_campaign_id=100&meta_adset_id=200&meta_ad_id=300','/chat'),observedAt:'2026-12-01T10:00:00Z'},b={...metaSource('google_campaign_id=400&google_adgroup_id=500&google_ad_id=600','/enrollment'),observedAt:'2026-12-02T11:00:00Z'};
 const p=conversionSourceProjection([{id:'google-touch',business_kind:'visitor_source',business_id:'b',first_source:b,last_source:b},{id:'meta-touch',business_kind:'visitor_source',business_id:'a',first_source:a,last_source:a}]);
 assert.equal(p.first?.touchId,'meta-touch');assert.equal(p.last?.touchId,'google-touch');assert.equal(p.providers.meta?.last.source.parameters.meta_ad_id,'300');assert.equal(p.providers.google?.last.source.parameters.google_ad_id,'600');assert.equal(p.providers.google?.last.source.parameters.meta_ad_id,undefined);
 const saved=extendConversionSourceProjection(p,{id:'order',business_kind:'order',business_id:'sale',first_source:a,last_source:b});assert.equal(saved.first?.source.observedAt,a.observedAt);assert.equal(saved.providers.meta?.last.source.observedAt,a.observedAt);assert.equal(saved.last?.source.observedAt,b.observedAt);
});
test('conflicting declarations do not replace latest valid source; snapshots expose no matching or nested material',()=>{
 const good={...metaSource('meta_ad_id=300'),observedAt:'2026-12-01T10:00:00Z'},bad={...metaSource('meta_ad_id=400&meta_ad_id=500'),observedAt:'2026-12-02T10:00:00Z',fbc:'PRIVATE_CLICK',email:'PRIVATE_EMAIL',sourceProjection:{secret:'PRIVATE_NESTED'}};
 const p=conversionSourceProjection([{id:'bad',first_source:bad,last_source:bad},{id:'good',first_source:good,last_source:good}]);assert.equal(p.last?.touchId,'good');assert.equal(p.conflicts.length,1);assert.doesNotMatch(JSON.stringify(p),/PRIVATE_/);
});

test('a legacy first and latest source keep their order when original click times are unknown',()=>{
 const first=metaSource('meta_ad_id=300'),last=metaSource('google_ad_id=600');
 const p=conversionSourceProjection([{id:'legacy',first_source:first,last_source:last}]);
 assert.equal(p.first?.source.parameters.meta_ad_id,'300');assert.equal(p.last?.source.parameters.google_ad_id,'600');
 assert.equal(p.first?.source.observedAt,undefined);assert.equal(p.last?.source.observedAt,undefined);
});

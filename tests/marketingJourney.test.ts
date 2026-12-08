import test from 'node:test';import assert from 'node:assert/strict';
import {metaSource,metaSourceHeader,metaSourceFromHeader,metaRetentionMs} from '../src/utils/metaConversions.ts';
import {appendMarketingTouch,readMarketingJourney,marketingJourneyValue,mergeMarketingJourneys} from '../src/utils/marketingJourney.ts';
const now=Date.parse('2026-12-07T23:00:00Z');
test('Meta then Google survives reload and keeps separate first and latest source times',()=>{
 let j=readMarketingJourney(null,now);j=appendMarketingTouch(j,metaSource('meta_campaign_id=100&meta_adset_id=200&meta_ad_id=300'),now);
 j=appendMarketingTouch(j,metaSource('utm_source=google&google_campaign_id=400&google_adgroup_id=500&google_ad_id=600'),now+1000);
 const restored=readMarketingJourney(marketingJourneyValue(j),now+2000);assert.equal(restored.touches.length,2);
 assert.equal(restored.touches[0].parameters.meta_ad_id,'300');assert.equal(restored.touches[0].observedAt,new Date(now).toISOString());
 assert.equal(restored.touches[1].parameters.google_ad_id,'600');assert.equal(restored.touches[1].platform,'google');assert.equal(restored.touches[1].parameters.meta_ad_id,undefined);
});
test('direct navigation and reload do not refresh the originating click time',()=>{
 const ad=metaSource('meta_ad_id=300'),first=appendMarketingTouch(readMarketingJourney(null,now),ad,now,now-1000);
 const reload=appendMarketingTouch(readMarketingJourney(marketingJourneyValue(first),now+5000),ad,now+5000,now-1000);
 assert.deepEqual(reload,first);assert.deepEqual(appendMarketingTouch(reload,metaSource(''),now+9000),first);
});
test('distinct clicks and ad changes in the same day remain distinct reported evidence',()=>{
 let j=appendMarketingTouch(readMarketingJourney(null,now),metaSource('meta_ad_id=300'),now,now-1000);
 j=appendMarketingTouch(j,metaSource('meta_ad_id=300'),now+1000,now+1000);j=appendMarketingTouch(j,metaSource('meta_ad_id=301'),now+2000);
 assert.equal(j.touches.length,3);assert.notEqual(j.touches[0].observedAt,j.touches[1].observedAt);
});
test('another tab merge keeps both histories and a repeat merge is idempotent',()=>{
 const a=appendMarketingTouch(readMarketingJourney(null,now),metaSource('meta_ad_id=300'),now),b=appendMarketingTouch(readMarketingJourney(null,now),metaSource('utm_source=tiktok&tiktok_ad_id=700'),now+1000);
 const merged=mergeMarketingJourneys(a,b);assert.equal(merged.touches.length,2);assert.deepEqual(mergeMarketingJourneys(merged,a),merged);
});
test('browser cache rejects invalid, future and expired records and never restores permissions or contacts',()=>{
 const source={...metaSource('meta_ad_id=300'),observedAt:new Date(now).toISOString(),em:'secret',orderAccess:true};
 const encoded=JSON.stringify({version:1,touches:[metaSourceHeader(source)],trimmed:false});
 assert.equal(readMarketingJourney(encoded,now+metaRetentionMs+1).touches.length,0);assert.equal(readMarketingJourney(encoded,now-120000).touches.length,0);
 const restored=readMarketingJourney(encoded,now);assert.equal((restored.touches[0] as any).em,undefined);assert.equal((restored.touches[0] as any).orderAccess,undefined);
 for(const bad of ['bad','{}','{"version":2,"touches":[]}'])assert.equal(readMarketingJourney(bad,now).touches.length,0);
});
test('bounded history explicitly records trimming while retaining the original first touch',()=>{
 let j=readMarketingJourney(null,now);for(let i=0;i<40;i++)j=appendMarketingTouch(j,metaSource('meta_ad_id='+i),now+i);
 assert.equal(j.touches.length,32);assert.equal(j.trimmed,true);assert.equal(j.touches[0].parameters.meta_ad_id,'0');assert.equal(j.touches.at(-1)?.parameters.meta_ad_id,'39');
});
test('source header carries only declared original time, not caller-supplied verification authority',()=>{
 const source=metaSource('meta_ad_id=300');source.observedAt=new Date(now).toISOString();source.status='verified';source.verifiedAccountId='forged';
 const restored=metaSourceFromHeader(metaSourceHeader(source),now);assert.equal(restored.status,'reported');assert.equal(restored.verifiedAccountId,undefined);assert.equal(restored.observedAt,source.observedAt);
});

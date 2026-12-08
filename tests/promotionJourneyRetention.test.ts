import test from 'node:test';import assert from 'node:assert/strict';
import {publicPromotionJourneyUrl} from '../src/utils/promotionNavigation.ts';
test('public about, FAQ and news navigation retains source-only context and drops private query data',()=>{
 const source=new URLSearchParams('p=ad-link&meta_ad_id=300&google_ad_id=600&consult_ref=ref&sales_ref=sale&wa_context=context&email=private&order=secret');
 for(const path of ['/about','/faq','/news','/news/learning-tips']){
  const result=new URL(publicPromotionJourneyUrl(path,source),'https://uperedu.com');assert.equal(result.pathname,path);
  for(const key of ['p','meta_ad_id','google_ad_id','consult_ref','sales_ref','wa_context'])assert.equal(result.searchParams.get(key),source.get(key));
  assert.equal(result.searchParams.get('email'),null);assert.equal(result.searchParams.get('order'),null);
 }
});
test('external and internal management navigation does not receive marketing journey parameters',()=>{
 const source=new URLSearchParams('meta_ad_id=300&wa_context=context');for(const path of ['https://example.invalid','//example.invalid','/crm','/cms?page=home','/system','/login'])assert.equal(publicPromotionJourneyUrl(path,source),path);
});

test('explicit new campaign or provider never inherits the prior ad hierarchy or handoff tokens',()=>{
 const previous=new URLSearchParams('p=old&meta_campaign_id=100&meta_adset_id=200&meta_ad_id=300&consult_ref=old-ref&sales_ref=old-sale&wa_context=old-context&lang=id');
 const next=new URL(publicPromotionJourneyUrl('/enrollment?utm_source=google&google_ad_id=600',previous),'https://uperedu.com');
 for(const key of ['p','meta_campaign_id','meta_adset_id','meta_ad_id','consult_ref','sales_ref','wa_context'])assert.equal(next.searchParams.get(key),null,key);
 assert.equal(next.searchParams.get('google_ad_id'),'600');assert.equal(next.searchParams.get('lang'),'id');
});

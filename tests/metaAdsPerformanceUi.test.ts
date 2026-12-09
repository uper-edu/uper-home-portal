import assert from 'node:assert/strict';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MetaAdsPerformanceDashboard} from '../src/components/crm/MetaAdsPerformanceDashboard.tsx';
import {presentMetaPerformance,type MetaPerformanceSnapshot} from '../src/utils/metaAdsPerformance.ts';

const snapshot:MetaPerformanceSnapshot={
  from:'2026-11-01',to:'2026-11-28',currency:'IDR',accountId:'123456789012345',accountName:'Account',extractedAt:'2026-11-29T00:00:00.000Z',
  accountSpend:5005710,impressions:37985,linkClicks:805,cpm:'13178.0000',ctr:'2.120000',cpc:'622.0000',
  actions:{landing_page_view:8,omni_landing_page_view:10,view_content:3,omni_view_content:4,lead:2,initiate_checkout:7,omni_initiated_checkout:1,purchase:9,omni_purchase:3,'offsite_conversion.fb_pixel_purchase':0,'onsite_conversion.messaging_conversation_started_7d':2},
  digest:'fixture',
  ads:[{campaignId:'223456789012345',campaignName:'Enrollment',adsetId:'323456789012345',adsetName:'HSK',adId:'423456789012345',adName:'Enrollment ad',
    delivery:'ACTIVE',budget:240000000,budgetPeriod:'daily',spend:2621130,impressions:19966,linkClicks:395,cpm:'13128.0000',ctr:'1.980000',cpc:'664.0000',
    actions:{landing_page_view:8,omni_landing_page_view:10,view_content:3,omni_view_content:4,lead:2,initiate_checkout:7,omni_initiated_checkout:1,purchase:9,omni_purchase:3,'offsite_conversion.fb_pixel_purchase':0,'onsite_conversion.messaging_conversation_started_7d':2}}],
};

test('the comparison table shows Ads Manager totals beside our assigned counts',()=>{
  const reported={byAd:new Map([['423456789012345',{leads:3,checkouts:1,purchases:1}]]),unassigned:{leads:2,checkouts:0,purchases:4}};
  const shown=presentMetaPerformance(snapshot,reported);
  assert.equal(shown.rows[0].landingPageViews,8);
  assert.equal(shown.rows[0].contentViews,4);
  assert.equal(shown.totals.purchases,0);
  assert.equal(shown.totals.messagingConversations,2);
  assert.equal(shown.totals.spend,5005710);
  const html=renderToStaticMarkup(createElement(MetaAdsPerformanceDashboard,{data:{...shown,from:snapshot.from,to:snapshot.to},lang:'zh',isLight:true,today:'2026-11-29',onRange:()=>{}}));
  assert.match(html,/落地页浏览/);
  assert.match(html,/未归到广告/);
  assert.match(html,/线索 2/);
  assert.match(html,/只计 Purchase/);
  assert.match(html,/2 \/ 3/);
  assert.match(html,/消息会话/);
  assert.match(html,/0 \/ 1/);
  assert.equal(html.includes('3 / 1'),false);
  assert.equal(html.includes('9 / 1'),false);
  assert.equal(html.includes('ViewContent'),false);
  assert.match(html,/自定义/);
  assert.match(html,/最近 7 天/);
  assert.match(html,/ops-dash-query/);
  assert.match(html,/>查询</);
  const custom=renderToStaticMarkup(createElement(MetaAdsPerformanceDashboard,{data:{...shown,from:'2026-11-03',to:'2026-11-20'},lang:'zh',isLight:true,today:'2026-11-29',onRange:()=>{}}));
  assert.match(custom,/开始日期/);
  assert.match(custom,/2026-11-03/);
  const missing=renderToStaticMarkup(createElement(MetaAdsPerformanceDashboard,{data:presentMetaPerformance(null,reported),lang:'zh',isLight:true}));
  assert.match(missing,/未同步/);
  assert.equal(missing.includes('Enrollment ad'),false);
  const stale=renderToStaticMarkup(createElement(MetaAdsPerformanceDashboard,{data:{...shown,unsynced:true},lang:'zh',isLight:true}));
  assert.match(stale,/上次保存的数字/);
});

test('today is labeled unfinished and is not described as part of the completed total',()=>{
  const reported={byAd:new Map(),unassigned:{leads:0,checkouts:0,purchases:0}};
  const today=presentMetaPerformance({...snapshot,from:'2026-11-29',to:'2026-11-29'},reported,{partial:true});
  const html=renderToStaticMarkup(createElement(MetaAdsPerformanceDashboard,{data:{...today,from:'2026-11-29',to:'2026-11-29'},lang:'zh',isLight:true}));
  assert.match(html,/今天尚未结束/);
  assert.match(html,/不并入已结束日期/);
  assert.equal(html.includes('2026-11-01 – 2026-11-28'),false);
});

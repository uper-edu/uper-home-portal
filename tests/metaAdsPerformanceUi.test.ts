import assert from 'node:assert/strict';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MetaAdsPerformanceDashboard} from '../src/components/crm/MetaAdsPerformanceDashboard.tsx';
import {presentMetaPerformance,type MetaPerformanceSnapshot} from '../src/utils/metaAdsPerformance.ts';

const snapshot:MetaPerformanceSnapshot={
  from:'2026-11-01',to:'2026-11-28',currency:'IDR',accountId:'123456789012345',accountName:'Account',extractedAt:'2026-11-29T00:00:00.000Z',
  accountSpend:5005710,impressions:37985,linkClicks:805,cpm:'13178.0000',ctr:'2.120000',cpc:'622.0000',
  actions:{landing_page_view:10,view_content:4,lead:2,initiate_checkout:1,purchase:1},
  digest:'fixture',
  ads:[{campaignId:'223456789012345',campaignName:'Enrollment',adsetId:'323456789012345',adsetName:'HSK',adId:'423456789012345',adName:'Enrollment ad',
    delivery:'ACTIVE',budget:240000000,budgetPeriod:'daily',spend:2621130,impressions:19966,linkClicks:395,cpm:'13128.0000',ctr:'1.980000',cpc:'664.0000',
    actions:{landing_page_view:10,view_content:4,lead:2,initiate_checkout:1,purchase:1}}],
};

test('the comparison table shows Meta originals, our assigned counts, and blanks unconfirmed conversions',()=>{
  const reported={byAd:new Map([['423456789012345',{leads:3,checkouts:1,purchases:1}]]),unassigned:{leads:2,checkouts:0,purchases:4}};
  const hidden=presentMetaPerformance(snapshot,reported);
  const html=renderToStaticMarkup(createElement(MetaAdsPerformanceDashboard,{data:{...hidden,from:snapshot.from,to:snapshot.to},lang:'zh',isLight:true}));
  assert.match(html,/落地页浏览/);
  assert.match(html,/未归到广告/);
  assert.match(html,/线索 2/);
  assert.equal(html.includes('ViewContent'),false);
  assert.match(html,/3/);
  const shown=presentMetaPerformance(snapshot,reported,{confirmed:true});
  assert.equal(shown.rows[0].landingPageViews,10);
  assert.equal(shown.rows[0].contentViews,4);
  assert.equal(shown.totals.spend,5005710);
  const missing=renderToStaticMarkup(createElement(MetaAdsPerformanceDashboard,{data:presentMetaPerformance(null,reported),lang:'zh',isLight:true}));
  assert.match(missing,/未同步/);
  assert.equal(missing.includes('Enrollment ad'),false);
});

test('today is labeled unfinished and is not described as part of the completed total',()=>{
  const reported={byAd:new Map(),unassigned:{leads:0,checkouts:0,purchases:0}};
  const today=presentMetaPerformance({...snapshot,from:'2026-11-29',to:'2026-11-29'},reported,{partial:true});
  const html=renderToStaticMarkup(createElement(MetaAdsPerformanceDashboard,{data:{...today,from:'2026-11-29',to:'2026-11-29'},lang:'zh',isLight:true}));
  assert.match(html,/今天尚未结束/);
  assert.match(html,/不并入已结束日期/);
  assert.equal(html.includes('2026-11-01 – 2026-11-28'),false);
});

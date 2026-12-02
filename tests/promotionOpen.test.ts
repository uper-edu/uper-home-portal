import assert from 'node:assert/strict';
import test from 'node:test';
import { recordPromotionOpen } from '../src/utils/promotionLookup';

test('a promotion landing page counts one open per page load and link', () => {
  const calls: {url: string; init?: RequestInit}[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({url, init});
    return new Response('{}');
  }) as typeof fetch;
  try {
    assert.equal(recordPromotionOpen('/chat', new URLSearchParams('p=open-link-a&lang=en')), true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/api/promotion-links/open-link-a/open');
    assert.equal(calls[0].init?.method, 'POST');
    // Moving through the journey with the same link is the same open.
    assert.equal(recordPromotionOpen('/enrollment/', new URLSearchParams('p=open-link-a')), false);
    assert.equal(recordPromotionOpen('/chat', new URLSearchParams('p=open-link-a&lang=id')), false);
    // Pages that are not promotion landings, invalid or missing p never count.
    assert.equal(recordPromotionOpen('/crm/campaigns', new URLSearchParams('p=open-link-b')), false);
    assert.equal(recordPromotionOpen('/enrollment/mine', new URLSearchParams('p=open-link-b')), false);
    assert.equal(recordPromotionOpen('/chat', new URLSearchParams('p=bad%20link')), false);
    assert.equal(recordPromotionOpen('/chat', new URLSearchParams('p=open-link-b&p=open-link-c')), false);
    assert.equal(recordPromotionOpen('/', new URLSearchParams('lang=en')), false);
    assert.equal(calls.length, 1);
    // Another link opened in the same visit is a separate open.
    assert.equal(recordPromotionOpen('/', new URLSearchParams('p=open-link-b')), true);
    assert.deepEqual(calls.map(call => call.url), ['/api/promotion-links/open-link-a/open', '/api/promotion-links/open-link-b/open']);
  } finally {
    globalThis.fetch = original;
  }
});

test('a failed open report never breaks the page', () => {
  const original = globalThis.fetch;
  globalThis.fetch = (() => { throw new Error('offline'); }) as typeof fetch;
  try {
    assert.equal(recordPromotionOpen('/hsk', new URLSearchParams('p=open-link-offline')), true);
  } finally {
    globalThis.fetch = original;
  }
});

if (process.env.MYSQL_NATIVE_TEST_ENV) {
  const {setupNativeTest} = await import('./helpers/mysql.mjs');
  await setupNativeTest('promotion_open');
  const {pool} = await import('../server/portal/store.ts');
  const {trackPromotionOpen} = await import('../server/portal/mysqlCampaignStorage.ts');
  const link = {id: 'open-link', name: 'TEST open', source: 'instagram', medium: 'social', language: 'en', landingPath: '/chat'};
  const campaign = {id: 'TEST-open', code: 'camp-test-open', name: 'TEST open', promotionLinks: [link], stats: {impressions: 4, budgetCost: null}};
  await pool.query('INSERT INTO trial_campaigns(id,code,config) VALUES(:p1,:p2,:p3)', [campaign.id, campaign.code, campaign]);
  await pool.query('INSERT INTO campaign_promotion_index(p,campaign_id) VALUES(:p1,:p2)', [link.id, campaign.id]);
  const stats = async () => (await pool.query('SELECT config FROM trial_campaigns WHERE id=:p1', [campaign.id])).rows[0].config.stats;
  await test('opens through a verified link add to the campaign; unknown links change nothing', async () => {
    await Promise.all(Array.from({length: 5}, () => trackPromotionOpen(link.id)));
    assert.deepEqual(await stats(), {impressions: 9, budgetCost: null});
    assert.equal(await trackPromotionOpen('unknown-link'), false);
    assert.equal(await trackPromotionOpen(campaign.code), false);
    assert.deepEqual(await stats(), {impressions: 9, budgetCost: null});
  });
}

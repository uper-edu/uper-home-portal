import test from 'node:test';
import assert from 'node:assert/strict';
import {chatLandingPage} from '../src/utils/chatLanding.ts';

test('conversation sources retain ad hierarchy and conflicting evidence, without private matching identifiers',()=>{
  const input='/chat?meta_campaign_id=1&meta_adset_id=2&meta_ad_id=3&meta_ad_id=4&p=source&c=legacy&utm_source=instagram&lang=id&fbclid=CLICK&_fbc=BROWSER&email=private%40example.invalid&token=SECRET#private';
  const clean=chatLandingPage(input),url=new URL(clean,'https://portal.invalid');
  assert.equal(url.pathname,'/chat');
  assert.deepEqual(url.searchParams.getAll('meta_ad_id'),['3','4']);
  for(const [key,value]of Object.entries({meta_campaign_id:'1',meta_adset_id:'2',p:'source',c:'legacy',utm_source:'instagram',lang:'id'}))assert.equal(url.searchParams.get(key),value);
  for(const value of ['CLICK','BROWSER','private','SECRET'])assert.ok(!clean.includes(value));
  assert.equal(chatLandingPage(clean),clean);
});

test('inherited conversation sources and anonymous landings are filtered through the same privacy boundary',()=>{
  assert.equal(chatLandingPage('/chat?fbclid=CLICK&gclid=OTHER#fragment'),'/chat');
  assert.equal(chatLandingPage('/enrollment?consult_ref=advice&sales_ref=assistance&fbclid=CLICK'),'/enrollment?consult_ref=advice&sales_ref=assistance');
  for(const page of [undefined,{},'https://example.com/chat?fbclid=CLICK','//example.com/chat','/\\example.com/chat'])assert.equal(chatLandingPage(page),'');
  const bounded=chatLandingPage('/chat?'+Array.from({length:40},()=>`utm_content=${'x'.repeat(300)}`).join('&'));
  const values=new URL(bounded,'https://portal.invalid').searchParams.getAll('utm_content');
  assert.equal(values.length,24);assert.ok(values.every(value=>value.length===191));
});

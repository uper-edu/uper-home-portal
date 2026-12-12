import assert from 'node:assert/strict';
import test from 'node:test';
import {consultationEntrySource} from '../server/portal/consultationEntrySource';

test('Instagram profile and other known unpaid entries remain organic with the original first touch intact',()=>{
  const profile=Object.freeze({platform:'meta',page:'/chat/session?utm_source=instagram&utm_medium=social&utm_campaign=social-bio&utm_content=enrollment'});
  const touch=Object.freeze({first:profile,last:{parameters:{utm_source:'instagram',utm_medium:'paid_social',meta_ad_id:'123'}}});
  assert.deepEqual(consultationEntrySource('web',touch),{source:'organic',sourcePath:'/chat/session'});
  assert.equal(touch.first,profile);
  assert.match(profile.page,/utm_medium=social/);
  assert.equal(consultationEntrySource('web',{parameters:{utm_source:'instagram',utm_campaign:'social-bio'}}).source,'organic');
  assert.equal(consultationEntrySource('web',{parameters:{utm_source:'google',utm_medium:'organic'}}).source,'organic');
  assert.equal(consultationEntrySource('web',{kind:'direct'}).source,'organic');
});

test('website traffic needs paid Meta evidence and WhatsApp preserves the original entry route',()=>{
  assert.equal(consultationEntrySource('web',{parameters:{utm_source:'instagram',utm_medium:'paid_social',utm_content:'profile-bio'}}).source,'meta_chat');
  assert.equal(consultationEntrySource('web',{page:'/chat?meta_ad_id=123456'}).source,'meta_chat');
  assert.equal(consultationEntrySource('web',{platform:'meta',parameters:{utm_source:'instagram'}}).source,'other');
  assert.equal(consultationEntrySource('web',{page:'/chat/session'}).source,'unknown');
  assert.deepEqual(consultationEntrySource('whatsapp',{first:{kind:'first_party_entry',landingPath:'/chat',parameters:{utm_source:'instagram',utm_medium:'social'}}}),{source:'web_handoff',sourcePath:'/chat'});
  assert.equal(consultationEntrySource('whatsapp',{first:{source_type:'ad'}}).source,'meta_direct');
});

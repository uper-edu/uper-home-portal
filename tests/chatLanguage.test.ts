import test from 'node:test';import assert from 'node:assert/strict';import{chatLanguage,chatPreferredLanguage}from'../src/utils/chatLanguage';
test('explicit supported chat language overrides saved language; invalid queries cannot select arbitrary language',()=>{
 for(const lang of ['en','id','zh'] as const){assert.equal(chatLanguage('en','?c=TEST&lang='+lang),lang);assert.equal(chatLanguage(lang,''),lang);assert.equal(chatLanguage(lang,'?lang=invalid'),lang);}assert.equal(chatLanguage(undefined,''),'en');assert.equal(chatLanguage('unknown','?lang=<script>'),'en');
});


test('URL and verified promotion languages survive conflicting saved profile refreshes',()=>{
 for(const saved of ['en','id','zh',undefined]){
  for(const promotion of ['en','id','zh'] as const){
   assert.equal(chatLanguage(saved,'',promotion),promotion);
   assert.equal(chatLanguage(saved,'?lang=invalid',promotion),promotion);
   for(const requested of ['en','id','zh'])assert.equal(chatLanguage(saved,'?lang='+requested,promotion),requested);
  }
 }
});

test('the current site choice wins over legacy Chat preferences; legacy is retained when no site choice exists',()=>{
 assert.equal(chatPreferredLanguage('id','zh'),'id');
 assert.equal(chatPreferredLanguage('en','id'),'en');
 assert.equal(chatPreferredLanguage(undefined,'zh'),'zh');
 assert.equal(chatLanguage(chatPreferredLanguage(undefined,undefined)),'en');
 assert.equal(chatPreferredLanguage('id','zh','en'),'en');
});

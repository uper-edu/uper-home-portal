import test from 'node:test';import assert from 'node:assert/strict';
test('ad click cookie retains original case and timestamp across navigation and reload, with bounded persistence',async()=>{
const savedDoc=Object.getOwnPropertyDescriptor(globalThis,'document'),savedLocation=Object.getOwnPropertyDescriptor(globalThis,'location');let cookie='',lastWrite='';
Object.defineProperty(globalThis,'document',{configurable:true,value:{get cookie(){return cookie;},set cookie(v:string){lastWrite=v;cookie=v.split(';')[0];}}});Object.defineProperty(globalThis,'location',{configurable:true,value:{pathname:'/enrollment',search:'?fbclid=CaseSensitiveCLICK',protocol:'https:'}});
try{const first=await import('../src/services/metaMarketing.ts');first.observeMarketingSource();assert.match(cookie,/^_fbc=fb\.1\.\d{13}\.CaseSensitiveCLICK$/);assert.match(lastWrite,/Max-Age=777[56]\d{3}/);assert.match(lastWrite,/; Secure$/);const original=cookie;first.observeMarketingSource('/chat','');assert.equal(cookie,original);
const reloaded=await import(new URL('../src/services/metaMarketing.ts?reloaded',import.meta.url).href);reloaded.observeMarketingSource('/enrollment','?fbclid=CaseSensitiveCLICK');assert.equal(cookie,original);assert.equal(reloaded.currentMetaClick()!.at,Number(original.split('.')[2]));reloaded.observeMarketingSource('/chat','?fbclid=NewCLICK');assert.ok(cookie.endsWith('.NewCLICK'));assert.ok(!cookie.includes('_fbp'));
}finally{if(savedDoc)Object.defineProperty(globalThis,'document',savedDoc);else delete(globalThis as any).document;if(savedLocation)Object.defineProperty(globalThis,'location',savedLocation);else delete(globalThis as any).location;}});

test('missing or blocked cookies never stop source observation or normal business submission',async()=>{
 const doc=Object.getOwnPropertyDescriptor(globalThis,'document'),location=Object.getOwnPropertyDescriptor(globalThis,'location');
 Object.defineProperty(globalThis,'location',{configurable:true,value:{pathname:'/enrollment',search:'?fbclid=BlockedClick',protocol:'https:'}});
 try{
  const marketing=await import('../src/services/metaMarketing.ts');
  for(const value of [{},{get cookie(){throw new Error('Storage denied');},set cookie(_value:string){throw new Error('Storage denied');}}]){
   Object.defineProperty(globalThis,'document',{configurable:true,value});
   assert.doesNotThrow(()=>marketing.observeMarketingSource('/enrollment','?fbclid=BlockedClick'));
   assert.doesNotThrow(()=>marketing.marketingHeaders());
  }
 }finally{if(doc)Object.defineProperty(globalThis,'document',doc);else delete(globalThis as any).document;if(location)Object.defineProperty(globalThis,'location',location);else delete(globalThis as any).location;}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {PublicContentLink} from '../src/components/PublicContentLink.tsx';
import {ChatWelcomeSocials} from '../src/components/StandaloneChatChrome.tsx';
import {EnrollmentWhatsAppLink} from '../src/components/EnrollmentWhatsAppLink.tsx';
import {EnrollmentCodeDeliveryHelp} from '../src/components/EnrollmentCodeDeliveryHelp.tsx';
import {socialProfiles} from '../src/components/SocialProfileIcon.tsx';
import {publicWhatsAppEntryUrl,publicWhatsAppContentEntryUrl} from '../src/utils/publicWhatsAppEntry.ts';
import {enrollmentConsultationSurfaces} from '../src/utils/promotionNavigation.ts';
import {publicWhatsAppContact,publicWhatsAppDestination} from '../server/portal/publicWhatsAppEntry.ts';
import {renderPublicDocument} from '../server/publicPageRenderer.tsx';
import {emptyWhatsAppSettings} from '../src/utils/whatsapp.ts';

const previousEnvironment=process.env.PORTAL_ENV;process.env.PORTAL_ENV='test';
test.after(()=>{if(previousEnvironment===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=previousEnvironment;});

const source='utm_source=meta&meta_ad_id=123&google_ad_id=456&tiktok_ad_id=789&email=private@example.invalid&wa_context=SECRET&order=SECRET';
function attributes(html:string){return [...html.matchAll(/href="([^"]*)"/g)].map(m=>new URL(m[1].replaceAll('&amp;','&'),'https://uperedu.com'));}

test('Chat welcome/social and enrollment consult links use the shared route, including a non-left-click href',()=>{
 const html=renderToStaticMarkup(React.createElement(ChatWelcomeSocials,{lang:'zh'}));
 const links=attributes(html),whatsapp=links.filter(u=>u.pathname==='/go/whatsapp/website');
 assert.equal(whatsapp.length,1);assert.equal(whatsapp[0].searchParams.get('surface'),'/chat');assert.equal(whatsapp[0].searchParams.get('language'),'zh');
 assert.equal(links.filter(u=>u.hostname.includes('instagram.com')).length,1);
 assert.equal(new URL(socialProfiles.whatsapp.url,'https://uperedu.com').pathname,'/go/whatsapp/website');
 const enrollment=renderToStaticMarkup(React.createElement(EnrollmentWhatsAppLink,{message:'咨询 HSK1 周末小班',source,surface:'/enrollment',language:'zh'},'WhatsApp'));
 const link=attributes(enrollment)[0];assert.equal(link.pathname,'/go/whatsapp/website');assert.equal(link.searchParams.get('message'),'咨询 HSK1 周末小班');
 assert.match(link.searchParams.get('source')!,/meta_ad_id=123/);assert.doesNotMatch(link.href,/private|SECRET/);
 assert.match(enrollment,/target="_blank"/);assert.match(enrollment,/noopener noreferrer/);
 const help=attributes(renderToStaticMarkup(React.createElement(EnrollmentCodeDeliveryHelp,{language:'zh',successfulSends:2})))[0];
 assert.equal(help.pathname,'/go/whatsapp/website');assert.match(help.searchParams.get('message')!,/验证码/);
});

test('every consultation surface resolves the current setting at click time, preserving context without a customer, order, message or conversion',async()=>{
 let settings={...emptyWhatsAppSettings(),websiteDestination:'legacy' as 'legacy'|'cloud_api',phoneNumberId:'9990004',displayNumber:'+62 800-000-1111'};
 let writes:{sql:string;args:any[]}[]=[];
 const db={async query(sql:string,args:any[]=[]){if(!sql.startsWith('SELECT'))writes.push({sql,args});return {rows:sql.startsWith('SELECT value FROM portal_settings')?[{value:settings}]:sql.startsWith('SELECT COUNT')?[{n:0}]:[]};}};
 for(const surface of enrollmentConsultationSurfaces){
  const entry=new URL(publicWhatsAppEntryUrl('咨询课程及付款 '+surface,source.replace('&wa_context=SECRET',''),surface,'zh'),'https://uperedu.com');
  const input=Object.fromEntries(entry.searchParams);
  for(const destination of ['legacy','cloud_api','legacy'] as const){
   settings={...settings,websiteDestination:destination};writes=[];
   const result=await publicWhatsAppDestination(db,'fictional-browser',input),target=new URL(result.href);
   assert.equal(target.hostname,'wa.me');assert.equal(target.pathname,destination==='legacy'?'/6281116612062':'/628000001111');
   assert.ok(target.searchParams.get('text')!.startsWith('咨询课程及付款 '+surface+'\n'));
   assert.doesNotMatch(target.href,/private|SECRET/);
   const captured=JSON.stringify(writes.map(w=>w.args));
   assert.match(captured,/meta_ad_id/);assert.match(captured,/google_ad_id/);assert.match(captured,/tiktok_ad_id/);
   assert.ok(writes.every(w=>!/(portal_leads|enrollment_orders|enrollment_opportunities|whatsapp_messages|meta_conversion_events|integration_credentials)/.test(w.sql)));
  }
 }
});

test('public displayed number matches selected destination; failed/incomplete setup cannot display the wrong hotline or leak account/credential data',async()=>{
 for(const [stored,expected] of [
  [undefined,'+62 811-1661-2062'],
  [{websiteDestination:'legacy',displayNumber:'+628000001111'},'+62 811-1661-2062'],
  [{websiteDestination:'cloud_api',displayNumber:'+62 800-000-1111',phoneNumberId:'9990004',appId:'PRIVATE',accessToken:'SECRET'},'+628000001111'],
  [{websiteDestination:'cloud_api',displayNumber:'',phoneNumberId:'9990004'},null],
  [{websiteDestination:'cloud_api',displayNumber:'+628000001111',phoneNumberId:''},null],
 ] as const){
  const sqls:string[]=[];
  const result=await publicWhatsAppContact({async query(sql:string){sqls.push(sql);return {rows:stored?[{value:stored}]:[]};}});
  assert.deepEqual(result,{displayNumber:expected});assert.ok(sqls.every(sql=>sql.startsWith('SELECT')));assert.doesNotMatch(JSON.stringify(result),/SECRET|PRIVATE|appId|phoneNumberId/);
 }
});

test('public website cannot reintroduce a hardcoded WhatsApp account through a page, shared chrome or social profile',()=>{
 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
 const files=[...fs.readdirSync(path.join(root,'src/pages')).filter(f=>f.endsWith('.tsx')).map(f=>'src/pages/'+f),
  'src/components/Layout.tsx','src/components/StandaloneChatChrome.tsx','src/components/SocialProfileIcon.tsx','src/components/EnrollmentSupport.tsx','src/components/EnrollmentOrderAftercare.tsx','src/components/EnrollmentApplication.tsx','src/components/EnrollmentCodeDeliveryHelp.tsx','src/services/hskWhatsApp.ts'];
 for(const file of files){const content=fs.readFileSync(path.join(root,file),'utf8');assert.doesNotMatch(content,/https?:\/\/(?:wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)\/(?:\d|send)/,file);}
});

test('initial server-rendered Home, HSK and Chat entries preserve each request source without browser globals or cross-visitor mixing',async()=>{
 const cases=['/','/hsk','/chat'].flatMap(page=>['111111','222222'].map(adId=>({page,adId})));
 const results=await Promise.all(cases.map(async ({page,adId})=>{
  const html=await renderPublicDocument({path:page,lang:'zh',courses:[]},'utm_source=meta&meta_ad_id='+adId+'&email=PRIVATE&order=SECRET');
  return {page,adId,links:attributes(html).filter(u=>u.pathname==='/go/whatsapp/website')};
 }));
 for(const result of results){assert.ok(result.links.length,result.page);for(const link of result.links){
  const evidence=new URLSearchParams(link.searchParams.get('source')??'');assert.equal(evidence.get('meta_ad_id'),result.adId,result.page);
  assert.equal(evidence.get('utm_source'),'meta');assert.doesNotMatch(link.href,/PRIVATE|SECRET/);
 }}
});

test('assistant official WhatsApp links use the current source, preserve text and leave user/third-party, notification and confirmation links alone',()=>{
 for(const original of ['/go/whatsapp/website?surface=%2Fchat&source=meta_ad_id%3DOTHER&message=HSK1','https://uperedu.com/go/whatsapp/website?source=meta_ad_id%3DOTHER&message=HSK1','https://wa.me/6281116612062?text=HSK1','https://wa.me/6281110061317?text=HSK1']){
  const result=new URL(publicWhatsAppContentEntryUrl(original,source,'zh'),'https://uperedu.com');
  assert.equal(result.pathname,'/go/whatsapp/website');assert.equal(result.searchParams.get('message'),'HSK1');assert.match(result.searchParams.get('source')!,/meta_ad_id=123/);assert.doesNotMatch(result.href,/OTHER|SECRET|private/);
 }
 for(const original of ['https://wa.me/12025550123?text=hello','https://example.com/go/whatsapp/website','/go/whatsapp?nonce=order-confirmation','/api/enrollment/whatsapp-prefill/prepare'])assert.equal(publicWhatsAppContentEntryUrl(original,source,'zh'),original);
});

test('CMS campaign and article links resolve official hotline variants, keep their draft and source, and retain external links safely',()=>{
 for(const surface of ['/campaign','/news'] as const)for(const href of ['https://wa.me/6281116612062?text=Ask','https://api.whatsapp.com/send?phone=%2B62%20811-1661-2062&text=Ask','https://web.whatsapp.com/send?phone=6281116612062&text=Ask']){
  const html=renderToStaticMarkup(React.createElement(PublicContentLink,{href,source,language:'zh',surface},'WhatsApp'));
  const link=attributes(html)[0];assert.equal(link.pathname,'/go/whatsapp/website');assert.equal(link.searchParams.get('surface'),surface);assert.equal(link.searchParams.get('message'),'Ask');assert.match(link.searchParams.get('source')!,/meta_ad_id=123/);assert.doesNotMatch(link.href,/SECRET|private/);
 }
 for(const href of ['javascript:alert(1)','data:text/html,unsafe'])assert.doesNotMatch(renderToStaticMarkup(React.createElement(PublicContentLink,{href,source,language:'zh',surface:'/news'},'Link')),/<a/);
 const external=attributes(renderToStaticMarkup(React.createElement(PublicContentLink,{href:'https://wa.me/12025550123',source,language:'zh',surface:'/news'},'Contact')))[0];assert.equal(external.href,'https://wa.me/12025550123');
});

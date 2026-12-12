import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {publicWhatsAppEntryUrl,publicWhatsAppSource,publicWhatsAppContentEntryUrl,whatsAppReturnContext} from '../src/utils/publicWhatsAppEntry.ts';
import {promotionJourneyUrl,enrollmentConsultationSurfaces} from '../src/utils/promotionNavigation.ts';
import {publicWhatsAppDestination,publicWhatsAppContact} from '../server/portal/publicWhatsAppEntry.ts';
import {createWhatsAppEntry} from '../server/portal/whatsappEntry.ts';
import {emptyWhatsAppSettings} from '../src/utils/whatsapp.ts';
import {whatsAppReturnPage} from '../server/portal/whatsappReturnPage.ts';
const prior=process.env.PORTAL_ENV;process.env.PORTAL_ENV='test';test.after(()=>{if(prior===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=prior;});
const raw='x'.repeat(43),browse='c.00000000-0000-4000-8000-000000000001.'+raw;
function fixture({valid=true,own=false,linked=false,state='delivered'}={}){
 const writes:any[]=[],reads:string[]=[],settings={...emptyWhatsAppSettings(),phoneNumberId:'900000001',displayNumber:'+6281110061317',websiteDestination:'legacy' as const};
 const source={first:{source_type:'ad',source_id:'300',ctwa_clid:'fictional-click'}};
 return {writes,reads,source,settings,db:{async query(sql:string,args:any[]=[]){reads.push(sql);if(!sql.startsWith('SELECT ')){writes.push({sql,args});return {rows:[]};}
  if(sql.includes('portal_settings'))return {rows:[{value:settings}]};
  if(sql.includes('FROM whatsapp_messages'))return {rows:valid&&args[1]===browse.split('.')[1]?[{conversation_id:'fictional-api-conversation',state,data:{enrollmentBrowseContext:{tokenHash:createHash('sha256').update(raw).digest('hex'),expiresAt:'2099-01-01T00:00:00Z',source}}}]:[]};
  if(sql.includes('FROM whatsapp_enrollment_contexts'))return {rows:valid&&args[1]===createHash('sha256').update(raw).digest('hex')?[{conversation_id:'fictional-api-conversation',source}]:[]};
  if(sql.includes('FROM enrollment_email_sessions'))return {rows:own?[{email:'synthetic@example.invalid'}]:[]};
  if(sql.startsWith('SELECT email FROM enrollment_orders'))return {rows:[{email:'synthetic@example.invalid'}]};
  if(sql.includes('FROM whatsapp_enrollment_links'))return {rows:linked?[{conversation_id:'fictional-api-conversation'}]:[]};
  if(sql.startsWith('SELECT COUNT'))return {rows:[{n:0}]};return {rows:[]};
 }}};
}
for(const surface of enrollmentConsultationSurfaces)test('new website enquiry on '+surface+' uses App 2062 even with Meta ad parameters',async()=>{
 const f=fixture(),href=new URL(publicWhatsAppEntryUrl('TEST course question','utm_source=meta&meta_campaign_id=100&meta_adset_id=200&meta_ad_id=300',surface,'zh'),'https://uperedu.com');
 const result=await publicWhatsAppDestination(f.db,'fictional-browser',Object.fromEntries(href.searchParams));assert.equal(new URL(result.href).pathname,'/6281116612062');
 const stored=JSON.stringify(f.writes);assert.match(stored,/meta_ad_id/);assert.match(stored,/300/);assert.ok(f.writes.every(w=>!/portal_leads|whatsapp_messages|meta_conversion_events|enrollment_orders/.test(w.sql)));assert.equal(href.searchParams.has('returnContext'),false);
});
for(const token of [raw,browse])test('valid '+(token===raw?'class':'catalogue/workspace')+' reference returns every website surface to API 1317 without identity or event writes',async()=>{
 for(const surface of enrollmentConsultationSurfaces){const f=fixture(),before=structuredClone(f.source),url=new URL(publicWhatsAppEntryUrl('TEST continue','utm_source=meta&meta_ad_id=300&wa_context='+token,surface,'zh'),'https://uperedu.com');assert.equal(url.searchParams.get('returnContext'),token);assert.equal(new URLSearchParams(url.searchParams.get('source')!).has('wa_context'),false);
  const result=await publicWhatsAppDestination(f.db,'not-a-customer',Object.fromEntries(url.searchParams));assert.equal(new URL(result.href).pathname,'/6281110061317');assert.deepEqual(f.writes,[]);assert.deepEqual(f.source,before);assert.equal(result.consultation,null);assert.doesNotMatch(result.href,/not-a-customer|ctwa_clid|wa_context/);
 }
});
test('native API entry remains API-directed when the website chooses App, without claiming native-ad free eligibility',async()=>{
 const f=fixture(),url=new URL(await createWhatsAppEntry(f.db,new URLSearchParams('utm_source=meta&meta_ad_id=300'),'fictional-browser'));assert.equal(url.pathname,'/6281110061317');const entry=f.writes.find(w=>w.sql.includes('INSERT INTO whatsapp_entries'));assert.equal(entry.args[4].kind,'first_party_entry');assert.equal(entry.args[4].parameters.meta_ad_id,'300');assert.equal(entry.args[4].ctwa_clid,undefined);assert.ok(f.writes.every(w=>!w.sql.includes('meta_conversion_events')));
});
test('ordinary internal navigation retains API continuity; an explicit new campaign starts without the previous enquiry reference',()=>{
 let url='/enrollment?level=1&enrollment_via=whatsapp&wa_context='+raw+'&meta_ad_id=300';for(const path of ['/enrollment/class-id','/enrollment/interest','/enrollment/mine','/chat','/about','/faq','/contact']){url=promotionJourneyUrl(path,new URL(url,'https://uperedu.com').searchParams);const params=new URL(url,'https://uperedu.com').searchParams;assert.equal(params.get('wa_context'),raw);assert.equal(params.get('enrollment_via'),'whatsapp');assert.equal(params.get('meta_ad_id'),'300');assert.equal(whatsAppReturnContext(params.toString()),raw);}
 const next=new URL(promotionJourneyUrl('/chat?utm_source=google&google_ad_id=600',new URL(url,'https://uperedu.com').searchParams),'https://uperedu.com');assert.equal(next.searchParams.has('wa_context'),false);assert.equal(next.searchParams.has('enrollment_via'),false);assert.equal(next.searchParams.get('google_ad_id'),'600');
});
test('AI Chat keeps a valid current return separately from ad evidence and never restores another thread on an explicit new source',()=>{
 assert.equal(new URLSearchParams(publicWhatsAppSource('lang=zh','wa_context='+browse+'&meta_ad_id=300')).get('wa_context'),browse);
 assert.equal(new URLSearchParams(publicWhatsAppSource('wa_context='+raw+'&meta_ad_id=600','wa_context='+browse+'&meta_ad_id=300')).get('wa_context'),raw);
 assert.equal(new URLSearchParams(publicWhatsAppSource('meta_ad_id=600','wa_context='+browse+'&meta_ad_id=300')).has('wa_context'),false);
 for(const phone of ['6281116612062','6281110061317']){const url=new URL(publicWhatsAppContentEntryUrl('https://wa.me/'+phone+'?text=TEST','wa_context='+raw,'zh'),'https://uperedu.com');assert.equal(url.pathname,'/go/whatsapp/website');assert.equal(url.searchParams.get('returnContext'),raw);}
});
test('invalid, duplicate, missing and unaccepted return evidence never silently switches to the App number',async()=>{
 for(const search of ['wa_context=PRIVATE','wa_context='+raw+'&wa_context='+raw,'wa_context=']){const f=fixture(),url=new URL(publicWhatsAppEntryUrl('TEST',search,'/enrollment','zh'),'https://uperedu.com');assert.equal(url.searchParams.get('returnContext'),'invalid');assert.doesNotMatch(url.href,/PRIVATE/);await assert.rejects(publicWhatsAppDestination(f.db,'fictional',Object.fromEntries(url.searchParams)),/whatsapp_return_unavailable/);assert.equal(f.writes.length,0);}
 for(const f of [fixture({valid:false}),fixture({state:'pending'}),fixture({state:'failed'})]){await assert.rejects(publicWhatsAppDestination(f.db,'fictional',{returnContext:browse}),/whatsapp_return_unavailable/);assert.equal(f.writes.length,0);}
});
test('displayed number follows valid continuation while a new website contact displays App and invalid evidence displays no number',async()=>{
 const f=fixture();assert.deepEqual(await publicWhatsAppContact(f.db),{displayNumber:'+62 811-1661-2062'});assert.deepEqual(await publicWhatsAppContact(f.db,{returnContext:raw}),{displayNumber:'+6281110061317'});assert.deepEqual(await publicWhatsAppContact(f.db,{returnContext:'invalid'}),{displayNumber:null});assert.equal(f.writes.length,0);
});
test('order references require existing authorization even when a valid API return is supplied; only authorized linked orders return to API',async()=>{
 const orderId='00000000-0000-4000-8000-000000000002',request={headers:{cookie:'uper_enrollment_session='+'a'.repeat(64)},get:()=>undefined} as any;
 for(const input of [{orderId},{orderId,returnContext:raw}]){const f=fixture();await assert.rejects(publicWhatsAppDestination(f.db,'fictional',input,request),/enrollment_verification_required/);assert.ok(!f.reads.some(q=>q.includes('FROM whatsapp_enrollment_links')));}
 const f=fixture({own:true,linked:true});const result=await publicWhatsAppDestination(f.db,'fictional',{orderId,source:'meta_ad_id=300'},request);assert.equal(new URL(result.href).pathname,'/6281110061317');assert.equal(f.writes.length,0);
});
test('return recovery page is localized, offers an explicit original-channel action and reflects no untrusted data',()=>{
 for(const lang of ['zh','en','id']){const html=whatsAppReturnPage(lang,'+6281110061317');assert.match(html,/noindex/);assert.match(html,/https:\/\/wa.me\/6281110061317/);assert.doesNotMatch(html,/6281116612062|returnContext|wa_context/);assert.ok(!html.includes('<script'));}
 assert.ok(!whatsAppReturnPage('<script>','abc').includes('href="https://wa.me/'));
});

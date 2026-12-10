import test from 'node:test';
import assert from 'node:assert/strict';
import {publicWhatsAppSource,publicWhatsAppEntryUrl} from '../src/utils/publicWhatsAppEntry.ts';
import {createWhatsAppBrowseContext,createWhatsAppPreferenceContext} from '../server/portal/whatsappEnrollment.ts';
import {whatsAppMetaSource} from '../src/utils/metaWhatsApp.ts';
import {publicWhatsAppDestination} from '../server/portal/publicWhatsAppEntry.ts';
import {emptyWhatsAppSettings} from '../src/utils/whatsapp.ts';

const prior=process.env.PORTAL_ENV;process.env.PORTAL_ENV='test';
test.after(()=>{if(prior===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=prior;});
const source={kind:'first_party_entry',status:'reported',observedAt:'2026-12-09T01:00:00Z',landingPath:'/chat',parameters:{p:'campaignA',meta_ad_id:'300',consult_ref:'00000000-0000-0000-0000-000000000001',entry_point:'homepage_widget',lang:'en',email:'PRIVATE',wa_context:'SECRET'},conflicts:[]};

test('returning chat uses its own origin; a new acquisition replaces the old campaign as a unit',()=>{
 assert.equal(new URLSearchParams(publicWhatsAppSource('lang=id','p=campaignA&meta_ad_id=300')).get('meta_ad_id'),'300');
 const latest=new URLSearchParams(publicWhatsAppSource('utm_source=google&google_ad_id=600','p=campaignA&meta_ad_id=300&consult_ref=OLD'));
 assert.equal(latest.get('google_ad_id'),'600');for(const key of ['p','meta_ad_id','consult_ref'])assert.equal(latest.get(key),null);
 const conflict=new URLSearchParams(publicWhatsAppSource('meta_ad_id=300&meta_ad_id=600','meta_ad_id=900'));
 assert.deepEqual(conflict.getAll('meta_ad_id'),['300','600']);
 assert.doesNotMatch(publicWhatsAppSource('lang=zh','email=PRIVATE&wa_context=SECRET&order=SECRET'),/PRIVATE|SECRET/);
});
test('an order context is a separate server-validated reference and never a marketing source or access capability',()=>{
 const url=new URL(publicWhatsAppEntryUrl('Help','meta_ad_id=300&email=PRIVATE','/enrollment','zh','00000000-0000-0000-0000-000000000002'),'https://uperedu.com');
 assert.equal(url.searchParams.get('orderId'),'00000000-0000-0000-0000-000000000002');assert.doesNotMatch(url.searchParams.get('source')!,/order|PRIVATE/);
});
test('WhatsApp catalogue and preference links carry public promotion evidence, never contact or private click data',()=>{
 const conversation={id:'fictional',source:{first:source,last:source}},id='00000000-0000-0000-0000-000000000003';
 const browse=createWhatsAppBrowseContext(conversation,id,{level:'HSK 1',period:'weekend',format:'small'},'id','https://uperedu.com');
 const preference=createWhatsAppPreferenceContext(conversation,id,{kind:'demand',level:'HSK 1'} as any,'id','https://uperedu.com');
 for(const href of [browse.url,preference.url]){
  const url=new URL(href);assert.equal(url.searchParams.get('p'),'campaignA');assert.equal(url.searchParams.get('meta_ad_id'),'300');assert.equal(url.searchParams.get('lang'),'id');assert.equal(url.searchParams.get('entry_point'),'homepage_widget');assert.ok(url.searchParams.get('wa_context'));assert.doesNotMatch(href,/PRIVATE|SECRET|clicks/);
 }
 assert.equal(new URL(browse.url).searchParams.get('period'),'weekend');
});
test('conflicting or forwarded evidence cannot populate a fresh catalogue with another customer campaign',()=>{
 for(const last of [{...source,status:'conflict',conflicts:['p']},{kind:'forwarded_entry',status:'conflict'}]){
  const browse=createWhatsAppBrowseContext({source:{last}},'00000000-0000-0000-0000-000000000003',{},'en','https://uperedu.com');assert.equal(new URL(browse.url).searchParams.get('p'),null);
 }
});
test('first-party source projection preserves original page and observation time',()=>{
 const projection=whatsAppMetaSource(source);assert.equal(projection.landingPath,'/chat');assert.equal(projection.observedAt,'2026-12-09T01:00:00.000Z');assert.equal(projection.parameters.p,'campaignA');assert.equal(projection.parameters.meta_ad_id,'300');
});
test('a public order number cannot cause source reads without existing order authorization',async()=>{
 const queries:string[]=[];const db={async query(sql:string){queries.push(sql);return {rows:sql.startsWith('SELECT value')?[{value:emptyWhatsAppSettings()}]:[]};}};
 await assert.rejects(()=>publicWhatsAppDestination(db,'fictional',{orderId:'00000000-0000-0000-0000-000000000002',surface:'/enrollment'}),/enrollment_order_not_found/);
 assert.ok(!queries.some(sql=>sql.includes('FROM enrollment_record_attribution')));
 const request={headers:{},params:{},get:()=>undefined} as any;
 await assert.rejects(()=>publicWhatsAppDestination(db,'fictional',{orderId:'00000000-0000-0000-0000-000000000002',surface:'/enrollment'},request),/enrollment_verification_required/);
 assert.ok(!queries.some(sql=>sql.includes('FROM enrollment_record_attribution')));
});

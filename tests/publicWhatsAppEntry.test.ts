import test from 'node:test';
import assert from 'node:assert/strict';
import {publicWhatsAppEntryUrl,legacyWhatsAppNumber} from '../src/utils/publicWhatsAppEntry.ts';
import {emptyWhatsAppSettings,whatsAppSettings} from '../src/utils/whatsapp.ts';
import {publicWhatsAppDestination} from '../server/portal/publicWhatsAppEntry.ts';

const previousEnvironment=process.env.PORTAL_ENV;process.env.PORTAL_ENV='test';
test.after(()=>{if(previousEnvironment===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=previousEnvironment;});

test('website entry preserves declared ad IDs and duplicate conflicts, excluding contact, click and order access secrets',()=>{
 const link=new URL(publicWhatsAppEntryUrl('Ask about classes','meta_ad_id=22&meta_ad_id=33&utm_source=meta&email=secret@example.invalid&fbclid=PRIVATE&wa_context=PRIVATE&order=PRIVATE','/chat','id'),'https://uperedu.com');
 assert.equal(link.pathname,'/go/whatsapp/website');assert.equal(link.searchParams.get('message'),'Ask about classes');
 const source=new URLSearchParams(link.searchParams.get('source')!);assert.deepEqual(source.getAll('meta_ad_id'),['22','33']);
 assert.doesNotMatch(link.href,/secret|PRIVATE/);assert.equal(link.searchParams.get('language'),'id');
});
test('missing website configuration retains the old hotline and saves source evidence without a customer or conversion event',async()=>{
 const writes:{sql:string;args:any[]}[]=[];
 const db={async query(sql:string,args:any[]=[]){if(sql.startsWith('INSERT'))writes.push({sql,args});return {rows:[]};}};
 const result=await publicWhatsAppDestination(db,'synthetic-visitor',{source:'meta_ad_id=300&utm_source=meta',surface:'/enrollment',message:'HSK 1 enquiry',language:'en'});
 const link=new URL(result.href);assert.equal(link.pathname,'/'+legacyWhatsAppNumber);assert.match(link.searchParams.get('text')!,/^HSK 1 enquiry\nConsultation code [A-F0-9-]+$/);
 const saved=writes.find(w=>w.sql.includes('enrollment_record_attribution'))!;assert.equal(saved.args[1].reportedSource.parameters.meta_ad_id,'300');assert.equal(saved.args[1].verified,false);
 assert.ok(writes.every(w=>!w.sql.includes('portal_leads')&&!w.sql.includes('meta_conversion_events')));
});
test('explicit cloud route uses the configured number and opaque entry code, retaining source and caller message without sending',async()=>{
 const settings={...emptyWhatsAppSettings(),websiteDestination:'cloud_api',phoneNumberId:'9990004',displayNumber:'+628000001111'};
 const writes:{sql:string;args:any[]}[]=[];
 const db={async query(sql:string,args:any[]=[]){if(sql.startsWith('INSERT'))writes.push({sql,args});return {rows:sql.startsWith('SELECT value FROM portal_settings')?[{value:settings}]:sql.startsWith('SELECT COUNT')?[{n:0}]:[]};}};
 const result=await publicWhatsAppDestination(db,'synthetic-visitor',{source:'utm_source=google&google_ad_id=600',message:'My course question',surface:'/chat'});
 const link=new URL(result.href);assert.equal(link.pathname,'/628000001111');assert.match(link.searchParams.get('text')!,/^My course question\n\[UPER:[A-Za-z0-9_-]{32}\]$/);
 const entry=writes.find(w=>w.sql.includes('whatsapp_entries'))!;assert.equal(entry.args[4].parameters.google_ad_id,'600');assert.ok(!writes.some(w=>/whatsapp_messages|portal_leads|meta_conversion_events/.test(w.sql)));
});
test('website destination is independent of sending mode and cannot accept an arbitrary number or host',()=>{
 assert.equal(emptyWhatsAppSettings().websiteDestination,'legacy');
 assert.equal(whatsAppSettings({...emptyWhatsAppSettings(),websiteDestination:undefined}).websiteDestination,'legacy');
 assert.throws(()=>whatsAppSettings({...emptyWhatsAppSettings(),websiteDestination:'anything'}),/whatsapp_settings_invalid/);
 assert.throws(()=>whatsAppSettings({...emptyWhatsAppSettings(),websiteDestination:'cloud_api'}),/whatsapp_connection_incomplete/);
});

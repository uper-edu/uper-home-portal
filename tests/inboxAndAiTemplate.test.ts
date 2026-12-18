import test from 'node:test';
import assert from 'node:assert/strict';
import {isInboxPath,receptionWorkspaceUrl} from '../src/utils/receptionNavigation.ts';
import {resolveMetadata,isPrivatePath,robotsFor} from '../src/utils/siteMetadata.ts';
import {analyticsContext} from '../src/utils/analyticsPolicy.ts';
import {siteChatBackground} from '../src/utils/siteChatLocation.ts';
import {emptyWhatsAppSettings,whatsAppSettings,aiTemplateSendingAllowed} from '../src/utils/whatsapp.ts';
import {readWhatsAppSettings,saveWhatsAppSettings} from '../server/portal/whatsappSettings.ts';
test('worker resizing preserves delivery revisions and rejects stale administrators',async context=>{
 const previous=process.env.PORTAL_ENV;
 process.env.PORTAL_ENV='dev';
 context.after(()=>{if(previous===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=previous;});
 let value=emptyWhatsAppSettings();
 const database={query:async(sql:string,params:any[]=[])=>{
   if(sql.startsWith('SELECT value'))return {rows:[{value}]};
   if(sql.startsWith('INSERT INTO portal_settings'))value=params[1];
   else assert.match(sql,/^INSERT INTO portal_audit/);
   return {rows:[]};
 }};
 const original={...value};
 assert.equal(original.workerConcurrency,5);
 assert.equal((await readWhatsAppSettings({query:async()=>({rows:[{value:{revision:1}}]})})).workerConcurrency,5);
 for(const invalid of [0,6,1.5,'5',null])assert.throws(()=>whatsAppSettings({...original,workerConcurrency:invalid}));
 const resized=await saveWhatsAppSettings(database,{...original,workerConcurrency:3},'admin');
 assert.equal(resized.revision,original.revision);
 assert.equal(resized.workerRevision,1);
 assert.equal(resized.workerConcurrency,3);
 assert.equal((await readWhatsAppSettings(database)).workerConcurrency,3);
 await assert.rejects(saveWhatsAppSettings(database,original,'admin'),/revision_conflict/);
 const updated=await saveWhatsAppSettings(database,{...resized,workerConcurrency:2,aiTemplateSendingEnabled:true},'admin');
 assert.equal(updated.revision,1);
 assert.equal(updated.workerRevision,2);
 assert.equal(updated.adPrefilledMessage,'Hi');
 const {adPrefilledMessage,...legacy}=updated;
 assert.equal(whatsAppSettings(legacy).adPrefilledMessage,'Hi');
 for(const invalid of ['','   ','x'.repeat(81),false,null])assert.throws(()=>whatsAppSettings({...updated,adPrefilledMessage:invalid}),/ad_prefill_invalid/);
 const changed=await saveWhatsAppSettings(database,{...updated,adPrefilledMessage:'  Halo Kak  '},'admin');
 assert.equal(changed.revision,updated.revision);
 assert.equal((await readWhatsAppSettings(database)).adPrefilledMessage,'Halo Kak');
 await assert.rejects(saveWhatsAppSettings(database,updated,'admin'),/revision_conflict/);
 const preserved=await saveWhatsAppSettings(database,{...legacy,workerRevision:changed.workerRevision},'admin');
 assert.equal(preserved.adPrefilledMessage,'Halo Kak');
});
import {sendWhatsApp} from '../server/portal/whatsappDelivery.ts';

test('standalone navigation retains the current conversation and language, without CRM filters or identity parameters',()=>{
 const url='/crm?tab=whatsapp&lang=zh&thread=whatsapp%2Ftest-thread&lead=private&fbclid=click&reception=standalone';
 assert.equal(receptionWorkspaceUrl(url,true),'/inbox?lang=zh&thread=whatsapp%2Ftest-thread');
 assert.equal(receptionWorkspaceUrl('/inbox?lang=zh&thread=web%2Ftest-thread',false),'/crm?tab=whatsapp&lang=zh&thread=web%2Ftest-thread');
 assert.equal(receptionWorkspaceUrl('/inbox',true),'/inbox');
 assert.ok(isInboxPath('/inbox/'));assert.ok(isInboxPath('/INBOX'));assert.equal(isInboxPath('/inboxes'),false);
});
test('inbox uses private no-index metadata and stays separate from public advertising traffic',()=>{
 for(const language of ['zh','en','id'] as const){const m=resolveMetadata('/inbox',language);assert.ok(isPrivatePath('/inbox'));assert.equal(m.indexable,false);assert.match(robotsFor(m),/noindex/);assert.ok(!m.notFound);assert.match(m.title,/客户会话|Conversations|Percakapan/);}
 const c=analyticsContext({href:'https://uperedu.com/inbox?thread=private-thread&fbclid=private-click',mode:'prod'});
 assert.equal(c.workspace,'inbox');assert.equal(c.traffic_category,'internal_employee');assert.ok(!String(c.page_location).includes('private-thread'));
 const current={pathname:'/chat',search:'',hash:'',key:'test',state:{siteChatBackground:{location:{pathname:'/inbox',search:'',hash:'',key:'bg',state:null},scrollY:0}}};
 assert.equal(siteChatBackground(current),undefined);
});
test('AI template gate defaults off and rejects non-boolean settings',async t=>{
 const prior=process.env.PORTAL_ENV;process.env.PORTAL_ENV='dev';t.after(()=>{if(prior===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=prior;});
 const old=emptyWhatsAppSettings();assert.equal(old.aiTemplateSendingEnabled,false);
 const {aiTemplateSendingEnabled,...legacy}=old;assert.equal(whatsAppSettings(legacy).aiTemplateSendingEnabled,false);
 for(const value of ['true',1,null,{}])assert.throws(()=>whatsAppSettings({...old,aiTemplateSendingEnabled:value}),/whatsapp_ai_template_settings_invalid/);
 for(const value of [undefined,'true',1,false,true]){
  const settings=await readWhatsAppSettings({query:async()=>({rows:[{value:{...legacy,aiTemplateSendingEnabled:value}}]})} as any);
  assert.equal(settings.aiTemplateSendingEnabled,value===true);
 }
});
test('only AI-originated templates are controlled; manual templates, normal AI replies and enrollment notices stay independent',()=>{
 const off=emptyWhatsAppSettings(),template={name:'synthetic_approved',language:'id',parameters:[]};
 assert.equal(aiTemplateSendingAllowed(off,{actor:'ai',data:{template}}),false);
 assert.equal(aiTemplateSendingAllowed({...off,aiTemplateSendingEnabled:true},{actor:'ai',data:{template}}),true);
 for(const message of [{actor:'sales-id',data:{template}},{actor:'ai',data:{}},{actor:'enrollment',data:{template}}])assert.equal(aiTemplateSendingAllowed(off,message),true);
});
test('low-level transport blocks AI templates before any provider request, including when no setting was stored',async()=>{
 let calls=0;const request=async()=>{calls++;return Response.json({messages:[{id:'wamid.synthetic'}]});};
 const template={name:'synthetic_approved',language:'id',parameters:[]},message={id:'fixture',actor:'ai',kind:'template',body:'Synthetic',data:{template}};
 for(const settings of [emptyWhatsAppSettings(),{}])assert.deepEqual(await sendWhatsApp(settings,{}, {},message,request),{state:'cancelled',reason:'ai_template_sending_disabled'});
 assert.equal(calls,0);
 const settings={...emptyWhatsAppSettings(),aiTemplateSendingEnabled:true,phoneNumberId:'900000001'};
 assert.equal((await sendWhatsApp(settings,{accessToken:'synthetic'}, {waId:'628000000001'},message,request)).state,'accepted');assert.equal(calls,1);
 assert.equal((await sendWhatsApp({...settings,aiTemplateSendingEnabled:false},{accessToken:'synthetic'},{waId:'628000000001'},{...message,actor:'fixture-sales'},request)).state,'accepted');assert.equal(calls,2);
});

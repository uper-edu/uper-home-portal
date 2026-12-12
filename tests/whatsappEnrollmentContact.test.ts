import test,{after} from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {stubModules} from './helpers/moduleStubs.mjs';
import {mkdtempSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {createPrivateFile} from '../server/privateFile.mjs';import {sealCredential} from '../server/portal/integrationCredentialCrypto.ts';
const directory=mkdtempSync(join(tmpdir(),'uper-wa-contact-')),keyringFile=join(directory,'keyring.json'),oldKeyring=process.env.PORTAL_CREDENTIAL_KEYRING_FILE;
createPrivateFile(keyringFile,JSON.stringify({environment:'dev',active:'synthetic',keys:{synthetic:'07'.repeat(32)}}));process.env.PORTAL_CREDENTIAL_KEYRING_FILE=keyringFile;
after(()=>{if(oldKeyring===undefined)delete process.env.PORTAL_CREDENTIAL_KEYRING_FILE;else process.env.PORTAL_CREDENTIAL_KEYRING_FILE=oldKeyring;rmSync(directory,{recursive:true,force:true});});
const original=process.env.PORTAL_ENV;process.env.PORTAL_ENV='dev';after(()=>{if(original===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=original;delete (globalThis as any).__waGuest;});
// No database, network, registration or notification code is opened by this fixture.
const stubs=stubModules([['/server/portal/enrollmentProvisionalCustomers.ts',`export const ensureProvisionalCustomer=async(c,env,id)=>{const state=globalThis.__waGuest;const contact=state.contacts.find(x=>x.id===id);if(!contact.lead_id){state.created++;contact.lead_id='new:'+id;state.leads.set(contact.lead_id,{id:contact.lead_id,profile:{identityLifecycle:'pending'}});}return state.leads.get(contact.lead_id);};`]]);
const {confirmedWhatsAppEnrollmentCustomer}=await import('../server/portal/whatsappPrefill.ts');
const {saveGuestContact}=await import('../server/portal/enrollmentGuestContact.ts');stubs.deregister();
const clock=new Date('2026-12-07T20:00:00Z'),visitor='a'.repeat(64),context='t'.repeat(43),source='level=1&wa_context='+context,hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const contact={name:'Parent',email:'parent@example.invalid',phone:'+628000001234',forAnother:false},codec={seal:()=> 'sealed',open:()=>({phone:contact.phone,email:contact.email,contactName:contact.name})};
function fixture(){
 const lead={id:'wa-lead',profile:{identityLifecycle:'independent',fullName:'Parent',email:contact.email,whatsapp:contact.phone,entryPoint:'whatsapp',whatsappQualification:'qualified'}};
 const state={entries:[{id:'confirmation',request_key:hash('whatsapp-prefill-v1:'+visitor),source:{kind:'enrollment_contact_prefill',contextHash:hash(context),conversationId:'thread',encryptedContact:'sealed'},used_by:'ID.contact',expires_at:new Date(clock.getTime()+600000)}],conversation:{lead_id:lead.id,external_id:'ID.contact',data:{waId:'628000001234'}},leads:new Map<string,any>([[lead.id,lead]]),conflicts:[] as any[],queries:[] as string[],contacts:[] as any[],created:0,sessionLead:undefined as string|undefined};
 const db={query:async(sql:string,a:any[]=[])=>{state.queries.push(sql);assert.doesNotMatch(sql,/enrollment_orders|enrollment_email_sessions|enrollment_guest_order_access|meta_conversion|whatsapp_jobs|notification_/);
  if(sql.includes('FROM whatsapp_enrollment_contexts'))return {rows:a[1]===hash(context)?[{conversation_id:'thread'}]:[]};
  if(sql.includes('FROM whatsapp_entries'))return {rows:state.entries.filter(e=>e.request_key===a[1]&&e.source.contextHash===a[2]&&e.expires_at>a[3])};
  if(sql.includes('JOIN whatsapp_identities'))return {rows:[state.conversation]};
  if(sql.startsWith('SELECT id,profile FROM portal_leads'))return {rows:state.leads.has(a[0])?[state.leads.get(a[0])]:[]};
  if(sql.includes('FROM identity_candidates'))return {rows:state.conflicts};
  if(sql.startsWith('SELECT GET_LOCK'))return {rows:[]};
  if(sql.startsWith('SELECT id FROM enrollment_intent_customers'))return {rows:state.contacts.filter(p=>p.key===a[1])};
  if(sql.startsWith('INSERT INTO enrollment_intent_customers')){state.contacts.push({id:a[1],key:a[2],lead_id:null});return {rows:[]};}
  if(sql.startsWith('SELECT lead_id FROM visitor_sessions'))return {rows:[{lead_id:state.sessionLead}]};
  if(sql.startsWith('UPDATE enrollment_intent_customers SET lead_id=COALESCE')){const p=state.contacts.find(p=>p.id===a[1]);p.lead_id??=a[2];return {rows:[]};}
  throw Error('Unexpected SQL: '+sql);
 }};(globalThis as any).__waGuest=state;return {state,db,lead};
}
test('confirmed contact reuses the same WhatsApp customer for self and delegated enrollment without granting an email or old order session',async()=>{
 for(const input of [contact,{...contact,name:'Child',contactName:'Parent',forAnother:true}]){
  const f=fixture();assert.equal((await confirmedWhatsAppEnrollmentCustomer(f.db,visitor,input,source,clock,codec))?.id,f.lead.id);
 }
});
test('ordinary forwarded links, another browser, ambiguous context, expired or changed contact never select a customer',async()=>{
 const variations=[{input:contact,browser:'b'.repeat(64),src:source},{input:contact,browser:visitor,src:''},{input:contact,browser:visitor,src:source+'&wa_context='+context},
  {input:{...contact,email:'other@example.invalid'},browser:visitor,src:source},{input:{...contact,phone:'+628000009876'},browser:visitor,src:source},{input:{...contact,name:'Other'},browser:visitor,src:source},
  {input:{...contact,name:'Child',forAnother:true},browser:visitor,src:source}];
 for(const v of variations){const f=fixture();assert.equal(await confirmedWhatsAppEnrollmentCustomer(f.db,v.browser,v.input,v.src,clock,codec),null);}
 const expired=fixture();assert.equal(await confirmedWhatsAppEnrollmentCustomer(expired.db,visitor,contact,source,new Date(clock.getTime()+600001),codec),null);
});
test('pending identities, shared contacts, changed platform identity, and corrupt proof retain the existing review path',async()=>{
 for(const change of ['pending','shared','platform','proof']){
  const f=fixture();if(change==='pending')f.lead.profile.identityLifecycle='pending';if(change==='shared')f.state.conflicts=[{decision:'shared'}];if(change==='platform')f.state.conversation.external_id='ID.other';
  assert.equal(await confirmedWhatsAppEnrollmentCustomer(f.db,visitor,contact,source,clock,change==='proof'?{...codec,open:()=>{throw Error('invalid ciphertext');}}:codec),null);
 }
});
test('guest registry repeats reuse one existing customer and preserve a conflicting browser identity',async()=>{
 // Existing session reuse is the same final linking path as a confirmed WhatsApp proof.
 const f=fixture();f.state.sessionLead=f.lead.id;
 const first=await saveGuestContact(f.db,visitor,contact),again=await saveGuestContact(f.db,visitor,contact);
 assert.equal(first.lead.id,f.lead.id);assert.equal(again.lead.id,f.lead.id);assert.equal(first.customerId,again.customerId);assert.equal(f.state.contacts.length,1);assert.equal(f.state.created,0);
 assert.equal(f.state.queries.some(q=>q.startsWith('UPDATE visitor_sessions')),false);
 const other=fixture();other.state.sessionLead='other';other.state.leads.set('other',{id:'other',profile:{...other.lead.profile,email:'different@example.invalid'}});
 const saved=await saveGuestContact(other.db,visitor,contact,source);assert.equal(other.state.created,1);assert.notEqual(saved.lead.id,other.lead.id);assert.equal(other.state.sessionLead,'other');
});
test('actual confirmed-prefill to guest-registry handoff reuses one customer across repeated forms, without visitor login or Lead creation',async()=>{
 const f=fixture();f.state.entries[0].expires_at=new Date(Date.now()+600000);
 f.state.entries[0].source.encryptedContact=sealCredential({active:'synthetic',keys:new Map([['synthetic',Buffer.alloc(32,7)]])},{environment:'dev',type:'whatsapp-enrollment-prefill',resource:'default'},'confirmation','v1',{phone:contact.phone,email:contact.email});
 const first=await saveGuestContact(f.db,visitor,contact,source),again=await saveGuestContact(f.db,visitor,contact,source);
 assert.equal(first.lead.id,'wa-lead');assert.equal(again.lead.id,'wa-lead');assert.equal(first.customerId,again.customerId);assert.equal(f.state.created,0);assert.equal(f.state.sessionLead,undefined);
 assert.equal(f.state.queries.some(q=>q.startsWith('UPDATE visitor_sessions')),false);
});

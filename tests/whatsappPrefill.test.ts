import test,{before,after} from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {prepareWhatsAppPrefill,confirmWhatsAppPrefill,readWhatsAppPrefill,confirmedWhatsAppEnrollmentCustomer} from '../server/portal/whatsappPrefill.ts';
import {sealCredential,openCredential} from '../server/portal/integrationCredentialCrypto.ts';
import {whatsAppPrefillText} from '../src/utils/whatsappPrefill.ts';
const old=process.env.PORTAL_ENV;before(()=>{process.env.PORTAL_ENV='dev';});after(()=>{if(old===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=old;});
const ring={active:'synthetic',keys:new Map([['synthetic',Buffer.alloc(32,7)]])},scope={environment:'dev',type:'meta-capi-data',resource:'default'};
const codec={seal:(_env:string,id:string,value:Record<string,string>)=>sealCredential(ring,scope,id,'v1',value),open:(_env:string,id:string,value:string)=>openCredential(ring,scope,id,'v1',value)};
const clock=new Date('2026-12-07T20:00:00Z'),nonce='n'.repeat(32),context='t'.repeat(43),visitor='a'.repeat(64);
const sender={key:'ID.synthetic',bsuid:'ID.synthetic',waId:'628000001234'};
test('platform international numbers reuse only the confirmed browser/contact, including non-Indonesian numbers',async()=>{
 for(const phone of ['+12025550124','+16725550124','+6281234000099']){
  const waId=phone.slice(1),id='confirmed-entry',profile={fullName:'Synthetic Contact',email:'contact@example.invalid',whatsapp:phone,identityLifecycle:'independent'};
  const entry={id,used_by:waId,expires_at:new Date(clock.getTime()+60000),source:{conversationId:'thread',encryptedContact:codec.seal('dev',id,{phone,email:profile.email})}};
  let conflicts=false;
  const db={query:async(sql:string)=>{
   if(sql.includes('FROM whatsapp_enrollment_contexts'))return {rows:[{conversation_id:'thread'}]};
   if(sql.includes('FROM whatsapp_entries'))return {rows:[entry]};
   if(sql.includes('JOIN whatsapp_identities'))return {rows:[{lead_id:'customer',external_id:waId,data:{waId}}]};
   if(sql==='SELECT id,profile FROM portal_leads WHERE id=:p1')return {rows:[{id:'customer',profile}]};
   if(sql.includes('FROM identity_candidates'))return {rows:conflicts?[{lead_id:'customer'}]:[]};
   throw Error('Unexpected identity query '+sql);
  }};
  const input={name:profile.fullName,email:profile.email,phone,forAnother:false},source='?wa_context='+context;
  assert.equal((await confirmedWhatsAppEnrollmentCustomer(db,visitor,input,source,clock,codec))?.id,'customer',phone);
  assert.equal(await confirmedWhatsAppEnrollmentCustomer(db,visitor,{...input,email:'foreign@example.invalid'},source,clock,codec),null);
  assert.equal(await confirmedWhatsAppEnrollmentCustomer(db,visitor,{...input,phone:'+12025550125'},source,clock,codec),null);
  conflicts=true;assert.equal(await confirmedWhatsAppEnrollmentCustomer(db,visitor,input,source,clock,codec),null);
 }
});
function fixture(){
 const state={currentContact:undefined as Record<string,unknown>|undefined,entries:new Map<string,any>(),messages:[] as any[],queries:[] as string[],throwOnInsert:false,observations:[{data:{contactObservation:{subject:'contact',email:'parent@example.invalid',name:'Parent'}}}]};
 const db={query:async(sql:string,args:any[]=[])=>{state.queries.push(sql);assert.doesNotMatch(sql,/portal_leads|enrollment_orders|crm_opportunities|email_sessions|guest_order_access|meta_conversion|whatsapp_jobs|notification_/,'Prefill must not create business records, event queues or order authority');
  if(sql.includes('FROM whatsapp_enrollment_contexts'))return {rows:[{conversation_id:'thread',class_id:'class-a',source:{}}]};
  if(sql.includes('SELECT value FROM portal_settings'))return {rows:[{value:{phoneNumberId:'phone-a',displayNumber:'+628000009999'}}]};
  if(sql.startsWith('SELECT COUNT(*)'))return {rows:[{n:0}]};
  if(sql.startsWith('SELECT * FROM whatsapp_entries'))return {rows:state.entries.has(args[1])?[structuredClone(state.entries.get(args[1]))]:[]};
  if(sql.startsWith('INSERT INTO whatsapp_entries')){assert.equal(state.entries.has(args[1]),false);state.entries.set(args[1],{id:args[1],phone_number_id:args[2],request_key:args[3],source:args[4],used_by:null,expires_at:args[5],created_at:args[6]});return {rows:[]};}
  if(sql.includes('JOIN whatsapp_identities'))return {rows:[{conversation_id:'thread',data:{bsuid:sender.bsuid,waId:sender.waId}}]};
  if(sql.startsWith('SELECT data FROM whatsapp_messages'))return {rows:state.observations};
  if(sql==="SELECT data FROM consultation_records WHERE environment=:p1 AND channel='whatsapp' AND conversation_id=:p2")return {rows:state.currentContact?[{data:{contact:state.currentContact}}]:[]};
  if(sql.startsWith('UPDATE whatsapp_entries')){Object.assign(state.entries.get(args[1]),{used_by:args[2],source:args[3]});return {rows:[]};}
  if(sql.startsWith('INSERT INTO whatsapp_messages')){if(state.throwOnInsert)throw Error('synthetic insert failure');state.messages.push({providerId:args[3],body:args[4],data:args[5]});return {rows:[]};}
  if(sql.startsWith('UPDATE whatsapp_conversations SET last_inbound_at'))return {rows:[]};
  throw Error('Unhandled test query: '+sql);
 }};
 const message={id:'wamid.synthetic-control',timestamp:String(clock.getTime()/1000),text:{body:whatsAppPrefillText(nonce)}};
 return {state,db,message,entry:()=>[...state.entries.values()][0]};
}
test('prepare and signed confirmation release encrypted contact only to the original browser; repeats create no business objects',async()=>{
 const f=fixture(),input={context,nonce};
 const prepared=await prepareWhatsAppPrefill(f.db,visitor,input,clock);assert.equal(prepared.state,'pending');assert.equal(prepared.href.includes('parent%40'),false);assert.equal(JSON.stringify(prepared).includes(sender.waId),false);
 await prepareWhatsAppPrefill(f.db,visitor,input,clock);assert.equal(f.state.entries.size,1);
 assert.equal((await readWhatsAppPrefill(f.db,visitor,input,clock,codec)).state,'pending');
 const result=await confirmWhatsAppPrefill(f.db,f.message,sender,'phone-a',clock,codec);assert.equal(result?.conversationId,'thread');assert.equal(f.state.messages.length,1);
 assert.equal(JSON.stringify(f.entry()).includes('parent@example.invalid'),false);assert.equal(JSON.stringify(f.entry()).includes('628000001234'),false);
 const read=await readWhatsAppPrefill(f.db,visitor,input,clock,codec);assert.equal(read.state,'ready');assert.deepEqual(read.prefill,{email:'parent@example.invalid',phone:'+628000001234',contactName:'Parent'});assert.equal(read.emailVerified,false);
 assert.equal((await readWhatsAppPrefill(f.db,'b'.repeat(64),input,clock,codec)).state,'expired');
 assert.equal((await readWhatsAppPrefill(f.db,visitor,{context:'s'.repeat(43),nonce},clock,codec)).state,'expired');
 await confirmWhatsAppPrefill(f.db,{...f.message,id:'wamid.second'},sender,'phone-a',clock,codec);assert.equal(f.state.messages.length,1);
 assert.equal((await readWhatsAppPrefill(f.db,visitor,input,new Date(clock.getTime()+10*60000),codec)).state,'expired');
});
test('wrong sender, wrong phone, expired and modified confirmations cannot disclose contact or create a sales record',async()=>{
 for(const invalid of ['sender','phone','expired','modified']){
  const f=fixture();await prepareWhatsAppPrefill(f.db,visitor,{context,nonce},clock);
  const message=invalid==='modified'?{...f.message,text:{body:'Please '+f.message.text.body}}:f.message;
  await confirmWhatsAppPrefill(f.db,message,invalid==='sender'?{key:'someone',bsuid:'ID.other',waId:sender.waId}:sender,invalid==='phone'?'wrong-phone':'phone-a',invalid==='expired'?new Date(clock.getTime()+11*60000):clock,codec);
  assert.equal(f.state.messages.length,0);assert.equal(f.entry().used_by,null);assert.equal((await readWhatsAppPrefill(f.db,visitor,{context,nonce},clock,codec)).state,'pending');
 }
});
test('another student’s details are excluded; only the platform contact phone remains',async()=>{
 const f=fixture();f.state.observations=[{data:{contactObservation:{subject:'student',email:'child@example.invalid',name:'Child'}}}];
 await prepareWhatsAppPrefill(f.db,visitor,{context,nonce},clock);await confirmWhatsAppPrefill(f.db,f.message,sender,'phone-a',clock,codec);
 const read=await readWhatsAppPrefill(f.db,visitor,{context,nonce},clock,codec);assert.deepEqual(read.prefill,{phone:'+628000001234'});
});
test('current explicit corrections or withdrawals override old outbound contact observations',async()=>{
 for(const contact of [{fullName:'New Parent',email:'new@example.invalid',whatsapp:'+12025550124'},{fullName:null,email:null,whatsapp:null}]){
  const f=fixture();f.state.currentContact=contact;
  await prepareWhatsAppPrefill(f.db,visitor,{context,nonce},clock);await confirmWhatsAppPrefill(f.db,f.message,sender,'phone-a',clock,codec);
  const read=await readWhatsAppPrefill(f.db,visitor,{context,nonce},clock,codec);
  assert.deepEqual(read.prefill,contact.email?{contactName:'New Parent',email:'new@example.invalid',phone:'+12025550124'}:{});
 }
});
test('encrypted snapshot is bound to its record and cannot be copied to another confirmation',async()=>{
 const f=fixture();await prepareWhatsAppPrefill(f.db,visitor,{context,nonce},clock);await confirmWhatsAppPrefill(f.db,f.message,sender,'phone-a',clock,codec);
 assert.throws(()=>codec.open('dev','another-record',f.entry().source.encryptedContact));
});
test('adapter transaction rolls back confirmation and its message together on failure',async()=>{
 const f=fixture();await prepareWhatsAppPrefill(f.db,visitor,{context,nonce},clock);const before=structuredClone(f.state.entries);f.state.throwOnInsert=true;
 await assert.rejects((async()=>{try{await confirmWhatsAppPrefill(f.db,f.message,sender,'phone-a',clock,codec);}catch(e){f.state.entries=before;throw e;}})(),/synthetic insert failure/);
 assert.equal(f.entry().used_by,null);assert.equal(f.state.messages.length,0);
 assert.equal((await readWhatsAppPrefill(f.db,visitor,{context,nonce},clock,codec)).state,'pending');
});

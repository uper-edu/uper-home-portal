import test,{after} from 'node:test';import assert from 'node:assert/strict';import {createHmac} from 'node:crypto';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {stubModules} from './helpers/moduleStubs.mjs';import {createPrivateFile} from '../server/privateFile.mjs';
const directory=mkdtempSync(join(tmpdir(),'uper-prefill-webhook-')),file=join(directory,'keyring.json');createPrivateFile(file,JSON.stringify({environment:'dev',active:'synthetic',keys:{synthetic:'07'.repeat(32)}}));
const before={PORTAL_ENV:process.env.PORTAL_ENV,PORTAL_CREDENTIAL_KEYRING_FILE:process.env.PORTAL_CREDENTIAL_KEYRING_FILE};process.env.PORTAL_ENV='dev';process.env.PORTAL_CREDENTIAL_KEYRING_FILE=file;
after(()=>{for(const [k,v] of Object.entries(before))if(v===undefined)delete process.env[k];else process.env[k]=v;rmSync(directory,{recursive:true,force:true});delete (globalThis as any).__waPrefillTest;});
const settings={businessId:'business',wabaId:'waba',phoneNumberId:'phone',displayNumber:'+628000009999'};
const hook=stubModules([
 ['/cloud/mysql/runtime.mjs',`const fail=()=>{throw Error('Prefill fixture may never open a database or emit events');};export const nativePool={query:(...a)=>globalThis.__waPrefillTest.db.query(...a)},pool=nativePool,initialize=fail,connection=fail,event=fail,id=fail;export const tx=work=>globalThis.__waPrefillTest.tx(work);`],
 ['/server/portal/whatsappSettings.ts',`export const waEnvironment=()=> 'dev',readWhatsAppSettings=async()=>(${JSON.stringify(settings)}),whatsAppVerifySource=async()=>({value:{verifyToken:'synthetic-verify-only-secret'}}),whatsAppCredential=async()=>({appSecret:'synthetic-webhook-secret'}),waCredentialTarget=()=> 'synthetic',waSettingsKey=()=> 'whatsapp_v1:dev',saveWhatsAppSettings=()=>{throw Error('No settings write');};`],
]);
const {mountWhatsAppWebhook}=await import('../server/portal/whatsappWebhook.ts');
const {prepareWhatsAppPrefill,readWhatsAppPrefill}=await import('../server/portal/whatsappPrefill.ts');
const {whatsAppPrefillText}=await import('../src/utils/whatsappPrefill.ts');hook.deregister();
test('callback handshake uses the independent token, not the message signing secret',async()=>{
  let get:any;
  mountWhatsAppWebhook({get:(path:string,handler:any)=>{assert.equal(path,'/api/integrations/whatsapp/webhook');get=handler;},post:()=>{}} as any);
  const verify=async(token:string)=>{
    let status=200,body='';
    const response={status:(n:number)=>{status=n;return response;},end:()=>{},type:()=>response,send:(v:string)=>{body=v;}};
    await get({query:{'hub.mode':'subscribe','hub.verify_token':token,'hub.challenge':'challenge-123'}},response);
    return {status,body};
  };
  assert.deepEqual(await verify('synthetic-verify-only-secret'),{status:200,body:'challenge-123'});
  assert.deepEqual(await verify('synthetic-webhook-secret'),{status:403,body:''});
});
function fixture(){
 let state:any={entries:new Map(),messages:[],receipts:new Set(),failMessage:false};
 const db={query:async(sql:string,a:any[]=[])=>{
   assert.doesNotMatch(sql,/portal_leads|enrollment_orders|enrollment_email_sessions|enrollment_guest_order_access|whatsapp_jobs|meta_conversion|crm_operations|notification_/);
   if(sql.includes('FROM whatsapp_enrollment_contexts'))return {rows:[{conversation_id:'thread',class_id:'class',source:{}}]};
   if(sql.startsWith('SELECT COUNT'))return {rows:[{n:0}]};
   if(sql.startsWith('SELECT value FROM portal_settings'))return {rows:[{value:settings}]};
   if(sql.startsWith('SELECT * FROM whatsapp_entries'))return {rows:state.entries.has(a[1])?[structuredClone(state.entries.get(a[1]))]:[]};
   if(sql.startsWith('INSERT INTO whatsapp_entries')){state.entries.set(a[1],{id:a[1],phone_number_id:a[2],request_key:a[3],source:a[4],used_by:null,expires_at:a[5],created_at:a[6]});return {rows:[]};}
   if(sql.startsWith('SELECT id FROM whatsapp_webhook_receipts'))return {rows:state.receipts.has(a[1])?[{id:a[1]}]:[]};
   if(sql.startsWith('INSERT INTO whatsapp_webhook_receipts')){state.receipts.add(a[1]);return {rows:[]};}
   if(sql.startsWith('SELECT id FROM whatsapp_messages'))return {rows:state.messages.filter((m:any)=>m.providerId===a[1])};
   if(sql.includes('JOIN whatsapp_identities'))return {rows:[{conversation_id:'thread',data:{bsuid:'ID.contact',waId:'628000001234'}}]};
   if(sql.startsWith('SELECT data FROM whatsapp_messages'))return {rows:[{data:{contactObservation:{subject:'contact',email:'parent@example.invalid',name:'Parent'}}}]};
   if(sql==="SELECT data FROM consultation_records WHERE environment=:p1 AND channel='whatsapp' AND conversation_id=:p2")return {rows:[]};
   if(sql.startsWith('UPDATE whatsapp_entries')){Object.assign(state.entries.get(a[1]),{used_by:a[2],source:a[3]});return {rows:[]};}
   if(sql.startsWith('INSERT INTO whatsapp_messages')){
    if(state.failMessage){
     const failure=Object.assign(Error('synthetic message insert failure 628000001234'),{code:'ER_DUP_ENTRY'});
     failure.stack+='\n    at query (/app/node_modules/mysql2/connection.js:15:6)'.repeat(7)+'\n    at process.processTicksAndRejections (node:internal/process/task_queues:105:5)';
     throw failure;
    }
    state.messages.push({id:a[1],providerId:a[3]});return {rows:[]};
   }
   if(sql.startsWith('UPDATE whatsapp_conversations SET last_inbound_at'))return {rows:[]};
   throw Error('Unexpected SQL: '+sql);
 }};
 const tx=async(work:any)=>{const before=structuredClone(state);try{return await work(db);}catch(e){state=before;throw e;}};
 (globalThis as any).__waPrefillTest={db,tx};
 let post:any;mountWhatsAppWebhook({get:()=>{},post:(_path:string,...handlers:any[])=>{post=handlers.at(-1);}} as any);
 const payload=(sender='ID.contact')=>({object:'whatsapp_business_account',entry:[{id:'waba',changes:[{field:'messages',value:{metadata:{phone_number_id:'phone'},contacts:[{user_id:sender,wa_id:'628000001234'}],messages:[{id:'wamid.synthetic-confirmation',from_user_id:sender,from:'628000001234',timestamp:String(Math.floor(Date.now()/1000)),type:'text',text:{body:whatsAppPrefillText('n'.repeat(32))}}]}}]}]});
 const call=async(body:any,valid=true)=>{const bytes=Buffer.from(JSON.stringify(body)),signature='sha256='+createHmac('sha256','synthetic-webhook-secret').update(bytes).digest('hex');let status=200;const response={status:(v:number)=>{status=v;return response;},end:()=>{}};await post({body:bytes,get:()=>valid?signature:'sha256='+'0'.repeat(64)},response);return status;};
 return {db,tx,payload,call,get state(){return state;}};
}
test('real signed webhook handler confirms once, rejects a forged signature and never creates a sales or conversion job',async()=>{
 const f=fixture(),input={context:'t'.repeat(43),nonce:'n'.repeat(32)},browser='a'.repeat(64);await prepareWhatsAppPrefill(f.db,browser,input);
 assert.equal(await f.call(f.payload(),false),403);assert.equal(f.state.messages.length,0);
 const body=f.payload();assert.equal(await f.call(body),200);assert.equal(f.state.messages.length,1);assert.equal((await readWhatsAppPrefill(f.db,browser,input)).state,'ready');
 assert.equal(await f.call(body),200);assert.equal(f.state.messages.length,1);assert.equal(f.state.receipts.size,1);
 assert.equal((await readWhatsAppPrefill(f.db,'b'.repeat(64),input)).state,'expired');
});
test('wrong WhatsApp identity is ignored without creating a customer, and a failed confirmation can retry atomically',async()=>{
 const f=fixture(),input={context:'t'.repeat(43),nonce:'n'.repeat(32)};await prepareWhatsAppPrefill(f.db,'a'.repeat(64),input);
 assert.equal(await f.call(f.payload('ID.other')),200);assert.equal(f.state.messages.length,0);assert.equal([...f.state.entries.values()][0].used_by,null);
 f.state.failMessage=true;const body=f.payload();
 const records:string[]=[],original=console.error;
 try{
  console.error=(line:string)=>records.push(line);
  assert.equal(await f.call(body),503);
 }finally{console.error=original;}
 const record=JSON.parse(records.find(line=>line.includes('whatsapp.webhook.failed'))!);
 assert.equal(record.stage,'prefill');
 assert.equal(record.status,503);
 assert.equal(record.code,'ER_DUP_ENTRY');
 assert.match(record.stack,/whatsappWebhook\./);
 assert.equal(record.stack.match(/connection\.js:15:6/g)?.length,7);
 assert.match(record.stack,/node:internal\/process\/task_queues:105:5/);
 assert.doesNotMatch(JSON.stringify(record),/628000001234|synthetic|ID\.contact|wamid/);
 assert.equal([...f.state.entries.values()][0].used_by,null);
 f.state.failMessage=false;assert.equal(await f.call(body),200);assert.equal(f.state.messages.length,1);
});

import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {stubModules} from './helpers/moduleStubs.mjs';
const hooks=stubModules(new Map([['/cloud/mysql/runtime.mjs',`const deny=()=>{throw Error('Unexpected real database access');};export const pool={query:deny};export const tx=deny;export const id=deny;export const connection=deny;export const initialize=deny;export const event=deny;`]]));
const {processWhatsApp,lateWhatsAppBatch}=await import('../server/portal/whatsappWorker.ts');hooks.deregister();
test('late-only batches need review, not a second reply; current questions and unrelated notices do not',()=>{
 const delayed={id:'old',direction:'in',created_at:'2026-12-12 10:43:04'};
 const answer={id:'answer',actor:'ai',direction:'out',created_at:'2026-12-12 11:25:56'};
 const current={...delayed,id:'current',created_at:'2026-12-12 11:40:51'};
 assert.equal(lateWhatsAppBatch([delayed,answer],['old']),true);
 assert.equal(lateWhatsAppBatch([delayed,answer,current],['old','current']),false);
 assert.equal(lateWhatsAppBatch([delayed,{...answer,actor:'enrollment'}],['old']),false);
 assert.equal(lateWhatsAppBatch([answer,current],['current']),false);
});
const prior=process.env.PORTAL_ENV;before(()=>{process.env.PORTAL_ENV='test';});after(()=>{if(prior===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=prior;});
function fixture(alreadyProcessing:boolean){
 const conversation={id:'synthetic-thread',identity_id:'synthetic-identity',lead_id:'synthetic-contact',control:'ai',owner_id:null,revision:1};let modelCalls=0;
 const db={query:async(sql:string)=>{
 if(sql.startsWith('SELECT j.id,j.conversation_id'))return {rows:[{id:'candidate',conversation_id:conversation.id}]};
 if(sql.startsWith('SELECT * FROM whatsapp_conversations'))return {rows:[conversation]};
 if(sql.startsWith('UPDATE whatsapp_jobs'))return {rows:[]};
 if(sql.startsWith('SELECT id FROM whatsapp_jobs'))return {rows:alreadyProcessing&&sql.endsWith('FOR UPDATE')?[{id:'owned-job'}]:[]};
 if(sql.startsWith('SELECT id,message_id,created_at'))return {rows:[]};
 throw Error('A lost or empty job claim must return before further reads: '+sql);
 }};
 return {transaction:(work:any)=>work(db),consult:async()=>{modelCalls++;throw Error('No model call is allowed');},calls:()=>modelCalls};
}
test('a candidate consumed by another worker produces no empty AI generation or undefined request key',async()=>{const f=fixture(false);assert.equal(await processWhatsApp(f as any),undefined);assert.equal(f.calls(),0);});
test('an already owned processing job is read as current locked state, never from a stale candidate snapshot',async()=>{const f=fixture(true);assert.equal(await processWhatsApp(f as any),undefined);assert.equal(f.calls(),0);});

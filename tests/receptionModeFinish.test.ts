import test from 'node:test';import assert from 'node:assert/strict';
import {receptionModeAction} from '../src/utils/receptionMode.ts';
import {receptionAccess,receptionAction,receptionReply,type ReceptionThread} from '../server/portal/reception.ts';
import {receptionServicePolicy,receptionServiceState} from '../src/utils/receptionService.ts';
import type {Employee} from '../server/portal/identity.ts';
test('AI switch finishes a delivered staff handoff even when every selected question is already answered',()=>{
 const row={canReply:true,ownerId:'me',mode:'manual',help:{state:'replied',issues:[]},service:{canGenerate:false}};
 assert.equal(receptionModeAction(row,'me',false,false,true),'finish');
 assert.equal(receptionModeAction(row,'me',false,false,false),'confirm');
 assert.equal(receptionModeAction({...row,help:undefined},'me',false,false,true),'mode');
});

const employee:Employee={id:'staff',teams:['sales'],scope:'all',permissions:['crm.read','crm.write']};
function websiteReception(kind:'colleague_queue'|'contact_stopped'){
 const time=new Date('2026-12-12T00:00:00Z');
 const thread:ReceptionThread={environment:'dev',channel:'web',conversation_id:'fixture',mode:'manual',owner_id:employee.id,revision:1,created_at:time,updated_at:time,data:{automation:{version:receptionServicePolicy,paused:{kind,code:kind,at:time.toISOString(),recoverOnInbound:false}}}};
 const continued:string[]=[];
 const db={query:async(sql:string,params:any[]=[])=>{
  if(sql.startsWith('SELECT c.*'))return {rows:[{id:thread.conversation_id}]};
  if(sql.startsWith('SELECT * FROM reception_threads'))return {rows:[thread]};
  if(sql.startsWith('SELECT request_id FROM messages'))return {rows:[{request_id:'latest-deferred'}]};
  if(sql.startsWith('UPDATE messages'))continued.push(params[1]);
  if(/^(SELECT \* FROM (consultation_records|crm_operations)|UPDATE (reception_threads|messages)|INSERT INTO (reception_activities|crm_operations))/.test(sql))return {rows:[]};
  throw Error('Unexpected query: '+sql);
 }};
 return {thread,continued,db};
}
const incoming:Employee={...employee,id:'next',roles:['sales']};
const takeover={action:'takeover',confirmed:true,previousOwner:employee.id,revision:1,requestId:'takeover-shift'};
test('WhatsApp shift changes both handlers but not customer access or ownership',async context=>{
 useDevEnvironment(context);
 const {thread,db}=websiteReception('colleague_queue');
 thread.channel='whatsapp';
 const sales:Employee={...incoming,scope:'own',permissions:['crm.read','crm.followup'],grants:{'crm.read':['own'],'crm.followup':['own']}};
 const source={id:'fixture',control:'human',owner_id:employee.id,lead_id:'customer',profile:{owner:employee.id}};
 const query=db.query;
 db.query=async(sql:string,params:any[]=[])=>{
  if(sql.startsWith('SELECT c.*'))return {rows:[source]};
  if(sql.startsWith('UPDATE whatsapp_conversations')){source.owner_id=params[3];return {rows:[]};}
  if(sql.includes('whatsapp_messages'))return {rows:[]};
  return query(sql,params);
 };
 await receptionAction(db,sales,'whatsapp','fixture',takeover);
 assert.equal(source.owner_id,sales.id);
 assert.equal(source.profile.owner,employee.id);
 const access=await receptionAccess(db,sales,'whatsapp','fixture',false,true);
 assert.equal(access.transcriptOnly,true);
 assert.equal(access.shiftReply,true);
 const message={requestId:'reply-after-shift',revision:thread.revision,kind:'text',text:'Hi'};
 await assert.rejects(receptionReply(db,employee,'whatsapp','fixture',message),/reception_claim_required/);
 await assert.rejects(receptionReply(db,sales,'whatsapp','fixture',{...message,kind:'note'}),/whatsapp_conversation_unavailable/);
});
test('handover requires explicit confirmation, current owner, sales rights and a fresh revision',async context=>{
 useDevEnvironment(context);
 const {thread,db}=websiteReception('colleague_queue');
 for(const change of [{confirmed:false},{previousOwner:'different'},{revision:0},{action:'claim'}]){
  await assert.rejects(receptionAction(db,incoming,'web','fixture',{...takeover,...change}),/reception_changed|reception_already_taken/);
 }
 await assert.rejects(receptionAction(db,{...incoming,permissions:['crm.read']},'web','fixture',takeover),/reception_changed|reception_forbidden/);
 assert.equal(thread.owner_id,employee.id);
 await receptionAction(db,incoming,'web','fixture',takeover);
 assert.equal(thread.owner_id,incoming.id);
 assert.equal(thread.mode,'manual');
 await assert.rejects(receptionAction(db,{...incoming,id:'third'},'web','fixture',takeover),/reception_changed/);
 assert.equal(thread.owner_id,incoming.id);
});
test('a stopped conversation cannot be taken over',async context=>{
 useDevEnvironment(context);
 const {thread,db}=websiteReception('contact_stopped');
 await assert.rejects(receptionAction(db,incoming,'web','fixture',takeover),/reception_changed|reception_contact_stopped/);
 assert.equal(thread.owner_id,employee.id);
});
test('website AI switch clears the transfer pause after staff reclaim and continues eligible messages',async context=>{
 useDevEnvironment(context);
 const {thread,continued,db}=websiteReception('colleague_queue');
 await receptionAction(db,employee,'web',thread.conversation_id,{action:'mode',mode:'auto',revision:1,requestId:'restore-ai',continuePending:true});
 assert.equal(thread.owner_id,null);
 assert.equal(receptionServiceState({channel:'web',mode:thread.mode,automation:thread.data.automation}).canGenerate,true);
 assert.equal(thread.data.automation?.resumedBy,employee.id);
 assert.deepEqual(continued,['latest-deferred']);
});
test('website AI switch does not clear a contact stop',async context=>{
 useDevEnvironment(context);
 const {thread,continued,db}=websiteReception('contact_stopped');
 await assert.rejects(receptionAction(db,employee,'web',thread.conversation_id,{action:'mode',mode:'auto',revision:1,requestId:'blocked-restore-ai',continuePending:true}),/reception_contact_stopped/);
 assert.equal(thread.owner_id,employee.id);
 assert.equal(thread.data.automation?.paused?.kind,'contact_stopped');
 assert.deepEqual(continued,[]);
});
function useDevEnvironment(context:import('node:test').TestContext){
 const previous=process.env.PORTAL_ENV;
 process.env.PORTAL_ENV='dev';
 context.after(()=>{if(previous===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=previous;});
}

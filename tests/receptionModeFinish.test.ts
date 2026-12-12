import test from 'node:test';import assert from 'node:assert/strict';
import {receptionModeAction} from '../src/utils/receptionMode.ts';
import {receptionAction,type ReceptionThread} from '../server/portal/reception.ts';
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

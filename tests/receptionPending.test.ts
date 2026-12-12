import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {continueReceptionMessages} from '../server/portal/receptionPending.ts';
const previous=process.env.PORTAL_ENV;before(()=>{process.env.PORTAL_ENV='test';});after(()=>{if(previous===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=previous;});
function fixture(acknowledgments:any[],pending:any[]){
 const writes:{sql:string;ids:string[]}[]=[];
 return {writes,db:{query:async(sql:string,args:any[])=>{
  if(sql.startsWith('SELECT j.message_id,m.data'))return {rows:pending};
  if(sql.startsWith('SELECT request_id,data'))return {rows:acknowledgments};
  assert.ok(sql.startsWith('UPDATE '));writes.push({sql,ids:JSON.parse(args[2])});return {rows:[]};
 }}};
}
const deferred=(message_id:string,code='human_requested')=>({message_id,data:{handling:{state:'deferred',code}}});
test('resume settles the acknowledged transfer job while continuing a different question deferred under the same pause code',async()=>{
 const f=fixture([{request_id:'handoff:transfer:13',data:{handoffKind:'human_requested',handoffFor:['transfer']}}],[deferred('transfer'),deferred('new-question')]);
 assert.deepEqual(await continueReceptionMessages(f.db,'one-conversation'),['new-question']);
 assert.deepEqual(f.writes.filter(w=>w.sql.includes("state='done'")).map(w=>w.ids),[['transfer']]);
 assert.deepEqual(f.writes.filter(w=>w.sql.includes("state='pending'")).map(w=>w.ids),[['new-question']]);
 assert.ok(f.writes.filter(w=>w.sql.startsWith('UPDATE whatsapp_messages')).every(w=>!w.ids.includes('transfer')),'A transfer acknowledgment must not mark the question answered');
});
test('legacy confirmation keys are recognised even after transport clears the transient reason field',async()=>{
 const f=fixture([{request_id:'handoff:transfer:13',data:{reason:null}}],[deferred('transfer')]);assert.deepEqual(await continueReceptionMessages(f.db,'legacy'),[]);
 assert.equal(f.writes.length,1);assert.deepEqual(f.writes[0].ids,['transfer']);
});
test('coalesced transfers settle every explicitly recorded source, not a different customer question',async()=>{
 const f=fixture([{request_id:'handoff:a:1',data:{handoffKind:'human_requested',handoffFor:['a','b']}}],[deferred('a'),deferred('b'),deferred('c','manual')]);assert.deepEqual(await continueReceptionMessages(f.db,'batch'),['c']);assert.deepEqual(f.writes[0].ids,['a','b']);
});
test('AI failures and newly deferred questions without a transfer acknowledgment remain eligible for deliberate continuation',async()=>{
 const f=fixture([{request_id:'handoff:failed:1',data:{handoffKind:'ai_failure',handoffFor:['failed']}}],[deferred('failed','ai_response_failed'),deferred('new')]);assert.deepEqual(await continueReceptionMessages(f.db,'recovery'),['failed','new']);assert.ok(!f.writes.some(w=>w.sql.includes("state='done'")));
 const empty=fixture([],[]);assert.deepEqual(await continueReceptionMessages(empty.db,'already-finished'),[]);assert.equal(empty.writes.length,0);
});

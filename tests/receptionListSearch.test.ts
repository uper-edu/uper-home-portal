import assert from 'node:assert/strict';
import test from 'node:test';
import {listReception} from '../server/portal/receptionList.ts';
import type {Employee} from '../server/portal/identity.ts';

const actor:Employee={id:'sales',scope:'own',roles:[],teams:['sales'],permissions:['crm.read','crm.write']};
const time='2026-12-12T00:00:00Z';

function searchFixture(){
 const searches:{channel:string;needle:unknown}[]=[];
 const db={query:async(sql:string,args:unknown[]=[])=>{
  if(sql.includes('c.id>:p2')){
   const channel=sql.includes('FROM whatsapp_conversations c')?'whatsapp':'web';
   const permitted={id:channel+'-history',lead_id:'customer-'+channel,updated_at:time,profile:{owner:actor.id,fullName:'Learner'},preview:'Newer answer'};
   const rows=[permitted,{...permitted,id:channel+'-hidden',lead_id:'other-'+channel,profile:{owner:'other',fullName:'Another customer'}}];
   if(args.length===4){
    assert.match(sql,/LOCATE\(:p4,.*AS history_match/);
    assert.match(sql,channel==='web'?/role IN \('user','assistant'\).*status='completed'/s:/m\.environment=c\.environment.*direction IN \('in','out'\).*kind<>'reaction'/s);
    searches.push({channel,needle:args[3]});
    return {rows:rows.map(row=>({...row,history_match:['older %_ message','newer answer'].includes(String(args[3]))?'1':'0'}))};
   }
   assert.doesNotMatch(sql,/LOCATE\(/);
   return {rows};
  }
  if(/^(SELECT|WITH)\b/.test(sql))return {rows:[]};
  throw Error('Unexpected list query');
 }};
 return {db,searches};
}

test('welcome messages are hidden and cross-channel pending work is counted separately from unclaimed work',async context=>{
 const previous=process.env.PORTAL_ENV;
 process.env.PORTAL_ENV='dev';
 context.after(()=>{if(previous===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=previous;});
 const db={query:async(sql:string)=>{
  const profile={owner:actor.id};
  if(sql.includes('c.id>:p2'))return {rows:sql.includes('FROM whatsapp_conversations c')?
    [{id:'wa',lead_id:'shared',profile,visible_inbound_id:'question'}]:
    [{id:'web',lead_id:'shared',profile,visible_inbound_id:'answered'},
     {id:'welcome',profile,visible_inbound_id:null,manual_contact:0},
     {id:'sales',profile,visible_inbound_id:null,manual_contact:1}]};
  if(sql.includes('FROM reception_threads'))return {rows:[{conversation_id:'wa',owner_id:'colleague',mode:'manual',data:{}}]};
  if(sql.includes('SUM(is_pending)'))return {rows:[{conversation_id:'wa',pending_count:1}]};
  return {rows:[]};
 }};
 const inbox=await listReception(db,actor,{});
 assert.equal(inbox.total,2);
 assert.equal(inbox.counts.all,2);
 assert.equal(inbox.counts.pending,1);
 assert.equal(inbox.counts.waiting,0);
 assert.deepEqual((await listReception(db,actor,{filter:'pending'})).items.map(row=>row.id),['wa']);
});

test('list searches historical messages by literal text and never returns inaccessible threads',async context=>{
 const previous=process.env.PORTAL_ENV;
 process.env.PORTAL_ENV='dev';
 context.after(()=>{if(previous===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=previous;});
 const {db,searches}=searchFixture();
 const result=await listReception(db,actor,{search:'  Older %_ Message  '});
 assert.deepEqual(result.items.map(item=>item.id),['web-history','whatsapp-history']);
 assert.ok(result.items.every(item=>!Object.hasOwn(item,'history_match')));
 assert.deepEqual(searches,[{channel:'web',needle:'older %_ message'},{channel:'whatsapp',needle:'older %_ message'}]);
 assert.equal((await listReception(db,actor,{search:'private note'})).total,0);
 assert.equal((await listReception(db,actor,{search:'older xy message'})).total,0);
 assert.equal((await listReception(db,actor,{search:'older %_ message',channel:'web'})).total,1);
 assert.equal((await listReception(db,actor,{search:'newer answer'})).total,2);
 assert.equal((await listReception(db,actor)).total,2);
 const shared=await listReception(db,{...actor,roles:['sales']},{search:'older %_ message'});
 assert.equal(shared.total,4);
 assert.ok(shared.items.filter(item=>item.id.endsWith('-hidden')).every(item=>!item.canReply));
 assert.equal((await listReception(db,{...actor,active:false,roles:['sales']})).total,0);
});

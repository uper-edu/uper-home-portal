import {test} from 'node:test';
import assert from 'node:assert/strict';
import {markVisibleInbound} from '../server/portal/receptionRead.ts';
import {listReception} from '../server/portal/receptionList.ts';
import {readReceptionConversions} from '../server/portal/receptionDiagnostics.ts';
import {mergeTranscript,scheduleReconciliation} from '../src/utils/receptionRefresh.ts';
import type {Employee} from '../server/portal/identity.ts';

const actor:Employee={id:'alice',roles:[],teams:['sales'],permissions:['crm.read'],scope:'all'};
const at='2026-12-01T08:00:00.000Z';

for(const channel of ['web','whatsapp'] as const)test(channel+' CRM receipts are personal, idempotent and never advance past the message in view',t=>{
 const prev=process.env.PORTAL_ENV;process.env.PORTAL_ENV='dev';
 t.after(()=>{if(prev)process.env.PORTAL_ENV=prev;else delete process.env.PORTAL_ENV});
 let newest='one',writes=0;
 const row={data:{reads:{},readIds:{}} as any};
 const db={query:async(sql:string,args:unknown[])=>{
  if(sql.includes('SELECT c.*,l.profile')){assert.match(sql,/FOR UPDATE/);return {rows:[{lead_id:'lead',profile:{owner:'another'}}]}}
  if(sql.includes('SELECT * FROM reception_threads'))return {rows:[row]};
  if(sql.includes('SELECT id,created_at FROM')){
   assert.match(sql,channel==='web'?/role='user'.*sequence DESC,id DESC/:/direction='in'.*kind<>'reaction'.*id DESC/);
   return {rows:[{id:newest,created_at:at}]};
  }
  assert.match(sql,/^UPDATE reception_threads SET data=/);
  assert.deepEqual(args.slice(1,3),[channel,'thread']);
  writes++;return {rows:[]};
 }};
 return (async()=>{
  const mark=(id:unknown,who=actor)=>markVisibleInbound(db,who,channel,'thread',id);
  assert.equal((await mark(undefined)).saved,false);
  assert.equal((await mark('one')).saved,true);
  assert.equal((await mark('one')).saved,true);
  newest='two'; // same timestamp, different ID
  assert.equal((await mark('one')).saved,false);
  assert.equal((await mark('two',{...actor,id:'bob'})).saved,true);
  assert.deepEqual(row.data.readIds,{alice:'one',bob:'two'});
  assert.equal((await mark('two')).saved,true);
  assert.deepEqual(row.data.readIds,{alice:'two',bob:'two'});
  row.data.reads.alice='2026-12-01T08:01:00.000Z';
  assert.equal((await mark('two')).saved,false);
  await assert.rejects(mark('two',{...actor,scope:'own'}));
  assert.equal(writes,3);
 })();
});

test('refresh bursts merge by thread, never race and retain the final update',async()=>{
 let finish!:()=>void;
 const blocked=new Promise<void>(resolve=>{finish=resolve});
 const calls:string[][]=[];
 let ready!:()=>void;
 const first=new Promise<void>(resolve=>{ready=resolve});
 let done!:()=>void;
 const second=new Promise<void>(resolve=>{done=resolve});
 const scheduler=scheduleReconciliation(async keys=>{
  calls.push([...(keys??[])]);
  if(calls.length===1){ready();await blocked}else done();
 },3);
 scheduler.change(['A','A']);scheduler.change(['B']);await first;
 scheduler.change(['B']);scheduler.change(['C']);scheduler.change(['C']);
 assert.deepEqual(calls,[['A','B']]);finish();await second;
 assert.deepEqual(calls,[['A','B'],['B','C']]);
 scheduler.change(['A']);scheduler.cancel();
 await new Promise(resolve=>setTimeout(resolve,8));assert.equal(calls.length,2);
});

test('expanded history keeps notes, server ordering and latest delivery state',()=>{
 const m={direction:'out',id:'a',historyAt:at,historyKey:'m:1',state:'accepted'};
 const note={...m,direction:'note',historyKey:'n:2'},delivered={...m,state:'delivered'};
 const newest={...m,id:'b',historyAt:'2026-12-01T08:00:02Z'};
 assert.deepEqual(mergeTranscript([m,note],[newest,delivered]),[delivered,note,newest]);
});

test('deferred conversion history still reports exceptions, without returning event details',async t=>{
 const prev=process.env.PORTAL_ENV;process.env.PORTAL_ENV='dev';
 t.after(()=>{if(prev)process.env.PORTAL_ENV=prev;else delete process.env.PORTAL_ENV});
 let queries=0;
 const data=await readReceptionConversions({query:async sql=>{
  assert.match(sql,/COUNT\(\*\)/i);queries++;
  return {rows:[{state:'failed',n:'2'}]};
 }},'lead',{channel:'web',id:'abc'},undefined,true);
 assert.equal(queries,1);assert.deepEqual(data.events,[]);assert.equal(data.counts.failed,2);
});

test('large cohort is grouped by confirmed customer across channels before pagination and counting',async t=>{
 const prev=process.env.PORTAL_ENV;process.env.PORTAL_ENV='dev';
 t.after(()=>{if(prev)process.env.PORTAL_ENV=prev;else delete process.env.PORTAL_ENV});
 const db={query:async(sql:string,args:unknown[]=[])=>{
  if(!sql.includes('c.id>:p2'))return {rows:[]};
  const web=!sql.includes('FROM whatsapp_conversations c'),start=Number(args[1]||0);
  return {rows:Array.from({length:Math.min(200,1001-start)},(_,i)=>{
   const n=i+start+1;
   return {id:String(n).padStart(5,'0'),lead_id:'lead'+n,updated_at:at,profile:{owner:n===1?'blocked':actor.id,fullName:'Test '+n},visible_inbound_id:web?'web-id':'wa-id'};
  })};
 }};
 const result=await listReception(db,{...actor,scope:'own'},{page:34});
 assert.equal(result.total,1000);assert.equal(result.counts.all,1000);
 assert.equal(result.items.length,10);assert.equal(result.totalPages,34);
 for(const entry of result.items){
  assert.equal(entry.threads.length,2);
  assert.deepEqual(entry.threads.map((v:any)=>v.channel).sort(),['web','whatsapp']);
  assert.ok(entry.threads.every((v:any)=>v.leadId===entry.leadId&&v.leadId!=='lead1'));
 }
});

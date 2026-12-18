import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setupNativeTest} from './helpers/mysql.mjs';

if(process.env.MYSQL_NATIVE_TEST_ENV)await test('first and revised commitments remind once, preserving original times and suppressing historical replay',async t=>{
  await setupNativeTest('task_time_audit');
  process.env.PLATFORM_MODE='mock';
  const {pool,tx}=await import('../server/portal/store.ts');
  const {saveSimpleSalesWorkflow}=await import('../server/portal/simpleSalesWorkflow.ts');
  const {tick}=await import('../server/portal/worker.ts');
  t.after(()=>pool.end());
  const leadId='TEST-time',owner='test-sales';
  const first='2099-08-02T02:00:00Z',original='2099-08-05T02:00:00Z',revised='2099-08-06T02:00:00Z';
  await pool.query('INSERT INTO portal_leads(id,profile) VALUES(:p1,:p2)',[leadId,{id:leadId,owner,commitments:[
    {id:'old',action:'Historical',at:first,status:'active',timezone:'UTC',reminderSuppressed:true}
  ]}]);
  const save=(expectedRevision:number,at:string,change?:string)=>tx(c=>saveSimpleSalesWorkflow(c,leadId,owner,{
    workflowVersion:3,requestId:randomUUID(),expectedRevision,recordKind:'internal',summary:'TEST agreed time',
    commitment:{action:'TEST call',at,timezone:'UTC'},
    ...(change?{commitmentChange:{id:change,status:'rescheduled',reason:'TEST new time'}}:{})
  },()=>true));
  const a=(await save(0,first)).lead.commitments.at(-1);
  const b=(await save(1,original)).lead.commitments.at(-1);
  const history=(await save(2,revised,b.id)).lead.commitments;
  assert.equal(history[2].status,'rescheduled');
  assert.equal(Date.parse(history[2].at),Date.parse(original));
  const due=async(at:string)=>{
    await tick(new Date(at));
    await tick(new Date(at));
    return (await pool.query("SELECT payload FROM outbox WHERE lead_id=:p1 AND type='commitment.due'",[leadId])).rows.map(r=>r.payload.commitmentId).sort();
  };
  assert.deepEqual(await due('2099-08-01T02:00:00Z'),[]);
  assert.deepEqual(await due(first),[a.id]);
  assert.deepEqual(await due(original),[a.id]);
  assert.deepEqual(await due(revised),[a.id,history[3].id].sort());
});

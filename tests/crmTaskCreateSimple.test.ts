import test from 'node:test';import assert from 'node:assert/strict';import{randomUUID}from'node:crypto';
if(process.env.MYSQL_NATIVE_TEST_ENV){
 const {setupNativeTest}=await import('./helpers/mysql.mjs');await setupNativeTest('simple_task_create');
 const {pool,tx}=await import('../server/portal/store.ts');const {taskCommand}=await import('../server/portal/trustWorkflow.ts');
 test('MySQL retired task edits preserve history, original deadlines and authorization',async t=>{
  t.after(()=>pool.end());const leadId='TEST-SIMPLE-TASK',can=(p:any)=>p.owner==='Fadhil';
  await pool.query('INSERT INTO portal_leads(id,profile) VALUES(:p1,:p2)',[leadId,{id:leadId,owner:'Fadhil',currentStage:'Contacted',tier:'Hot',tierConfirmed:true}]);
  await pool.query('INSERT INTO followup_tasks(id,lead_id,kind,owner_id,due_at,original_due_at,details) VALUES(:p1,:p2,:p3,:p4,:p5,:p5,:p6)',['original',leadId,'follow_up','Fadhil',new Date('2099-01-01T00:00:00Z'),{action:'历史原文动作',purpose:'历史原文用途',additions:[{text:'历史依据原文'}]}]);
  const original=(await pool.query('SELECT * FROM followup_tasks WHERE id=:p1',['original'])).rows[0];
  const save=(body:any)=>tx(c=>taskCommand(c,leadId,'Fadhil',body,can));
  const body={command:'create',requestId:randomUUID(),relationDecision:'separate',action:'发送客户需要的课表',timingKind:'response',dueAt:'2099-02-01T00:00:00Z'};
  for (const command of ['create','supplement','reschedule','replace']) {
    const change={...body,command,...(command==='create'?{}:{taskId:'original',revision:0})};
    for(let i=0;i<2;i++)await assert.rejects(save(change),{status:410});
  }
  await assert.rejects(tx(c=>taskCommand(c,leadId,'Fadhil',body,()=>false)),{status:404});
  assert.deepEqual((await pool.query('SELECT * FROM followup_tasks WHERE lead_id=:p1',[leadId])).rows,[original]);
  assert.equal((await pool.query('SELECT * FROM outbox WHERE lead_id=:p1',[leadId])).rows.length,0);
 });
}

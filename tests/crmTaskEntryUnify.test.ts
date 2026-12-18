import test from 'node:test';import assert from 'node:assert/strict';import{randomUUID}from'node:crypto';import{prepareTaskInput}from'../src/utils/crmTaskInput';
test('request-based new task needs no duplicated purpose or reason and preserves its source deadline',()=>{
 assert.deepEqual(prepareTaskInput({command:'create_request',action:'Confirm requested trial',purpose:'',reason:'',timing:'',date:''},'Asia/Jakarta'),{dueAt:undefined});
});
if(process.env.MYSQL_NATIVE_TEST_ENV){
 const {setupNativeTest}=await import('./helpers/mysql.mjs');await setupNativeTest('task_entry_unify');
 const {pool,tx}=await import('../server/portal/store.ts');const {taskCommand}=await import('../server/portal/trustWorkflow.ts');const{saveSimpleSalesWorkflow}=await import('../server/portal/simpleSalesWorkflow.ts');
 test('MySQL commitment creation preserves request evidence, notes, original deadlines and retries',async t=>{
 t.after(()=>pool.end());const leadId='TEST-ENTRY-UNIFY',can=(p:any)=>p.owner==='Fadhil';await pool.query('INSERT INTO portal_leads(id,profile) VALUES(:p1,:p2)',[leadId,{id:leadId,owner:'Fadhil',tier:'Hot',tierConfirmed:true,currentStage:'Contacted',followUpLogs:[]}]);
 const originalId='TEST-ORIGINAL';await pool.query('INSERT INTO followup_tasks(id,lead_id,kind,owner_id,due_at,original_due_at,details) VALUES(:p1,:p2,:p3,:p4,:p5,:p5,:p6)',[originalId,leadId,'booking','Fadhil',new Date('2099-01-01T00:00:00Z'),{action:'历史任务',purpose:'历史原文'}]);const original=(await pool.query('SELECT * FROM followup_tasks WHERE id=:p1',[originalId])).rows[0];
 const workflow={workflowVersion:3,expectedRevision:0,requestId:randomUUID(),recordKind:'internal',summary:'客户只在周末有空',
   commitment:{action:'发送客户需要的课表',at:'2099-04-01T00:00:00Z',timezone:'Asia/Jakarta'}};
 const save=()=>tx(c=>saveSimpleSalesWorkflow(c,leadId,'Fadhil',workflow,can));
 const first=await save();
 assert.equal((await save()).replayed,true);
 assert.equal(first.lead.commitments.length,1);
 assert.equal(first.lead.commitments[0].action,workflow.commitment.action);
 assert.equal(first.lead.followUpLogs[0].summary,workflow.summary);
 const reqId='TEST-REQUEST';await pool.query("INSERT INTO crm_engagements(id,lead_id,kind,source_id,data,state) VALUES(:p1,:p2,'task_request',:p3,:p4,'pending')",[reqId,leadId,'original-message',{action:'booking',dueAt:'2020-01-01T00:00:00Z',messageId:'original-message',conversationId:'original-conversation',text:'客户原始试听请求'}]);const req=(await pool.query('SELECT * FROM crm_engagements WHERE id=:p1',[reqId])).rows[0];const body={command:'create_request',requestId:randomUUID(),requestEvidenceId:reqId,requestEvidenceVersion:req.version,action:'确认另一次试听'};
 for(const command of ['create_request','link_request']){
   await assert.rejects(tx(c=>taskCommand(c,leadId,'Fadhil',{...body,command},can)),{status:410});
 }
 assert.deepEqual((await pool.query('SELECT * FROM crm_engagements WHERE id=:p1',[reqId])).rows[0],req);
 assert.deepEqual((await pool.query('SELECT * FROM followup_tasks WHERE lead_id=:p1',[leadId])).rows,[original]);
 });
}

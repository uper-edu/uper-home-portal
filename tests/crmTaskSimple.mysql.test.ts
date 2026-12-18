import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
if (process.env.MYSQL_NATIVE_TEST_ENV)
  await test("native MySQL: progress, fulfillment and cancellation preserve legacy deadlines, requests, notifications and authority", async () => {
    const { setupNativeTest } = await import("./helpers/mysql.mjs");
    await setupNativeTest("task_simple");
    const { pool, tx } = await import("../server/portal/store.ts");
    const {saveSimpleSalesWorkflow}=await import("../server/portal/simpleSalesWorkflow.ts");
    const { taskCommand } = await import("../server/portal/trustWorkflow.ts");
    try {
      const lead = "TEST-SIMPLE",
        owner = "test-sales";
      await pool.query("INSERT INTO portal_leads(id,profile) VALUES(:p1,:p2)", [
        lead,
        {
          id: lead,
          owner,
          fullName: lead,
          currentStage: "Contacted",
          tierConfirmed: true,
          tier: "Warm-Online",
          buyingSignal: "Asked schedule",
          followUpLogs: [],
        },
      ]);
      for (const id of ["a", "b"])
        await pool.query(
          "INSERT INTO followup_tasks(id,lead_id,kind,owner_id,due_at,original_due_at,timing_kind,details) VALUES(:p1,:p2,'follow_up',:p3,'2099-10-01','2099-10-01','response',:p4)",
          [id, lead, owner, { action: "TEST " + id }],
        );
      await pool.query(
        "INSERT INTO crm_engagements(id,lead_id,source_id,kind,state,task_id,data) VALUES('req',:p1,'TEST-source','task_request','linked','b',:p2)",
        [
          lead,
          { text: "TEST customer request", dueAt: "2099-10-01T00:00:00Z" },
        ],
      );
      for (const [id, taskId, state] of [
        ["notice-a", "a", "pending"],
        ["notice-b", "b", "pending"],
        ["notice-other", "other", "pending"],
        ["notice-accepted", "a", "accepted"],
      ]) {
        await pool.query(
          "INSERT INTO outbox(id,type,lead_id,payload,processed_at) VALUES(:p1,'task.overdue',:p2,:p3,UTC_TIMESTAMP(6))",
          [id + "-event", lead, {}],
        );
        await pool.query(
          "INSERT INTO notification_jobs(id,event_id,rule_id,version,channel,recipient,state,due_at,snapshot) VALUES(:p1,:p2,'TEST-rule',1,'lark','test-sales',:p3,'2099-10-01',:p4)",
          [id, id + "-event", state, { payload: { taskId } }],
        );
      }
      const snapshot=async()=>Promise.all([
        pool.query("SELECT * FROM followup_tasks WHERE lead_id=:p1 ORDER BY id",[lead]),
        pool.query("SELECT * FROM crm_engagements WHERE id='req'"),
        pool.query("SELECT * FROM notification_jobs ORDER BY id"),
      ]).then(results=>results.map(r=>r.rows));
      const before=await snapshot();
      const save=(b:any,allowed=true)=>tx(c=>saveSimpleSalesWorkflow(c,lead,owner,b,()=>allowed));
      const entry=(revision:number)=>({workflowVersion:3,expectedRevision:revision,recordKind:"internal",summary:"TEST next contact",requestId:randomUUID()});
      let revision=0;
      for (const status of ['fulfilled','cancelled']){
        const create={...entry(revision++),commitment:{action:"Send schedule",date:"2099-09-28",timezone:"Asia/Jakarta"}};
        await assert.rejects(save(create,false),{status:404});
        const created=await save(create);
        const id=created.lead.commitments.at(-1).id;
        assert.equal((await save(create)).replayed,true);
        const change={...entry(revision++),commitmentChange:{id,status,reason:"TEST decision"}};
        const updated=await save(change);
        assert.equal(updated.lead.commitments.at(-1).status,status);
        assert.equal(updated.lead.buyingSignal,"Asked schedule");
        assert.equal((await save(change)).replayed,true);
        await assert.rejects(save({...change,...entry(revision)}),{status:409});
      }
      for(const command of ['complete','terminate']){
        await assert.rejects(tx(c=>taskCommand(c,lead,owner,{requestId:randomUUID(),taskId:'a',command},()=>true)),{status:410});
      }
      assert.deepEqual(await snapshot(),before);
    } finally {
      await pool.end();
    }
  });

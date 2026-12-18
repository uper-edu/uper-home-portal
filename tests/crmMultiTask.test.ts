import test from "node:test";
import assert from "node:assert/strict";
import {
  requestEvidenceId,
  requestDeadline,
} from "../server/portal/taskManagement.ts";
import {
  projectPendingTasks,
  presentFollowUpTask,
} from "../src/utils/crmTaskPresentation.ts";
test("request identity includes customer, conversation, message and request kind; deadlines never rewrite tasks", () => {
  const key = requestEvidenceId("l", "c", "m", "booking");
  assert.equal(key, requestEvidenceId("l", "c", "m", "booking"));
  for (const args of [
    ["x", "c", "m", "booking"],
    ["l", "x", "m", "booking"],
    ["l", "c", "x", "booking"],
    ["l", "c", "m", "enrollment"],
  ])
    assert.notEqual(
      key,
      requestEvidenceId(...(args as [string, string, string, string])),
    );
  const task = { id: "t", due_at: "2099-01-01T00:00:00Z" };
  assert.equal(
    requestDeadline(task, [
      {
        task_id: "t",
        state: "linked",
        data: { dueAt: "2026-10-20T00:00:00Z" },
      },
    ]),
    "2026-10-20T00:00:00Z",
  );
  assert.equal(task.due_at, "2099-01-01T00:00:00Z");
  assert.equal(
    requestDeadline(task, [
      {
        task_id: "t",
        state: "handled",
        data: { dueAt: "2026-10-20T00:00:00Z" },
      },
    ]),
    task.due_at,
  );
});
test("source request urgency is visible while original and rescheduled times remain intact in three languages", () => {
  for (const lang of ["en", "id", "zh"] as const) {
    const view = presentFollowUpTask(
      {
        id: "t",
        kind: "booking",
        status: "open",
        dueAt: "2099-01-01T00:00:00Z",
        requestDueAt: "2026-10-20T00:00:00Z",
        scheduledAt: "2099-02-01T00:00:00Z",
      },
      lang,
      "Asia/Jakarta",
      Date.parse("2026-10-22"),
    );
    assert.equal(view.tone, "overdue");
    assert.equal(view.times.length, 3);
    assert.equal(view.task.dueAt, "2099-01-01T00:00:00Z");
  }
  assert.equal(
    projectPendingTasks([
      { id: "future", kind: "follow_up", status: "open", dueAt: "2099-01-01" },
      {
        id: "request",
        kind: "booking",
        status: "open",
        dueAt: "2099-02-01",
        requestDueAt: "2026-01-01",
      },
    ])[0].id,
    "request",
  );
});
test('single-customer task priority uses deadline buckets, explicit requests, then ordinary tasks without changing dates',()=>{
 const now=Date.parse('2026-10-22T10:00:00Z');
 const tasks=[{id:'ordinary',kind:'follow_up',status:'open',dueAt:'2026-10-23T08:00:00Z'},{id:'booking',kind:'booking',status:'open',dueAt:'2099-01-01T00:00:00Z'},{id:'today',kind:'follow_up',status:'open',dueAt:'2026-10-22T12:00:00Z'},{id:'overdue',kind:'follow_up',status:'open',dueAt:'2026-10-21T12:00:00Z'}];
 assert.deepEqual(projectPendingTasks(tasks,undefined,now,'Asia/Jakarta').map(t=>t.id),['overdue','today','booking','ordinary']);
 assert.equal(tasks[0].dueAt,'2026-10-23T08:00:00Z');
});
if (process.env.MYSQL_NATIVE_TEST_ENV) {
  const { setupNativeTest } = await import("./helpers/mysql.mjs");
  await setupNativeTest("followup_multitask");
  const { pool, tx } = await import("../server/portal/store.ts");
  const { ensureFollowup } = await import("../server/portal/followup.ts");

  const {saveSimpleSalesWorkflow}=await import("../server/portal/simpleSalesWorkflow.ts");
  test("MySQL: concurrent request retries, separate evidence, contact and identity preservation", async (t) => {
    t.after(() => pool.end());
    const { defaults } = await import("../server/portal/policy.ts");
    await pool.query(
      "INSERT INTO portal_settings(id,value) VALUES('sla',:p1) ON DUPLICATE KEY UPDATE value=:p1",
      [{ ...defaults, hotHours: 1, warmHours: 24, coldHours: 72 }],
    );
    const leadId = "TEST-MULTI",
      can = (p: any) => p.owner === "Fadhil";
    await pool.query("INSERT INTO portal_leads(id,profile) VALUES(:p1,:p2)", [
      leadId,
      {
        id: leadId,
        owner: "Fadhil",
        currentStage: "Contacted",
        tier: "Hot",
        tierConfirmed: true,
        quizScore: 81,
        followUpLogs: [],
      },
    ]);
    const { randomUUID } = await import("node:crypto");
    const visitor = randomUUID();
    await pool.query(
      "INSERT INTO visitor_sessions(id,expires_at) VALUES(:p1,DATE_ADD(UTC_TIMESTAMP(6),INTERVAL 1 DAY))",
      [visitor],
    );
    await pool.query(
      "INSERT INTO conversations(id,visitor_id,lead_id,source) VALUES('multi-conv',:p1,:p2,'TEST')",
      [visitor, leadId],
    );
    const conv = { id: "multi-conv", lead_id: leadId, source: "TEST" };
    const inbound = async (message: string, action: any = "booking") => {
      await pool.query(
        "INSERT IGNORE INTO messages(id,conversation_id,request_id,role,content,status) VALUES(:p1,'multi-conv',:p1,'user',:p2,'saved')",
        [message, "TEST " + message],
      );
      return tx((c) => ensureFollowup(c, conv, action, message, "en"));
    };
    const first = await inbound("multi-first");
    assert.equal(first.taskOperation, "recorded");
    assert.equal(first.taskId, null);
    const retries=await Promise.all(Array.from({length:8},()=>inbound("multi-first")));
    for(const result of retries)assert.deepEqual(result,first);
    await inbound('multi-second');
    await inbound('multi-third','enrollment');
    const evidence=async()=> (await pool.query("SELECT * FROM crm_engagements WHERE lead_id=:p1 AND kind='task_request' ORDER BY source_id",[leadId])).rows;
    const before=await evidence();
    assert.deepEqual(before.map(r=>[r.source_id,r.data.action,r.state]),[
      ['multi-first','booking','pending'],['multi-second','booking','pending'],['multi-third','enrollment','pending'],
    ]);
    const save=(body:any)=>tx(c=>saveSimpleSalesWorkflow(c,leadId,'Fadhil',body,can));
    const log={workflowVersion:3,expectedRevision:0,recordKind:'contact',channel:'WhatsApp',
      contactDirection:'sales',occurrenceMode:'now',connectStatus:'Connected',requestId:randomUUID(),summary:'TEST discussed the requested class'};
    await assert.rejects(save({...log,answeredRequests:[before[0].id]}),/提示不再需要逐项销单/);
    const saved=await save(log);
    assert.equal(saved.lead.quizScore,81);
    assert.equal(saved.lead.tier,'Hot');
    assert.equal((await save(log)).replayed,true);
    assert.deepEqual(await evidence(),before);
    assert.equal((await pool.query("SELECT * FROM followup_tasks WHERE lead_id=:p1",[leadId])).rows.length,0);
    assert.equal((await pool.query("SELECT id FROM outbox WHERE lead_id=:p1 AND type IN ('booking.requested','enrollment.requested')",[leadId])).rows.length,3);
  });
}

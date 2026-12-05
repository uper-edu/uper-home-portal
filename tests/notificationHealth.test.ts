import { test } from "node:test";
import assert from "node:assert/strict";
import { notificationHealth,notificationHealthDetails } from "../src/utils/crmNotificationHealth";
test("migration-frozen failures stay auditable without impersonating current channel outages", () => {
  const ready = {
    channels: [
      {
        mode: "live",
        webhookConfigured: true,
        signingSecretConfigured: true,
      },
    ],
  };
  const jobs = [
    { state: "failed", historicalHold: true },
    { state: "unknown", historicalHold: true },
  ];
  assert.deepEqual(notificationHealth(ready, jobs), { failed: 0, review: 0 });
  assert.equal(jobs[0].state, "failed");
  assert.deepEqual(
    notificationHealth(ready, [
      ...jobs,
      { state: "failed" },
      { state: "unknown" },
    ]),
    { failed: 1, review: 1 },
  );
  assert.deepEqual(
    notificationHealth(
      {
        missingReferences: [{ channel: "missing" }],
        channels: [{ mode: "live", webhookConfigured: false }],
      },
      jobs,
    ),
    { failed: 2, review: 0 },
  );
});
test('disabled missing references are maintenance warnings, not delivery failures',()=>{
 assert.deepEqual(notificationHealth({missingReferences:[{enabled:0},{enabled:false},{enabled:1}]},[{state:'failed'},{state:'unknown'}]),{failed:2,review:1});
});

test('configuration issues and returned failure history remain separate without changing records',()=>{
 const jobs=[{state:'failed'},{state:'unknown'},{state:'failed',historicalHold:true}],before=JSON.stringify(jobs);
 assert.deepEqual(notificationHealthDetails({missingReferences:[{enabled:true,channel:'missing'}]},jobs),{configuration:1,failed:1,review:1});
 assert.equal(JSON.stringify(jobs),before);
});

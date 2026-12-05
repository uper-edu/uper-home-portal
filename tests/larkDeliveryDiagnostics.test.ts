import test from "node:test";
import assert from "node:assert/strict";
import {
  larkBusinessDelivery,
  larkBusinessDeliveryLabel,
  larkDeliveryReason,
} from "../src/utils/larkDeliveryDiagnostics";
import { readLarkBusinessContext } from "../server/portal/larkDeliveryDiagnostics";
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {NotificationDeliverySummary} from '../src/components/NotificationDeliverySummary';
import {crmDeliveryResult} from '../src/utils/crmLanguage';
const on = { enabled: true, isolated: false },
  off = { enabled: false, isolated: false },
  group = { mode: "live" },
  ready = { webhookConfigured: true, signingSecretConfigured: true };
test("saved live mode never hides the environment pause, a missing route or a zero limit", () => {
  assert.equal(
    larkBusinessDelivery(off, group, ready).reason,
    "environment_disabled",
  );
  assert.equal(
    larkBusinessDelivery(off, undefined, ready).reason,
    "missing_channel",
  );
  assert.equal(
    larkBusinessDelivery(off, group, { ...ready, maxPerHour: 0 }).reason,
    "hourly_paused",
  );
  assert.equal(larkBusinessDelivery(on, group, ready).state, "ready");
  assert.equal(
    larkBusinessDelivery(on, group, { webhookConfigured: false }).reason,
    "missing_webhook",
  );
  assert.equal(
    larkBusinessDelivery(off, group, { webhookConfigured: false }).state,
    "simulation",
  );
  assert.deepEqual(
    larkBusinessDelivery(off, group, { webhookConfigured: false })
      .configurationIssues,
    ["missing_webhook"],
  );
});
test("simulation and personal app readiness do not claim that every employee is bound", () => {
  assert.equal(
    larkBusinessDelivery(
      on,
      { mode: "simulation" },
      { webhookConfigured: false },
    ).state,
    "simulation",
  );
  assert.equal(
    larkBusinessDelivery({ ...on, isolated: true }, group, ready).reason,
    "isolated_runtime",
  );
  assert.equal(
    larkBusinessDelivery(on, group, { personal: true, appConfigured: false })
      .reason,
    "missing_app",
  );
  assert.equal(
    larkBusinessDelivery(on, group, { personal: true, appConfigured: true })
      .state,
    "ready",
  );
});
test("missing business setting is read-only and defaults to no live sends", async () => {
  const queries: string[] = [];
  const context = await readLarkBusinessContext(
    {
      query: async (sql: string) => {
        queries.push(sql);
        return { rows: [] };
      },
    },
    { PORTAL_ENV: "dev" },
  );
  assert.equal(context.enabled, false);
  assert(queries.every((sql) => /^SELECT /.test(sql)));
  assert.equal(queries.length, 1);
});
for (const lang of ["zh", "en", "id"] as const)
  test(`diagnostic copy distinguishes readiness, simulation and blocking in ${lang}`, () => {
    for (const d of [
      larkBusinessDelivery(on, group, ready),
      larkBusinessDelivery(off, group, ready),
      larkBusinessDelivery(off, undefined),
    ])
      assert(larkBusinessDeliveryLabel(d, lang));
    for (const reason of [
      "missing_channel",
      "channel_simulation",
      "environment_disabled",
      "isolated_runtime",
      "hourly_paused",
      "missing_webhook",
      "missing_signing_secret",
      "missing_app",
    ] as const)
      assert(larkDeliveryReason(reason, lang));
    assert.notEqual(
      larkBusinessDeliveryLabel(larkBusinessDelivery(on, group, ready), lang),
      larkBusinessDeliveryLabel(larkBusinessDelivery(off, group, ready), lang),
    );
  });

for(const lang of ['zh','en','id'] as const)test(`read-only master summary and permission-gated destination in ${lang}`,()=>{
  const props={data:{businessContext:{enabled:false,isolated:false},missingReferences:[]},lang,eventLabel:(v:string)=>v};
  const ordinary=renderToStaticMarkup(createElement(NotificationDeliverySummary,props));
  const administrator=renderToStaticMarkup(createElement(NotificationDeliverySummary,{...props,canConfigure:true}));
  assert(!ordinary.includes('/system?'));
  assert(administrator.includes('/system?tab=credentials&amp;credentialTopic=lark'));
  assert(!administrator.includes('<form'));
  for(const reason of ['Lark business event predates current activation','Lark business delivery stopped before sending'])
    assert.notEqual(crmDeliveryResult(reason,'simulated',lang),reason);
});

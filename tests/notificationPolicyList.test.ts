import test from "node:test";
import assert from "node:assert/strict";
import {ignoreServerRenderStyles} from './helpers/serverRenderStyles';
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {larkBusinessDelivery} from '../src/utils/larkDeliveryDiagnostics';
import {
  filterPolicyRows,
  initialPolicyListView,
  policyDestinations,
  policyModeLabel,
  policySchedule,
  type PolicyListRule,
  type PolicyListChannel,
} from "../src/utils/notificationPolicyList";
const styles = ignoreServerRenderStyles();
const { NotificationPolicyList } =
  await import("../src/components/NotificationPolicyList");
styles.deregister();
const rule: PolicyListRule = {
  event: "lead.created",
  channels: ["inapp", "lark_group", "lark_personal"],
  group: "a",
  sources: [],
  tiers: [],
  states: [],
  timing: "immediate",
  delayMinutes: 10,
  digestTime: "18:00",
  timezone: "Asia/Jakarta",
  calendarMode: "inherit",
  dedupeMinutes: 15,
  retries: [1, 5, 15],
  language: "en",
  template: "{{event}} {{name}}",
};
const live: PolicyListChannel = {
    id: "a",
    config: { groupName: "Admissions", mode: "live" },
    connection: { status: "configured" },
    testDelivery: { simulated: false, blocked: null },
  },
  personal: PolicyListChannel = {
    id: "personal",
    config: { mode: "live", appConfigured: true },
    testDelivery: { simulated: false, blocked: null },
  };
const group = (id: string) =>
  id === "a" ? "Admissions" : id === "b" ? "Finance" : id;
test('effective policy badges respect the environment gate without rewriting saved live mode',()=>{
 const channel={...live,businessDelivery:larkBusinessDelivery({enabled:false,isolated:false},live.config,{webhookConfigured:true})};
 const result=policyDestinations(rule,[channel],personal,'en',group);
 assert.equal(result[0].mode,'simulation');assert.equal(result[0].reason,'environment_disabled');assert.equal(channel.config?.mode,'live');
 assert.equal(policyDestinations(rule,[],personal,'en',group)[0].reason,'missing_channel');
});
test("mixed destinations retain their independent saved modes; enabled policy never becomes delivery success", () => {
  const r = { ...rule, groupIds: ["a", "b"] },
    channels = [live, { id: "b", config: { mode: "simulation" } }];
  const d = policyDestinations(r, channels, personal, "en", group);
  assert.deepEqual(
    d.map((v) => [v.key, v.mode]),
    [
      ["group:a", "live"],
      ["group:b", "simulation"],
      ["personal", "live"],
      ["inapp", undefined],
    ],
  );
  assert.equal(policyModeLabel(d[0].mode, "en"), "Live eligible");
  assert.doesNotMatch(
    policyModeLabel(d[0].mode, "en"),
    /sent|accepted|success/i,
  );
});
test("missing, blocked or unavailable channels are not silently re-routed to another group", () => {
  assert.equal(
    policyDestinations(rule, [], personal, "en", group)[0].mode,
    "missing",
  );
  assert.equal(
    policyDestinations(
      rule,
      [{ ...live, testDelivery: { blocked: "missing_webhook" } }],
      personal,
      "en",
      group,
    )[0].mode,
    "missing",
  );
  assert.equal(
    policyDestinations(
      rule,
      [{ ...live, testDelivery: { blocked: "live_unavailable" } }],
      personal,
      "en",
      group,
    )[0].mode,
    "unavailable",
  );
  assert.equal(
    policyDestinations(
      rule,
      [{ ...live, testDelivery: { simulated: true } }],
      personal,
      "en",
      group,
    )[0].mode,
    "simulation",
  );
  assert.equal(
    policyDestinations(
      rule,
      [live],
      { ...personal, config: { mode: "live", appConfigured: false } },
      "en",
      group,
    )[1].mode,
    "missing",
  );
});
test("legacy combined delivery keeps the original group dependency and personal simulation restriction", () => {
  const r = { ...rule, channels: ["lark"] };
  assert.deepEqual(
    policyDestinations(
      r,
      [{ ...live, config: { mode: "simulation" } }],
      personal,
      "en",
      group,
    ).map((x) => x.mode),
    ["simulation", "simulation"],
  );
  assert.deepEqual(
    policyDestinations(r, [], personal, "en", group).map((x) => x.mode),
    ["missing", "missing"],
  );
  assert.equal(
    policyDestinations(
      r,
      [live],
      { ...personal, config: { mode: "simulation" } },
      "en",
      group,
    )[1].mode,
    "simulation",
  );
});
test("the current administrator binding does not represent every personal recipient", () => {
  const unboundAdmin = {
    ...personal,
    testDelivery: { simulated: false, blocked: "missing_binding" },
  };
  assert.equal(
    policyDestinations(rule, [live], unboundAdmin, "en", group)[1].mode,
    "live",
  );
  assert.equal(
    policyDestinations(
      rule,
      [live],
      { ...personal, testDelivery: { blocked: "missing_app" } },
      "en",
      group,
    )[1].mode,
    "missing",
  );
});
test("scheduling preserves summary versus individual sends and the effective operating timezone", () => {
  assert.deepEqual(policySchedule(rule, "en", "Europe/London"), {
    label: "Immediate",
    quiet: false,
    zone: undefined,
  });
  const summary = policySchedule(
    { ...rule, event: "daily.digest", timing: "digest" },
    "en",
    "Europe/London",
  );
  assert.match(summary.label, /Daily summary/);
  assert.equal(summary.zone, "Europe/London");
  const individual = policySchedule(
    { ...rule, event: "assessment.completed", timing: "digest" },
    "en",
    "Europe/London",
  );
  assert.match(individual.label, /Individual sends/);
  assert.notEqual(individual.label, summary.label);
  assert.equal(
    policySchedule(
      { ...rule, timing: "digest", calendarMode: "custom" },
      "en",
      "Europe/London",
    ).zone,
    "Asia/Jakarta",
  );
  assert.equal(
    policySchedule(
      { ...rule, channels: ["inapp"], quiet: { start: "20:00", end: "08:00" } },
      "en",
    ).quiet,
    false,
  );
});
test("search and status filters retain all rules by default and never mutate saved records", () => {
  const rows = [
      { id: "active", enabled: true, config: structuredClone(rule) },
      { id: "paused", enabled: false, config: structuredClone(rule) },
    ],
    before = JSON.stringify(rows),
    view = structuredClone(initialPolicyListView);
  assert.equal(
    filterPolicyRows(
      rows,
      view,
      () => "Lead created",
      (r) => policyDestinations(r.config, [live], personal, "en", group),
    ).length,
    2,
  );
  assert.deepEqual(
    filterPolicyRows(
      rows,
      { ...view, status: "inactive" },
      () => "",
      () => [],
    ).map((r) => r.id),
    ["paused"],
  );
  assert.equal(
    filterPolicyRows(
      rows,
      { ...view, query: "Admissions" },
      () => "",
      (r) => policyDestinations(r.config, [live], personal, "en", group),
    ).length,
    2,
  );
  assert.equal(
    filterPolicyRows(
      rows,
      { ...view, query: "no match" },
      () => "",
      () => [],
    ).length,
    0,
  );
  assert.equal(JSON.stringify(rows), before);
});
for (const lang of ["zh", "en", "id"] as const)
  test(`compact list keeps real modes and safe read-only details in ${lang}`, () => {
    const rows = [
      { id: "active", enabled: true, version: 1, config: rule },
      {
        id: "paused",
        enabled: false,
        version: 2,
        config: { ...rule, event: "daily.digest", timing: "digest" },
      },
    ];
    const props = {
      rows,
      channels: [live],
      personal,
      view: { ...initialPolicyListView, expanded: ["active"], technical: [] },
      onViewChange: () => assert.fail("Render cannot change state"),
      lang,
      isLight: true,
      canEdit: false,
      busy: false,
      eventLabel: (e: string) =>
        e === "daily.digest" ? "Daily summary" : "New lead",
      groupName: group,
      globalZone: "Asia/Jakarta",
      onEdit: () => assert.fail("No edit"),
      onDelete: () => assert.fail("No delete"),
      editorId: (id: string) => "edit-" + id,
    };
    const html = renderToStaticMarkup(
      React.createElement(NotificationPolicyList, props),
    );
    assert.equal(
      (html.match(/class="notification-policy-compact-row"/g) || []).length,
      2,
    );
    assert.match(html, /aria-expanded="true"/);
    assert.match(html, /role="combobox"/);
    assert.match(html, /type="search"/);
    assert.doesNotMatch(html, /id="edit-active"|data-action-tone="danger"/);
    assert.equal(
      (html.match(/notification-policy-preview-heading/g) || []).length,
      1,
    );
    const editable = renderToStaticMarkup(
      React.createElement(NotificationPolicyList, { ...props, canEdit: true }),
    );
    assert.match(editable, /id="edit-active"/);
    assert.match(editable, /data-action-tone="danger"/);
  });

import assert from "node:assert/strict";
import test from "node:test";
import { confirmedLarkTestPlan, legacyLarkChannelModes, migrateLarkChannelModes, personalLarkChannel } from "../server/portal/larkChannelModes.ts";
import defaults from "../src/data/system-defaults/index.ts";

test('manual diagnostics default to simulation; live needs separate explicit confirmation and a live channel',()=>{
  const live={simulated:false,version:'fixture'},mock={simulated:true,version:'fixture'};
  assert.equal(confirmedLarkTestPlan(live,undefined,true,{}).simulated,true);
  assert.equal(confirmedLarkTestPlan(live,'simulation',false,{}).simulated,true);
  assert.equal(confirmedLarkTestPlan(live,'live',true,{}).simulated,false);
  assert.throws(()=>confirmedLarkTestPlan(live,'live',false,{}),/Confirm/);
  assert.throws(()=>confirmedLarkTestPlan(live,'unknown',true,{}),/Confirm/);
  assert.throws(()=>confirmedLarkTestPlan(mock,'live',true,{}),/unavailable/);
  assert.throws(()=>confirmedLarkTestPlan(live,'live',true,{PORTAL_ENV:'dev',TRIAL_DATASET:'synthetic'}),/unavailable/);
  assert.throws(()=>confirmedLarkTestPlan(live,'live',true,{PLATFORM_MODE:'mock'}),/unavailable/);
});

test("existing simulation settings never become live when migrating channel modes", () => {
  const flags = { PORTAL_NOTIFICATION_MODE: "configured", LARK_PERSONAL_DELIVERY_ENABLED: "true" };
  assert.deepEqual(legacyLarkChannelModes(flags), { groupLive: true, personalMode: "live" });
  assert.deepEqual(legacyLarkChannelModes({ ...flags, LARK_PERSONAL_DELIVERY_ENABLED: "false" }), { groupLive: true, personalMode: "simulation" });
  assert.deepEqual(legacyLarkChannelModes({ ...flags, PORTAL_NOTIFICATION_MODE: "simulation" }), { groupLive: false, personalMode: "simulation" });
  assert.deepEqual(legacyLarkChannelModes({ ...flags, TRIAL_DATASET: "synthetic" }), { groupLive: false, personalMode: "simulation" });
  assert.deepEqual(legacyLarkChannelModes({}), { groupLive: false, personalMode: "simulation" });
});

test("migration downgrades only affected live groups, keeps credentials and cannot rerun after settings change", async () => {
  const groups = [
    { id: "group-a", config: { mode: "live", encryptedWebhook: "synthetic", signingEnabled: true } },
    { id: "group-b", config: { mode: "simulation", groupName: "Existing label" } },
  ];
  let value: any;
  let audits = 0;
  const db = {query: async (sql: string, values: any[]) => {
    if (sql.startsWith("INSERT INTO portal_settings")) value ??= values[1];
    else if (sql.startsWith("SELECT value")) return {rows: [{value}]};
    else if (sql.startsWith("SELECT * FROM notification_channels")) return {rows: groups};
    else if (sql.startsWith("UPDATE notification_channels")) groups.find(group => group.id === values[0])!.config = values[1];
    else if (sql.startsWith("UPDATE portal_settings")) value = values[1];
    else if (sql.startsWith("INSERT INTO portal_audit")) audits++;
    else assert.fail("Unexpected database mutation");
    return {rows: []};
  }};
  await migrateLarkChannelModes(db, {PORTAL_NOTIFICATION_MODE: "simulation", LARK_PERSONAL_DELIVERY_ENABLED: "true"});
  assert.deepEqual(value, {mode: "simulation", revision: 1});
  assert.deepEqual(groups[0].config, {mode: "simulation", encryptedWebhook: "synthetic", signingEnabled: true});
  assert.deepEqual(groups[1].config, {mode: "simulation", groupName: "Existing label"});
  value = {mode: "live", revision: 2};
  await migrateLarkChannelModes(db, {});
  assert.deepEqual(value, {mode: "live", revision: 2});
  assert.equal(audits, 1);
});

test("fresh personal defaults survive startup and repeated migration with retired flags absent or disabled", async () => {
  const value = structuredClone(defaults.larkPersonalChannel);
  let writes = 0;
  const db = {query: async (sql: string) => {
    if (sql.startsWith("INSERT INTO portal_settings")) return {rows: []};
    if (sql.startsWith("SELECT value")) return {rows: [{value}]};
    writes++;
    assert.fail("Initialized channel configuration must be preserved");
  }};
  await migrateLarkChannelModes(db, {});
  await migrateLarkChannelModes(db, {PORTAL_NOTIFICATION_MODE:"simulation", LARK_PERSONAL_DELIVERY_ENABLED:"false"});
  assert.deepEqual(await personalLarkChannel(db), {mode:"live", revision:1});
  assert.equal(writes, 0);
});

for (const mode of ["simulation", "live"] as const) {
  test("existing personal " + mode + " mode is preserved on restart", async () => {
    const value = {mode, revision:4};
    const db = {query: async (sql: string) => {
      if (sql.startsWith("INSERT INTO portal_settings")) return {rows: []};
      if (sql.startsWith("SELECT value")) return {rows: [{value}]};
      assert.fail("Existing settings must not be rewritten");
    }};
    await migrateLarkChannelModes(db, {PORTAL_NOTIFICATION_MODE:"configured", LARK_PERSONAL_DELIVERY_ENABLED:"true"});
    assert.deepEqual(await personalLarkChannel(db), value);
  });
}

test("Lark delivery stays off in every environment, production included, until the environment row enables it", async () => {
  const { larkDeliveryEnabled } = await import("../server/portal/larkChannelModes.ts");
  const keys: string[] = [];
  const db = (value?: unknown) => ({query: async (sql: string, values: any[]) => {
    assert.match(sql, /^SELECT value FROM portal_settings WHERE id=:p1$/);
    keys.push(values[0]);
    return {rows: value === undefined ? [] : [{value}]};
  }});
  const prod = {PORTAL_ENV: "prod", PORTAL_DEPLOYMENT: "production", TRIAL_DATASET: "production"};
  const test = {PORTAL_ENV: "test", PORTAL_DEPLOYMENT: "company-trial", TRIAL_DATASET: "production"};
  assert.equal(await larkDeliveryEnabled(db(), prod), false);
  assert.equal(await larkDeliveryEnabled(db({enabled: false}), prod), false);
  assert.equal(await larkDeliveryEnabled(db({enabled: true}), prod), true);
  assert.equal(await larkDeliveryEnabled(db(), test), false);
  assert.equal(await larkDeliveryEnabled(db({enabled: true}), test), true);
  assert.equal(await larkDeliveryEnabled(db({enabled: "true"}), test), false);
  assert.equal(await larkDeliveryEnabled(db(), {PORTAL_ENV: "prod", PORTAL_DEPLOYMENT: "local-crm", TRIAL_DATASET: "local-crm"}), false);
  assert.equal(await larkDeliveryEnabled(db(), {PORTAL_ENV: "dev", TRIAL_DATASET: "local-crm"}), false);
  assert.deepEqual(keys, ["lark_delivery:prod", "lark_delivery:prod", "lark_delivery:prod", "lark_delivery:test", "lark_delivery:test", "lark_delivery:test", "lark_delivery:prod", "lark_delivery:dev"]);
  const untouched = {query: async () => assert.fail("Isolated or unnamed runtimes must not read the switch")};
  assert.equal(await larkDeliveryEnabled(untouched, {PORTAL_ENV: "prod", TRIAL_DATASET: "synthetic"}), false);
  assert.equal(await larkDeliveryEnabled(untouched, {PORTAL_DEPLOYMENT: "production"}), false);
});

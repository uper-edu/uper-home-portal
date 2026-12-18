import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import mysql from "mysql2/promise";
import { migrate } from "../../cloud/mysql/migrate.mjs";
import { after } from "node:test";

// The current schema exists only through the reviewed manual SQL: empty database step 1 structure, step 2 system
// presets and the forward Threads promotion IDs, as sql/README.md orders them. Startup verifies the result read-only.
// Tests of the historical migrate() path pass schema:'legacy'.
const manualSchemaFiles = [
  ["v20261126213651_empty_portal_schema.sql", ""],
  ["v20261126213844_empty_portal_system.sql", ""],
  ["v20261127020339_threads_promotion_ids.sql", "SET @uper_threads_direction='forward';\n"],
];

// These release bundles extend the v20 baseline and are required by the current startup checks.
export const manualStartupReleaseVersions = [
  'v20261203071737', // Meta conversion schema
  'v20261204205333', // Enrollment intent schema
  'v20261205032613',
  'v20261205072931', // Guest enrollment schema
  'v20261206101950',
  'v20261207042502',
  'v20261208193124', // Enrollment payment remark schema
  'v20261209091002',
  'v20261209155407',
  'v20261211000322',
  'v20261211060410',
  'v20261211204926',
];
/** MySQL 8.0 clients (production runs 8.0.44) lack --no-login-paths; newer ones have it. Use it whenever available so
 * ~/.mylogin.cnf cannot change the login of a test client. */
export function loginPathFlags(client) {
  return spawnSync(client, ["--no-defaults", "--no-login-paths", "--version"], { encoding: "utf8" }).status === 0
    ? ["--no-login-paths"] : [];
}

export function applyManualSchema(socket, name, environment) {
  const bin = process.env.MYSQL_BIN_DIRECTORY;
  if (!bin)
    throw Error("Native MySQL tests need MYSQL_BIN_DIRECTORY (the mysql client) to apply the manual v20 SQL");
  const client = path.join(bin, "mysql");
  const loginPaths = loginPathFlags(client);
  for (const [file, prefix] of manualSchemaFiles) {
    // One fresh batch client per file, stopping at the first error, exactly as the manual procedure runs it.
    const result = spawnSync(client, [
      "--no-defaults", ...loginPaths, "--protocol=SOCKET", "--socket=" + socket, "--user=root",
      "--batch", "--default-character-set=utf8mb4",
      "--init-command=SET @uper_expected_database=" + mysql.escape(name) + ", @uper_environment=" + mysql.escape(environment),
      name,
    ], { input: prefix + fs.readFileSync(new URL("../../sql/" + file, import.meta.url), "utf8"), encoding: "utf8", timeout: 120_000 });
    if (result.error) throw result.error;
    if (result.status !== 0) throw Error(file + " failed: " + String(result.stderr).slice(0, 500));
  }
  for (const version of manualStartupReleaseVersions) {
    const increment = new URL(`../../releases/${version}/${environment}/sql/full.sql`, import.meta.url);
    const result = spawnSync(client, ["--no-defaults", ...loginPaths, "--protocol=SOCKET", "--socket=" + socket, "--user=root", "--batch", name], {
      input: "SET @uper_expected_database=" + mysql.escape(name) + ", @uper_expected_environment=" + mysql.escape(environment) + ";\n" + fs.readFileSync(increment, "utf8"), encoding: "utf8", timeout: 120_000,
    });
    if (result.error) throw result.error;
    if (result.status !== 0) throw Error(`${version} manual SQL fixture failed: ${String(result.stderr).slice(0, 500)}`);
  }
}

/** Startup initialized local staff accounts before mounting until it became read-only (99c9d87); production now
 * uses the manual accounts SQL. Call right before mountPortal, after inserting any pre-existing staff, to keep that order.
 * Outside PLATFORM_MODE=local this does nothing. */
export async function prepareNativeStartup() {
  const { initializeLocalAccounts } = await import("../../server/portal/localAuth.ts");
  await initializeLocalAccounts();
}

// Last-resort cap for one native test file: a failure inside top-level await never ends the root test, so open pools
// would otherwise wait forever. Unref keeps it from delaying files that finish normally.
const nativeFileLimitMs = 15 * 60_000;

export async function setupNativeTest(label, {initializeSystemDefaults=false, schema=initializeSystemDefaults?"legacy":"v20"} = {}) {
  setTimeout(() => {
    console.error("Native MySQL test file did not finish within 15 minutes; forcing exit.");
    process.exit(1);
  }, nativeFileLimitMs).unref();
  if (schema !== "v20" && schema !== "legacy") throw Error("Unknown native test schema");
  if (schema === "v20" && initializeSystemDefaults) throw Error("System defaults come from the manual v20 SQL");
  if (
    process.env.MYSQL_NATIVE_TEST_ENV !==
    "/private/tmp/uper-mysql-native-cleanup.sock"
  )
    throw Error("Explicit independent native cleanup socket required");
  const socket = process.env.MYSQL_NATIVE_TEST_ENV,
    name =
      "uper_trial_native_" +
      label.replace(/[^a-z0-9]/gi, "_").toLowerCase() +
      "_" +
      randomBytes(4).toString("hex"),
    user = "native_" + randomBytes(6).toString("hex"),
    password = randomBytes(24).toString("hex");
  const admin = await mysql.createConnection({
    user: "root",
    socketPath: socket,
  });
  await admin.query(
    "CREATE DATABASE `" +
      name +
      "` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin",
  );
  await admin.query(
    "CREATE USER " +
      mysql.escape(user) +
      "@localhost IDENTIFIED BY " +
      mysql.escape(password),
  );
  await admin.query(
    "GRANT ALL ON `" + name + "`.* TO " + mysql.escape(user) + "@localhost",
  );
  await admin.query(
    "GRANT SELECT ON performance_schema.* TO " +
      mysql.escape(user) +
      "@localhost",
  );
  await admin.query(
    "GRANT PROCESS ON *.* TO " + mysql.escape(user) + "@localhost",
  );
  await admin.end();
  Object.assign(process.env, {
    // Never let a test or its child processes load an .env file: with PORTAL_ENV set it would replace the test
    // database with that environment's own (on a developer machine, the local 3000 database).
    PORTAL_ENV_SOURCE: "injected",
    MYSQL_TRIAL_URL: "mysql://" + user + ":" + password + "@localhost/" + name,
    MYSQL_TRIAL_SOCKET: socket,
    TRIAL_DATASET: "synthetic",
    PORTAL_DATABASE_DRIVER: "mysql",
    APP_ENV: "test",
    ACCESS_ALLOW_TEST_PASSWORDS: "true",
  });
  // Startup checks the mail configuration of PORTAL_ENV, which the manual system presets create per environment.
  // Unset means the local default environment, as for every other local tool.
  if (schema === "v20" && !["dev", "test", "prod"].includes(process.env.PORTAL_ENV ?? ""))
    process.env.PORTAL_ENV = "dev";
  for (const key of [
    "DATABASE_URL",
    "LARK_WEBHOOK_ENCRYPTION_KEY",
    "OPENAI_API_KEY",
    "DEEPSEEK_API_KEY",
  ])
    delete process.env[key];
  try {
    if (schema === "v20") applyManualSchema(socket, name, process.env.PORTAL_ENV);
    else {
      const raw = await mysql.createPool({
        user,
        password,
        database: name,
        socketPath: socket,
        timezone: "Z",
        dateStrings: true,
      });
      try { await migrate(raw, name, {initializeSystemDefaults}); } finally { await raw.end(); }
    }
  } catch (error) {
    // A failed build leaves nothing behind for the next run.
    const cleanup = await mysql.createConnection({ user: "root", socketPath: socket });
    try {
      await cleanup.query("DROP DATABASE IF EXISTS `" + name + "`");
      await cleanup.query("DROP USER IF EXISTS " + mysql.escape(user) + "@localhost");
    } finally { await cleanup.end(); }
    throw error;
  }
  // A test file that fails during top-level setup still runs root hooks, but pools it opened keep the process
  // alive forever. Exit with the recorded result once everything has finished; unref keeps normal exits immediate.
  after(() => {
    setTimeout(() => {
      console.error("Native MySQL test left open handles after all tests ended; forcing exit.");
      process.exit();
    }, 10_000).unref();
  });
  const fixture = {
    name,
    socket,
    async connect() {
      const { connection } = await import("../../server/portal/store.ts");
      const lease = await connection();
      return {
        ...lease.client,
        connect: async () => {},
        end: () => lease.release(),
        release: () => lease.release(),
      };
    },
    async reset(tables) {
      const c = await mysql.createConnection({
        user,
        password,
        database: name,
        socketPath: socket,
      });
      try {
        await c.query("SET FOREIGN_KEY_CHECKS=0");
        for (const table of tables.split(",").map((s) => s.trim())) {
          if (!/^[a-z_]+$/.test(table)) throw Error("Unsafe test table");
          await c.query("TRUNCATE TABLE `" + table + "`");
        }
      } finally {
        await c.end();
      }
    },
    async createRestore() {
      const target = name + "_restore",
        c = await mysql.createConnection({ user: "root", socketPath: socket });
      try {
        await c.query(
          "CREATE DATABASE `" +
            target +
            "` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin",
        );
        await c.query(
          "GRANT ALL ON `" +
            target +
            "`.* TO " +
            mysql.escape(user) +
            "@localhost",
        );
      } finally {
        await c.end();
      }
      return {
        ...process.env,
        MYSQL_TRIAL_URL:
          "mysql://" + user + ":" + password + "@localhost/" + target,
      };
    },
  };

  return fixture;
}

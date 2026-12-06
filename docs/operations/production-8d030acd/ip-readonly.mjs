import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {BlockList, isIP} from 'node:net';

// Explicit operator-approved scope only. No customer/order values are stored in this source.
// This module has no dispatch, HTTP or application-startup imports.
export function validatedScope(orderId, customerId) {
  const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
  if (typeof orderId !== 'string' || typeof customerId !== 'string' || !uuid.test(orderId) || !uuid.test(customerId))
    stop('EXPLICIT_ORDER_AND_CUSTOMER_UUID_REQUIRED_STOP');
  return {orderId, customerId};
}
const scope = {environment:'prod', type:'meta-capi-data', resource:'default'};
const excluded = new BlockList();
for (const [ip,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.168.0.0',16],['224.0.0.0',3]]) excluded.addSubnet(ip,bits,'ipv4');
for (const [ip,bits] of [['::',128],['::1',128],['fc00::',7],['fe80::',10],['ff00::',8]]) excluded.addSubnet(ip,bits,'ipv6');

export function ipSummary(value) {
  if (typeof value !== 'string' || !value.length) return {present:false, version:0, classification:'absent', passesCurrentAppFilter:false};
  const normalized = value.startsWith('::ffff:') && isIP(value.slice(7)) === 4 ? value.slice(7) : value;
  const version = isIP(normalized);
  const blocked = version && excluded.check(normalized,version === 4 ? 'ipv4' : 'ipv6');
  return {present:true, version, classification:!version?'invalid_format':blocked?'private_or_excluded':'accepted_by_current_app_filter', passesCurrentAppFilter:!!version&&!blocked};
}

export function matchingSummary(value, event = false) {
  const v = value && typeof value === 'object' ? value : {};
  const has = key => typeof v[key] === 'string' && !!v[key].length;
  const hash = key => typeof v[key] === 'string' && /^[a-f0-9]{64}$/i.test(v[key]);
  return {
    ip:ipSummary(v[event?'client_ip_address':'clientIp']),
    userAgentPresent:has(event?'client_user_agent':'userAgent'),
    emailHashPresent:hash('em'), phoneHashPresent:hash('ph'),
    externalIdPresent:has('external_id'), fbpPresent:has('fbp'), fbcPresent:has('fbc'),
  };
}

const stop = code => {throw Object.assign(new Error(code),{auditCode:code});};
const safeText = value => typeof value === 'string' && /^[a-zA-Z0-9_:\-]{0,100}$/.test(value) ? value : value == null ? null : '[redacted]';
const utc = value => value instanceof Date ? value.toISOString() : typeof value === 'string' ? value.replace(' ','T') + (value.endsWith('Z')?'':'Z') : null;

export function runtimeSummary(env = process.env, cwd = process.cwd()) {
  if (env.PORTAL_ENV !== 'prod' || env.PORTAL_DEPLOYMENT !== 'production') stop('NOT_PRODUCTION_RUNTIME_STOP');
  let url;
  try {url = new URL(env.MYSQL_TRIAL_URL || '');} catch {stop('DATABASE_CONTEXT_UNAVAILABLE_STOP');}
  const database = decodeURIComponent(url.pathname.slice(1));
  if (url.protocol !== 'mysql:' || !/^prod_uper_trial_[a-z0-9_]+$/.test(database)) stop('UNEXPECTED_DATABASE_CONTEXT_STOP');
  const cryptoFile = path.resolve(cwd,'runtime/server/portal/integrationCredentialCrypto.mjs');
  const databaseFile = path.resolve(cwd,'runtime/cloud/mysql/database.mjs');
  const peers = (env.ACCESS_TRUSTED_PROXIES || '').split(',').map(x=>x.trim()).filter(Boolean);
  const privatePeer = value => {
    const ip = value.startsWith('::ffff:') ? value.slice(7) : value;
    if (ip === '::1') return true;
    if (isIP(ip) !== 4) return false;
    const [a,b] = ip.split('.').map(Number);
    return a===127 || a===10 || a===172&&b>=16&&b<=31 || a===192&&b===168;
  };
  return {
    environment:env.PORTAL_ENV, deployment:env.PORTAL_DEPLOYMENT,
    nodeVersion:process.version, workingDirectory:cwd, database,
    trustedProxyPeers:peers.map(value=>({address:privatePeer(value)?value:'[non-private-or-invalid-value-hidden]', approvedPrivateFormat:privatePeer(value)})),
    keyringPathConfigured:!!env.PORTAL_CREDENTIAL_KEYRING_FILE,
    packagedCryptoHelperPresent:fs.existsSync(cryptoFile), packagedDatabaseHelperPresent:fs.existsSync(databaseFile),
  };
}

export async function inspectSnapshots({connection, decrypt, orderId, customerId}) {
  validatedScope(orderId, customerId);
  const [orders] = await connection.execute('SELECT id,state,created_at FROM enrollment_orders WHERE id=? LIMIT 2',[orderId]);
  if (orders.length !== 1) stop('ORDER_NOT_UNIQUE_OR_NOT_FOUND_STOP');
  const [relations] = await connection.execute("SELECT lead_id FROM enrollment_customer_records WHERE kind='order' AND record_id=? LIMIT 2",[orderId]);
  if (relations.length !== 1 || relations[0].lead_id !== customerId) stop('CUSTOMER_LINK_CHANGED_STOP');
  const result = {order:{id:orderId, customerId:customerId, state:safeText(orders[0].state), createdAtUtc:utc(orders[0].created_at)}, snapshots:[], events:[]};
  for (const [kind,id] of [['order',orderId],['lead',customerId]]) {
    const [rows] = await connection.execute('SELECT id,environment,business_kind,business_id,payload,created_at,updated_at FROM meta_conversion_touches WHERE environment=? AND business_kind=? AND business_id=? LIMIT 2',['prod',kind,id]);
    if (rows.length > 1) stop('TOUCH_NOT_UNIQUE_STOP');
    if (!rows.length) {result.snapshots.push({kind,businessId:id,exists:false});continue;}
    const row = rows[0];
    const projection = {kind,businessId:id,exists:true,encryptedPayloadPresent:!!row.payload,createdAtUtc:utc(row.created_at),updatedAtUtc:utc(row.updated_at)};
    if (row.payload) {
      let value;
      try {value = decrypt(row.id,row.payload);} catch {stop('SNAPSHOT_DECRYPT_FAILED_STOP');}
      projection.matching = matchingSummary(value);
      projection.capturedAtUtc = typeof value.capturedAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value.capturedAt) ? value.capturedAt : null;
    }
    result.snapshots.push(projection);
  }
  const [events] = await connection.execute("SELECT id,event_name,touch_id,state,reason,attempts,dataset_id,occurred_at,payload FROM meta_conversion_events WHERE environment=? AND business_key=? AND event_name IN ('InitiateCheckout','Purchase') ORDER BY occurred_at,id LIMIT 10",['prod','order:'+orderId]);
  for (const row of events) {
    const event = {id:row.id,eventName:safeText(row.event_name),touchId:row.touch_id,state:safeText(row.state),reason:safeText(row.reason),attempts:Number(row.attempts),datasetId:safeText(row.dataset_id),occurredAtUtc:utc(row.occurred_at),encryptedPayloadPresent:!!row.payload};
    if (row.payload) {
      let value;
      try {value=JSON.parse(decrypt(row.id,row.payload).event);} catch {stop('EVENT_DECRYPT_FAILED_STOP');}
      event.matching=matchingSummary(value.user_data,true);
    } else event.matchingUnavailableReason = row.state==='accepted'?'accepted_event_payload_removed_by_design':'no_retained_event_payload';
    result.events.push(event);
  }
  return result;
}

export async function main(args = process.argv.slice(2)) {
  const report = {readOnly:true,checkedAtUtc:new Date().toISOString()};
  let pool, connection, started = false;
  try {
    report.phase='runtime_guard';
    if (!['runtime','snapshot'].includes(args[0]) || (args[0] === 'runtime' && args.length !== 1) || (args[0] === 'snapshot' && args.length !== 4)) stop('USAGE_runtime_OR_snapshot_DATABASE_ORDER_CUSTOMER_STOP');
    if (Number(process.versions.node.split('.')[0]) < 24) stop('NODE_24_REQUIRED_STOP');
    report.runtime = runtimeSummary();
    if (args[0] === 'snapshot') {
      if (!args[1] || args[1] !== report.runtime.database) stop('EXPLICIT_DATABASE_CONFIRMATION_MISMATCH_STOP');
      const {orderId, customerId} = validatedScope(args[2], args[3]);
      report.orderId = orderId;
      if (!report.runtime.packagedCryptoHelperPresent || !report.runtime.packagedDatabaseHelperPresent) stop('EXPECTED_PACKAGED_HELPERS_NOT_FOUND_STOP');
      const cwd=process.cwd();
      report.phase='load_packaged_helpers';
      // Both modules define helpers only; do not import runtime.mjs, server.mjs,
      // metaConversionDispatch, worker, initialize or any migration entry point.
      const database=await import(pathToFileURL(path.resolve(cwd,'runtime/cloud/mysql/database.mjs')).href);
      const crypto=await import(pathToFileURL(path.resolve(cwd,'runtime/server/portal/integrationCredentialCrypto.mjs')).href);
      report.phase='database_connect';
      pool=await database.openTrialDatabase(process.env);
      connection=await pool.getConnection();
      report.phase='readonly_transaction';
      // Session-only constraints. No persistent/global settings are changed.
      await connection.query('SET SESSION MAX_EXECUTION_TIME=5000');
      await connection.query('SET SESSION TRANSACTION READ ONLY');
      await connection.query('START TRANSACTION READ ONLY'); started=true;
      const [target]=await connection.execute('SELECT DATABASE() AS database_name,@@transaction_read_only AS read_only');
      if (target[0]?.database_name !== args[1] || Number(target[0]?.read_only)!==1) stop('DATABASE_OR_READONLY_GUARD_FAILED_STOP');
      report.databaseReadOnlyGuardPassed=true;
      report.phase='keyring_read_in_memory';
      const keyring=crypto.readCredentialKeyring(undefined,'prod');
      report.phase='fixed_scope_snapshot_read';
      report.data=await inspectSnapshots({connection,orderId,customerId,decrypt:(id,payload)=>crypto.openCredential(keyring,scope,id,'v1',payload)});
    }
    report.status='complete';
  } catch (error) {
    report.status='stopped';report.stopCode=error.auditCode || 'READONLY_CHECK_FAILED_STOP';
    if (typeof error.code==='string' && /^(?:ER_[A-Z0-9_]+|ECONNREFUSED|ETIMEDOUT|ENOTFOUND)$/.test(error.code)) report.driverCode=error.code;
    // Never print driver messages/stacks/objects: they can contain connection data.
    process.exitCode=1;
  } finally {
    if (connection) {
      if (started) {try {await connection.query('ROLLBACK');report.transactionEndedByRollback=true;} catch {report.rollbackStatus='unconfirmed';report.status='stopped';process.exitCode=1;}}
      connection.release();
    }
    if (pool) {try {await pool.end();} catch {report.connectionCloseStatus='unconfirmed';report.status='stopped';process.exitCode=1;}}
  }
  console.log(JSON.stringify(report,null,2));
}

const entry=process.argv[1];
if (entry==='-' || entry && path.resolve(entry)===path.resolve(fileURLToPath(import.meta.url))) await main();

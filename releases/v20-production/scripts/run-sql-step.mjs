// Runs one database step of the v20 production release with the reviewed session variables, in a new
// mysql 8 batch client (stops at the first error, never --force), and takes read-only baselines.
//
//   node releases/v20-production/scripts/run-sql-step.mjs <step> --database <name> --defaults-file <abs.cnf> [options]
//   node releases/v20-production/scripts/run-sql-step.mjs baseline --database <name> --defaults-file <abs.cnf> --output <new.json>
//   node releases/v20-production/scripts/run-sql-step.mjs compare <before.json> <after.json>
//
// Without --execute a step only prints its plan. --execute also needs --confirm-database repeating the name.
// Credentials stay in the MySQL option file given by --defaults-file (owner-only, never on the command line).
import {spawnSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';
import {isAbsolute, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {readPrivateFile} from '../../../server/privateFile.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const quote = value => "'" + String(value).replace(/'/g, "''") + "'";
const modes = {group: ['live', 'simulation'], personal: ['live', 'simulation'], mail: ['disabled', 'smtp', 'simulation']};

export const steps = {
  schema: {file: 'sql/v20261126182423_portal_v18_to_v20.sql', title: '① v18 → v20 结构'},
  delivery: {file: 'sql/v20261126182717_reviewed_delivery_state.sql', title: '② 投递方式',
    vars: o => ({uper_environment: o.environment, uper_group_mode: o['group-mode'], uper_personal_mode: o['personal-mode'], uper_mail_mode: o['mail-mode']})},
  seed: {file: 'sql/v20261126192807_system_default_seeds.sql', title: '③ 系统预设'},
  threads: {file: 'sql/v20261127020339_threads_promotion_ids.sql', title: 'Threads 推广 ID 切换',
    vars: o => ({uper_threads_direction: o.direction})},
  business: {file: 'releases/v20-production/sql/v20261129111720_existing_v20_business_import.sql', title: '经营配置导入', private: true,
    vars: o => ({uper_environment: o.environment, uper_import_direction: o.direction})},
  credentials: {file: 'releases/v20-production/sql/v20261129113110_integration_credential_import.sql', title: '跨环境凭证导入', private: true,
    vars: o => ({uper_environment: o.environment, uper_credential_direction: o.direction})},
  rollback: {file: 'sql/v20261127101113_rollback_v20_to_v18.sql', title: 'v20 → v18 回退（破坏性）',
    vars: () => ({uper_rollback_confirm: 'v20-to-v18'})},
};

function fail(message) { throw Error(message); }

export function planStep(name, options) {
  const step = steps[name] ?? fail('Unknown step ' + name + '. Steps: ' + Object.keys(steps).join(', ') + ', baseline, compare');
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(options.database ?? '')) fail('--database must be the independently verified database name');
  const vars = {uper_expected_database: options.database, ...(step.vars?.(options) ?? {})};
  if ('uper_environment' in vars && !['dev', 'test', 'prod'].includes(vars.uper_environment)) fail('--environment must be dev, test or prod');
  for (const key of ['uper_threads_direction', 'uper_import_direction', 'uper_credential_direction'])
    if (key in vars && !['forward', 'reverse'].includes(vars[key])) fail('--direction must be forward or reverse');
  for (const [kind, allowed] of Object.entries(modes))
    if ('uper_' + kind + '_mode' in vars && !allowed.includes(vars['uper_' + kind + '_mode'])) fail(`--${kind}-mode must be one of ${allowed.join(', ')}`);
  if (step.private && !options.private) fail('This step needs --private <owner-only private input SQL>');
  const init = 'SET ' + Object.entries(vars).map(([key, value]) => '@' + key + '=' + quote(value)).join(', ');
  return {name, ...step, init};
}

function mysqlArgs(options, extra = []) {
  if (!options['defaults-file'] || !isAbsolute(options['defaults-file'])) fail('--defaults-file must be an absolute path to an owner-only MySQL option file');
  return ['--defaults-file=' + options['defaults-file'], '--batch', '--default-character-set=utf8mb4', ...extra, options.database];
}
function runMysql(options, input, extra = [], capture = false) {
  const result = spawnSync(options.mysql ?? 'mysql', mysqlArgs(options, extra), {input, encoding: 'utf8',
    stdio: ['pipe', capture ? 'pipe' : 'inherit', 'inherit'], maxBuffer: 256 * 1024 * 1024});
  if (result.error) throw result.error;
  if (result.status !== 0) fail('mysql exited with ' + result.status);
  return result.stdout;
}

/** Read-only snapshot: schema versions, row counts and CHECKSUM TABLE for every base table. */
function baseline(options) {
  const readOnly = 'SET SESSION TRANSACTION READ ONLY;\n';
  const rows = text => text.trim() ? text.trim().split('\n').map(line => line.split('\t')) : [];
  const tables = rows(runMysql(options, readOnly + "SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE' ORDER BY 1;", ['-N'], true)).map(([t]) => t);
  if (!tables.every(t => /^[a-zA-Z0-9_]+$/.test(t))) fail('Unexpected table name');
  const versions = tables.includes('trial_schema_versions')
    ? rows(runMysql(options, readOnly + 'SELECT version,state FROM trial_schema_versions ORDER BY version;', ['-N'], true)).map(([v, s]) => v + ':' + s) : [];
  const counts = Object.fromEntries(rows(runMysql(options, readOnly + tables.map(t => `SELECT '${t}',COUNT(*) FROM \`${t}\``).join(' UNION ALL ') + ';', ['-N'], true))
    .map(([t, n]) => [t, Number(n)]));
  const sums = Object.fromEntries(rows(runMysql(options, readOnly + 'CHECKSUM TABLE ' + tables.map(t => '`' + t + '`').join(',') + ';', ['-N'], true))
    .map(([t, sum]) => [t.split('.').pop(), sum]));
  return {database: options.database, takenAt: new Date().toISOString(), versions,
    tables: Object.fromEntries(tables.map(t => [t, {rows: counts[t], checksum: sums[t]}]))};
}

export function compareBaselines(before, after) {
  const names = [...new Set([...Object.keys(before.tables), ...Object.keys(after.tables)])].sort();
  const changes = [];
  for (const name of names) {
    const a = before.tables[name], b = after.tables[name];
    if (!a) changes.push(`+ ${name}（新表，${b.rows} 行）`);
    else if (!b) changes.push(`- ${name}（已删除，原 ${a.rows} 行）`);
    else if (a.checksum !== b.checksum || a.rows !== b.rows) changes.push(`~ ${name}（${a.rows} → ${b.rows} 行，内容有变化）`);
  }
  return {versions: before.versions.join(' ') === after.versions.join(' ') ? '未变' : `${before.versions.at(-1) ?? '无'} → ${after.versions.at(-1) ?? '无'}`,
    unchanged: names.length - changes.length, changes};
}

async function main() {
  const {values: options, positionals} = parseArgs({allowPositionals: true, options: {
    database: {type: 'string'}, 'defaults-file': {type: 'string'}, environment: {type: 'string'}, direction: {type: 'string', default: 'forward'},
    private: {type: 'string'}, 'group-mode': {type: 'string'}, 'personal-mode': {type: 'string'}, 'mail-mode': {type: 'string'},
    mysql: {type: 'string'}, output: {type: 'string'}, execute: {type: 'boolean'}, 'confirm-database': {type: 'string'}}});
  const [name, ...rest] = positionals;
  if (name === 'compare') {
    if (rest.length !== 2) fail('Usage: run-sql-step.mjs compare <before.json> <after.json>');
    const [before, after] = rest.map(file => JSON.parse(readFileSync(resolve(file), 'utf8')));
    const result = compareBaselines(before, after);
    console.log(`结构版本：${result.versions}；未变化的表：${result.unchanged} 张`);
    console.log(result.changes.length ? result.changes.join('\n') : '没有表发生变化');
    return;
  }
  if (name === 'baseline') {
    if (!options.output) fail('--output <new file> is required');
    const snapshot = baseline(options);
    writeFileSync(resolve(options.output), JSON.stringify(snapshot, null, 2) + '\n', {flag: 'wx', mode: 0o600});
    console.log(`已保存基线：${Object.keys(snapshot.tables).length} 张表，结构版本 ${snapshot.versions.at(-1) ?? '无'}`);
    return;
  }
  const plan = planStep(name, options);
  const sql = readFileSync(resolve(root, plan.file), 'utf8');
  const input = (plan.private ? readPrivateFile(resolve(options.private), 'The private input must be an owner-only file', 128 * 1024 * 1024).toString('utf8') : '') + sql;
  console.log(`步骤：${plan.title}\n文件：${plan.file}${plan.private ? '\n私有输入：' + resolve(options.private) : ''}\n会话变量：${plan.init}`);
  if (!options.execute) { console.log('（仅预览。确认无误后加 --execute --confirm-database <库名> 执行）'); return; }
  if (options['confirm-database'] !== options.database) fail('--confirm-database must repeat --database exactly');
  runMysql(options, input, ['--init-command=' + plan.init]);
  console.log('完成：客户端退出码 0。按手册核对本步结果后再执行下一步。');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}

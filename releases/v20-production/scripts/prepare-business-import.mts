// Builds the private input for releases/v20-production/sql/v20261129111720_existing_v20_business_import.sql.
// Input is the JSON written by releases/v20-production/scripts/business-import-collect.mjs from the approved source
// database. Output is a new owner-only SQL file that only creates session temporary tables; the
// reviewed public SQL performs all checks and writes. Both files stay outside the repository.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {createPrivateFile, readPrivateFile} from '../../../server/privateFile.mjs';
import {containsCredential} from '../../../cloud/mysql/initial-business-defaults.mjs';
import {trustedCmsMediaUrl} from '../../../cloud/mysql/cms-media-storage.mjs';
import {validateRole} from '../../../src/utils/accessControl.ts';
import {validateAttachments} from '../../../scripts/prepare-empty-portal-business.mts';

type Row = Record<string, any>;
export type BusinessImportBundle = {
  version: 1;
  source: {environment: string; database: string; collectedAt: string};
  courses: Row[]; classes: Row[]; settings: Row[]; roles: Row[]; cms: Row[];
  mail: {config: Row} | null;
};

const safeId = /^[a-zA-Z0-9_.:-]{1,191}$/;
const settingId = /^(?:enrollment_(?:template:[a-z0-9-]+|batch:[a-f0-9]{64}|rules|catalog_replaced)|faculty:(?:profile|rate|photo|cv):[a-z0-9-]+|faculty:rate-history:[a-z0-9-]+:\d{16})$/;
const dateTime = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/;
const accountFields = ['host','port','rate','daily','secret','address','enabled','monthly','external','windowSeconds'];

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error('Invalid business import: ' + message);
}
const plain = (value: unknown): value is Row => !!value && typeof value === 'object' && !Array.isArray(value);
const batchKey = (data: Row) =>
  'enrollment_batch:' + createHash('sha256').update(JSON.stringify([data.templateId, data.period])).digest('hex');

/** Media digests referenced by CMS items; the public SQL requires each one in the target cms_media. */
export function referencedMedia(items: unknown) {
  const digests = new Set<string>();
  const text = JSON.stringify(items);
  for (const match of text.matchAll(/\/images\/uploads\/([a-f0-9]{64})\.webp/g)) digests.add(match[1]);
  for (const [url] of text.matchAll(/https:\/\/[^"\s]+\.myqcloud\.com\/cms\/[^"\s]+/g)) {
    check(trustedCmsMediaUrl(url), 'untrusted CMS object reference');
    digests.add(url.slice(-69, -5));
  }
  return [...digests].sort();
}

export function validateBusinessImport(bundle: BusinessImportBundle) {
  check(bundle?.version === 1 && plain(bundle.source), 'format');
  check(['dev', 'test'].includes(bundle.source.environment), 'source environment must be dev or test');
  for (const key of ['courses', 'classes', 'settings', 'roles', 'cms'] as const)
    check(Array.isArray(bundle[key]) && bundle[key].length <= 5000, key);

  const courses = new Map(bundle.courses.map(row => [row.id, row]));
  check(courses.size === bundle.courses.length && courses.size > 0, 'course list');
  for (const {id, revision, value} of bundle.courses) {
    check(safeId.test(id) && !id.startsWith('hsk-standard-') && Number.isSafeInteger(revision) && revision > 0, 'course identity');
    check(plain(value) && typeof value.name === 'string' && value.name.trim() && typeof value.active === 'boolean' &&
      Number.isSafeInteger(value.price) && value.price >= 0 && Number.isSafeInteger(value.sessions) && value.sessions > 0 &&
      Array.isArray(value.history), 'course ' + id);
  }

  const settings = new Map(bundle.settings.map(row => [row.id, row.value]));
  check(settings.size === bundle.settings.length, 'duplicate setting');
  check(bundle.settings.every(row => settingId.test(row.id) && plain(row.value)), 'setting key');
  check(settings.has('enrollment_rules'), 'enrollment rules');
  for (const [id, value] of settings) {
    if (id.startsWith('enrollment_template:')) check(courses.has(value.courseId) && value.id === id.slice(20), 'template ' + id);
    if (id.startsWith('faculty:profile:')) {
      const owner = id.split(':')[2];
      check(value.id === owner && Object.keys(value.files ?? {}).every(kind =>
        ['photo', 'cv'].includes(kind) && settings.has('faculty:' + kind + ':' + owner)), 'teacher ' + owner);
    } else if (id.startsWith('faculty:')) check(settings.has('faculty:profile:' + id.split(':')[2]), 'teacher owner of ' + id);
  }
  const attachments = validateAttachments(bundle.settings);

  const classIds = new Set<string>();
  const batches = new Map<string, number>();
  for (const row of bundle.classes) {
    const {id, course_id, revision, state, first_lesson_at, enrollment_closes_at, data, updated_at} = row;
    check(Object.keys(row).length === 8 && safeId.test(id) && id.length <= 64 && !classIds.has(id), 'class identity');
    classIds.add(id);
    check(courses.has(course_id) && plain(data) && data.courseId === course_id && Number.isSafeInteger(revision) &&
      ['draft', 'published'].includes(state) && [first_lesson_at, enrollment_closes_at, updated_at].every(v => dateTime.test(v)) &&
      !Object.hasOwn(data, 'decisionAt'), 'class ' + id);
    check(!data.teacherId || settings.has('faculty:profile:' + data.teacherId), 'class teacher ' + id);
    check(!data.templateId || settings.has('enrollment_template:' + data.templateId), 'class template ' + id);
    if (data.batchNumber) batches.set(batchKey(data), Math.max(data.batchNumber, batches.get(batchKey(data)) ?? 0));
  }
  const storedBatches = [...settings].filter(([id]) => id.startsWith('enrollment_batch:'));
  check(storedBatches.length === batches.size && storedBatches.every(([id, value]) =>
    batches.get(id) === value.last && Object.keys(value).length === 1), 'class batch counters');

  const roles = new Map(bundle.roles.map(row => [row.id, row]));
  check(roles.size === 2 && roles.has('academic_admin') && roles.has('crm_leader'), 'roles');
  for (const {config, enabled, revision} of roles.values()) {
    validateRole(config);
    check(enabled === true && Number.isSafeInteger(revision) && revision > 0, 'role state');
  }

  check(bundle.cms.length === 1 && bundle.cms[0].name === 'trendingPrograms', 'CMS collection');
  const [trending] = bundle.cms;
  check(Array.isArray(trending.items) && (trending.items_text === null || Array.isArray(JSON.parse(trending.items_text))) &&
    Number.isSafeInteger(trending.revision) && dateTime.test(trending.updated_at), 'CMS trending programs');
  const media = referencedMedia(trending.items_text === null ? trending.items : JSON.parse(trending.items_text));
  check(JSON.stringify(media) === JSON.stringify(referencedMedia(trending.items)), 'CMS item text mismatch');

  check(bundle.mail !== null && plain(bundle.mail.config), 'enrollment mail configuration');
  const mail = bundle.mail.config;
  check(!Object.hasOwn(mail, 'delivery') && Array.isArray(mail.accounts) && Array.isArray(mail.pools), 'mail structure');
  const addresses = new Set(mail.accounts.map((account: Row) => account.address));
  check(addresses.size === mail.accounts.length && mail.accounts.every((account: Row) =>
    Object.keys(account).every(key => accountFields.includes(key)) && account.secret === '' &&
    typeof account.address === 'string' && /^[^@\s]+@[^@\s]+$/.test(account.address)), 'mail accounts');
  check(mail.pools.every((pool: Row) => Array.isArray(pool.members) && pool.members.every((m: string) => addresses.has(m))), 'mail pools');

  const {settings: _ignored, ...withoutAttachments} = bundle;
  check(!containsCredential(withoutAttachments) && !containsCredential(bundle.settings.filter(row =>
    !/^faculty:(photo|cv):/.test(row.id))), 'unexpected credential field');
  return {attachments, media};
}

function encode(value: unknown) {
  if (value === null) return 'NULL';
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'boolean') return value ? '1' : '0';
  const data = typeof value === 'string' ? value : JSON.stringify(value);
  if (data === undefined) throw Error('Missing business import field');
  if (!data) return "''";
  return `CONVERT(0x${Buffer.from(data, 'utf8').toString('hex')} USING utf8mb4)`;
}

export function buildBusinessImportSql(bundle: BusinessImportBundle, database: string, environment: string) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(database)) throw Error('Specify the independently verified target database name');
  if (!['dev', 'test', 'prod'].includes(environment)) throw Error('Specify the target environment: dev, test or prod');
  const {media} = validateBusinessImport(bundle);
  const tables: [string, string, Row[]][] = [
    ['crm_courses', 'id,revision,value', bundle.courses],
    ['enrollment_classes', 'id,course_id,revision,state,first_lesson_at,enrollment_closes_at,data,updated_at', bundle.classes],
    ['portal_settings', 'id,value', bundle.settings],
    ['access_roles', 'id,config,enabled,revision', bundle.roles],
    ['cms_collections', 'name,revision,items,updated_at,items_text', bundle.cms],
    ['enrollment_mail_configuration', 'environment,revision,config', [{environment, revision: 1, config: bundle.mail!.config}]],
  ];
  const statements = [
    '-- PRIVATE business import input. Keep owner-only and outside the repository.',
    `DO CASE WHEN BINARY DATABASE() = BINARY ${encode(database)} AND BINARY @uper_expected_database = BINARY DATABASE()`,
    `  AND BINARY @uper_environment = ${encode(environment)} THEN 0 ELSE JSON_EXTRACT('Incorrect target for the private business import', '$') END;`,
  ];
  for (const [table, columns, rows] of tables) {
    const fields = columns.split(',');
    statements.push(`CREATE TEMPORARY TABLE uper_import_${table} LIKE ${table};`);
    for (const row of rows) statements.push(`INSERT INTO uper_import_${table}(${columns}) VALUES(${fields.map(key => encode(row[key])).join(',')});`);
  }
  statements.push('CREATE TEMPORARY TABLE uper_import_cms_media_refs(id CHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin PRIMARY KEY);');
  for (const id of media) statements.push(`INSERT INTO uper_import_cms_media_refs(id) VALUES('${id}');`);
  const digest = createHash('sha256').update(statements.join('\n')).digest('hex');
  statements.push(`SET @uper_import_digest='${digest}';\n`);
  return {
    sql: statements.join('\n'), digest,
    counts: {courses: bundle.courses.length, classes: bundle.classes.length, settings: bundle.settings.length,
      templates: bundle.settings.filter(r => r.id.startsWith('enrollment_template:')).length,
      teachers: bundle.settings.filter(r => r.id.startsWith('faculty:profile:')).length,
      batches: bundle.settings.filter(r => r.id.startsWith('enrollment_batch:')).length,
      roles: bundle.roles.length, cms: bundle.cms.length, mediaReferences: media.length,
      mailAccounts: bundle.mail!.config.accounts.length, mailPools: bundle.mail!.config.pools.length},
  };
}

async function main() {
  const [input, database, environment, output, ...extra] = process.argv.slice(2);
  if (!input || !database || !environment || !output || extra.length)
    throw Error('Usage: node --import tsx releases/v20-production/scripts/prepare-business-import.mts COLLECTED.json TARGET_DATABASE TARGET_ENVIRONMENT NEW_PRIVATE_IMPORT.sql');
  const bundle = JSON.parse(readPrivateFile(resolve(input), 'Collected business data must be an owner-only private file', 64 * 1024 * 1024).toString('utf8'));
  const {sql, digest, counts} = buildBusinessImportSql(bundle, database, environment);
  createPrivateFile(resolve(output), sql);
  console.log(JSON.stringify({digest, source: bundle.source, ...counts}));
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}

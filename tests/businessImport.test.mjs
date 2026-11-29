import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import access from '../src/data/system-defaults/access.ts';
import {buildBusinessImportSql, referencedMedia, validateBusinessImport} from '../releases/v20-production/scripts/prepare-business-import.mts';

const course = 'c0ffee00-0000-4000-8000-000000000001';
const template = 'aaaaaaaa-0000-4000-8000-000000000001';
const teacher = 'faculty-xlsx-0123456789abcdef';
const media = 'a'.repeat(64);
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(24, 1)]);
const batch = 'enrollment_batch:' + createHash('sha256').update(JSON.stringify([template, '2026-12'])).digest('hex');
const role = id => ({names: access.roles[id].names, description: access.roles[id].description, grants: access.roles[id].grants});

function bundle() {
  return {
    version: 1,
    source: {environment: 'test', database: 'uper_trial_source', collectedAt: '2026-11-29T00:00:00.000Z'},
    courses: [{id: course, revision: 2, value: {name: 'HSK 1', price: 1150000, active: true, sessions: 23,
      maxDiscountBps: 0, maxDiscountAmount: null, teaching: {level: 'HSK 1'}, history: [], updatedAt: '2026-11-28T00:00:00.000Z'}}],
    classes: [{id: 'class-1', course_id: course, revision: 1, state: 'published',
      first_lesson_at: '2026-12-07 01:00:00.000000', enrollment_closes_at: '2026-12-05 01:00:00.000000',
      data: {courseId: course, templateId: template, teacherId: teacher, period: '2026-12', batchNumber: 2},
      updated_at: '2026-11-28 00:00:00.000000'}],
    settings: [
      {id: 'enrollment_rules', value: {revision: 1, paymentHours: 24}},
      {id: 'enrollment_template:' + template, value: {id: template, courseId: course, name: 'Standard'}},
      {id: batch, value: {last: 2}},
      {id: 'faculty:profile:' + teacher, value: {id: teacher, name: 'Teacher', files: {photo: {name: 'a.png', type: 'image/png', size: png.length}}}},
      {id: 'faculty:photo:' + teacher, value: {name: 'a.png', type: 'image/png', size: png.length, data: png.toString('base64')}},
      {id: 'faculty:rate:' + teacher, value: {revision: 1, rates: []}},
    ],
    roles: [
      {id: 'academic_admin', config: role('academic_admin'), enabled: true, revision: 1},
      {id: 'crm_leader', config: role('crm_leader'), enabled: true, revision: 3},
    ],
    cms: [{name: 'trendingPrograms', revision: 4, updated_at: '2026-11-28 04:31:53.422741',
      items: [{title: 'HSK 1', image: `/images/uploads/${media}.webp`}], items_text: null}],
    mail: {config: {name: 'Enrollment', enabled: true, accounts: [{address: 'admission@example.com', host: 'smtp.example.com',
      port: 465, secret: '', enabled: true, daily: 450, external: 200, monthly: null, rate: 200, windowSeconds: 100}],
      pools: [{id: 'pool-1', members: ['admission@example.com']}], members: ['admission@example.com']}},
  };
}

test('a complete business import builds a target-bound private input', () => {
  const {sql, digest, counts} = buildBusinessImportSql(bundle(), 'prod_uper_trial_home', 'prod');
  assert.match(digest, /^[0-9a-f]{64}$/);
  assert.ok(sql.includes(`SET @uper_import_digest='${digest}';`));
  assert.ok(sql.includes("BINARY @uper_environment = CONVERT(0x70726f64 USING utf8mb4)"));
  for (const table of ['crm_courses', 'enrollment_classes', 'portal_settings', 'access_roles', 'cms_collections', 'enrollment_mail_configuration'])
    assert.ok(sql.includes(`CREATE TEMPORARY TABLE uper_import_${table} LIKE ${table};`), table);
  assert.ok(sql.includes(`INSERT INTO uper_import_cms_media_refs(id) VALUES('${media}');`));
  assert.deepEqual(counts, {courses: 1, classes: 1, settings: 6, templates: 1, teachers: 1, batches: 1, roles: 2, cms: 1,
    mediaReferences: 1, mailAccounts: 1, mailPools: 1});
  assert.equal(buildBusinessImportSql(bundle(), 'prod_uper_trial_home', 'prod').digest, digest, 'the input is deterministic');
  assert.ok(buildBusinessImportSql(bundle(), 'uper-crm-prod-20261129120000', 'prod').sql.includes(Buffer.from('uper-crm-prod-20261129120000').toString('hex')), 'rehearsal copy names are accepted');
});

test('invalid targets and inconsistent business data are refused', () => {
  assert.throws(() => buildBusinessImportSql(bundle(), 'bad name', 'prod'), /target database/);
  assert.throws(() => buildBusinessImportSql(bundle(), 'prod_uper_trial_home', 'staging'), /target environment/);
  const cases = [
    ['source environment', b => { b.source.environment = 'prod'; }],
    ['preset course id', b => { b.courses[0].id = 'hsk-standard-1'; b.classes[0].course_id = b.classes[0].data.courseId = 'hsk-standard-1'; }],
    ['class course', b => { b.classes[0].course_id = 'missing'; }],
    ['class teacher', b => { b.classes[0].data.teacherId = 'faculty-xlsx-missing'; }],
    ['class template', b => { b.classes[0].data.templateId = 'missing'; }],
    ['decision time', b => { b.classes[0].data.decisionAt = '2026-12-01T00:00:00.000Z'; }],
    ['batch counter', b => { b.settings.find(s => s.id === batch).value.last = 1; }],
    ['teacher attachment', b => { b.settings.find(s => s.id.startsWith('faculty:photo:')).value.size = 1; }],
    ['role', b => { b.roles.pop(); }],
    ['role definition', b => { b.roles[0].config.grants = {'unknown.permission': 'all'}; }],
    ['CMS object', b => { b.cms[0].items = [{image: 'https://evil.cos.ap-jakarta.myqcloud.com/cms/' + media + '.webp'}]; }],
    ['mail secret', b => { b.mail.config.accounts[0].secret = 'plain-password'; }],
    ['mail delivery', b => { b.mail.config.delivery = {mode: 'smtp'}; }],
    ['mail pool member', b => { b.mail.config.pools[0].members = ['someone@example.com']; }],
    ['credential field', b => { b.courses[0].value.apiKey = 'sk-test'; }],
  ];
  for (const [name, mutate] of cases) {
    const value = bundle();
    mutate(value);
    assert.throws(() => validateBusinessImport(value), Error, name);
  }
});

test('CMS media references are collected from upload paths and trusted object URLs', () => {
  const other = 'b'.repeat(64);
  assert.deepEqual(referencedMedia([{a: `/images/uploads/${media}.webp`},
    {b: `https://uper-portal-public-20261104191752-1433456541.cos.ap-jakarta.myqcloud.com/cms/${other}.webp`}]), [media, other]);
});

test('the public SQL is a guarded, reversible manual increment without foreign keys', () => {
  const sql = readFileSync(new URL('../releases/v20-production/sql/v20261129111720_existing_v20_business_import.sql', import.meta.url), 'utf8');
  assert.match(sql, /^-- MANUAL ONLY\./);
  assert.doesNotMatch(sql, /FOREIGN\s+KEY|\bREFERENCES\s+`?\w+`?\s*\(|\bON\s+(?:DELETE|UPDATE)\s+(?:CASCADE|SET|RESTRICT|NO)\b/i);
  for (const gate of ["BINARY @uper_expected_database = BINARY DATABASE()", "@uper_import_direction IN ('forward','reverse')",
    "REGEXP_LIKE(@uper_import_digest,'^[0-9a-f]{64}$','c')", 'GET_LOCK(@uper_import_lock,0)', "action='release.v18v20.seed'",
    "WHERE version>20 OR state<>'ready'", 'Existing courses were edited after initialization', 'An existing course is in use', 'reverse is not allowed'])
    assert.ok(sql.includes(gate), gate);
  assert.equal((sql.match(/START TRANSACTION;/g) || []).length, 1);
  assert.ok(sql.trimEnd().endsWith('DO RELEASE_LOCK(@uper_import_lock);'));
  const readme = readFileSync(new URL('../releases/v20-production/README.md', import.meta.url), 'utf8');
  assert.ok(readme.includes('v20261129111720_existing_v20_business_import.sql'));
});

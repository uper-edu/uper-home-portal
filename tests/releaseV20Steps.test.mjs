import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import test from 'node:test';
import {compareBaselines, planStep, steps} from '../releases/v20-production/scripts/run-sql-step.mjs';

const base = {database: 'prod_uper_trial_home', direction: 'forward'};

test('every release step points at an existing SQL file and sets its reviewed session variables', () => {
  for (const step of Object.values(steps)) assert.ok(existsSync(new URL('../' + step.file, import.meta.url)), step.file);
  assert.equal(planStep('schema', base).init, "SET @uper_expected_database='prod_uper_trial_home'");
  assert.equal(planStep('schema', {...base, database: 'uper-crm-prod-20261129120000'}).init,
    "SET @uper_expected_database='uper-crm-prod-20261129120000'", 'rehearsal copies use hyphenated names');
  assert.equal(planStep('delivery', {...base, environment: 'prod', 'group-mode': 'live', 'personal-mode': 'live', 'mail-mode': 'disabled'}).init,
    "SET @uper_expected_database='prod_uper_trial_home', @uper_environment='prod', @uper_group_mode='live', @uper_personal_mode='live', @uper_mail_mode='disabled'");
  assert.equal(planStep('threads', {...base, direction: 'reverse'}).init,
    "SET @uper_expected_database='prod_uper_trial_home', @uper_threads_direction='reverse'");
  assert.equal(planStep('business', {...base, environment: 'prod', private: '/private/input.sql'}).init,
    "SET @uper_expected_database='prod_uper_trial_home', @uper_environment='prod', @uper_import_direction='forward'");
  assert.equal(planStep('credentials', {...base, environment: 'prod', private: '/private/input.sql'}).init,
    "SET @uper_expected_database='prod_uper_trial_home', @uper_environment='prod', @uper_credential_direction='forward'");
  assert.equal(planStep('rollback', base).init, "SET @uper_expected_database='prod_uper_trial_home', @uper_rollback_confirm='v20-to-v18'");
});

test('invalid step options are refused before any client starts', () => {
  assert.throws(() => planStep('unknown', base), /Unknown step/);
  assert.throws(() => planStep('schema', {...base, database: "x'; DROP"}), /--database/);
  assert.throws(() => planStep('delivery', {...base, environment: 'prod', 'group-mode': 'on', 'personal-mode': 'live', 'mail-mode': 'disabled'}), /group-mode/);
  assert.throws(() => planStep('delivery', {...base, environment: 'prod', 'group-mode': 'live', 'personal-mode': 'live', 'mail-mode': 'simulate'}), /mail-mode/);
  assert.throws(() => planStep('business', {...base, environment: 'staging', private: '/p.sql'}), /environment/);
  assert.throws(() => planStep('business', {...base, environment: 'prod'}), /--private/);
  assert.throws(() => planStep('threads', {...base, direction: 'sideways'}), /--direction/);
});

test('user-level lock names stay within the MySQL 64-character limit', () => {
  for (const step of Object.values(steps)) {
    const sql = readFileSync(new URL('../' + step.file, import.meta.url), 'utf8');
    for (const [, prefix, length] of sql.matchAll(/CONCAT\('([^']+)',LEFT\(SHA2\(DATABASE\(\),256\),(\d+)\)\)/g))
      assert.ok(prefix.length + Number(length) <= 64, `${step.file}: ${prefix}`);
  }
});

test('baseline comparison reports new, removed and changed tables', () => {
  const before = {versions: ['18:ready'], tables: {crm_courses: {rows: 8, checksum: '1'}, portal_leads: {rows: 99, checksum: '2'}, old: {rows: 1, checksum: '3'}}};
  const after = {versions: ['18:ready', '19:ready', '20:ready'], tables: {crm_courses: {rows: 12, checksum: '9'}, portal_leads: {rows: 99, checksum: '2'},
    enrollment_classes: {rows: 39, checksum: '4'}}};
  const result = compareBaselines(before, after);
  assert.equal(result.versions, '18:ready → 20:ready');
  assert.equal(result.unchanged, 1);
  assert.deepEqual(result.changes, ['~ crm_courses（8 → 12 行，内容有变化）', '+ enrollment_classes（新表，39 行）', '- old（已删除，原 1 行）']);
});

test('the release README lists every step script and SQL file in order', () => {
  const readme = readFileSync(new URL('../releases/v20-production/README.md', import.meta.url), 'utf8');
  const release = readme.slice(readme.indexOf('## 4.'), readme.indexOf('## 5.'));
  const order = ['S schema', 'S delivery', 'S seed', 'S threads', 'S business', 'S credentials', 'S compare'].map(s => release.indexOf(s));
  assert.ok(order.every(i => i > 0) && order.every((i, k) => k === 0 || i > order[k - 1]), 'forward steps appear in execution order');
  for (const name of ['business-import-collect.mjs', 'prepare-business-import.mts', 'credential-transfer.mjs', 'prepare-credential-targets.mts',
    'v20261129111720_existing_v20_business_import.sql', 'v20261129113110_integration_credential_import.sql'])
    assert.ok(readme.includes(name), name);
});

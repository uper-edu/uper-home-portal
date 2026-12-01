import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {decryptEnvelope, encryptEnvelope, generateTransferKeys, parseItems, parseKeyring, readOwnerOnly, sealTransfer}
  from '../releases/v20-production/scripts/credential-transfer.mjs';
import {credentialTargets} from '../releases/v20-production/scripts/prepare-credential-targets.mts';
import {openCredential} from '../server/portal/integrationCredentialCrypto.ts';
import {aiCredentialTarget, smtpCredentialTarget} from '../server/portal/integrationCredentialTargets.ts';
import {larkSettingsTarget} from '../server/portal/larkSettings.ts';

const keyring = environment => JSON.stringify({environment, active: 'v2', keys: {v1: randomBytes(32).toString('hex'), v2: randomBytes(32).toString('hex')}});
const account = {address: 'admission@example.com', host: 'SMTP.Example.com', port: 465};
const callback = 'https://uperedu.com/api/crm/lark/callback';
const entries = [
  {kind: 'ai', resource: 'openai', values: {key: 'sk-openai-test'}},
  {kind: 'lark-app', resource: 'default', values: {key: 'lark-secret-test'}, settings: {appId: 'cli_test', tenant: 'tenant_test'}},
  {kind: 'smtp', resource: account.address, values: {password: 'smtp-password-test'}},
];
const header = {sourceEnvironment: 'test', targetEnvironment: 'prod', items: entries.map(e => e.kind + '/' + e.resource), createdAt: '2026-11-29T00:00:00.000Z'};

test('the transfer envelope only opens with its one-time private key and refuses tampering', () => {
  const recipient = generateTransferKeys();
  const envelope = encryptEnvelope(recipient.publicKey, header, entries);
  const text = JSON.stringify(envelope);
  for (const secret of ['sk-openai-test', 'lark-secret-test', 'smtp-password-test']) assert.ok(!text.includes(secret));
  const opened = decryptEnvelope(recipient.privateKey, envelope);
  assert.deepEqual(opened.entries, entries);
  assert.equal(opened.header.targetEnvironment, 'prod');
  assert.throws(() => decryptEnvelope(generateTransferKeys().privateKey, envelope), /another one-time key/);
  const forged = JSON.parse(Buffer.from(envelope.header, 'base64').toString());
  forged.targetEnvironment = 'test';
  assert.throws(() => decryptEnvelope(recipient.privateKey, {...envelope, header: Buffer.from(JSON.stringify(forged)).toString('base64')}));
  assert.throws(() => decryptEnvelope(recipient.privateKey, {...envelope, ciphertext: Buffer.from('x').toString('base64')}));
});

test('sealed credentials open with the application decryptor and bind the target environment and target', () => {
  delete process.env.OPENAI_API_BASE_URL;
  const prod = parseKeyring(keyring('prod'), 'prod');
  const targets = credentialTargets(parseItems(header.items.join(',')), [account]);
  assert.equal(targets['ai/openai'], aiCredentialTarget('openai'));
  assert.equal(targets['smtp/' + account.address], smtpCredentialTarget(account));
  const recipient = generateTransferKeys();
  const opened = decryptEnvelope(recipient.privateKey, encryptEnvelope(recipient.publicKey, header, entries));
  const result = sealTransfer(opened, prod, {environment: 'prod', database: 'prod_uper_trial_home', targets, larkCallback: callback});
  assert.deepEqual(result.items, header.items);
  assert.deepEqual(result.settings, ['lark_application:prod']);
  assert.ok(result.sql.includes(`SET @uper_credential_digest='${result.digest}';`));
  for (const secret of ['sk-openai-test', 'lark-secret-test', 'smtp-password-test']) assert.ok(!result.sql.includes(secret));
  for (const [index, row] of result.rows.entries()) {
    const {id, target, sealed} = row.state.active;
    assert.equal(sealed.split('.')[0], 'v2');
    assert.deepEqual(row.state, {revision: 1, managed: true, active: row.state.active, updatedAt: row.state.active.createdAt});
    const scope = {environment: 'prod', type: row.kind, resource: row.resource};
    assert.deepEqual(openCredential(prod, scope, id, target, sealed), entries[index].values);
    assert.throws(() => openCredential(prod, {...scope, environment: 'test'}, id, target, sealed));
  }
  const lark = result.rows.find(row => row.kind === 'lark-app');
  assert.equal(lark.state.active.target, larkSettingsTarget({appId: 'cli_test', tenant: 'tenant_test', callback, revision: 1}));
});

test('sealing refuses the wrong environment, callback, keyring or missing targets', () => {
  const recipient = generateTransferKeys();
  const opened = decryptEnvelope(recipient.privateKey, encryptEnvelope(recipient.publicKey, header, entries));
  const prod = parseKeyring(keyring('prod'), 'prod');
  const targets = credentialTargets(parseItems(header.items.join(',')), [account]);
  assert.throws(() => sealTransfer(opened, prod, {environment: 'test', database: 'db', targets, larkCallback: callback}), /environment/);
  assert.throws(() => sealTransfer(opened, prod, {environment: 'prod', database: 'bad name', targets, larkCallback: callback}), /target database/);
  assert.equal(sealTransfer(opened, prod, {environment: 'prod', database: 'uper-crm-prod-20261129120000', targets, larkCallback: callback}).items.length, 3);
  assert.throws(() => sealTransfer(opened, prod, {environment: 'prod', database: 'db', targets, larkCallback: 'http://uperedu.com/api/crm/lark/callback'}), /callback/);
  assert.throws(() => sealTransfer(opened, prod, {environment: 'prod', database: 'db', targets: {}, larkCallback: callback}), /missing target/);
  assert.throws(() => parseKeyring(keyring('test'), 'prod'), /different environment/);
  assert.throws(() => credentialTargets(parseItems('smtp/other@example.com'), [account]), /no enrollment mail account/);
});

test('only transferable credential kinds are accepted', () => {
  assert.deepEqual(parseItems('ai/openai, smtp/a@b.co,lark-app/default').map(i => i.kind), ['ai', 'smtp', 'lark-app']);
  for (const bad of ['ga/default', 'lark-group/lark-group-default', 'cos/default', 'ai/unknown', 'smtp/not-an-email', 'ai/openai,ai/openai', ''])
    assert.throws(() => parseItems(bad), Error, bad);
});

test('private files must be owner-only', {skip: process.platform === 'win32' && 'POSIX permissions only'}, () => {
  const directory = mkdtempSync(join(tmpdir(), 'uper-transfer-'));
  try {
    const file = join(directory, 'keyring.json');
    writeFileSync(file, keyring('prod'), {mode: 0o600});
    assert.equal(readOwnerOnly(file).toString(), readFileSync(file, 'utf8'));
    chmodSync(file, 0o644);
    assert.throws(() => readOwnerOnly(file), /not readable by others/);
    assert.throws(() => readOwnerOnly('relative.json'), /absolute path/);
  } finally { rmSync(directory, {recursive: true, force: true}); }
});

test('the credential import SQL only fills empty slots and is reversible', () => {
  const sql = readFileSync(new URL('../releases/v20-production/sql/v20261129113110_integration_credential_import.sql', import.meta.url), 'utf8');
  assert.match(sql, /^-- MANUAL ONLY\./);
  assert.doesNotMatch(sql, /FOREIGN\s+KEY|\bREFERENCES\s+`?\w+`?\s*\(|\bON\s+(?:DELETE|UPDATE)\s+(?:CASCADE|SET|RESTRICT|NO)\b|placeholder/i);
  for (const gate of ["BINARY @uper_expected_database = BINARY DATABASE()", "@uper_credential_direction IN ('forward','reverse')",
    "REGEXP_LIKE(@uper_credential_digest,'^[0-9a-f]{64}$','c')", "JSON_OBJECT('revision',0)", 'Import the enrollment mail accounts before',
    'already configured; manage it in system administration'])
    assert.ok(sql.includes(gate), gate);
  assert.equal((sql.match(/START TRANSACTION;/g) || []).length, 1);
});

// Cross-environment transfer of managed integration credentials without exposing plaintext.
// Self-contained (Node built-ins; mysql2 only for `export`) so each step can run where its key lives:
//   keygen  On the host that holds the TARGET keyring. Writes an owner-only one-time X25519 private key
//           and prints the matching public key.
//   export  Inside the SOURCE application container (stream this file to `node --input-type=module -`).
//           Decrypts the selected credentials with the source keyring and encrypts them to the one-time
//           public key. The envelope printed on stdout contains no plaintext.
//   seal    On the TARGET keyring host. Opens the envelope with the one-time private key, re-encrypts every
//           credential with the target keyring for the target environment and writes an owner-only private
//           SQL input for releases/v20-production/sql/v20261129113110_integration_credential_import.sql. Delete the one-time key after.
// Arguments come from UPER_TRANSFER_* variables so the same file works when streamed through stdin.
import {createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey, diffieHellman,
  generateKeyPairSync, hkdfSync, randomBytes, randomUUID} from 'node:crypto';
import {closeSync, fstatSync, openSync, readFileSync, writeFileSync, constants} from 'node:fs';
import {isAbsolute, join} from 'node:path';

export const transferKinds = {ai: ['key'], 'lark-app': ['key'], smtp: ['password']};
const resourcePattern = {ai: /^(openai|deepseek|anthropic|gemini|minimax)$/, 'lark-app': /^default$/, smtp: /^[^@\s'"\\]+@[^@\s'"\\]+$/};
const environments = ['dev', 'test', 'prod'];
const info = Buffer.from('uper-credential-transfer-v1');

function fail(message) { throw Error('Credential transfer: ' + message); }
export const credentialTarget = parts => createHash('sha256').update(JSON.stringify(parts)).digest('hex');

/** Reads an owner-only regular file (POSIX 0600/0400). Windows ACL checks are not implemented here: refuse. */
export function readOwnerOnly(file, maxBytes = 1024 * 1024) {
  if (!file || !isAbsolute(file)) fail('use an absolute path for ' + (file || 'a private file'));
  if (process.platform === 'win32') fail('run this step on Linux or macOS, where owner-only permissions can be verified');
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || (stat.mode & 0o077) !== 0 || stat.uid !== process.getuid() || stat.size > maxBytes)
      fail('private files must be regular, owned by the current user and not readable by others: ' + file);
    return readFileSync(fd);
  } finally { closeSync(fd); }
}
const writeOwnerOnly = (file, content) => writeFileSync(file, content, {flag: 'wx', mode: 0o600});

export function parseKeyring(text, environment) {
  const value = JSON.parse(text);
  if (value.environment !== environment) fail('the keyring belongs to a different environment');
  const keys = new Map();
  for (const [id, hex] of Object.entries(value.keys ?? {})) {
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(id) || typeof hex !== 'string' || !/^[0-9a-f]{64}$/i.test(hex)) fail('invalid keyring');
    keys.set(id, Buffer.from(hex, 'hex'));
  }
  if (!keys.has(value.active)) fail('invalid keyring');
  return {active: value.active, keys};
}
// Same format and binding as server/portal/integrationCredentialCrypto.ts.
const context = (scope, version, target, keyId) =>
  Buffer.from(JSON.stringify(['uper-integration-v1', scope.environment, scope.type, scope.resource, version, target, keyId]));
export function sealCredential(keyring, scope, version, target, values) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyring.keys.get(keyring.active), nonce);
  cipher.setAAD(context(scope, version, target, keyring.active));
  const body = Buffer.concat([cipher.update(JSON.stringify(values)), cipher.final()]);
  return [keyring.active, ...[nonce, cipher.getAuthTag(), body].map(v => v.toString('base64url'))].join('.');
}
export function openCredential(keyring, scope, version, target, sealed) {
  const [id, iv, tag, body, extra] = String(sealed).split('.');
  const key = keyring.keys.get(id);
  if (!key || !iv || !tag || !body || extra !== undefined) fail('invalid ciphertext');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
  decipher.setAAD(context(scope, version, target, id));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8'));
}

export function parseItems(text) {
  const items = String(text ?? '').split(',').map(item => item.trim()).filter(Boolean).map(item => {
    const slash = item.indexOf('/');
    const kind = item.slice(0, slash), resource = item.slice(slash + 1);
    if (slash < 1 || !Object.hasOwn(transferKinds, kind) || !resourcePattern[kind].test(resource)) fail('unsupported item ' + item);
    return {kind, resource};
  });
  if (!items.length || new Set(items.map(i => i.kind + '/' + i.resource)).size !== items.length) fail('list each item once');
  return items;
}

export function generateTransferKeys() {
  const {publicKey, privateKey} = generateKeyPairSync('x25519');
  return {publicKey: publicKey.export({type: 'spki', format: 'der'}).toString('base64'),
    privateKey: privateKey.export({type: 'pkcs8', format: 'pem'})};
}
function envelopeKey(privateKey, publicKey, salt) {
  return Buffer.from(hkdfSync('sha256', diffieHellman({privateKey, publicKey}), salt, info, 32));
}

/** Encrypts plaintext entries to the one-time public key. The header is authenticated, not secret. */
export function encryptEnvelope(recipientPublicKey, header, entries) {
  const recipient = createPublicKey({key: Buffer.from(recipientPublicKey, 'base64'), format: 'der', type: 'spki'});
  const sender = generateKeyPairSync('x25519');
  const salt = randomBytes(32), nonce = randomBytes(12);
  const fullHeader = {...header, senderPublicKey: sender.publicKey.export({type: 'spki', format: 'der'}).toString('base64'),
    salt: salt.toString('base64'), recipient: createHash('sha256').update(Buffer.from(recipientPublicKey, 'base64')).digest('hex')};
  const headerText = Buffer.from(JSON.stringify(fullHeader)).toString('base64');
  const cipher = createCipheriv('aes-256-gcm', envelopeKey(sender.privateKey, recipient, salt), nonce);
  cipher.setAAD(Buffer.from(headerText));
  const body = Buffer.concat([cipher.update(JSON.stringify(entries)), cipher.final()]);
  return {version: 1, header: headerText, nonce: nonce.toString('base64'), tag: cipher.getAuthTag().toString('base64'),
    ciphertext: body.toString('base64')};
}
export function decryptEnvelope(privateKeyPem, envelope) {
  if (envelope?.version !== 1) fail('unsupported envelope');
  const header = JSON.parse(Buffer.from(envelope.header, 'base64').toString('utf8'));
  const privateKey = createPrivateKey(privateKeyPem);
  const ownPublic = createPublicKey(privateKey).export({type: 'spki', format: 'der'});
  if (header.recipient !== createHash('sha256').update(ownPublic).digest('hex')) fail('the envelope was made for another one-time key');
  const sender = createPublicKey({key: Buffer.from(header.senderPublicKey, 'base64'), format: 'der', type: 'spki'});
  const decipher = createDecipheriv('aes-256-gcm', envelopeKey(privateKey, sender, Buffer.from(header.salt, 'base64')),
    Buffer.from(envelope.nonce, 'base64'));
  decipher.setAAD(Buffer.from(envelope.header));
  decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
  const entries = JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext, 'base64')), decipher.final()]).toString('utf8'));
  return {header, entries};
}

function validateEntries(header, entries) {
  const expected = parseItems(header.items.join(','));
  if (!Array.isArray(entries) || entries.length !== expected.length) fail('envelope entries do not match its item list');
  entries.forEach((entry, index) => {
    const {kind, resource} = expected[index];
    if (entry.kind !== kind || entry.resource !== resource || !entry.values || typeof entry.values !== 'object' ||
      Object.keys(entry.values).sort().join(',') !== transferKinds[kind].join(',') ||
      Object.values(entry.values).some(value => typeof value !== 'string' || !value || value.length > 4096))
      fail('invalid credential entry ' + kind + '/' + resource);
    if (kind === 'lark-app' && !(typeof entry.settings?.appId === 'string' && entry.settings.appId &&
      typeof entry.settings?.tenant === 'string' && entry.settings.tenant)) fail('the Lark application ID and tenant are required');
  });
}

function encode(value) {
  if (value === null) return 'NULL';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text ? `CONVERT(0x${Buffer.from(text, 'utf8').toString('hex')} USING utf8mb4)` : "''";
}

/**
 * Re-encrypts transferred credentials for the target. `targets` maps "kind/resource" to the target digest
 * computed with scripts/prepare-credential-targets.mts; the Lark application target is derived here from the
 * transferred application ID, tenant and the approved callback.
 */
export function sealTransfer({header, entries}, keyring, {environment, database, targets, larkCallback, now = new Date()}) {
  if (!environments.includes(environment) || header.targetEnvironment !== environment) fail('target environment mismatch');
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(database)) fail('specify the verified target database');
  validateEntries(header, entries);
  const at = now.toISOString();
  const rows = [], settings = [];
  for (const entry of entries) {
    const scope = {environment, type: entry.kind, resource: entry.resource};
    let target = targets[entry.kind + '/' + entry.resource];
    if (entry.kind === 'lark-app') {
      const url = new URL(larkCallback ?? '');
      if (url.protocol !== 'https:' || url.pathname !== '/api/crm/lark/callback' || url.search || url.hash || larkCallback !== url.origin + url.pathname)
        fail('provide the approved HTTPS Lark callback for the target');
      target = credentialTarget([entry.settings.appId, entry.settings.tenant, larkCallback]);
      settings.push({id: 'lark_application:' + environment,
        value: {appId: entry.settings.appId, tenant: entry.settings.tenant, callback: larkCallback, revision: 1}});
    }
    if (!/^[0-9a-f]{64}$/.test(target ?? '')) fail('missing target for ' + entry.kind + '/' + entry.resource);
    const id = randomUUID();
    const sealed = sealCredential(keyring, scope, id, target, entry.values);
    const reopened = openCredential(keyring, scope, id, target, sealed);
    if (JSON.stringify(reopened) !== JSON.stringify(entry.values)) fail('round trip failed');
    rows.push({environment, kind: entry.kind, resource: entry.resource,
      state: {revision: 1, managed: true, active: {id, target, sealed, createdAt: at}, updatedAt: at}});
  }
  const statements = [
    '-- PRIVATE credential import input. Ciphertext only; keep owner-only and outside the repository.',
    `DO CASE WHEN BINARY DATABASE() = BINARY ${encode(database)} AND BINARY @uper_expected_database = BINARY DATABASE()`,
    `  AND BINARY @uper_environment = ${encode(environment)} THEN 0 ELSE JSON_EXTRACT('Incorrect target for the private credential import', '$') END;`,
    'CREATE TEMPORARY TABLE uper_credential_import LIKE integration_credentials;',
    ...rows.map(r => `INSERT INTO uper_credential_import(environment,kind,resource,state) VALUES(${encode(r.environment)},${encode(r.kind)},${encode(r.resource)},${encode(r.state)});`),
    'CREATE TEMPORARY TABLE uper_credential_settings LIKE portal_settings;',
    ...settings.map(s => `INSERT INTO uper_credential_settings(id,value) VALUES(${encode(s.id)},${encode(s.value)});`),
  ];
  const digest = createHash('sha256').update(statements.join('\n')).digest('hex');
  statements.push(`SET @uper_credential_digest='${digest}';\n`);
  // `rows` hold ciphertext only and are returned for verification.
  return {sql: statements.join('\n'), digest, rows, items: rows.map(r => r.kind + '/' + r.resource), settings: settings.map(s => s.id)};
}

async function exportCredentials(env) {
  const items = parseItems(env.UPER_TRANSFER_ITEMS);
  const source = env.PORTAL_ENV, targetEnvironment = env.UPER_TRANSFER_TARGET_ENV;
  if (!environments.includes(source) || !environments.includes(targetEnvironment) || source === targetEnvironment)
    fail('set distinct source and target environments');
  const keyring = parseKeyring(readOwnerOnly(env.PORTAL_CREDENTIAL_KEYRING_FILE).toString('utf8'), source);
  const {createRequire} = await import('node:module');
  const mysql = createRequire(env.UPER_IMPORT_MODULE_ROOT || process.cwd() + '/')('mysql2/promise');
  const url = new URL(env.MYSQL_TRIAL_URL);
  const db = await mysql.createConnection({host: url.hostname, port: Number(url.port || 3306), user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password), database: decodeURIComponent(url.pathname.slice(1)),
    socketPath: env.MYSQL_TRIAL_SOCKET || undefined});
  try {
    await db.query('START TRANSACTION READ ONLY');
    const entries = [];
    for (const {kind, resource} of items) {
      const [[row]] = await db.query('SELECT state FROM integration_credentials WHERE environment=? AND kind=? AND resource=?', [source, kind, resource]);
      const state = typeof row?.state === 'string' ? JSON.parse(row.state) : row?.state;
      if (!state?.managed || !state.active) fail('no active managed credential for ' + kind + '/' + resource);
      const values = openCredential(keyring, {environment: source, type: kind, resource}, state.active.id, state.active.target, state.active.sealed);
      const entry = {kind, resource, values};
      if (kind === 'lark-app') {
        const [[stored]] = await db.query('SELECT value FROM portal_settings WHERE id=?', ['lark_application:' + source]);
        const value = typeof stored?.value === 'string' ? JSON.parse(stored.value) : stored?.value;
        entry.settings = value ? {appId: value.appId, tenant: value.tenant} : {appId: env.LARK_APP_ID, tenant: env.LARK_TENANT_KEY};
      }
      entries.push(entry);
    }
    await db.query('ROLLBACK');
    validateEntries({items: items.map(i => i.kind + '/' + i.resource)}, entries);
    const envelope = encryptEnvelope(env.UPER_TRANSFER_PUBLIC_KEY, {sourceEnvironment: source, targetEnvironment,
      items: items.map(i => i.kind + '/' + i.resource), createdAt: new Date().toISOString()}, entries);
    process.stdout.write(JSON.stringify(envelope));
  } finally { await db.end(); }
}

async function main() {
  const env = process.env;
  const mode = env.UPER_TRANSFER_MODE ?? process.argv[2];
  if (mode === 'keygen') {
    const directory = env.UPER_TRANSFER_DIR ?? process.argv[3];
    if (!directory || !isAbsolute(directory)) fail('usage: credential-transfer.mjs keygen /absolute/private/directory');
    const {publicKey, privateKey} = generateTransferKeys();
    writeOwnerOnly(join(directory, 'transfer-private.pem'), privateKey);
    process.stdout.write(JSON.stringify({publicKey, privateKey: join(directory, 'transfer-private.pem')}) + '\n');
  } else if (mode === 'export') {
    await exportCredentials(env);
  } else if (mode === 'seal') {
    const [envelopeFile, privateKeyFile, keyringFile, targetsFile, output] =
      ['UPER_TRANSFER_ENVELOPE', 'UPER_TRANSFER_PRIVATE_KEY', 'UPER_TRANSFER_KEYRING', 'UPER_TRANSFER_TARGETS', 'UPER_TRANSFER_OUTPUT'].map(k => env[k]);
    if (![envelopeFile, privateKeyFile, keyringFile, targetsFile, output].every(f => f && isAbsolute(f))) fail('set all UPER_TRANSFER_* file paths as absolute paths');
    const opened = decryptEnvelope(readOwnerOnly(privateKeyFile).toString('utf8'), JSON.parse(readOwnerOnly(envelopeFile).toString('utf8')));
    const targetSpec = JSON.parse(readFileSync(targetsFile, 'utf8'));
    const keyring = parseKeyring(readOwnerOnly(keyringFile).toString('utf8'), targetSpec.environment);
    const result = sealTransfer(opened, keyring, {environment: targetSpec.environment, database: env.UPER_TRANSFER_DATABASE,
      targets: targetSpec.targets, larkCallback: env.UPER_TRANSFER_LARK_CALLBACK});
    writeOwnerOnly(output, result.sql);
    process.stdout.write(JSON.stringify({digest: result.digest, items: result.items, settings: result.settings,
      keyId: keyring.active, source: opened.header.sourceEnvironment}) + '\n');
  } else fail('choose keygen, export or seal');
}

const invoked = process.argv[1] === '-' || process.argv[1] === undefined || import.meta.url === 'file://' + process.argv[1] ||
  (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/')));
if (invoked && (process.env.UPER_TRANSFER_MODE || process.argv[2])) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}

// Read-only collector for the approved v20 business import.
// Self-contained on purpose: it only needs Node and mysql2, so operators can stream it into
// the source application container (`node --input-type=module -`) and keep its database
// credentials inside that container. Output is a JSON document on stdout; save it to an
// owner-only private file outside the repository. Integration credentials are never read.
import {createRequire} from 'node:module';

const require = createRequire(process.env.UPER_IMPORT_MODULE_ROOT || process.cwd() + '/');
const mysql = require('mysql2/promise');

const settingPattern = "^(enrollment_(template:[a-z0-9-]+|batch:[a-f0-9]{64}|rules|catalog_replaced)|faculty:(profile|rate|photo|cv):[a-z0-9-]+|faculty:rate-history:[a-z0-9-]+:[0-9]{16})$";
const roleIds = ['academic_admin', 'crm_leader'];
const cmsNames = ['trendingPrograms'];
const accountSecretFields = ['secret', 'secretRef', 'encryptedPassword', 'password', 'credentialFingerprint', 'credentialGeneration'];

const json = value => typeof value === 'string' ? JSON.parse(value) : value;
const without = (value, fields) => Object.fromEntries(Object.entries(value).filter(([key]) => !fields.includes(key)));

const url = new URL(process.env.MYSQL_TRIAL_URL);
const connection = await mysql.createConnection({
  host: url.hostname, port: Number(url.port || 3306), user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password), database: decodeURIComponent(url.pathname.slice(1)),
  socketPath: process.env.MYSQL_TRIAL_SOCKET || undefined, dateStrings: true, supportBigNumbers: true, bigNumberStrings: true,
});
try {
  await connection.query('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ');
  await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
  const rows = async (sql, params = []) => (await connection.query(sql, params))[0];
  const [{database, versions}] = await rows(`SELECT DATABASE() AS \`database\`,
    (SELECT COUNT(*) FROM trial_schema_versions WHERE state='ready' AND version BETWEEN 1 AND 20) AS versions`);
  if (Number(versions) !== 20) throw Error('The source database must be a ready v20 database');

  const courses = (await rows('SELECT id, revision, value FROM crm_courses ORDER BY id'))
    .map(row => ({id: row.id, revision: Number(row.revision), value: json(row.value)}));
  const classes = (await rows(`SELECT id, course_id, revision, state, first_lesson_at, enrollment_closes_at, data, updated_at
    FROM enrollment_classes ORDER BY id`))
    .map(row => ({...row, revision: Number(row.revision), data: without(json(row.data), ['decisionAt'])}));
  const settings = (await rows('SELECT id, value FROM portal_settings WHERE REGEXP_LIKE(id, ?, \'c\') ORDER BY id', [settingPattern]))
    .map(row => ({id: row.id, value: json(row.value)}));
  const roles = (await rows('SELECT id, config, enabled, revision FROM access_roles WHERE id IN (?) ORDER BY id', [roleIds]))
    .map(row => ({id: row.id, config: json(row.config), enabled: Boolean(Number(row.enabled)), revision: Number(row.revision)}));
  const cms = (await rows('SELECT name, revision, items, updated_at, items_text FROM cms_collections WHERE name IN (?) ORDER BY name', [cmsNames]))
    .map(row => ({...row, revision: Number(row.revision), items: json(row.items)}));
  const [mailRow] = await rows('SELECT config FROM enrollment_mail_configuration WHERE environment=?', [process.env.PORTAL_ENV]);
  const mailConfig = mailRow && json(mailRow.config);
  const mail = mailConfig ? {config: {
    ...without(mailConfig, ['delivery']),
    accounts: (mailConfig.accounts ?? []).map(account => ({...without(account, accountSecretFields), secret: ''})),
  }} : null;
  await connection.query('COMMIT');
  process.stdout.write(JSON.stringify({
    version: 1,
    source: {environment: process.env.PORTAL_ENV, database, collectedAt: new Date().toISOString()},
    courses, classes, settings, roles, cms, mail,
  }));
} finally {
  await connection.end();
}

import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import mysql from 'mysql2/promise';
import spec from '../cloud/mysql/startup-schema.json' with {type:'json'};
import {systemCampaignDefaults} from '../cloud/mysql/system-campaign-defaults.mjs';
import access from '../src/data/system-defaults/access.ts';
import {buildBusinessImportSql} from '../releases/v20-production/scripts/prepare-business-import.mts';
import {decryptEnvelope,encryptEnvelope,generateTransferKeys,parseItems,parseKeyring,sealTransfer} from '../releases/v20-production/scripts/credential-transfer.mjs';
import {credentialTargets} from '../releases/v20-production/scripts/prepare-credential-targets.mts';
import {openCredential} from '../server/portal/integrationCredentialCrypto.ts';
import {randomBytes} from 'node:crypto';
import {disposeNativeTest} from './helpers/disposeNativeTest.mjs';
import {setupNativeTest, loginPathFlags} from './helpers/mysql.mjs';

// Session gates raise their reason through JSON_EXTRACT; MySQL 8.0 (production) reports only the generic JSON error.
const incorrectTarget=/Incorrect target|Invalid JSON text in argument 1 to function json_extract/;
const paths=[
  'sql/v20261126182423_portal_v18_to_v20.sql',
  'sql/v20261126182717_reviewed_delivery_state.sql',
  'sql/v20261126192807_system_default_seeds.sql',
  'sql/v20261127101113_rollback_v20_to_v18.sql',
  'releases/v20-production/sql/v20261129111720_existing_v20_business_import.sql',
  'releases/v20-production/sql/v20261129113110_integration_credential_import.sql',
];
const course='c0ffee00-0000-4000-8000-000000000001';
const template='aaaaaaaa-0000-4000-8000-000000000001';
const teacher='faculty-xlsx-0123456789abcdef';
const png=Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),Buffer.alloc(24,1)]);
const role=id=>({names:access.roles[id].names,description:access.roles[id].description,grants:access.roles[id].grants});

function bundle(mediaId){
  const leader=role('crm_leader');
  return {
    version:1,
    source:{environment:'test',database:'uper_trial_source',collectedAt:'2026-11-29T00:00:00.000Z'},
    courses:[{id:course,revision:2,value:{name:'HSK 1 · New Concept Chinese · 23 × 45 min',price:1150000,active:true,sessions:23,
      maxDiscountBps:0,maxDiscountAmount:null,teaching:{level:'HSK 1'},history:[],updatedAt:'2026-11-28T00:00:00.000Z'}}],
    classes:[{id:'class-import-1',course_id:course,revision:1,state:'published',
      first_lesson_at:'2026-12-07 01:00:00.000000',enrollment_closes_at:'2026-12-05 01:00:00.000000',
      data:{courseId:course,templateId:template,teacherId:teacher,period:'2026-12',batchNumber:1},
      updated_at:'2026-11-28 00:00:00.000000'}],
    settings:[
      {id:'enrollment_rules',value:{revision:1,paymentHours:24,replyHours:48}},
      {id:'enrollment_template:'+template,value:{id:template,courseId:course,name:'Standard Class'}},
      {id:'enrollment_batch:'+createHash('sha256').update(JSON.stringify([template,'2026-12'])).digest('hex'),value:{last:1}},
      {id:'faculty:profile:'+teacher,value:{id:teacher,name:'Teacher',files:{photo:{name:'a.png',type:'image/png',size:png.length}}}},
      {id:'faculty:photo:'+teacher,value:{name:'a.png',type:'image/png',size:png.length,data:png.toString('base64')}},
      {id:'faculty:rate:'+teacher,value:{revision:1,rates:[{amount:100000}]}},
    ],
    roles:[
      {id:'academic_admin',config:role('academic_admin'),enabled:true,revision:1},
      {id:'crm_leader',config:{...leader,grants:{...leader.grants,'crm.dashboard.kpi.manage':'all'}},enabled:true,revision:2},
    ],
    cms:[{name:'trendingPrograms',revision:3,updated_at:'2026-11-28 04:31:53.422741',
      items:[{title:'HSK 1 Online Class',image:`/images/uploads/${mediaId}.webp`}],items_text:null}],
    mail:{config:{name:'Enrollment',enabled:true,sticky:true,transport:'smtp',selectedPool:'pool-1',
      accounts:[{address:'admission@example.com',host:'smtp.example.com',port:465,secret:'',enabled:true,daily:450,
        external:200,monthly:null,rate:200,windowSeconds:100}],
      pools:[{id:'pool-1',name:'Enrollment',enabled:true,members:['admission@example.com']}],members:['admission@example.com']}},
  };
}

test('existing v20 business import: guarded forward, idempotent rerun, reverse and full rollback',{
  skip:!process.env.MYSQL_NATIVE_TEST_ENV && 'Requires authorized isolated MySQL for manual SQL verification',
},async t=>{
  const fixture=await setupNativeTest('business_import');
  const url=new URL(process.env.MYSQL_TRIAL_URL);
  const login={user:decodeURIComponent(url.username),password:decodeURIComponent(url.password)};
  const clientDir=await mkdtemp(join(tmpdir(),'uper-business-import-'));
  let db;
  t.after(async()=>{
    try{await db?.end();await disposeNativeTest(fixture);}
    finally{await rm(clientDir,{recursive:true,force:true});}
  });
  const clientFile=join(clientDir,'client.cnf');
  await writeFile(clientFile,`[client]\nuser=${login.user}\npassword=${login.password}\n`,{mode:0o600});
  db=await mysql.createConnection({socketPath:fixture.socket,database:fixture.name,...login});
  const [schema,delivery,seed,rollback,businessImport,credentialImport]=await Promise.all(paths.map(name=>readFile(new URL('../'+name,import.meta.url),'utf8')));
  const mysqlCli=process.env.MYSQL_BIN_DIRECTORY?join(process.env.MYSQL_BIN_DIRECTORY,'mysql'):'mysql';
  const init=extra=>'SET @uper_expected_database='+mysql.escape(fixture.name)+", @uper_environment='prod', "+
    "@uper_group_mode='live', @uper_personal_mode='live', @uper_mail_mode='disabled', @uper_rollback_confirm='v20-to-v18'"+extra;
  async function run(script,{extra='',fail}={}){
    const routine=script.match(/CREATE PROCEDURE (uper_[a-z0-9_]+)\(\)/)?.[1];
    const result=spawnSync(mysqlCli,['--defaults-file='+clientFile,...loginPathFlags(mysqlCli),'--protocol=SOCKET','--socket='+fixture.socket,
      '--batch','--default-character-set=utf8mb4','--init-command='+init(extra),fixture.name],
      {input:script,encoding:'utf8',timeout:30_000,env:{PATH:process.env.PATH}});
    if(result.error)throw result.error;
    if(!fail){assert.equal(result.status,0,result.stderr);return;}
    assert.notEqual(result.status,0);
    assert.match(result.stderr,fail);
    const [[left]]=await db.query('SELECT COUNT(*) AS n FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=DATABASE() AND ROUTINE_NAME=?',[routine]);
    if(Number(left.n))await db.query('DROP PROCEDURE '+routine);
  }
  const snapshot=async()=>{
    const result=[];
    for(const sql of ['SELECT id,revision,value FROM crm_courses ORDER BY id','SELECT id,value FROM portal_settings ORDER BY id',
      'SELECT id,config,enabled,revision FROM access_roles ORDER BY id','SELECT name,revision,items,items_text FROM cms_collections ORDER BY name',
      'SELECT environment,revision,config FROM enrollment_mail_configuration ORDER BY environment','SELECT * FROM enrollment_classes ORDER BY id'])
      result.push(await db.query(sql).then(([rows])=>rows,error=>{if(error.code!=='ER_NO_SUCH_TABLE')throw error;return null;}));
    return result;
  };

  // Build a production-like v18 database from the shared fixture, as in the rollback test.
  const targetTables=Object.keys(spec.tables);
  await db.query('DROP TABLE '+targetTables.map(name=>mysql.escapeId(name)).join(','));
  await db.query('DELETE FROM trial_schema_versions WHERE version IN (19,20)');
  await db.query('DELETE FROM crm_courses');
  for(const [id,price] of [['hsk-standard-1',1150000],['hsk-standard-2',1200000]])
    await db.query('INSERT INTO crm_courses(id,revision,value) VALUES(?,1,?)',[id,JSON.stringify({name:id,price,active:true,sessions:23,
      maxDiscountBps:0,maxDiscountAmount:null,presetKey:'hsk_standard_v1',updatedAt:'2026-11-03T10:10:26.476Z',
      history:[{id:'system-initialize-'+id,actor:'system',at:'2026-11-03T10:10:26.476Z',before:null,after:{name:id,price}}]})]);
  const mediaId='f'.repeat(64);
  await db.query("INSERT INTO cms_media(id,mime,content,uploaded_by,storage_type,cos_url,object_key,byte_size) VALUES(?, 'image/webp', NULL, 'system-initialization', 'cos', ?, ?, 10)",
    [mediaId,`https://uper-portal-public-20261104191752-1433456541.cos.ap-jakarta.myqcloud.com/cms/${mediaId}.webp`,`cms/${mediaId}.webp`]);
  await db.query("INSERT INTO cms_collections(name,items) VALUES('trendingPrograms','[{\"title\":\"HSK 4A Online Class\"}]') ON DUPLICATE KEY UPDATE items=VALUES(items)");
  // Production v18 holds the built-in roles its old startup created: every role except academic_admin, with crm_leader
  // still lacking the dashboard KPI grant the import adds.
  await db.query("DELETE FROM access_roles");
  for(const id of Object.keys(access.roles).filter(id=>id!=='academic_admin'))
    await db.query('INSERT INTO access_roles(id,config) VALUES(?,?)',[id,JSON.stringify(role(id))]);
  // login_key is generated from login_id in every schema version.
  await db.query(`INSERT INTO crm_users(id,login_id,display_name,password_hash,roles,teams,active,access_revision)
    VALUES('import-check','import-check','Import Check','unused','["sales"]','[]',1,1)`);
  const campaign=systemCampaignDefaults('2020-01-01T00:00:00.000Z').find(row=>row.id==='social-bio');
  campaign.promotionLinks=campaign.promotionLinks.filter(({id})=>!id.startsWith('enroll-'));
  delete campaign.systemManaged;
  await db.query("INSERT INTO trial_campaigns(id,code,config) VALUES('social-bio','social-bio',?) ON DUPLICATE KEY UPDATE config=?",
    [JSON.stringify(campaign),JSON.stringify(campaign)]);
  await db.query("INSERT INTO portal_settings(id,value) VALUES('lark_personal_channel',?) ON DUPLICATE KEY UPDATE value=?",
    ['{"revision":0,"mode":null,"legacy":true}','{"revision":0,"mode":null,"legacy":true}']);
  const v18=await snapshot();

  const {sql:privateInput,digest}=buildBusinessImportSql(bundle(mediaId),fixture.name,'prod');
  const forward=privateInput+businessImport;
  // Before the v20 structure exists the private input already stops on its temporary copies of the v20 tables, ahead of
  // the import's own version gate. Either way nothing is written.
  await run(forward,{extra:", @uper_import_direction='forward'",fail:/Complete the v18 to v20|enrollment_classes' doesn't exist/});
  assert.deepEqual(await snapshot(),v18);
  await run(schema);await run(delivery);await run(seed);
  const upgraded=await snapshot();

  // Wrong target bindings are refused before any write.
  await run(buildBusinessImportSql(bundle(mediaId),'other_database','prod').sql+businessImport,
    {extra:", @uper_import_direction='forward'",fail:incorrectTarget});
  await run(forward,{extra:", @uper_environment='test', @uper_import_direction='forward'",fail:incorrectTarget});
  assert.deepEqual(await snapshot(),upgraded);

  // An edited preset course requires manual review.
  await db.query("UPDATE crm_courses SET revision=2 WHERE id='hsk-standard-2'");
  await run(forward,{extra:", @uper_import_direction='forward'",fail:/edited after initialization/});
  await db.query("UPDATE crm_courses SET revision=1 WHERE id='hsk-standard-2'");
  await db.query(`INSERT INTO crm_facts(id,lead_id,kind,actor,data,created_at) VALUES(UUID(),'lead-x','sale','import-check',
    '{"courseId":"hsk-standard-1"}',UTC_TIMESTAMP(6))`);
  await run(forward,{extra:", @uper_import_direction='forward'",fail:/course is in use/});
  await db.query("DELETE FROM crm_facts WHERE actor='import-check'");
  assert.deepEqual(await snapshot(),upgraded);

  await run(forward,{extra:", @uper_import_direction='forward'"});
  const [[marker]]=await db.query("SELECT value FROM portal_settings WHERE id='business_import_v20_20261129111720'");
  assert.equal(marker.value.digest,digest);
  assert.deepEqual(marker.value.counts,{courses:1,deletedCourses:2,classes:1,settings:6,mediaReferences:1,crmLeaderChanged:true});
  const [courses]=await db.query('SELECT id,revision,value FROM crm_courses ORDER BY id');
  assert.deepEqual(courses.map(c=>[c.id,c.revision,c.value.active]),[[course,2,true]],'the catalog now matches the source');
  const [deletions]=await db.query("SELECT data->>'$.courseId' AS id FROM portal_audit WHERE action='course.delete' ORDER BY id");
  assert.deepEqual(deletions.map(r=>r.id),['hsk-standard-1','hsk-standard-2']);
  const [[leader]]=await db.query("SELECT config,revision FROM access_roles WHERE id='crm_leader'");
  assert.equal(leader.config.grants['crm.dashboard.kpi.manage'],'all');
  const [[mail]]=await db.query("SELECT revision,config FROM enrollment_mail_configuration WHERE environment='prod'");
  assert.equal(mail.revision,1);
  assert.equal(mail.config.delivery.mode,'disabled');
  assert.equal(mail.config.accounts[0].secret,'');
  const imported=await snapshot();

  await run(forward,{extra:", @uper_import_direction='forward'"});
  assert.deepEqual(await snapshot(),imported,'repeating the same input changes nothing');
  const other=bundle(mediaId);other.settings[0].value.paymentHours=12;
  await run(buildBusinessImportSql(other,fixture.name,'prod').sql+businessImport,
    {extra:", @uper_import_direction='forward'",fail:/different business import/});

  // Credentials transferred from another environment fill only empty slots and are reversible.
  const prodKeyring=parseKeyring(JSON.stringify({environment:'prod',active:'v1',keys:{v1:randomBytes(32).toString('hex')}}),'prod');
  const entries=[{kind:'ai',resource:'openai',values:{key:'sk-transfer-test'}},
    {kind:'lark-app',resource:'default',values:{key:'lark-transfer-test'},settings:{appId:'cli_transfer',tenant:'tenant_transfer'}},
    {kind:'smtp',resource:'admission@example.com',values:{password:'smtp-transfer-test'}}];
  const items=entries.map(e=>e.kind+'/'+e.resource);
  const oneTime=generateTransferKeys();
  const opened=decryptEnvelope(oneTime.privateKey,encryptEnvelope(oneTime.publicKey,
    {sourceEnvironment:'test',targetEnvironment:'prod',items,createdAt:'2026-11-29T00:00:00.000Z'},entries));
  const sealed=sealTransfer(opened,prodKeyring,{environment:'prod',database:fixture.name,
    targets:credentialTargets(parseItems(items.join(',')),bundle(mediaId).mail.config.accounts),
    larkCallback:'https://uperedu.com/api/crm/lark/callback'});
  const credentials=sealed.sql+credentialImport;
  const credentialRows=async()=>(await db.query("SELECT kind,resource,state FROM integration_credentials ORDER BY kind,resource"))[0];
  await db.query("INSERT INTO integration_credentials(environment,kind,resource,state) VALUES('prod','ai','openai',?)",
    [JSON.stringify({revision:2,managed:true,active:{id:'x',target:'y',sealed:'z',createdAt:'now'}})]);
  await run(credentials,{extra:", @uper_credential_direction='forward'",fail:/already configured/});
  await db.query("UPDATE integration_credentials SET state=JSON_OBJECT('revision',0) WHERE kind='ai'");
  await run(credentials,{extra:", @uper_credential_direction='forward'"});
  const transferred=await credentialRows();
  assert.deepEqual(transferred.map(r=>r.kind+'/'+r.resource).sort(),[...items].sort());
  for(const row of transferred){
    const entry=entries.find(e=>e.kind===row.kind&&e.resource===row.resource);
    const {id,target,sealed:cipher}=row.state.active;
    assert.deepEqual(openCredential(prodKeyring,{environment:'prod',type:row.kind,resource:row.resource},id,target,cipher),entry.values);
  }
  const [[larkSetting]]=await db.query("SELECT value FROM portal_settings WHERE id='lark_application:prod'");
  assert.deepEqual(larkSetting.value,{appId:'cli_transfer',tenant:'tenant_transfer',callback:'https://uperedu.com/api/crm/lark/callback',revision:1});
  await run(credentials,{extra:", @uper_credential_direction='forward'"});
  assert.deepEqual(await credentialRows(),transferred,'repeating the credential import changes nothing');
  // Credentials are reversed before the business import and any v20 -> v18 rollback.
  await run(credentials,{extra:", @uper_credential_direction='reverse'"});
  assert.deepEqual(await credentialRows(),[]);
  assert.equal((await db.query("SELECT COUNT(*) AS n FROM portal_settings WHERE id IN ('lark_application:prod','credential_import_20261129113110')"))[0][0].n,0);

  // Reverse refuses once enrollment business data or academic assignments exist.
  const reverse=", @uper_import_direction='reverse'";
  await db.query(`UPDATE crm_users SET roles='["sales","academic_admin"]' WHERE id='import-check'`);
  await run(forward,{extra:reverse,fail:/reverse is not allowed/});
  await db.query(`UPDATE crm_users SET roles='["sales"]' WHERE id='import-check'`);
  await db.query("UPDATE enrollment_classes SET revision=revision+1");
  await run(forward,{extra:reverse,fail:/Imported classes changed/});
  await db.query("UPDATE enrollment_classes SET revision=revision-1");
  assert.deepEqual(await snapshot(),imported);

  await run(forward,{extra:reverse});
  assert.deepEqual(await snapshot(),upgraded,'reverse restores the pre-import state');
  await run(forward,{extra:reverse});
  assert.deepEqual(await snapshot(),upgraded,'repeating reverse changes nothing');

  // After reversing the import, the reviewed v20 -> v18 rollback is still possible.
  await run(rollback);
  assert.deepEqual(await snapshot().then(rows=>rows.slice(0,4)),v18.slice(0,4));
});

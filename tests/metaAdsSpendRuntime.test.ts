import assert from 'node:assert/strict';
import test from 'node:test';
import {metaSpendRuntimeTarget,startMetaSpendSync} from '../server/portal/metaAdsSpendRuntime.ts';
import {companyOrigin,productionOrigin} from '../server/companyTrial.ts';
const company:NodeJS.ProcessEnv={PORTAL_ENV:'test',PORTAL_DEPLOYMENT:'company-trial',NODE_ENV:'production',APP_ENV:'production',TRIAL_DATASET:'synthetic',PLATFORM_MODE:'local',PORTAL_DATABASE_DRIVER:'mysql',APP_URL:companyOrigin,PORTAL_PUBLIC_ORIGIN:companyOrigin,ACCESS_TRUSTED_PROXIES:'172.20.0.10',TRIAL_FRONTEND_DIRECTORY:'/app/web',MYSQL_CA_PEM:'placeholder',MYSQL_TRIAL_URL:'mysql://test:synthetic@mysql/uper_trial_rebuild',PORT:'8080'};
const production:NodeJS.ProcessEnv={...company,PORTAL_ENV:'prod',PORTAL_DEPLOYMENT:'production',PORTAL_PRODUCTION_READY:'true',APP_URL:productionOrigin,PORTAL_PUBLIC_ORIGIN:productionOrigin,ACCESS_ALLOWED_ORIGINS:productionOrigin,MYSQL_TLS_MODE:'disabled',MYSQL_TRIAL_URL:'mysql://test:synthetic@10.20.0.9/prod_uper_trial_home'};
const local:NodeJS.ProcessEnv={PORTAL_ENV:'dev',PORT:'3000',TRIAL_DATASET:'local-crm',PORTAL_LOCAL_CUTOVER:'true',MYSQL_TRIAL_SOCKET:'/private/tmp/uper-crm-mysql-local3000.sock',MYSQL_TRIAL_URL:'mysql://test:synthetic@localhost/uper_local_crm'};
test('Meta sync explicitly supports production, company test and local, with separate environment/database targets',()=>{
 assert.deepEqual(metaSpendRuntimeTarget(production),{environment:'prod',database:'prod_uper_trial_home'});
 assert.deepEqual(metaSpendRuntimeTarget(company),{environment:'test',database:'uper_trial_rebuild'});
 assert.deepEqual(metaSpendRuntimeTarget(local),{environment:'dev',database:'uper_local_crm'});
 const windows={...local,APP_ENV:'local',PORTAL_DEPLOYMENT:'local-dev',MYSQL_TRIAL_SOCKET:undefined,MYSQL_TRIAL_URL:'mysql://test:synthetic@127.0.0.1/uper_local_crm'};
 assert.deepEqual(metaSpendRuntimeTarget(windows,'win32'),{environment:'dev',database:'uper_local_crm'});
 assert.deepEqual(metaSpendRuntimeTarget({...windows,MYSQL_TRIAL_URL:'mysql://test:synthetic@127.0.0.1:33306/uper_local_crm'},'darwin'),{environment:'dev',database:'uper_local_crm'});
});
test('Meta sync rejects ungated production, rehearsal, remote development, invalid transport and wrong database targets',()=>{
 for(const env of [
  {...company,PORTAL_ENV:'prod'}, {...company,PORTAL_DEPLOYMENT:'production'},
  {...production,PORTAL_DEPLOYMENT:'local-crm'}, {...production,PORTAL_PRODUCTION_READY:'false'},
  {...production,PORTAL_MIGRATION_REHEARSAL:'true'}, {...production,APP_URL:companyOrigin},
  {...production,ACCESS_TRUSTED_PROXIES:'0.0.0.0/0'}, {...production,PORTAL_ENROLLMENT_SIMULATION_DATABASE:'prod_uper_trial_home'},
  {...production,MYSQL_TRIAL_URL:'mysql://test:synthetic@10.20.0.9/uper_trial_rebuild'},
  {...production,MYSQL_TRIAL_URL:'mysql://test:synthetic@127.0.0.1/uper_trial_crm_prod_20261129131559'},
  {...company,PORTAL_ENROLLMENT_SIMULATION_DATABASE:'uper_trial_rebuild'},
  {...company,PORTAL_MIGRATION_REHEARSAL:'true'}, {...company,PORTAL_FAULT_TEST:'true'},
  {...company,MYSQL_TRIAL_URL:'mysql://test:synthetic@mysql/uper_local_crm'},
  {...company,MYSQL_TRIAL_URL:'mysql://test:synthetic@mysql/prod_uper_trial_home'},
  {...company,MYSQL_TRIAL_URL:'mysql://test:synthetic@mysql/%ZZ'},
  {...company,ACCESS_TRUSTED_PROXIES:'0.0.0.0/0'}, {...company,APP_URL:'https://other.invalid'},
  {...local,PORT:'3001'}, {...local,PORTAL_DEPLOYMENT:'remote-dev'},
  {...local,MYSQL_TRIAL_URL:'mysql://test:synthetic@localhost/uper_trial_rebuild'},
  {},
 ])assert.equal(metaSpendRuntimeTarget(env),null);
});
test('company Meta timer registers only a deferred minute tick, never a startup provider request or database write',async t=>{
 const old=process.env;process.env={...company};t.after(()=>{process.env=old;});
 let unref=0,cleared=0,registered=0;
 const timer={unref(){unref++;}};
 t.mock.method(globalThis,'setInterval',(_tick:()=>void,ms:number)=>{assert.equal(ms,60000);registered++;return timer;});
 t.mock.method(globalThis,'clearInterval',(value:unknown)=>{assert.equal(value,timer);cleared++;});
 const runtime=startMetaSpendSync();assert.ok(runtime);assert.equal(registered,1);assert.equal(unref,1);
 await runtime.stop();assert.equal(cleared,1);
 process.env={...company,PORTAL_ENV:'prod'};assert.equal(startMetaSpendSync(),null);assert.equal(registered,1);
 process.env={...production};const prodRuntime=startMetaSpendSync();assert.ok(prodRuntime);assert.equal(registered,2);
 await prodRuntime.stop();assert.equal(cleared,2);
});

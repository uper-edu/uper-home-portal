import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {localAcceptanceConfiguration} from '../server/localAcceptance.mjs';
import {portalWorkerEnabled} from '../server/environment.mjs';
import {enrollmentServicePolicy} from '../server/portal/enrollmentRuntime.ts';
import {enrollmentSimulation} from '../server/portal/enrollmentSimulation.ts';
import {publicOrigins,companyConfiguration} from '../server/companyTrial.ts';
import {portalPublicOrigin} from '../server/portal/enrollmentEmail.ts';

const fixture=(mailbox=tmpdir())=>({PORTAL_DEPLOYMENT:'local-acceptance',PORTAL_ENV:'test',APP_ENV:'local',TRIAL_DATASET:'synthetic',
  PLATFORM_MODE:'local',PORTAL_DATABASE_DRIVER:'mysql',PORT:'3100',APP_URL:'http://localhost:3100',PORTAL_PUBLIC_ORIGIN:'http://localhost:3100',
  MYSQL_TRIAL_URL:'mysql://synthetic:temporary@localhost/uper_trial_capi_acceptance_20261203071737',
  PORTAL_ENROLLMENT_SIMULATION_DATABASE:'uper_trial_capi_acceptance_20261203071737',PORTAL_ENROLLMENT_SIMULATION_MAILBOX:mailbox});
test('isolated acceptance requires a separate synthetic database and loopback application identity',()=>{
  assert.equal(localAcceptanceConfiguration({}),null);
  assert.equal(localAcceptanceConfiguration(fixture())?.port,3100);
  for(const [key,value]of Object.entries({PORTAL_ENV:'prod',APP_ENV:'production',TRIAL_DATASET:'local-crm',PLATFORM_MODE:'mock',
    PORTAL_DATABASE_DRIVER:'other',PORT:'3000',APP_URL:'https://uperedu.com',PORTAL_PUBLIC_ORIGIN:'http://elsewhere.invalid',
    MYSQL_TRIAL_URL:'mysql://synthetic:temporary@remote.invalid/uper_local_crm',PORTAL_ENROLLMENT_SIMULATION_DATABASE:'uper_local_crm',PORTAL_ENROLLMENT_SIMULATION_MAILBOX:'relative'}))
    assert.throws(()=>localAcceptanceConfiguration({...fixture(),[key]:value}),key);
  for(const port of ['4000','NaN','80'])assert.throws(()=>localAcceptanceConfiguration({...fixture(),PORT:port}));
});
test('isolated servicing uses private simulation mail and the normal worker, honoring recovery maintenance',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'uper-acceptance-mail-'));
  try{
    const env=fixture(directory);
    assert.equal(portalWorkerEnabled(env),true);assert.equal(portalWorkerEnabled({...env,ACCESS_RECOVERY_MAINTENANCE:'true'}),false);
    assert.deepEqual(publicOrigins(env),['http://localhost:3100','http://127.0.0.1:3100']);
    assert.equal(portalPublicOrigin(env),'http://localhost:3100');assert.equal(companyConfiguration(env),null);
    assert.deepEqual(enrollmentServicePolicy(env,'simulation'),{simulation:true,servicing:true,maintenance:false});
    const mailbox=enrollmentSimulation(env);assert.ok(mailbox);
    await mailbox.deliver('fixture','fictional@example.com','123456',{subject:'Fictional code',html:'<p>123456</p>',text:'123456',language:'zh'});
    assert.equal(JSON.parse(await readFile(join(directory,'fixture.json'),'utf8')).code,'123456');
    assert.equal(enrollmentSimulation({...env,PORTAL_DEPLOYMENT:'unapproved'}),null);
  }finally{await rm(directory,{recursive:true,force:true});}
});
test('isolated acceptance cannot enable SMTP even when the database requests real mail',async()=>{
  await import('./helpers/mockPortalDatabase.mjs');
  const {enrollmentMailReadiness}=await import('../server/portal/enrollmentMail.ts');
  const env=fixture(),original=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
  Object.assign(process.env,env);
  let credentialReads=0;
  try{
    const client={query:async(sql:string)=>{
      if(sql.includes('integration_credentials'))credentialReads++;
      assert.ok(sql.startsWith('SELECT revision,config'));
      return {rows:[{revision:1,config:{enabled:true,delivery:{mode:'smtp',generation:'fictional'},accounts:[],pools:[]}}]};
    }};
    const state=await enrollmentMailReadiness(client);
    assert.equal(state.mode,'smtp');
    assert.equal(await state.smtpReady(),false);
    assert.equal(credentialReads,0);
  }finally{
    for(const[key,value]of Object.entries(original))if(value===undefined)delete process.env[key];else process.env[key]=value;
  }
});

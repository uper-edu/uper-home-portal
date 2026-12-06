import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import os from 'node:os';
import {randomBytes} from 'node:crypto';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {inspectSnapshots, ipSummary, matchingSummary, runtimeSummary, validatedScope} from '../docs/operations/production-8d030acd/ip-readonly.mjs';
import {sealCredential, openCredential} from '../server/portal/integrationCredentialCrypto.ts';

// Fictional fixtures only; no real database, credentials or production records.
// No network, database, environment mutation, runtime keyring read or application startup.
const ORDER_ID='00000000-0000-4000-8000-000000000001',CUSTOMER_ID='00000000-0000-4000-8000-000000000002';
const fakeCwd=path.join(os.tmpdir(),'uper-ip-audit-not-a-runtime');
test('manual production audit: scoped read-only queries, redaction, crypto and CLI refusal', async()=>{
const scope={environment:'prod',type:'meta-capi-data',resource:'default'};
const keyring={active:'ephemeral',keys:new Map([['ephemeral',randomBytes(32)]])};
const touchId='c761fbb4-9ba0-45be-96c9-54938bab37ef',eventId='e'.repeat(64);
const sensitive={clientIp:'203.0.113.28',userAgent:'SYNTHETIC-PRIVATE-USER-AGENT',em:'a'.repeat(64),ph:'b'.repeat(64),external_id:'c'.repeat(64),fbp:'fb.1.1796500000000.12345678',fbc:'fb.1.1796500000000.SYNTHETIC_CLICK',capturedAt:'2026-12-05T00:00:00Z'};
const sealed=sealCredential(keyring,scope,touchId,'v1',sensitive);
assert.deepEqual(openCredential(keyring,scope,touchId,'v1',sealed),sensitive);
assert.equal(ipSummary('10.1.2.3').passesCurrentAppFilter,false);
assert.equal(ipSummary('203.0.113.28:443').classification,'invalid_format');
assert.equal(ipSummary('::ffff:203.0.113.28').version,4);
assert.equal(ipSummary('2001:db8::7').passesCurrentAppFilter,true);
assert.equal(ipSummary('fe80::7').passesCurrentAppFilter,false);
assert.equal(ipSummary(undefined).present,false);
assert.equal(matchingSummary(sensitive).emailHashPresent,true);
assert.throws(()=>runtimeSummary({PORTAL_ENV:'test',PORTAL_DEPLOYMENT:'company-trial'},fakeCwd),/NOT_PRODUCTION/);
const runtime=runtimeSummary({PORTAL_ENV:'prod',PORTAL_DEPLOYMENT:'production',MYSQL_TRIAL_URL:'mysql://synthetic:PRIVATE_FAKE_PASSWORD@10.0.0.1/prod_uper_trial_synthetic',ACCESS_TRUSTED_PROXIES:'10.0.0.2,all,192.168.0.2'},fakeCwd);
assert(!JSON.stringify(runtime).includes('PRIVATE_FAKE_PASSWORD'));
assert.equal(runtime.trustedProxyPeers[1].address,'[non-private-or-invalid-value-hidden]');
let wrongCustomer=false,corrupt=false;
const statements=[];
const eventPayload={event:JSON.stringify({user_data:{em:sensitive.em,ph:sensitive.ph,client_ip_address:sensitive.clientIp,client_user_agent:sensitive.userAgent,fbc:sensitive.fbc,fbp:sensitive.fbp,external_id:sensitive.external_id}})};
const queued=sealCredential(keyring,scope,eventId,'v1',eventPayload);
const connection={execute:async(sql,parameters)=>{
  assert(sql.startsWith('SELECT '));assert(!/FOR UPDATE|FOR SHARE|INTO OUTFILE|INTO DUMPFILE/i.test(sql));statements.push(sql);
  if(sql.includes('FROM enrollment_orders ')){assert.equal(parameters[0],ORDER_ID);return [[{id:ORDER_ID,state:'proof_review',created_at:'2026-12-05 00:00:00'}]];}
  if(sql.includes('FROM enrollment_customer_records '))return [[{lead_id:wrongCustomer?'other-record':CUSTOMER_ID}]];
  if(sql.includes('FROM meta_conversion_touches '))return [[{id:touchId,payload:corrupt?'invalid':sealed,created_at:'2026-12-05 00:00:00',updated_at:'2026-12-05 00:00:00'}]];
  if(sql.includes('FROM meta_conversion_events '))return [[{id:'f'.repeat(64),event_name:'InitiateCheckout',state:'accepted',attempts:1,dataset_id:'1137126925705823',occurred_at:'2026-12-05 00:00:00',payload:null},{id:eventId,event_name:'Purchase',state:'pending',attempts:0,dataset_id:'1137126925705823',occurred_at:'2026-12-05 00:00:00',payload:queued}]];
  throw Error('Unexpected SQL');
}};
const decrypt=(id,payload)=>openCredential(keyring,scope,id,'v1',payload);
const report=await inspectSnapshots({connection,decrypt,orderId:ORDER_ID,customerId:CUSTOMER_ID});
assert.equal(report.snapshots.length,2);assert.equal(report.events[0].matchingUnavailableReason,'accepted_event_payload_removed_by_design');
assert.equal(report.events[1].matching.ip.passesCurrentAppFilter,true);
const output=JSON.stringify(report);for(const [k,v]of Object.entries(sensitive))if(k!=='capturedAt')assert(!output.includes(v),'No matching values may leave the script');
assert(!output.includes(sealed));assert(!output.includes(queued));
wrongCustomer=true;await assert.rejects(inspectSnapshots({connection,decrypt,orderId:ORDER_ID,customerId:CUSTOMER_ID}),/CUSTOMER_LINK_CHANGED/);
wrongCustomer=false;corrupt=true;await assert.rejects(inspectSnapshots({connection,decrypt,orderId:ORDER_ID,customerId:CUSTOMER_ID}),/SNAPSHOT_DECRYPT_FAILED/);
const helper=fs.readFileSync(new URL('../docs/operations/production-8d030acd/ip-readonly.mjs',import.meta.url),'utf8');
const fakeEnv={PATH:process.env.PATH,PORTAL_ENV:'dev',PORTAL_DEPLOYMENT:'local-dev',MYSQL_TRIAL_URL:'mysql://fake:PRIVATE_FAKE_PASSWORD@127.0.0.1/prod_uper_trial_synthetic'};
const refused=spawnSync(process.execPath,['--input-type=module','-','runtime'],{input:helper,encoding:'utf8',env:fakeEnv});
assert.equal(refused.status,1);assert.equal(JSON.parse(refused.stdout).stopCode,'NOT_PRODUCTION_RUNTIME_STOP');
assert(!refused.stdout.includes('PRIVATE_FAKE_PASSWORD'));
const fakeProd={...fakeEnv,PORTAL_ENV:'prod',PORTAL_DEPLOYMENT:'production',PORTAL_CREDENTIAL_KEYRING_FILE:'/PRIVATE_KEY_PATH_DO_NOT_PRINT',ACCESS_TRUSTED_PROXIES:'10.0.0.2'};
const inspected=spawnSync(process.execPath,['--input-type=module','-','runtime'],{input:helper,encoding:'utf8',env:fakeProd});
assert.equal(inspected.status,0);assert.equal(JSON.parse(inspected.stdout).status,'complete');
assert(!inspected.stdout.includes('PRIVATE_KEY_PATH_DO_NOT_PRINT'));assert(!inspected.stdout.includes('PRIVATE_FAKE_PASSWORD'));
const refusedDb=spawnSync(process.execPath,['--input-type=module','-','snapshot','wrong_database',ORDER_ID,CUSTOMER_ID],{input:helper,encoding:'utf8',env:fakeProd});
assert.equal(refusedDb.status,1);assert.equal(JSON.parse(refusedDb.stdout).stopCode,'EXPLICIT_DATABASE_CONFIRMATION_MISMATCH_STOP');
assert.equal(statements.length > 0,true);
});

test('manual production audit rejects missing or malformed scope before any query',async()=>{
  let calls=0;
  const connection={execute:async()=>{calls++;throw Error('Must not query');}};
  for(const [orderId,customerId] of [[undefined,undefined],['all',CUSTOMER_ID],[ORDER_ID,"x' OR 1=1 --"]]){
    assert.throws(()=>validatedScope(orderId,customerId),/EXPLICIT_ORDER_AND_CUSTOMER_UUID_REQUIRED/);
    await assert.rejects(inspectSnapshots({connection,decrypt:()=>{},orderId,customerId}),/EXPLICIT_ORDER_AND_CUSTOMER_UUID_REQUIRED/);
  }
  assert.equal(calls,0);
  assert.deepEqual(validatedScope(ORDER_ID,CUSTOMER_ID),{orderId:ORDER_ID,customerId:CUSTOMER_ID});
});

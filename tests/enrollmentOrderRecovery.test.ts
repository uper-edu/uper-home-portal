import test,{before,after} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {createOrderRecoveryToken,readOrderRecoveryToken,recoverEnrollmentOrder,orderRecoveryPath} from '../server/portal/enrollmentOrderRecovery.ts';
import {enrollmentRecoveryDestination} from '../src/utils/enrollmentOrderRecovery.ts';import {createHash} from 'node:crypto';
const saved={env:process.env.PORTAL_ENV,ring:process.env.PORTAL_CREDENTIAL_KEYRING_FILE},id='12345678-1234-1234-1234-123456789abc';let dir:string;
before(()=>{dir=mkdtempSync(join(tmpdir(),'uper-order-access-'));const file=join(dir,'ring.json');writeFileSync(file,JSON.stringify({environment:'test',active:'fixture',keys:{fixture:'b'.repeat(64)}}),{mode:0o600});process.env.PORTAL_ENV='test';process.env.PORTAL_CREDENTIAL_KEYRING_FILE=file;});
after(()=>{for(const[k,v]of[['PORTAL_ENV',saved.env],['PORTAL_CREDENTIAL_KEYRING_FILE',saved.ring]])if(v===undefined)delete process.env[k!];else process.env[k!]=v;rmSync(dir,{recursive:true,force:true});});
test('recovery capability is encrypted, private, order/environment bound, expires after seven days without sliding refresh',()=>{
 const at=Date.now(),token=createOrderRecoveryToken(id,'PERSON@example.com',true,'','',at)!;assert(token);assert(!token.includes('PERSON'));const v=readOrderRecoveryToken(id,token,at);assert.equal(v.recipient,createHash('sha256').update('person@example.com').digest('hex'));assert.equal(Number(v.expires),at+7*86400000);assert.equal(readOrderRecoveryToken(id,token,at+86400000).expires,v.expires);
 for(const[other,value,time]of[[id,token,at+7*86400000],['12345678-1234-1234-1234-123456789abd',token,at],[id,token+'corrupt',at],[id,'',at]]as const)assert.throws(()=>readOrderRecoveryToken(other,value,time),/enrollment_access_link_invalid/);
 process.env.PORTAL_ENV='dev';assert.throws(()=>readOrderRecoveryToken(id,token,at),/enrollment_access_link_invalid/);process.env.PORTAL_ENV='test';
 const link=orderRecoveryPath(id,'en',token);assert.equal(new URL(link,'https://uperedu.com').searchParams.has('token'),false);assert.match(link,/#token=/);
 const refund=new URL(orderRecoveryPath(id,'zh',token,false,{payment:false,view:'refund'}),'https://uperedu.com');assert.equal(refund.searchParams.get('next'),'details');assert.equal(refund.searchParams.get('view'),'refund');
});
test('old payment email follows current facts and cannot prompt duplicate payment or bypass cancelled/expired states',()=>{
 const destination=(status:string,action:string,awaitingVerification=false)=>enrollmentRecoveryDestination(id,'en',{status,payment:{action,awaitingVerification}},true);
 assert.match(destination('awaiting_payment','transfer'),/^\/enrollment\/payment/);assert.match(destination('partial','top_up'),/^\/enrollment\/payment/);
 for(const status of ['paid','proof_review','expired','ended','refunded','refunding','recovered'])assert.match(destination(status,'transfer'),/^\/enrollment\/mine/);
 assert.match(destination('partial','top_up',true),/^\/enrollment\/mine/);assert.match(destination('awaiting_payment','none'),/^\/enrollment\/mine/);
 assert.match(enrollmentRecoveryDestination(id,'id',{status:'awaiting_payment',payment:{action:'transfer'}},false),/^\/enrollment\/mine/);
 assert.equal(new URL(enrollmentRecoveryDestination(id,'zh',{status:'paid'},false,'refund'),'https://uperedu.com').searchParams.get('view'),'refund');
});
test('explicit recovery grants only one order; it creates no email session, customer, opportunity or conversion',async()=>{
 const token=createOrderRecoveryToken(id,'person@example.com',true)!,writes:string[]=[];let email='person@example.com';const c={async query(sql:string,p:unknown[]=[]){
  if(sql.startsWith('SELECT value FROM portal_settings'))return {rows:[]};
  if(sql.startsWith('SELECT o.*,b.state'))return {rows:[{id,email,state:'awaiting_payment',class_state:'published',price:100000,received:0,before_due:1}]};
  if(sql.startsWith('WITH picked'))return {rows:[]};
  if(sql.startsWith('SELECT expires_at FROM visitor_sessions'))return {rows:[{expires_at:new Date(Date.now()+86400000)}]};
  if(sql.startsWith('INSERT INTO enrollment_guest_order_access')){assert.equal(p[1],id);writes.push(sql);return {rows:[]};}
  if(sql.startsWith('INSERT INTO portal_audit')){writes.push(sql);return {rows:[]};}
  throw Error('Unexpected write or read '+sql);
 }};
 const result=await recoverEnrollmentOrder(c,'fictional-visitor',{orderId:id,token,language:'en'});assert.match(result.destination,/^\/enrollment\/payment/);await recoverEnrollmentOrder(c,'fictional-visitor',{orderId:id,token,language:'en'});assert.equal(writes.length,4);assert(writes.every(sql=>sql.includes('enrollment_guest_order_access')||sql.includes('portal_audit')));
 email='changed@example.com';await assert.rejects(recoverEnrollmentOrder(c,'other',{orderId:id,token}),/enrollment_access_link_invalid/);assert.equal(writes.length,4);
});

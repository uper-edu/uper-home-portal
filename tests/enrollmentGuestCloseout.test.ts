import assert from 'node:assert/strict';
import test,{before,after} from 'node:test';
const previousEnvironment=process.env.PORTAL_ENV;
before(()=>{process.env.PORTAL_ENV='test';});
after(()=>{if(previousEnvironment===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=previousEnvironment;});
import {stubModules} from './helpers/moduleStubs.mjs';
const hook=stubModules([['/cloud/mysql/runtime.mjs',`const fail=()=>{throw Error('Review fixture must never open a database');};export const nativePool={},pool={},initialize=fail,connection=fail,tx=fail,event=fail,id=fail;`]]);
const {mountEnrollmentCrm}=await import('../server/portal/enrollmentCrm.ts');
const {guestOrderEmail}=await import('../server/portal/enrollmentGuestAccess.ts');
const {enrollmentQuote,requireEnrollmentQuote}=await import('../server/portal/enrollmentQuote.ts');
const {applyGuestEmailProof}=await import('../server/portal/enrollmentEmailProof.ts');
const {submittedWithoutOrder,emailCodePending}=await import('../src/utils/enrollmentSubmissionState.ts');
hook.deregister();

test('an active guest opportunity can be selected without OTP, while identity and employee restrictions remain',async()=>{
 for(const entry of [{pending:false,guest:true,identity:false,permission:true,want:1},{pending:true,guest:true,identity:false,permission:true,want:1},{pending:true,guest:false,identity:false,permission:true,want:0},{pending:true,guest:true,identity:true,permission:true,want:0},{pending:false,guest:true,identity:false,permission:false,want:0}]){
  const profile={id:'contact',fullName:'Fictional',owner:'sales',enrollmentEmailPending:entry.pending,enrollmentGuestSubmission:entry.guest,identityLifecycle:entry.identity?'pending':'independent'};
  const db={query:async(sql:string)=>{if(sql==='SELECT id,profile FROM portal_leads WHERE id=:p1')return {rows:[{id:'contact',profile}]};if(sql.startsWith('SELECT o.* FROM enrollment_opportunities'))return{rows:[{id:'opportunity',level:'HSK 1',sales_stage:'progress:unreached',revision:0}]};if(sql.startsWith('SELECT r.kind,r.record_id,'))return{rows:[]};throw Error('Unexpected fixture SQL: '+sql);}};
  const routes=new Map(),app={get:(p:string,fn:unknown)=>routes.set(p,fn),post:()=>{}} as any;
  mountEnrollmentCrm(app,{wrap:fn=>fn,staff:async()=>({id:'sales',teams:['sales'],scope:'all',permissions:['crm.read',...(entry.permission?['crm.followup']:[])]}),transact:fn=>fn(db),saveProgress:async()=>{},servicing:true});
  let result:any;await routes.get('/api/crm/leads/:id/enrollment-opportunities')({params:{id:'contact'},query:{}},{set(){return this;},json(v:any){result=v;}});
  assert.equal(result.opportunities.length,entry.want);
 }
});

test('another verified mailbox cannot mask the specifically granted guest order',async()=>{
 const visitor='a'.repeat(64),session='b'.repeat(64),request={headers:{cookie:`uper_visitor=${visitor}; uper_enrollment_session=v2.${session}`},params:{id:'01234567-89ab-4cde-8fab-0123456789ab'},get:()=>undefined} as any;
 const db={query:async(sql:string)=>({rows:[{email:sql.includes('FROM enrollment_email_sessions')?'a@example.invalid':'b@example.invalid'}]})};
 assert.deepEqual(await guestOrderEmail(db,request),{email:'b@example.invalid',verified:false});
 const unrelated={query:async(sql:string)=>({rows:sql.includes('enrollment_guest_order_access')?[]:[{email:sql.includes('FROM enrollment_email_sessions')?'a@example.invalid':'b@example.invalid'}]})};
 await assert.rejects(guestOrderEmail(unrelated,request),/enrollment_order_not_found/);
});

test('changed tuition or class terms require fresh confirmation; unchanged accepted terms can book',()=>{
 const original={id:'class',data:{price:920000,firstLesson:'2030-01-01',schedule:'Sat 15:00',timeZone:'Asia/Jakarta',minutes:45,sessions:23}};
 const intent={data:{quote:{acceptedVersion:enrollmentQuote(original).version}}};
 assert.doesNotThrow(()=>requireEnrollmentQuote(intent,original));
 for(const data of [{...original.data,price:1000000},{...original.data,price:800000},{...original.data,schedule:'Sun 16:00'}])assert.throws(()=>requireEnrollmentQuote(intent,{...original,data}),/enrollment_quote_changed/);
 assert.throws(()=>requireEnrollmentQuote({data:{}},original),/enrollment_quote_changed/);
});

test('normal unverified guests and existing-order duplicate attempts do not fabricate bottlenecks',()=>{
 assert.equal(emailCodePending({attempts:0,mailState:'not_requested',orderId:'paid'}),false);
 assert.equal(emailCodePending({attempts:2,mailState:'accepted',verifiedAt:null}),true);
 assert.equal(submittedWithoutOrder({orderIssue:'enrollment_already_has_seat'}),false);
 assert.equal(submittedWithoutOrder({orderId:'paid',paidKnown:true}),false);
 assert.equal(submittedWithoutOrder({orderIssue:'enrollment_class_full'}),true);
 assert.equal(submittedWithoutOrder({orderOutcomeState:'unknown'}),true);
});

test('cross-device proof links only the specifically authorized order and never qualifies or merges a customer',async()=>{
 const profile={id:'contact',email:'a@example.invalid',owner:'existing-owner',identityLifecycle:'pending',enrollmentGuestSubmission:true,enrollmentEmailPending:true},writes:any[]=[];
 const db={query:async(sql:string,args?:unknown[])=>{
  if(sql.startsWith('SELECT i.id,i.lead_id')){assert.deepEqual(args?.slice(2),[null,'authorized-order',null]);return{rows:[{id:'intent',lead_id:'contact',customer_id:'contact-record',data:{}}]};}
  if(sql==='SELECT id,profile FROM portal_leads WHERE id=:p1')return{rows:[{id:'contact',profile}]};
  writes.push({sql,args});return{rows:[]};
 }};
 await applyGuestEmailProof(db,'a@example.invalid',{orderId:'authorized-order',method:'valid_session'});
 const updated=writes.find(x=>x.sql.startsWith('UPDATE portal_leads')).args[1];
 assert.equal(updated.identityLifecycle,'pending');assert.equal(updated.owner,'existing-owner');assert.equal(updated.enrollmentEmailVerified,true);
 assert(writes.every(x=>x.sql.startsWith('UPDATE portal_leads')||x.sql.startsWith('UPDATE enrollment_application_intents')));
});

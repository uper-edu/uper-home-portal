import test,{before,after} from 'node:test';import assert from 'node:assert/strict';
import {activeLearnerOrder} from '../server/portal/enrollmentLearners.ts';
import {requireExistingOrderAccess} from '../server/portal/enrollmentGuestAccess.ts';
const previousEnvironment=process.env.PORTAL_ENV;before(()=>{process.env.PORTAL_ENV='test';});after(()=>{if(previousEnvironment===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=previousEnvironment;});
const order='01234567-89ab-4cde-8fab-0123456789ab',owner='owner@example.invalid',other='other@example.invalid',visitor='a'.repeat(64),token='b'.repeat(64);
function request(cookie=''){return {headers:{cookie},params:{},get:(_name:string)=>undefined} as any;}
function db(email?:string,guest?:string){const calls:string[]=[];return {calls,async query(sql:string){calls.push(sql);assert.match(sql,/^SELECT /,'authorization must never create an old-order grant');return {rows:sql.includes('FROM enrollment_email_sessions')?(email?[{email}]:[]):guest?[{email:guest}]:[]};}};}
test('an old order without access is a lookup conflict, not a new-booking OTP requirement',async()=>{const c=db();await assert.rejects(requireExistingOrderAccess(c,request(),order,owner),e=>e instanceof Error&&e.message==='enrollment_already_has_seat'&&(e as any).status===409);assert.equal(c.calls.length,0);});
test('a verified session for the exact order email can continue the earlier order',async()=>{await requireExistingOrderAccess(db(owner),request('uper_enrollment_session=v2.'+token+'; uper_visitor='+visitor),order,owner);});
test('verifying another email does not authorize a matching order for somebody else',async()=>{await assert.rejects(requireExistingOrderAccess(db(other),request('uper_enrollment_session=v2.'+token+'; uper_visitor='+visitor),order,owner),/enrollment_already_has_seat/);});
test('an existing visitor-bound grant continues without verifying the email',async()=>{await requireExistingOrderAccess(db(undefined,owner),request('uper_visitor='+visitor),order,owner);});
test('the visitor grant remains valid even if the browser also has another email session',async()=>{await requireExistingOrderAccess(db(other,owner),request('uper_enrollment_session=v2.'+token+'; uper_visitor='+visitor),order,owner);});
test('database failures are not misclassified as an existing-order lookup',async()=>{const failure=Error('fixture database failure');await assert.rejects(requireExistingOrderAccess({query:async()=>{throw failure;}},request('uper_visitor='+visitor),order,owner),e=>e===failure);});

test('shared parent email does not block a different learner in the same class',async()=>{const c={query:async(_sql:string,args?:unknown[])=>{assert.deepEqual(args,['class',owner]);return{rows:[{id:'earlier',data:{name:'Learner A'}}]};}};assert.equal(await activeLearnerOrder(c,'class',owner,'Learner B'),undefined);});
test('the same learner name remains a duplicate even when a contact is submitting for another person',async()=>{const prior={id:'earlier',data:{name:'Learner A'}},c={query:async()=>({rows:[prior]})};assert.equal((await activeLearnerOrder(c,'class',owner,'Learner A'))?.id,'earlier');});

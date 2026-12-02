import assert from 'node:assert/strict';
import test from 'node:test';
import {claimModuleReload, loadModuleWithRetry} from '../src/utils/moduleLoadRecovery';
import {enrollmentClassActionFailure} from '../src/utils/crmEnrollmentManagement';

test('a page chunk is retried with growing gaps and recovers when the connection returns', async t => {
  t.mock.method(console,'warn',()=>{});
  const waits:number[]=[];
  let calls=0;
  const value=await loadModuleWithRetry(async()=>{
    if(++calls<3)throw TypeError('Failed to fetch dynamically imported module');
    return 'module';
  },[500,1500,3000],async ms=>{waits.push(ms);});
  assert.equal(value,'module');
  assert.deepEqual(waits,[500,1500]);
});

test('a chunk that keeps failing surfaces the last error after every retry', async t => {
  t.mock.method(console,'warn',()=>{});
  let calls=0;
  await assert.rejects(loadModuleWithRetry(async()=>{throw Error('failure '+(++calls));},[1,2,3],async()=>{}),
    {message:'failure 4'});
});

test('an automatic reload is allowed once per page in a short window', () => {
  const values=new Map<string,string>();
  const storage={getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>void values.set(key,value)};
  assert.equal(claimModuleReload(storage,'/crm',1_000),true);
  assert.equal(claimModuleReload(storage,'/crm',30_000),false,'a second failure after the reload shows the error page');
  assert.equal(claimModuleReload(storage,'/system',30_000),true);
  assert.equal(claimModuleReload(storage,'/system',200_000),true,'a later outage may reload again');
  const blocked={getItem:()=>{throw Error('blocked');},setItem:()=>{throw Error('blocked');}};
  assert.equal(claimModuleReload(blocked,'/crm'),false,'without storage no reload loop can be prevented');
});

test('class action failures map to the reason staff can act on', () => {
  const failure=(message:string,status:number)=>Object.assign(Error(message),{status});
  assert.equal(enrollmentClassActionFailure(failure('enrollment_class_cancel_needs_service',409)),'needs_service');
  assert.equal(enrollmentClassActionFailure(failure('enrollment_class_cannot_cancel',409)),'cannot_cancel');
  assert.equal(enrollmentClassActionFailure(failure('enrollment_class_conflict',409)),'conflict');
  assert.equal(enrollmentClassActionFailure(failure('Permission denied',403)),'permission');
  assert.equal(enrollmentClassActionFailure(failure('enrollment_failed',500)),'unknown');
  assert.equal(enrollmentClassActionFailure(TypeError('Failed to fetch')),'unknown');
  assert.equal(enrollmentClassActionFailure(undefined),'unknown');
});

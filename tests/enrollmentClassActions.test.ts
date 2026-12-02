import './helpers/mockPortalDatabase.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import type {Request, Response} from 'express';
import {mountEnrollmentClassActions} from '../server/portal/enrollmentClassActions';
import {academicManagePermission} from '../src/utils/accessControl';

type Handler = (q:Request,r:Response)=>Promise<unknown>;

function harness({servicing,activeOrders}:{servicing:boolean;activeOrders:string[]}) {
  const routes=new Map<string,Handler>();
  const cohort={id:'class-1',state:'published',revision:3,data:{capacity:12},accepting:1,course_active:1};
  const writes:string[]=[];
  const notices:string[]=[];
  const client={
    async query(sql:string,args?:unknown[]) {
      if(sql.startsWith('SELECT * FROM crm_operations'))return {rows:[]};
      if(sql.startsWith('SELECT class_id FROM enrollment_class_openings'))return {rows:[]};
      if(sql.startsWith('SELECT id FROM enrollment_orders'))return {rows:activeOrders.map(id=>({id}))};
      if(sql.startsWith('SELECT (SELECT COUNT(*) FROM enrollment_orders'))return {rows:[{count:activeOrders.length}]};
      if(sql.includes('FROM enrollment_orders o JOIN enrollment_classes b')){notices.push(String(args?.[0]));return {rows:[]};}
      writes.push(sql.trim().split(/\s+/).slice(0,3).join(' '));
      if(sql.startsWith("UPDATE enrollment_classes SET state='cancelled'"))cohort.state='cancelled';
      return {rows:[]};
    },
  };
  const permissions:string[]=[];
  mountEnrollmentClassActions({
    post:(path,handler)=>{routes.set(path,handler);},
    staff:async(_q,permission)=>{permissions.push(permission);return {id:'staff-1'} as never;},
    transact:work=>work(client),
    lockClass:async(_c,id)=>{assert.equal(id,'class-1');return cohort;},
    servicing,
  });
  const cancel=async()=>{
    let body:unknown;
    await routes.get('/api/crm/enrollment/classes/:id/cancel')!(
      {params:{id:'class-1'},body:{requestId:'request-1'}} as unknown as Request,
      {json:(data:unknown)=>{body=data;}} as Response);
    return body;
  };
  return {routes,cohort,writes,notices,permissions,cancel};
}

test('class management actions are registered while learner enrollment is switched off', () => {
  const {routes}=harness({servicing:false,activeOrders:[]});
  assert.deepEqual([...routes.keys()].sort(),[
    '/api/crm/enrollment/classes/:id/cancel',
    '/api/crm/enrollment/classes/:id/recruitment',
  ]);
});

test('a class without active orders can be cancelled while enrollment is switched off', async () => {
  const {cohort,writes,notices,permissions,cancel}=harness({servicing:false,activeOrders:[]});
  assert.deepEqual(await cancel(),{classId:'class-1',state:'cancelled',leadId:'class:class-1',operationKind:'enrollment.class.cancel'});
  assert.equal(cohort.state,'cancelled');
  assert.ok(permissions.length>0&&permissions.every(permission=>permission===academicManagePermission));
  assert.ok(writes.includes('INSERT INTO portal_audit(actor,action,data)'));
  assert.deepEqual(notices,[]);
});

test('switched-off enrollment refuses to cancel a class whose learners would need a notice', async () => {
  const {cohort,writes,cancel}=harness({servicing:false,activeOrders:['order-1']});
  await assert.rejects(cancel(),{message:'enrollment_class_cancel_needs_service',status:409});
  assert.equal(cohort.state,'published');
  assert.deepEqual(writes,[]);
});

test('with enrollment servicing on, cancelling still notifies every active order', async () => {
  const {cohort,notices,cancel}=harness({servicing:true,activeOrders:['order-1','order-2']});
  await cancel();
  assert.equal(cohort.state,'cancelled');
  assert.deepEqual(notices,['order-1','order-2']);
});

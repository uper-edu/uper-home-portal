import assert from 'node:assert/strict';
import {stubModules} from './helpers/moduleStubs.mjs';
import {test} from 'node:test';

const databaseHook = stubModules([['/cloud/mysql/runtime.mjs',`
      const unexpected = () => { throw Error('Payment credits test attempted to open a database'); };
      export const nativePool={},pool={},initialize=unexpected,connection=unexpected,tx=unexpected,event=unexpected,id=unexpected;
    `]]);
const {applyEnrollmentPaymentCredits} = await import('../server/portal/enrollmentPaymentCredits.ts');
const {enrollmentReceiptOutcome,settleEnrollmentReceipt}=await import('../server/portal/enrollmentReceiptSettlement.ts');
databaseHook.deregister();

const cohort = {id:'fixture-class',course_id:'fixture-course',state:'published',data:{level:'HSK 1',minimumPaid:3}};
const learner = {name:'Test Learner',phone:'+628123456789'};
const expired = {
  id:'past-order',email:'learner@example.test',data:learner,state:'expired',received:160,price:300,
  created_at:'2026-10-01 01:00:00.000000',
};
const current = {
  ...expired,id:'new-order',state:'proof_review',received:20,
  created_at:'2026-10-02 01:00:00.000000',
};

type Order = typeof current;
function creditFixture(related: Order[], target = current) {
  const locks: string[] = [];
  const allocations: unknown[] = [];
  const adjustments: unknown[] = [];
  const analytics: unknown[][] = [];
  const db = {
    async query(sql: string, args: unknown[] = []) {
      if(sql==='SELECT value FROM portal_settings WHERE id=:p1'&&typeof args[0]==='string'&&/^meta_conversions_v1:(dev|test|prod)$/.test(args[0]))return {rows:[]};
      if (sql.startsWith('SELECT GET_LOCK')) return {rows:[{acquired:true}]};
      if (sql.includes('FROM enrollment_customer_records root')) {
        assert.deepEqual(args.slice(1),[current.email,cohort.data.level]);
        return {rows:related};
      }
      if (sql.includes('AS available FROM enrollment_receipts')) {
        assert.deepEqual(args,[expired.id]);
        return {rows:[{reference:'receipt-a',available:100},{reference:'receipt-b',available:90}]};
      }
      if (sql.startsWith('INSERT INTO enrollment_payment_credits')) allocations.push(args.slice(1));
      else if (sql.startsWith('UPDATE enrollment_orders')) adjustments.push(sql.includes('activity_at=:p5')?args.slice(0,4):args);
      else if (sql.startsWith('SELECT COUNT(*)')) return {rows:[{count:0}]};
      else if (sql.startsWith('SELECT id FROM crm_payment_analytics')) return {rows:[]};
      else if (sql.startsWith('INSERT INTO crm_payment_analytics')) analytics.push(args);
      else if (sql.includes('AS class_data,a.attribution')) return {rows:[]};
      else if (!sql.startsWith('SELECT opened_at FROM enrollment_class_openings')) assert.fail(sql);
      return {rows:[]};
    },
  };
  async function lockOrder(_db: typeof db, id: string) {
    locks.push(id);
    assert.ok([expired.id,target.id].includes(id));
    return {order:id===expired.id?expired:target,cohort};
  }
  return {db,lockOrder,locks,allocations,adjustments,analytics};
}

test('bank receipts credit the only later same-learner order in either arrival order', async () => {
  const sharedEmail = {...current,id:'different-learner',data:{...learner,name:'Another Learner'}};
  const differentlyFormatted = {...current,data:{...learner,phone:'+62 08123456789'}};
  for (const trigger of [expired,differentlyFormatted]) {
    const fixture = creditFixture([expired,differentlyFormatted,sharedEmail], differentlyFormatted);
    assert.equal(await applyEnrollmentPaymentCredits(fixture.db,{order:trigger,cohort},fixture.lockOrder),true);
    assert.deepEqual(fixture.locks,trigger===expired?[current.id]:[expired.id,current.id]);
    assert.deepEqual(fixture.allocations,[
      ['receipt-a',expired.id,current.id,100],
      ['receipt-b',expired.id,current.id,60],
    ]);
    assert.deepEqual(fixture.adjustments,[
      [160,{...learner,creditOut:160},expired.id],
      [180,'partial',{...differentlyFormatted.data,creditIn:160},current.id],
    ]);
  }
});

test('credit that completes a new order queues only the new enrollment at the confirmed amount',async t=>{
  const previous=process.env.PORTAL_ENV;
  process.env.PORTAL_ENV='dev';
  t.after(()=>{if(previous===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=previous;});
  const target={...current,received:140};
  const fixture=creditFixture([expired,target],target);
  assert.equal(await applyEnrollmentPaymentCredits(fixture.db,{order:expired,cohort},fixture.lockOrder),true);
  assert.equal(fixture.analytics.length,1);
  assert.deepEqual(fixture.analytics[0].slice(1,8),['dev','enrollment:'+target.id,target.id,'purchase',0,300,cohort.course_id]);
  assert.ok(fixture.analytics[0][8] instanceof Date);
});

test('ambiguous later orders and a target no longer payable under the lock receive no funds', async () => {
  const firstEnrollment=creditFixture([current]);
  assert.equal(await applyEnrollmentPaymentCredits(firstEnrollment.db,{order:current,cohort},firstEnrollment.lockOrder),false);
  assert.deepEqual(firstEnrollment.adjustments,[]);

  const ambiguous=creditFixture([expired,current,{...current,id:'third-order'}]);
  assert.equal(await applyEnrollmentPaymentCredits(ambiguous.db,{order:expired,cohort},ambiguous.lockOrder),false);
  assert.deepEqual(ambiguous.locks,[]);
  assert.deepEqual(ambiguous.allocations,[]);
  assert.deepEqual(ambiguous.adjustments,[]);

  const changed=creditFixture([expired,current],{...current,state:'cancelled'});
  assert.equal(await applyEnrollmentPaymentCredits(changed.db,{order:expired,cohort},changed.lockOrder),false);
  assert.deepEqual(changed.locks,[current.id]);
  assert.deepEqual(changed.allocations,[]);
  assert.deepEqual(changed.adjustments,[]);

  const expiredDuringCheck=creditFixture([expired,current],{...current,state:'expired'});
  assert.equal(await applyEnrollmentPaymentCredits(expiredDuringCheck.db,{order:current,cohort},expiredDuringCheck.lockOrder),true);
  assert.deepEqual(expiredDuringCheck.adjustments,[]);
});


test('only a confirmed sales order can recover over capacity and duplicate orders stay blocked',async()=>{
  const locked={order:expired,cohort:{...cohort,data:{...cohort.data,capacity:2}}};
  let timely=300,seats=1,assisted=false;
  let matches:Order[]=[];
  const db={async query(sql:string){
    if(sql.includes(' AS timely'))return {rows:[{timely}]};
    if(sql.includes('FROM enrollment_assisted_applications'))return {rows:assisted?[{id:'confirmed'}]:[]};
    if(sql.includes('SELECT * FROM enrollment_orders WHERE class_id'))return {rows:matches};
    if(sql.includes('FROM enrollment_transfer_invitations'))return {rows:[{count:seats}]};
    assert.fail(sql);
  }};
  const outcome=()=>enrollmentReceiptOutcome(db,locked,300);
  assert.deepEqual(await outcome(),{state:'recovered'});
  seats=2;
  assert.deepEqual(await outcome(),{state:'expired',conflict:'full'});
  assisted=true;
  assert.deepEqual(await outcome(),{state:'recovered'});
  seats=3;
  assert.deepEqual(await outcome(),{state:'recovered'});
  matches=[current];
  assert.deepEqual(await outcome(),{state:'expired',conflict:'duplicate'});
  seats=1;
  assert.deepEqual(await outcome(),{state:'expired',conflict:'duplicate'});
  matches=[{...current,data:{...learner,name:'Different Learner'}}];
  assert.deepEqual(await outcome(),{state:'recovered'});
  timely=299;
  assert.deepEqual(await outcome(),{state:'expired'});
  assert.deepEqual(await enrollmentReceiptOutcome(db,{order:current,cohort},300),{state:'paid'});
  assert.deepEqual(await enrollmentReceiptOutcome(db,{order:current,cohort},299),{state:'partial'});
});

test('a full class keeps the receipt on the expired order without a purchase or a seat, even after further receipts',async()=>{
  const fixture=creditFixture([expired,current]);
  const db={async query(sql:string,args?:unknown[]){
    if(sql.includes(' AS timely'))return {rows:[{timely:300}]};
    if(sql.includes('FROM enrollment_assisted_applications'))return {rows:[]};
    if(sql.includes('SELECT * FROM enrollment_orders WHERE class_id'))return {rows:[]};
    if(sql.includes('FROM enrollment_transfer_invitations'))return {rows:[{count:2}]};
    return fixture.db.query(sql,args);
  }};
  const locked={order:expired,cohort:{...cohort,data:{...cohort.data,capacity:2}}};
  await settleEnrollmentReceipt(db,locked,140,expired.data,fixture.lockOrder);
  const data={...learner,seatRecoveryConflict:'full'};
  assert.deepEqual(fixture.adjustments,[[300,'expired',data,expired.id]]);
  assert.deepEqual(fixture.allocations,[]);
  assert.deepEqual(fixture.analytics,[]);
  const held={...expired,data,received:300};
  await settleEnrollmentReceipt(fixture.db,{order:held,cohort},10,data,fixture.lockOrder);
  assert.deepEqual(fixture.adjustments[1],[310,'expired',data,expired.id]);
});

test('a later enrollment cannot spend a payment retained for sales follow-up',async()=>{
  const held={...expired,data:{...learner,seatRecoveryConflict:'duplicate'},received:300};
  const fixture=creditFixture([held,current]);
  for(const order of [held,current]){
    assert.equal(await applyEnrollmentPaymentCredits(fixture.db,{order,cohort},fixture.lockOrder),false);
  }
  assert.deepEqual(fixture.locks,[]);
  assert.deepEqual(fixture.allocations,[]);
  assert.deepEqual(fixture.adjustments,[]);
});

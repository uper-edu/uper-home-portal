import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/mockPortalDatabase.mjs';
import {allowsAssistance,assistanceClasses,assistancePricing,unseatedPayments,validateInvitation} from '../server/portal/enrollmentAssistance.ts';
import {allowsEnrollment} from '../server/portal/enrollmentInterests.ts';
import {enrollmentMailStillCurrent} from '../server/portal/enrollmentMailEligibility.ts';
import {assistanceCapacityStatus} from '../src/utils/enrollmentAssistance.ts';
import type {EnrollmentClassConfig} from '../src/utils/enrollmentCatalog.ts';

const level='HSK 1';
const data={level,price:920000,capacity:5} as EnrollmentClassConfig;
const cohort={id:'class',state:'published',course_active:1,accepting:0,revision:4,data};
const quote={price:800000,level};
const saved={class_revision:4,data:{quote,classPriceAtIssue:data.price}};

test('sales can offer the same class before and after public intake closes, without reopening self-service',()=>{
  for(const accepting of [0,1]){
    const row={...cohort,accepting};
    assert.equal(allowsEnrollment(row),Boolean(accepting));
    assert.equal(allowsAssistance(row,level),true);
    validateInvitation(row,saved);
  }
  assert.equal(allowsAssistance(cohort,'HSK 2'),false);
  for(const change of [{state:'cancelled'},{state:'draft'},{course_active:0},{data:{...data,recruitmentPausedAt:'2026-12-05'}}]){
    const row={...cohort,...change};
    assert.equal(allowsAssistance(row,level),false);
    assert.throws(()=>validateInvitation(row,saved),/class_unavailable/);
  }
});

test('sales sets a positive integer amount against the current class revision, without changing list price',()=>{
  const price=(amountDue:unknown,classRevision=4)=>assistancePricing(cohort,{amountDue,classRevision});
  for(const amount of [1,800000,920000,990000,1_000_000_000]){
    assert.deepEqual(price(amount),{price:amount,classPriceAtIssue:920000});
  }
  for(const value of [undefined,null,'','800000',true,0,-1,0.5,NaN,Infinity,1_000_000_001]){
    assert.throws(()=>price(value),/assistance_amount/);
  }
  assert.throws(()=>price(800000,3),/quote_changed/);
  assert.throws(()=>validateInvitation({...cohort,revision:5},saved),/quote_changed/);
  assert.throws(()=>validateInvitation({...cohort,data:{...data,price:900000}},saved),/quote_changed/);
  assert.equal(data.price,920000);
});

test('legacy invitations retain their original price and deadline constraints',()=>{
  const old={class_revision:4,data:{quote:{level,price:data.price}}};
  validateInvitation({...cohort,accepting:1},old);
  assert.throws(()=>validateInvitation(cohort,old),/quote_changed/);
  assert.throws(()=>validateInvitation({...cohort,accepting:1},{...old,data:{quote}}),/quote_changed/);
});

test('sales can pick full and over-capacity classes without changing the advertised capacity',async()=>{
  const row={data,revision:4,opened:1};
  const choices=await assistanceClasses({query:async()=>({rows:[
    {...row,id:'one',seats:4},{...row,id:'full',seats:5},{...row,id:'over',seats:6}
  ]})},level);
  assert.deepEqual(choices.map(x=>[x.id,x.remaining,x.occupied,x.capacity,x.price,x.revision,x.opened]),[
    ['one',1,4,5,920000,4,true],['full',0,5,5,920000,4,true],['over',0,6,5,920000,4,true]
  ]);
});

test('sales capacity warnings distinguish the last available seat, full and over capacity',()=>{
  const status=(occupied:number)=>assistanceCapacityStatus({occupied,capacity:5},'zh');
  assert.equal(status(4),undefined);
  assert.deepEqual(status(5),{tone:'warning',label:'已满'});
  assert.deepEqual(status(7),{tone:'danger',label:'已超员 2 人'});
});

test('direct admission reuses fully paid expired orders only',()=>{
  const original={id:'paid',kind:'order',class:{id:'original'},state:'expired',price:800000,received:800000,learnerName:'Maya'};
  const rows=unseatedPayments([original,{...original,received:799999},{...original,received:null},
    {...original,state:'ended'},{...original,state:'refunding'},{...original,state:'recovered'},
    {...original,class:null},{...original,kind:'waitlist'}]);
  assert.deepEqual(rows,[{id:'paid',classId:'original',received:800000,learnerName:'Maya'}]);
});

test('queued assistance mail requires a still-current invitation',async()=>{
  const notice={kind:'assistance_confirmation',subject_id:'invite'};
  for(const rows of [[],[{id:'invite'}]]){
    assert.equal(await enrollmentMailStillCurrent({query:async()=>({rows})},notice),rows.length===1);
  }
});

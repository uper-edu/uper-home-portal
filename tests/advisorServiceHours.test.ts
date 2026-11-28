import assert from 'node:assert/strict';
import {test} from 'node:test';
import {advisorServiceHours} from '../src/utils/advisorServiceHours';

test('Public advisor hours roll over at the exact close and skip non-working days',()=>{
  const calendar={timezone:'Asia/Jakarta',days:[1,2,3,4,5],start:'09:00',end:'18:00'};
  const cases=[
    ['2026-11-27T01:59:00Z',false,'2026-11-27T02:00:00.000Z'],
    ['2026-11-27T02:00:00Z',true,'2026-11-27T11:00:00.000Z'],
    ['2026-11-27T11:00:00Z',false,'2026-11-30T02:00:00.000Z'],
    ['2026-11-29T18:00:00Z',false,'2026-11-30T02:00:00.000Z'],
  ] as const;
  for(const [now,open,nextChangeAt] of cases){
    assert.deepEqual(advisorServiceHours(new Date(now),calendar),{open,nextChangeAt});
  }
});

test('Service status uses the configured calendar clock even if its date differs from WIB',()=>{
  const calendar={timezone:'Etc/GMT+8',days:[5],start:'17:00',end:'19:00'};
  assert.deepEqual(advisorServiceHours(new Date('2026-11-28T02:00:00Z'),calendar),
    {open:true,nextChangeAt:'2026-11-28T03:00:00.000Z'});
});

import test from 'node:test';import assert from 'node:assert/strict';import {consultationClassFacts} from '../src/utils/consultationClassFacts.ts';
test('one period per meeting never becomes one meeting per week for a two-day class',()=>{
 const row={id:'a',minutes:45,timeZone:'Asia/Jakarta',weeklySchedule:{days:[6,7],start:'15:00',lessons:1}};
 const [facts]=consultationClassFacts([row]);assert.equal(facts.scheduleFacts.meetingsPerWeek,2);assert.equal(facts.scheduleFacts.periodsPerMeeting,1);assert.equal(facts.scheduleFacts.periodsPerWeek,2);assert.match(facts.scheduleFacts.verifiedWeeklySchedule,/15:00/);assert.equal((row as any).scheduleFacts,undefined);
});
test('two periods per meeting and duplicate days retain correct distinct weekly frequency',()=>{
 const [row]=consultationClassFacts([{minutes:45,timeZone:'Asia/Jakarta',weeklySchedule:{days:[6,6,7],start:'15:00',lessons:2}}]);assert.equal(row.scheduleFacts.meetingsPerWeek,2);assert.equal(row.scheduleFacts.periodsPerWeek,4);
 assert.deepEqual(consultationClassFacts([{id:'legacy',schedule:'Unverified text'}]),[{id:'legacy',schedule:'Unverified text'}]);
});

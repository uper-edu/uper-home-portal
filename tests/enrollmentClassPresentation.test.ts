import assert from 'node:assert/strict';
import test from 'node:test';
import {enrollmentClassTitle,enrollmentClassOptionLabel,enrollmentCourseTitle,enrollmentClassStart,enrollmentTeacherLabel} from '../src/utils/enrollmentCatalog';
import {renderEnrollmentEmail,enrollmentEmailSubjects} from '../server/portal/enrollmentEmail';
const cohort={level:'HSK 1',format:'standard',period:'weekday-evening',batchNumber:6,firstLesson:'2026-12-03T20:00',timeZone:'Asia/Jakarta' as const};

test('short identities remain stable across years and distinct choices retain the full date and clock',()=>{
  assert.equal(enrollmentClassTitle(cohort,'en'),'HSK1 · Standard · 3 Dec');
  const sameDay={...cohort,firstLesson:'2026-12-03T19:00',batchNumber:3};
  assert.equal(enrollmentClassTitle(cohort,'en'),enrollmentClassTitle(sameDay,'en'));
  assert.notEqual(enrollmentClassOptionLabel(cohort,'en'),enrollmentClassOptionLabel(sameDay,'en'));
  assert.match(enrollmentClassOptionLabel(cohort,'en'),/3 Dec 2026, 20:00 WIB/);
  assert.match(enrollmentClassOptionLabel({...cohort,firstLesson:'2027-12-03T20:00'},'en'),/3 Dec 2027/);
  assert.equal(enrollmentClassTitle({...cohort,batchNumber:999,period:'weekend'},'en'),enrollmentClassTitle(cohort,'en'));
  assert.equal(enrollmentCourseTitle(cohort,'en'),'HSK1 · Standard');
});

test('class clocks and UTC projections yield the same date in each supported market',()=>{
  for(const [timeZone,utc] of [['Asia/Jakarta','2026-12-02T17:30:00.000Z'],['Africa/Lagos','2026-12-02T23:30:00.000Z']] as const){
    const wall={...cohort,timeZone,firstLesson:'2026-12-03T00:30'};
    const projected={...cohort,timeZone,firstLesson:undefined,firstLessonAt:utc};
    assert.equal(enrollmentClassTitle(wall,'en'),enrollmentClassTitle(projected,'en'));
    assert.equal(enrollmentClassStart(wall)?.toISOString(),utc);
    assert.match(enrollmentClassOptionLabel(projected,'en'),/3 Dec 2026, 00:30/);
  }
});

test('missing and invalid old fields do not invent a teacher, batch or start date',()=>{
  for(const firstLesson of [undefined,'','bad','2026-02-30T19:00','2026-12-03','2026-12-03T25:00']){
    const row={...cohort,firstLesson};
    assert.equal(enrollmentClassTitle(row,'en'),'HSK1 · Standard');
    assert.equal(enrollmentClassStart(row),null);
  }
  assert.equal(enrollmentClassTitle({level:'HSK 4A',firstLesson:cohort.firstLesson},'zh'),'HSK4A · 12月3日');
  assert.equal(enrollmentTeacherLabel(undefined,'en'),'');
  assert.equal(enrollmentTeacherLabel('foreign','en'),'Teacher from China');
});

test('new notices share dated names, keep teachers separate and escape untrusted saved facts',()=>{
  for(const language of ['zh','en','id'] as const){
    const facts={...cohort,language,class:cohort.level,teacherType:'foreign' as const,sessions:23,minutes:45,schedule:'Tue/Thu 20:00 WIB',salutation:'<script>alert(1)</script>',received:920000};
    for(const kind of Object.keys(enrollmentEmailSubjects) as (keyof typeof enrollmentEmailSubjects)[]){
      const message=renderEnrollmentEmail(kind,{...facts,code:'123456',targetClass:cohort.level,targetFormat:'small',targetFirstLesson:'2027-01-02T19:00',targetTimeZone:'Africa/Lagos',targetTeacherType:'local'});
      assert.doesNotMatch(message.html,/<script>/);
      if(kind.startsWith('otp_'))assert.doesNotMatch(message.text,/Chinese Teacher|Teacher from China|12月3日|3 Dec|3 Des/);
      else {
        assert.doesNotMatch(message.text,/Batch 6|第 6 期|Angkatan 6|Weekday Evening/);
        assert.ok(message.text.includes(enrollmentClassTitle(cohort,language)));
      }
      if(kind==='transfer_invitation'){
        assert.ok(message.text.includes(enrollmentClassTitle({...cohort,format:'small',firstLesson:'2027-01-02T19:00',timeZone:'Africa/Lagos'},language)));
        assert.match(message.text,/19[:.]00 WAT/);
      }
    }
  }
});

test('nullable legacy SQL projections use the existing WIB default without losing the date',()=>{
  const nullable=JSON.parse(JSON.stringify({...cohort,timeZone:null}));
  assert.equal(enrollmentClassTitle(nullable,'en'),enrollmentClassTitle({...cohort,timeZone:undefined},'en'));
  assert.equal(enrollmentClassOptionLabel(nullable,'en'),enrollmentClassOptionLabel({...cohort,timeZone:undefined},'en'));
  assert.equal(enrollmentClassStart(nullable)?.toISOString(),'2026-12-03T13:00:00.000Z');
});

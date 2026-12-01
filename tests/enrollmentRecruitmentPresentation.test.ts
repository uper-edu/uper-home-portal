import test from 'node:test';
import assert from 'node:assert/strict';
import type {EnrollmentClassAdmin} from '../src/utils/enrollmentCatalog.ts';
import {recruitmentStatus,recruitmentTone,compareRecruitmentDeadlines,recruitmentCopy} from '../src/utils/enrollmentRecruitmentPresentation.ts';
const end='2026-12-01T00:00:00Z',now=Date.parse(end);
const row=(status:EnrollmentClassAdmin['recruitmentStatus']='open')=>({state:'published',recruitmentStatus:status,recruitmentDeadline:end}) as EnrollmentClassAdmin;
test('a published or confirmed class closes exactly at its effective deadline',()=>{
 assert.equal(recruitmentStatus(row(),now-1),'open');
 assert.equal(recruitmentStatus(row(),now),'closed');
 assert.equal(recruitmentStatus({...row(),opened:true},now+1),'closed');
 assert.equal(recruitmentStatus(row('paused'),now),'closed');
 assert.equal(recruitmentStatus(row('disabled'),now-1),'disabled');
 assert.equal(recruitmentStatus({...row(),state:'draft'},now),'not_published');
 assert.equal(recruitmentStatus({...row(),recruitmentStatus:undefined},now),'unknown');
});
test('deadline order uses instants across offsets and keeps missing dates last both ways',()=>{
 const early='2026-12-01T00:00:00+07:00',late='2026-12-01T00:00:00Z';
 assert.ok(compareRecruitmentDeadlines(early,late)<0);
 assert.ok(compareRecruitmentDeadlines(early,late,true)>0);
 for(const desc of [false,true])assert.ok(compareRecruitmentDeadlines(undefined,early,desc)>0);
});
test('normal closure is neutral, open is green, unavailable or unverified is amber; all labels have three languages',()=>{
 assert.equal(recruitmentTone('open'),'success');assert.equal(recruitmentTone('closed'),'neutral');
 for(const s of ['paused','disabled','course_inactive','unknown'] as const)assert.equal(recruitmentTone(s),'warning');
 for(const labels of Object.values(recruitmentCopy))assert.ok(labels.length===3&&labels.every(t=>t.trim()));
});

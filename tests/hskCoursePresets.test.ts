import {test} from 'node:test';
import assert from 'node:assert/strict';
import book from '../src/data/crmCoursePrices.json';

test('legacy course seed totals remain internally consistent without defining public live tuition',()=>{
  assert.equal(new Set(book.courses.map(c=>c.id)).size,book.courses.length);
  assert.ok(Number.isSafeInteger(book.perSession)&&book.perSession>0);
  for(const course of book.courses){assert.ok(Number.isSafeInteger(course.sessions)&&course.sessions>0);assert.equal(course.total,course.sessions*book.perSession);}
  assert.ok(!book.courses.some(c=>c.id==='HSK 6B'));
});

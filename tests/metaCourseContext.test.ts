import test from 'node:test';import assert from 'node:assert/strict';
import {enrollmentMetaCourse,metaCourseContext,metaCourseData} from '../src/utils/metaCourseContext.ts';
test('commercial whitelist excludes display labels, dates, Batch, people and unsupported values',()=>{
 assert.deepEqual(metaCourseContext({courseId:'bad/id',classId:'',templateId:42,level:'reported beginner',format:'any',teacherOrigin:'foreign',name:'Person',batchNumber:6}),{});
 assert.deepEqual(metaCourseData({courseId:'hsk-standard-1',classId:'class-1',name:'Private person',teacher:'Person',email:'person@example.invalid',firstLesson:'2026-12-19',batchNumber:6}),{content_ids:['hsk-standard-1'],content_type:'product',course_id:'hsk-standard-1',class_id:'class-1'});
});
test('one-to-one has its real template and course, with no invented class',()=>{
 const value=enrollmentMetaCourse({courseId:'course',templateId:'private-template',level:'HSK 1',format:'one-on-one',teacherType:'local'});
 assert.deepEqual(metaCourseData(value),{content_ids:['course'],content_type:'product',course_id:'course',template_id:'private-template',hsk_level:'HSK 1',class_format:'one-on-one',teacher_origin:'indonesia'});
});
test('level and format preferences do not guess a course identifier',()=>{
 assert.deepEqual(metaCourseData({level:'HSK 2',format:'small'}),{hsk_level:'HSK 2',class_format:'small'});
 assert.deepEqual(enrollmentMetaCourse({id:'class',courseId:'course',teacherType:'unknown'}),{courseId:'course',classId:'class'});
});

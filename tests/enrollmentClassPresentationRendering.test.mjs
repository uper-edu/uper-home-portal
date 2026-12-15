import assert from 'node:assert/strict';
import test from 'node:test';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import {stubCss} from './helpers/moduleStubs.mjs';
const css=stubCss();
const {EnrollmentClassPreview}=await import('../src/components/EnrollmentClassPreview.tsx');
const {EnrollmentIntakeSummary,EnrollmentRecordTitleIdentity,EnrollmentRecordCourseFacts,EnrollmentListRecord,EnrollmentRecordSummary,EnrollmentOrderInformation}=await import('../src/components/EnrollmentRecordLayout.tsx');
const row={level:'HSK 3',format:'standard',period:'mixed',batchNumber:6,teacherType:'foreign',firstLesson:'2026-12-18T19:00',timeZone:'Asia/Jakarta',minutes:45,sessions:42,schedule:'Fri 19:00–20:30 / Sat 15:00–16:30 WIB',opened:false,price:4158000,standardPrice:5040000,availability:'available',classSize:{usualMinimum:10,maximum:15}};
const plain=html=>html.replace(/<[^>]*>/g,'').replaceAll('&amp;','&');

test('BLCU background requires explicit public consent independently of teacher type',()=>{
  for(const teacherType of ['local','foreign']){
    const render=(formerBlcu,detail,showFacultyBackground=false)=>plain(renderToStaticMarkup(h(MemoryRouter,null,h(EnrollmentClassPreview,{
      row:{...row,teacherType,teacher:'模拟教师',formerBlcu},language:'zh',detail,showFacultyBackground,
    }))));
    assert.doesNotMatch(render(undefined,false),/北语前教师/);
    assert.doesNotMatch(render(undefined,true),/教师背景/);
    assert.doesNotMatch(render(true,false),/北语前教师/);
    assert.doesNotMatch(render(true,true),/教师背景/);
    assert.match(render(true,false,true),/北语前教师/);
    assert.match(render(true,true,true),/授课教师模拟教师教师背景曾任北京语言大学教师每周课表/);
  }
});

test('catalog and Chat cards share the dated title, independent teacher and information hierarchy',()=>{
 for(const language of ['zh','en','id'])for(const chatPresentation of [false,true]){
  const html=renderToStaticMarkup(h(MemoryRouter,null,h(EnrollmentClassPreview,{row,language,chatPresentation,titleLink:'/enrollment/class-id',actionLink:'/enrollment/class-id?apply=1'})));
  const heading=html.match(/<h2[\s\S]*?<\/h2>/)[0];
  assert.doesNotMatch(plain(heading),/Batch|第 6 期|Angkatan|Teacher|教师|Pengajar|mixed|Weekday/);
  assert.match(html,/<a class="enrollment-card-heading"[^>]*><div class="enrollment-card-identity">[\s\S]*?<\/h2><span class="enrollment-teacher-foreign">/);
  assert.equal(html.includes('lucide-chevron-right'),!chatPresentation);
  assert.ok(html.indexOf('enrollment-teacher-foreign')<html.indexOf('enrollment-schedule'));
  const countText={zh:'42 节',en:'42 periods',id:'42 jam pelajaran'}[language];
  assert.ok(html.indexOf(countText)<html.indexOf('enrollment-catalog-facts'));
  assert.match(html,/<div class="enrollment-catalog-facts">[\s\S]*?<p>10–15[\s\S]*?<span class="enrollment-status"/);
  assert.ok(html.indexOf('enrollment-class-bottom')<html.indexOf('enrollment-class-saving'));
  assert.match(html,chatPresentation?/href="\/enrollment\/class-id\?apply=1"/:/href="\/enrollment\/class-id"/);
  assert.match(plain(html),/4[,.]158[,.]000/);
 }
});

test('compact cards omit Indonesian teacher labels while details retain teacher information',()=>{
 const compact=renderToStaticMarkup(h(MemoryRouter,null,h(EnrollmentClassPreview,{row:{...row,teacherType:'local'},language:'en'})));
 assert.doesNotMatch(compact,/Indonesian Teacher|enrollment-teacher-local|enrollment-teacher-foreign/);
 const detail=renderToStaticMarkup(h(MemoryRouter,null,h(EnrollmentClassPreview,{row:{...row,teacherType:'local',teacher:'Ms Cindy'},language:'en',detail:true})));
 assert.match(detail,/Ms Cindy/);assert.doesNotMatch(detail,/Indonesian teacher|enrollment-teacher-local|enrollment-teacher-foreign/);
});

test('class details show the China badge beside the title and retain the teacher name or pending assignment in the field',()=>{
 for(const [language,pending] of [['zh','待确认'],['en','To be confirmed'],['id','Belum dikonfirmasi']]){
  for(const teacher of ['Ms Cindy','', '   ']){
   const html=renderToStaticMarkup(h(MemoryRouter,null,h(EnrollmentClassPreview,{row:{...row,teacher},language,detail:true})));
   const teacherRow=html.match(/<dl class="enrollment-detail-fields"><div>[\s\S]*?<\/div>/)[0];
   assert.match(teacherRow,/<dd>/);
   assert.ok(teacherRow.includes('<dd>'+(teacher.trim()||pending)+'</dd>'));
   assert.doesNotMatch(teacherRow,/enrollment-teacher-foreign/);
   const heading=html.match(/<header class="enrollment-detail-heading">[\s\S]*?<\/header>/)[0];
   assert.match(heading,/<div class="enrollment-card-identity"><h2[\s\S]*?<\/h2><span class="enrollment-teacher-foreign">/);
   assert.equal((html.match(/class="enrollment-teacher-foreign"/g)||[]).length,1);
  }
 }
});

test('my enrollment titles show only the foreign teacher badge next to the class identity',()=>{
 for(const language of ['zh','en','id'])for(const teacherType of ['foreign','local',undefined]){
  const html=renderToStaticMarkup(h(EnrollmentListRecord,{category:'Application',status:'Partially paid',tone:'pending',
   title:h(EnrollmentRecordTitleIdentity,{title:'HSK3 · Small Group · 28 Nov',teacherType,language})},h('p',null,'Learner example')));
  assert.match(html,/Partially paid/);
  assert.match(html,/<p>Learner example<\/p>/);
  assert.equal(html.includes('enrollment-teacher-foreign'),teacherType==='foreign');
  assert.doesNotMatch(html,/Indonesian Teacher|印尼教师|Pengajar Indonesia/);
  if(teacherType==='foreign')assert.match(html,/<span class="enrollment-record-title-identity">[\s\S]*?28 Nov[\s\S]*?enrollment-teacher-foreign/);
 }
});

test('my enrollment facts keep full first-class time, amount and learner in order without inventing missing data',()=>{
 for(const language of ['zh','en','id']){
  const html=renderToStaticMarkup(h(EnrollmentRecordCourseFacts,{language,firstLesson:'2026-12-03T20:00',timeZone:'Asia/Jakarta',amount:6300000,learnerName:'Learner example'}));
  assert.match(html,/<time dateTime="2026-12-03T13:00:00.000Z">/);
  assert.match(plain(html),/2026[\s\S]*20[:.]00 WIB/);
  assert.match(plain(html),/6[,.]300[,.]000/);
  assert.ok(html.indexOf('enrollment-record-start')<html.indexOf('enrollment-record-amount'));
  assert.ok(html.indexOf('enrollment-record-amount')<html.indexOf('enrollment-record-learner'));
  assert.match(html,/<p class="enrollment-record-learner">Learner example<\/p>/);
 }
 const missing=renderToStaticMarkup(h(EnrollmentRecordCourseFacts,{language:'en',firstLesson:'invalid'}));
 assert.match(missing,/First class to be arranged/);assert.match(missing,/Amount to be confirmed/);assert.match(missing,/Learner name pending/);assert.doesNotMatch(missing,/<time/);
 const zero=renderToStaticMarkup(h(EnrollmentRecordCourseFacts,{language:'en',amount:0}));
 assert.match(zero,/Rp 0/);assert.doesNotMatch(zero,/Amount to be confirmed/);
});

test('record summaries keep both teacher types in the information fields and retain real teacher names',()=>{
 for(const language of ['zh','en','id'])for(const teacherType of ['foreign','local',undefined]){
  const html=renderToStaticMarkup(h(EnrollmentRecordSummary,{title:'HSK3 · Small Group · 28 Nov',language,teacherType,firstLesson:'2026-11-28T15:00',timeZone:'Asia/Jakarta'}));
  const heading=html.match(/<h2[\s\S]*?<\/h2>/)[0];
  assert.doesNotMatch(heading,/enrollment-teacher-foreign/);
  assert.equal(/<dt>(Teacher|授课教师|Pengajar)<\/dt>/.test(html),Boolean(teacherType));
  if(language==='en')assert.equal(html.includes('Indonesian Teacher'),teacherType==='local');
 }
 const named=renderToStaticMarkup(h(EnrollmentRecordSummary,{title:'Private lessons',language:'en',additionalFields:[['Teacher','Ms Cindy']]}));
 assert.match(named,/<dt>Teacher<\/dt><dd>Ms Cindy<\/dd>/);
 assert.doesNotMatch(named,/Indonesian Teacher/);
});

test('list payment deadlines stay with the amount before the learner name',()=>{
 const html=renderToStaticMarkup(h(EnrollmentRecordCourseFacts,{language:'en',amount:1300000,amountLabel:'Balance due',learnerName:'Learner example',
  amountDetail:h('time',{dateTime:'2026-12-02T07:37:00Z'},'Due 2 December at 14:37 WIB')}));
 assert.match(html,/<p class="enrollment-record-amount">[\s\S]*?Balance due[\s\S]*?<time[\s\S]*?Due 2 December at 14:37 WIB[\s\S]*?<\/p><p class="enrollment-record-learner">/);
});

test('full, limited, paused and unavailable states retain correct status and do not invent an offer',()=>{
 for(const [availability,tone] of [['full','full'],['limited','pending'],['available','confirmed']]){
  const html=renderToStaticMarkup(h(MemoryRouter,null,h(EnrollmentClassPreview,{row:{...row,availability},language:'en'})));
  assert.match(html,new RegExp('data-state="'+tone+'"'));
 }
 const paused=renderToStaticMarkup(h(MemoryRouter,null,h(EnrollmentClassPreview,{row,language:'en',intakeStatus:'paused',titleLink:'/enrollment/class-id'})));
 assert.match(paused,/Applications unavailable/);assert.doesNotMatch(paused,/Seats available|apply=1/);
 const unavailable=renderToStaticMarkup(h(MemoryRouter,null,h(EnrollmentClassPreview,{row:{...row,price:0},language:'en'})));
 assert.match(unavailable,/Quote pending/);assert.doesNotMatch(unavailable,/enrollment-class-saving|Seats available/);
});

test('application summary preserves full year, class time zone, teacher badge and duration',()=>{
 const html=renderToStaticMarkup(h(EnrollmentIntakeSummary,{title:'HSK3 · Standard · 18 Dec',detail:row.schedule,amount:row.price,label:'Class tuition',language:'en',teacherType:'foreign',firstLesson:row.firstLesson,timeZone:row.timeZone,sessions:42,minutes:45}));
 assert.match(plain(html),/18 Dec 2026, 19:00 WIB/);assert.match(html,/enrollment-teacher-foreign/);assert.match(plain(html),/42 lessons · 45 min each/);
});
test.after(()=>css.deregister());


test('guest order contact remains unverified; only a proven exact mailbox is labeled verified',()=>{
 const order={id:'fictional-order',classId:'fictional-class',status:'proof_review',restored:false,price:100000,received:0,deadline:'2030-01-01T00:00:00Z',contactEmail:'learner@example.invalid',phoneDisplay:'+62 ···· 1234'};
 const guest=renderToStaticMarkup(h(EnrollmentOrderInformation,{order,language:'zh'}));
 assert.match(guest,/未验证/);assert.doesNotMatch(guest,/已验证/);assert.match(guest,/l•••@example.invalid/);
 const wrong=renderToStaticMarkup(h(EnrollmentOrderInformation,{order,language:'zh',verifiedEmail:'someone-else@example.invalid'}));
 assert.match(wrong,/未验证/);assert.doesNotMatch(wrong,/已验证/);
 const proven=renderToStaticMarkup(h(EnrollmentOrderInformation,{order,language:'zh',verifiedEmail:order.contactEmail}));
 assert.match(proven,/已验证/);assert.doesNotMatch(proven,/未验证/);
});

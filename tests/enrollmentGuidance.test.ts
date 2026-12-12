import './helpers/mockPortalDatabase.mjs';

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {enrollmentClassComparison,enrollmentDemandPrefill,enrollmentGuideHref,enrollmentGuideRows,matchEnrollmentGuidance,normalizeEnrollmentIntent,repeatedEnrollmentCards,resolveConsultationRecommendation,resolveEnrollmentComparison,sharedEnrollmentComparison,withExplicitChatAppointmentTime} from '../src/utils/enrollmentGuidance';
import type {EnrollmentGuideAction} from '../src/utils/enrollmentGuidance';
import type {PublicEnrollmentClass} from '../src/utils/enrollmentCatalog';
import {demandMatches} from '../src/utils/enrollmentInterests';

const sample=(overrides:Partial<PublicEnrollmentClass>={}):PublicEnrollmentClass=>({
  id:'fixture-a',level:'HSK 1',format:'standard',period:'weekend',firstLesson:'2026-12-19T15:00',
  price:920000,standardPrice:1150000,availability:'available',
  weeklySchedule:{days:[6,7],start:'15:00',lessons:1},schedule:'',minutes:45,sessions:23,
  learningOutcomes:'',material:'',resources:'',teacher:'',...overrides,
});
test('explicit comparison can find two available classes without inferring learner availability',async()=>{
  const {enrollmentReply}=await import('../server/portal/chatEnrollment');
  const intent=normalizeEnrollmentIntent({kind:'recommend',question:'compare_classes',level:'HSK 1',format:'standard',fields:['first','weekly','price','duration']})!;
  const first=sample(), second=sample({id:'second',firstLesson:'2026-12-26T15:00'});
  const rows=[sample({id:'full',availability:'full'}),sample({id:'small',format:'small'}),second,first];
  const result=matchEnrollmentGuidance(intent,rows);
  assert.deepEqual(result.rows?.map(row=>row.id),[first.id,second.id]);
  assert.doesNotMatch(enrollmentReply(result,'zh'),/符合你给出的时间/);
  assert.equal(matchEnrollmentGuidance({...intent,question:undefined},rows).kind,'catalog');
  assert.equal(matchEnrollmentGuidance({...intent,needsReview:true},rows).kind,'catalog');
});
test('Chat matches the WAT Friday class against the equivalent Saturday WIB window',()=>{
  const row=sample({timeZone:'Africa/Lagos',period:'weekday-evening',firstLesson:'2026-11-27T19:00',
    weeklySchedule:{days:[5],start:'19:00',lessons:1}});
  const criteria={kind:'recommend',level:'HSK 1',earliestDate:'2026-11-28',latestDate:'2026-11-28'};
  const saturday=normalizeEnrollmentIntent({...criteria,windows:[{day:6,earliest:'01:00',latestStart:'01:00'}]})!;
  assert.equal(matchEnrollmentGuidance(saturday,[row]).rows?.[0].timeZone,'Africa/Lagos');
  const friday=normalizeEnrollmentIntent({...criteria,windows:[{day:5,earliest:'19:00',latestStart:'19:00'}]})!;
  assert.equal(matchEnrollmentGuidance(friday,[row]).rows,undefined);
});

const normalized=(overrides:Record<string,unknown>={})=>normalizeEnrollmentIntent({
  kind:'recommend',level:'HSK 1',period:'weekend',days:[6,7],earliest:'12:00',latest:'17:59',...overrides,
})!;

test('a shared comparison only consolidates equal schedule, tuition and duration across distinct batches',async()=>{
  const {enrollmentReply}=await import('../server/portal/chatEnrollment');
  const first=sample({batchNumber:1,period:'mixed',price:4158000,sessions:42,
    weeklySchedule:{days:[5,6],start:'19:00',lessons:2,startByDay:{5:'19:00',6:'15:00'}}});
  const second={...first,id:'fixture-b',batchNumber:2,firstLesson:'2027-01-15T19:00'};
  const action:EnrollmentGuideAction={kind:'class',rows:[first,second],detailFields:['weekly','price','first'],sharedComparison:true};
  assert.equal(sharedEnrollmentComparison(action)?.periods,42);
  assert.match(enrollmentReply(action,'zh'),/两期课表、课时和学费相同/);
  assert.match(enrollmentReply(action,'en'),/same weekly schedule/);
  assert.match(enrollmentReply(action,'id'),/Jadwal mingguan/);
  for(const change of [{price:second.price+1},{sessions:41},
    {firstLesson:first.firstLesson},{weeklySchedule:{...second.weeklySchedule!,startByDay:{5:'19:00',6:'16:00'}}}]){
    assert.equal(sharedEnrollmentComparison({...action,rows:[first,{...second,...change}]}),undefined);
  }
  assert.equal(sharedEnrollmentComparison({...action,detailFields:['weekly','price','teacher']}),undefined);
  assert.equal(sharedEnrollmentComparison({...action,question:'apply'}),undefined);
  assert.equal(sharedEnrollmentComparison({...action,firstDateConflict:true}),undefined);
});

test('a browse application uses verified timing and accepts exact evidence wrapped in quotation marks',()=>{
  const previous={level:'HSK 2',windows:[{day:5,earliest:'19:00'},{day:6,earliest:'15:00'}]};
  const apply={kind:'browse',question:'apply'};
  const update={evidence:'“周五不行了，只能周六”',windows:[{day:6,earliest:'15:00'}]};
  const verified=resolveConsultationRecommendation(apply,previous,'周五不行了，只能周六',update);
  const intent=normalizeEnrollmentIntent(verified.value)!;
  assert.equal(intent.level,'HSK 2');
  assert.deepEqual(intent.windows?.map(w=>w.day),[6]);
  const mixed=sample({level:'HSK 2',period:'mixed',weeklySchedule:{days:[5,6],start:'15:00',lessons:1}});
  assert.equal(matchEnrollmentGuidance({...intent,kind:'recommend'},[mixed]).kind,'demand');
  const invented=resolveConsultationRecommendation(apply,previous,'我只想先了解',update);
  assert.deepEqual(invented.constraints?.windows,previous.windows);
});

test('unlisted HSK levels and singleton class formats survive into the demand form',()=>{
  const intentFor=(value:unknown,previous:Parameters<typeof resolveConsultationRecommendation>[1],text:string,criteria?:unknown)=>
    resolveConsultationRecommendation(value,previous,text,criteria);
  const first=intentFor(null,undefined,'我只想上 HSK 6',{evidence:'我只想上 HSK 6',level:'HSK 6'});
  const toPrefill=(value:unknown)=>{
    const action=matchEnrollmentGuidance(normalizeEnrollmentIntent(value)!,[]);
    const url=new URL(enrollmentGuideHref(action,'zh','ai_chat'),'http://localhost');
    return enrollmentDemandPrefill(url.searchParams);
  };
  const followup=intentFor({kind:'demand'},first.constraints,'我可以登记需求吗？');
  assert.deepEqual(toPrefill(followup.value),{level:'other',period:'any',format:'any',notes:'HSK 6',phone:''});
  const revised=intentFor({kind:'demand'},followup.constraints,'改成 HSK 1 小班',{
    evidence:'改成 HSK 1 小班',level:'HSK 1',formats:['small'],
  });
  assert.deepEqual(toPrefill(revised.value),{level:'HSK 1',period:'any',format:'small',notes:'',phone:''});
  const mixed={kind:'demand',level:'HSK 3',formats:['standard','small'],windows:[{day:5,earliest:'19:00'},{day:6,earliest:'15:00'}]};
  assert.equal(toPrefill(mixed).format,'any');
  assert.equal(toPrefill(mixed).period,'mixed');
});

test('view-only and demand actions reuse verified constraints, while a new learner replaces them',()=>{
  const previous={level:'HSK 3',format:'standard',period:'mixed',windows:[{day:5,earliest:'19:00'},{day:6,earliest:'12:00'}]};
  const revised=resolveConsultationRecommendation({kind:'recommend'},previous,'周五不能上，周六只能到 16:30',{
    evidence:'周五不能上',windows:[{day:6,earliest:'12:00',latestEnd:'16:30'}],
  });
  assert.equal(revised.constraints?.period,'weekend');
  const viewed=normalizeEnrollmentIntent(resolveConsultationRecommendation({kind:'viewing'},revised.constraints,'我只想先看看').value);
  assert.equal(viewed?.level,'HSK 3');
  assert.equal(viewed?.period,'weekend');
  const intent=normalizeEnrollmentIntent(resolveConsultationRecommendation({kind:'demand'},revised.constraints,'只发我表单').value)!;
  const action=matchEnrollmentGuidance(intent,[]);
  const url=new URL(enrollmentGuideHref(action,'zh','ai_chat'),'http://localhost');
  const prefill=enrollmentDemandPrefill(url.searchParams);
  assert.equal(prefill.level,'HSK 3');
  assert.equal(prefill.period,'weekend');
  assert.equal(prefill.format,'standard');
  assert.equal(prefill.notes,'周六 从 12:00 起 最晚 16:30 下课 WIB');
  const switched=normalizeEnrollmentIntent(resolveConsultationRecommendation({kind:'demand'},revised.constraints,'换我姐姐，她只看 HSK 1',{
    evidence:'换我姐姐',subjectChanged:true,level:'HSK 1',
  }).value);
  assert.equal(switched?.level,'HSK 1');
  assert.equal(switched?.period,undefined);
  assert.equal(switched?.windows,undefined);
});

test('demand prefill accepts only validated weekdays and clock fields',()=>{
  assert.equal(enrollmentDemandPrefill(new URLSearchParams({schedule:'[{"day":0,"earliest":"08:00"}]'})).notes,'');
  assert.equal(enrollmentDemandPrefill(new URLSearchParams({schedule:'[{"day":1,"earliest":"bad"}]'})).notes,'');
  assert.equal(enrollmentDemandPrefill(new URLSearchParams({schedule:'[{"day":1,"earliest":"09:00","latestEnd":"10:00"}]'}),'en').notes,
    'Mon from 09:00 finish by 10:00 WIB');
  const action=matchEnrollmentGuidance(normalizeEnrollmentIntent({kind:'demand',level:'HSK 2',
    windows:[{day:1,earliest:'09:00',latestEnd:'10:00'}]})!,[]);
  const url=new URL(enrollmentGuideHref(action,'zh','ai_chat'),'http://localhost');
  assert.equal(enrollmentDemandPrefill(url.searchParams).period,'weekday-day');
});

test('an exact schedule outside the preset options stays a restricted demand',()=>{
  const action=matchEnrollmentGuidance(normalizeEnrollmentIntent({kind:'demand',level:'HSK 4',format:'small',
    windows:[{day:3,earliest:'02:00',latestStart:'02:00'}],maximumTotal:10000})!,[]);
  const url=new URL(enrollmentGuideHref(action,'zh','ai_chat'),'http://localhost');
  const prefill=enrollmentDemandPrefill(url.searchParams);
  assert.equal(prefill.period,'other');
  assert.match(prefill.notes,/周三 02:00 WIB/);
  assert.match(prefill.notes,/整门课程预算上限/);
  assert.equal(demandMatches(prefill,{level:'HSK 4',period:'weekday-evening',format:'small'}),false);
  assert.equal(enrollmentDemandPrefill(new URLSearchParams({schedule:'[{"day":0,"earliest":"02:00"}]'})).period,'any');
});

test('an overnight interval is not treated as weekday daytime even on an existing link',()=>{
  const windows=[{day:3,earliest:'02:00',latestEnd:'03:30'}];
  const action=matchEnrollmentGuidance(normalizeEnrollmentIntent({kind:'demand',level:'HSK 4',format:'small',windows,maximumTotal:10000})!,[]);
  assert.equal(action.period,undefined);
  const url=new URL(enrollmentGuideHref(action,'zh','ai_chat'),'http://localhost');
  const prefill=enrollmentDemandPrefill(url.searchParams);
  assert.equal(prefill.period,'other');
  assert.match(prefill.notes,/周三 从 02:00 起 最晚 03:30 下课 WIB/);
  url.searchParams.set('period','weekday-day');
  assert.equal(enrollmentDemandPrefill(url.searchParams).period,'other');
  assert.equal(demandMatches(prefill,{level:'HSK 4',period:'weekday-day',format:'small'}),false);
  const endOnly=matchEnrollmentGuidance(normalizeEnrollmentIntent({kind:'demand',level:'HSK 4',windows:[{day:3,latestEnd:'16:00'}]})!,[]);
  assert.equal(endOnly.period,undefined);
});

test('assessment next steps respect both the weekly session limit and the existing schedule',()=>{
  const value=normalizeEnrollmentIntent({kind:'recommend',question:'starting_point',level:'HSK 1',
    maximumWeeklySessions:2,latestEnd:'16:00'})!;
  const threeDays=sample({id:'three',weeklySchedule:{days:[1,3,5],start:'15:00',lessons:1}});
  const tooLate=sample({id:'late',weeklySchedule:{days:[6,7],start:'19:00',lessons:1}});
  assert.deepEqual(matchEnrollmentGuidance(value,[threeDays,tooLate,sample()]).rows?.map(row=>row.id),['fixture-a']);
  assert.equal(matchEnrollmentGuidance(value,[threeDays,tooLate]).kind,'demand');
});

test('one-to-one advisor links take only a time preference evidenced in the current request',()=>{
  const original:EnrollmentGuideAction={kind:'appointment',level:'HSK 1',period:'weekend'};
  const weekend={period:'weekend',evidence:'一对一只方便周末'};
  const actions:EnrollmentGuideAction[]=[original,{...original,kind:'quote',detailFields:['appointment']}];
  for(const action of actions){
    const href=(user:string)=>new URL(enrollmentGuideHref(withExplicitChatAppointmentTime(action,weekend,user)!,'zh','ai_chat'),'http://localhost').searchParams;
    assert.equal(href('如果我问一对一，该怎么约？').has('period'),false);
    assert.equal(href('一对一只方便周末，该怎么约？').get('period'),'weekend');
  }
  assert.equal(withExplicitChatAppointmentTime({kind:'class',period:'weekend'},undefined,'')?.period,'weekend');
});

test('prefer at most two eligible seats ordered by the first session',()=>{
  const action=matchEnrollmentGuidance(normalized(),[
    sample({id:'late',firstLesson:'2027-01-16T15:00'}),
    sample({id:'full',availability:'full'}),
    sample({id:'middle',firstLesson:'2026-12-26T15:00',sessions:24}),
    sample({id:'early'}),
  ]);
  assert.equal(action.kind,'class');
  assert.deepEqual(action.rows?.map(row=>row.id),['early','middle']);
  assert.deepEqual(action.rows?.map(row=>[row.sessions,row.minutes]),[[23,45],[24,45]]);
});

test('check every selected weekly day and fall back separately for full, missing and incomplete schedules',()=>{
  const classWithEvening=sample({weeklySchedule:{days:[6,7],start:'15:00',startByDay:{6:'15:00',7:'19:00'},lessons:1}});
  assert.equal(matchEnrollmentGuidance(normalized(),[classWithEvening]).kind,'demand');
  assert.equal(matchEnrollmentGuidance(normalized(),[sample({availability:'full'})]).kind,'waitlist');
  assert.equal(matchEnrollmentGuidance(normalized(),[sample({weeklySchedule:undefined})]).kind,'unavailable');
  assert.equal(matchEnrollmentGuidance(normalized({days:[0]}),[sample()]).kind,'catalog');
  assert.equal(matchEnrollmentGuidance(normalized({needsReview:true}),[sample()]).kind,'catalog');
  assert.equal(matchEnrollmentGuidance(normalized({kind:'advisor'}),[sample()]).kind,'advisor');
});

test('limit recommendation count without weakening earlier availability, and never swap a referenced class',()=>{
  const {constraints}=resolveConsultationRecommendation({
    kind:'recommend',level:'HSK 1',period:'weekend',days:[6,7],latestEnd:'16:00',
  },undefined,'');
  const {value}=resolveConsultationRecommendation({kind:'recommend',maxRecommendations:1},constraints,'只推荐一个');
  const first=sample();
  const alternative=sample({id:'fixture-b',firstLesson:'2026-12-26T15:00'});
  const tooLate=sample({id:'fixture-c',weeklySchedule:{days:[6,7],start:'15:00',startByDay:{6:'15:00',7:'15:30'},lessons:1}});
  const action=matchEnrollmentGuidance(normalizeEnrollmentIntent(value)!,[first,alternative,tooLate]);
  assert.deepEqual(action.rows?.map(row=>row.id),[first.id]);
  const focus=matchEnrollmentGuidance(normalizeEnrollmentIntent({...value as object,referenceIds:[tooLate.id]})!,[first,alternative,tooLate]);
  assert.equal(focus.kind,'demand');
  assert.deepEqual(focus.scheduleConflict,{day:7,start:'15:30',end:'16:15'});
  assert.equal(focus.rows,undefined);
  const gone=matchEnrollmentGuidance(normalized({referenceIds:['withdrawn']}),[first]);
  assert.equal(gone.referenceUnavailable,true);
});

test('preserve promotion and language, pass safe filters, and leave contact fields blank',()=>{
  const source=new URLSearchParams('p=sample&utm_source=ig&entry_point=linkhub&email=unwanted@example.invalid');
  const href=enrollmentGuideHref({kind:'demand',level:'HSK 1',period:'weekend',format:'standard'},'id','ai_chat',source);
  const url=new URL(href,'https://example.invalid');
  assert.equal(url.pathname,'/enrollment/interest');
  assert.equal(url.searchParams.get('p'),'sample');
  assert.equal(url.searchParams.get('entry_point'),'linkhub');
  assert.equal(url.searchParams.get('enrollment_via'),'ai_chat');
  assert.equal(url.searchParams.get('lang'),'id');
  assert.equal(url.searchParams.has('email'),false);
  assert.deepEqual(enrollmentDemandPrefill(url.searchParams),{level:'HSK 1',period:'weekend',format:'standard',notes:'',phone:''});
  const waitlist=enrollmentGuideHref({kind:'waitlist',classId:'fixture-a'},'zh','whatsapp');
  assert.match(waitlist,/^\/enrollment\/fixture-a\?.*apply=1$/);
  assert.doesNotMatch(waitlist,/join=/);
});

test('chat distinguishes paused intake, catalogue read failures and an explicit opt-out',async()=>{
  const settings={
    MYSQL_TRIAL_URL:'mysql://unused:unused@localhost/uper_local_crm',
    PORTAL_ENV:'dev',TRIAL_DATASET:'local-crm',PORTAL_LOCAL_CUTOVER:'true',
    MYSQL_TRIAL_SOCKET:'/private/tmp/uper-crm-mysql-local3000.sock',
    PORTAL_ENROLLMENT_SIMULATION_MAILBOX:'/private/tmp/guide-unit-test',PORTAL_DEPLOYMENT:'',
    PORTAL_GA_API_SECRET:'',
  };
  const original=Object.fromEntries(Object.keys(settings).map(key=>[key,process.env[key]]));
  Object.assign(process.env,settings);
  let reads=0;
  const client={query:async()=>{reads++;throw Error('Simulated catalogue unavailable');}};
  try{
    const {chatEnrollmentAction}=await import('../server/portal/chatEnrollment');
    process.env.PORTAL_DEPLOYMENT='remote-dev';
    assert.equal((await chatEnrollmentAction(client,normalized(),false,false))?.kind,'paused');
    assert.equal(reads,0);
    process.env.PORTAL_DEPLOYMENT='';
    assert.equal((await chatEnrollmentAction(client,normalized(),false,false))?.kind,'unavailable');
    assert.equal(reads,1);
    assert.equal(await chatEnrollmentAction(client,null,true,false),undefined);
  }finally{
    for(const [key,value] of Object.entries(original)){
      if(value===undefined)delete process.env[key];
      else process.env[key]=value;
    }
  }
});

test('match every teaching day against the latest start and end window, budget, and first date',()=>{
  const mixed=sample({id:'h3-mixed',level:'HSK 3',period:'mixed',sessions:42,price:4158000,firstLesson:'2026-11-27T19:00',
    weeklySchedule:{days:[5,6],start:'19:00',startByDay:{5:'19:00',6:'15:00'},lessons:2}});
  const friday={day:5,earliest:'19:00',latestEnd:'21:00'};
  const saturday={day:6,earliest:'15:00',latestEnd:'17:00'};
  const intent=normalizeEnrollmentIntent({kind:'recommend',level:'HSK 3',windows:[friday,saturday]})!;
  assert.equal(matchEnrollmentGuidance(intent,[mixed]).kind,'class');
  assert.equal(matchEnrollmentGuidance({...intent,maximumTotal:4100000},[mixed]).kind,'demand');
  assert.equal(matchEnrollmentGuidance({...intent,earliestDate:'2026-11-28'},[mixed]).kind,'demand');
  const revised={...intent,windows:[friday,{...saturday,latestEnd:'15:30'}]};
  assert.deepEqual(matchEnrollmentGuidance(revised,[mixed]).scheduleConflict,{day:6,start:'15:00',end:'16:30'});
  assert.equal(normalizeEnrollmentIntent({kind:'recommend',windows:[friday,friday]})?.needsReview,true);
});

test('explicit demand and current quote rendering use verified prices and clarify units',async()=>{
  const {enrollmentQuoteRows,enrollmentReply}=await import('../server/portal/chatEnrollment');
  const intent=normalizeEnrollmentIntent({kind:'quote',level:'HSK 1',formats:['standard','small','one-on-one']})!;
  const groups=[sample(),sample({id:'b',price:920000}),sample({id:'c',format:'small',price:2760000,standardPrice:undefined})];
  const appointments=[{id:'private-a',level:'HSK 1',course:'HSK 1',teacherType:'local' as const,lessons:23,minutes:45,price:350000,standardPrice:400000}];
  const quotes=enrollmentQuoteRows(intent,groups,appointments);
  assert.equal(quotes.length,3);
  const reply=enrollmentReply({kind:'quote',quotes,requestedPeriods:4},'zh');
  assert.match(reply,/实付总价 Rp 920,000（标准总价 Rp 1,150,000） · 每节 Rp 40,000/);
  assert.match(reply,/实付总价 Rp 2,760,000 · 每节 Rp 120,000/);
  assert.match(reply,/整级参考 Rp 8,050,000，4 节参考 Rp 1,400,000.*每节 Rp 350,000/);
  const request=matchEnrollmentGuidance(normalizeEnrollmentIntent({kind:'demand',format:'small'})!,[]);
  assert.equal(request.explicitDemand,true);
  assert.doesNotMatch(enrollmentReply(request,'zh'),/没有符合/);
  assert.match(enrollmentReply(request,'zh'),/无需付款.*不会占用席位/);
  assert.match(enrollmentGuideHref(request,'zh','ai_chat'),/^\/enrollment\/interest\?/);
});

test('following up cannot silently relax a prior availability limit or add a narrower format',()=>{
  const original={kind:'recommend',level:'HSK 3',windows:[{day:6,earliest:'15:00',latestEnd:'15:30'}]};
  const first=resolveConsultationRecommendation(original,undefined,'周六只能上到15:30');
  const previous=JSON.parse(JSON.stringify(first.constraints));
  const drift={...original,format:'small',windows:[{day:6,earliest:'15:00',latestEnd:'17:00'}]};
  const stable=resolveConsultationRecommendation(drift,previous,'具体哪个课冲突？');
  assert.deepEqual(stable.constraints?.windows,previous.windows);
  assert.equal(normalizeEnrollmentIntent(stable.value)?.format,undefined);
  const changed=resolveConsultationRecommendation({...drift,constraintEvidence:'可以上到17:00'},previous,'我现在周六可以上到17:00');
  assert.equal(changed.constraints?.windows?.[0].latestEnd,'17:00');
  assert.equal(normalizeEnrollmentIntent({kind:'recommend',windows:[{day:5,earliest:'19:00',latest:'19:00'}]})?.windows?.[0].latestStart,'19:00');
});

test('a verified current correction replaces old weekday windows during a referenced inspection',()=>{
  const before={level:'HSK 3',days:[6],earliest:'15:00'};
  const inspection={kind:'inspect',referenceIds:['original-class'],fields:['weekly']};
  const correction={evidence:'Friday works again',windows:[{day:5,earliest:'19:00'},{day:6,earliest:'15:00'}],count:1};
  const updated=resolveConsultationRecommendation(inspection,before,'Friday works again. Check the same class.',correction);
  assert.equal(updated.constraints?.days,undefined);
  assert.equal(updated.constraints?.earliest,undefined);
  assert.deepEqual(updated.constraints?.windows?.map(window=>window.day),[5,6]);
  assert.deepEqual(normalizeEnrollmentIntent(updated.value)?.referenceIds,['original-class']);
  assert.equal(normalizeEnrollmentIntent(updated.value)?.maxRecommendations,1);
  assert.equal(resolveConsultationRecommendation(inspection,before,'Check the same class.',correction).constraints,undefined);
});

test('an unverifiable class reference does not fall back to an unrelated quote or recommendation',async()=>{
  const {chatEnrollmentAction}=await import('../server/portal/chatEnrollment');
  let reads=0;
  const client={query:async()=>{reads++;throw Error('No lookup is needed');}};
  for(const kind of ['inspect','quote','recommend']){
    const action=await chatEnrollmentAction(client,{kind,level:'HSK 1',referenceIds:['other-class']},false,false,['original-class']);
    assert.equal(action?.kind,'unavailable');
    assert.equal(action?.referenceUnavailable,true);
  }
  assert.equal(reads,0);
});

test('a price lookup applies the verified period and direction of the first-session bound',async()=>{
  const {enrollmentQuoteRows}=await import('../server/portal/chatEnrollment');
  const quote={kind:'quote',level:'HSK 1',format:'standard',latestDate:'2026-12-01'};
  const {value}=resolveConsultationRecommendation(quote,undefined,'周末班至少下个月开始',{
    evidence:'周末班至少下个月开始',period:'weekend',firstSession:{bound:'on_or_after',date:'2026-12-01'},
  });
  const intent=normalizeEnrollmentIntent(value)!;
  assert.equal(intent.latestDate,undefined);
  assert.deepEqual(enrollmentQuoteRows(intent,[
    sample({id:'wrong-period',period:'weekday-evening'}),
    sample({id:'too-early',firstLesson:'2026-11-28T15:00'}),
    sample(),
  ],[]).map(row=>row.id),['fixture-a']);
});

test('keep the new learner’s schedule across a clarification and a follow-up about tuition',async()=>{
  const {matchingEnrollmentTuition,enrollmentReply}=await import('../server/portal/chatEnrollment');
  const before={level:'HSK 1',period:'weekend',format:'small',maximumTotal:1_000_000,days:[6,7]};
  const turn='改问我姐姐，她只能周二周四晚上。';
  const criteria={evidence:turn,subjectChanged:true,period:'weekday-evening',
    windows:[{day:2,earliest:'18:00'},{day:4,earliest:'18:00'}]};
  const clarification=resolveConsultationRecommendation(null,before,turn,criteria);
  assert.equal(clarification.value,null);
  assert.equal(clarification.constraints?.level,undefined);
  assert.equal(clarification.constraints?.maximumTotal,undefined);
  assert.equal(clarification.constraints?.format,undefined);
  assert.equal(clarification.constraints?.days,undefined);
  assert.deepEqual(clarification.constraints?.windows?.map(window=>window.day),[2,4]);
  assert.equal(resolveConsultationRecommendation(null,before,'我还想看看。',criteria).constraints,undefined);

  const tentative=resolveConsultationRecommendation({kind:'recommend',level:'HSK 2'},before,turn,criteria);
  assert.equal(normalizeEnrollmentIntent(tentative.value)?.level,'HSK 2');
  assert.equal(tentative.constraints?.level,undefined);
  assert.deepEqual(normalizeEnrollmentIntent(tentative.value)?.windows?.map(window=>window.day),[2,4]);
  const noSchedule=resolveConsultationRecommendation({kind:'recommend',level:'HSK 2'},before,turn,
    {subjectChanged:true,evidence:criteria.evidence});
  assert.equal(normalizeEnrollmentIntent(noSchedule.value)?.level,undefined);
  const firstRecommendation=resolveConsultationRecommendation({kind:'recommend',level:'HSK 1'},
    {windows:[{day:6},{day:7}]},'下午都行',{evidence:'下午都行',windows:[{day:6,earliest:'14:00'},{day:7,earliest:'14:00'}]});
  assert.equal(normalizeEnrollmentIntent(firstRecommendation.value)?.level,'HSK 1');
  assert.equal(firstRecommendation.constraints?.level,undefined);

  const pricing=resolveConsultationRecommendation({kind:'quote',question:'matching_tuition',level:'HSK 2'},
    clarification.constraints,'只看姐姐的选择，大概多少钱？');
  const intent=normalizeEnrollmentIntent(pricing.value)!;
  assert.equal(intent.level,'HSK 2');
  assert.equal(pricing.constraints?.level,undefined);
  assert.deepEqual(intent.windows?.map(window=>window.day),[2,4]);
  const incompatible=sample({level:'HSK 2',period:'weekday-evening',price:2376000,
    weeklySchedule:{days:[2,4,5],start:'19:00',lessons:1}});
  const compatible=sample({id:'sister-class',level:'HSK 2',period:'weekday-evening',price:2376000,
    weeklySchedule:{days:[2,4],start:'19:00',lessons:1}});
  const match=matchingEnrollmentTuition(intent,[sample(),incompatible,compatible],true);
  assert.deepEqual(match.rows?.map(row=>row.id),['sister-class']);
  assert.match(enrollmentReply(match,'zh'),/周二、四 19:00.*Rp 2,376,000/);
  const noMatch=matchingEnrollmentTuition(intent,[sample(),incompatible],true);
  assert.equal(noMatch.kind,'demand');
  assert.match(enrollmentReply(noMatch,'zh'),/^目前没有符合.*HSK 2 班课。[\s\S]*供预算参考[\s\S]*Rp 2,376,000/);
  assert.match(enrollmentGuideHref(noMatch,'zh','ai_chat'),/^\/enrollment\/interest\?.*level=2/);
});

test('compare the original pair after a single-class follow-up and keep a singular request singular',async()=>{
  const {enrollmentReply}=await import('../server/portal/chatEnrollment');
  const pair=['first','second'];
  const comparison={kind:'inspect',question:'compare_classes',fields:['first'],referenceIds:['first'],maxRecommendations:1};
  const intent=normalizeEnrollmentIntent(resolveEnrollmentComparison(comparison,pair))!;
  assert.deepEqual(intent.referenceIds,pair);
  assert.equal(intent.maxRecommendations,2);
  assert.deepEqual(normalizeEnrollmentIntent(resolveEnrollmentComparison({...comparison,question:undefined},pair))?.referenceIds,['first']);
  assert.deepEqual(normalizeEnrollmentIntent(resolveEnrollmentComparison({...comparison,referenceIds:['different']},pair))?.referenceIds,[]);
  const rows=enrollmentGuideRows([sample({id:'first',batchNumber:1,firstLesson:'2026-11-28T15:00'}),sample({id:'second',batchNumber:2})]);
  const reply=enrollmentReply({kind:'class',rows,inspection:true,question:intent.question,detailFields:intent.detailFields},'zh');
  assert.match(reply,/2026-11-28 15:00 WIB[\s\S]*2026-12-19 15:00 WIB[\s\S]*相隔 21 天/);
  assert.doesNotMatch(reply,/申请|实付总价/);
});

test('convert Tokyo weekly windows to WIB, including a previous-day rollover',async()=>{
  const {resolveChatLocalSchedule}=await import('../server/portal/chatLocalSchedule');
  const now=new Date('2026-11-20T16:00:00Z');
  const messages=['我只方便周末下午三点。','我住在东京。','周日零点半也行。'];
  const input={timeZone:'Asia/Tokyo',zoneEvidence:'我住在东京',availabilityEvidence:'周末下午三点',
    windows:[{day:6,earliest:'15:00',latestStart:'15:00'},{day:7,earliest:'15:00',latestStart:'15:00'}]};
  const afternoon=resolveChatLocalSchedule(input,messages,now,'zh');
  assert.match(afternoon?.summary??'',/周六 15:00 → 周六 13:00 WIB.*周日 15:00 → 周日 13:00 WIB/);
  assert.deepEqual(afternoon?.windows.map(x=>[x.day,x.earliest,x.latestStart]),[[6,'13:00','13:00'],[7,'13:00','13:00']]);
  const overnight=resolveChatLocalSchedule({...input,availabilityEvidence:'周日零点半',
    windows:[{day:7,earliest:'00:30',latestStart:'00:30'}]},messages,now,'zh');
  assert.deepEqual(overnight?.windows.map(x=>[x.day,x.earliest]),[[6,'22:30']]);
  assert.equal(resolveChatLocalSchedule({...input,zoneEvidence:'我住在首尔'},messages,now,'zh'),undefined);
  assert.equal(resolveChatLocalSchedule({...input,timeZone:'America/New_York'},messages,now,'en'),undefined);
});

test('individual group formats requested together each get a verified recommendation',()=>{
  const options=[
    sample({id:'std1'}),sample({id:'std2'}),sample({id:'sm1',format:'small'}),
  ];
  const intent=normalized({formats:['standard','small'],maxRecommendations:1});
  assert.deepEqual(matchEnrollmentGuidance(intent,options).rows?.map(row=>row.id),['std1','sm1']);
});

test('explain the difference in current tuition before showing the original two classes',async()=>{
  const {enrollmentReply}=await import('../server/portal/chatEnrollment');
  const pair=['standard','small'];
  const comparison=resolveEnrollmentComparison({kind:'inspect',question:'price_difference',referenceIds:['standard']},pair);
  assert.deepEqual(normalizeEnrollmentIntent(comparison)?.referenceIds,pair);
  const rows=enrollmentGuideRows([
    sample({id:'standard',level:'HSK 3',sessions:42,price:4158000,standardPrice:5040000}),
    sample({id:'small',level:'HSK 3',format:'small',sessions:42,price:6300000,standardPrice:8400000}),
  ]);
  const reply=enrollmentReply({kind:'class',question:'price_difference',rows,inspection:true},'zh');
  assert.match(reply,/^两班都是 42 节.*每节贵 Rp 51,000，整班贵 Rp 2,142,000/);
  assert.match(reply,/实付总价 Rp 4,158,000/);
  assert.match(reply,/实付总价 Rp 6,300,000/);
});

test('an advisor link reports the actual unsent status and retains public preferences',async()=>{
  const {enrollmentReply,chatEnrollmentAction}=await import('../server/portal/chatEnrollment');
  const action=await chatEnrollmentAction({query:async()=>{throw Error('No lookup is needed');}},
    {kind:'advisor',level:'HSK 2',format:'one-on-one',period:'weekend'},false,false);
  assert.ok(action);
  assert.match(enrollmentReply(action,'zh'),/由顾问确认.*我没有代你向顾问发送消息/);
  assert.match(enrollmentReply(action,'en'),/haven’t sent a message/);
  assert.match(enrollmentReply(action,'id'),/belum mengirim pesan/);
  assert.match(enrollmentGuideHref(action,'zh','ai_chat'),/level=2.*period=weekend.*format=one-on-one/);
  assert.match(enrollmentReply({...action,question:'advisor_question'},'zh'),/HSK 2 周末一对一/);
  assert.doesNotMatch(enrollmentReply({...action,question:'advisor_send_status'},'zh'),/HSK 2/);
});

test('refund guidance puts approval before original-method processing and preserves status-only lookup',async()=>{
  const {refundConsultationIntent,enrollmentReply}=await import('../server/portal/chatEnrollment');
  assert.deepEqual(refundConsultationIntent('refund',null),{kind:'records',question:'refund'});
  assert.deepEqual(refundConsultationIntent('refund',{kind:'records',question:'records_location'}),{kind:'records',question:'records_location'});
  assert.equal(refundConsultationIntent('other',null),undefined);
  assert.match(enrollmentReply({kind:'records',question:'refund'},'zh'),/CRM 管理者批准.*财务.*原支付渠道.*我的报名/);
  assert.match(enrollmentReply({kind:'records',question:'refund'},'en'),/only after the CRM Manager approves/);
  assert.match(enrollmentReply({kind:'advisor',question:'refund'},'id'),/disetujui Manajer CRM.*Keuangan/);
});

test('an explicitly requested level absent from the catalogue does not fall back to another level',()=>{
  const intent=normalizeEnrollmentIntent({kind:'browse',level:'HSK 6'})!;
  assert.equal(matchEnrollmentGuidance(intent,[sample()]).levelUnavailable,true);
  const demand=matchEnrollmentGuidance({...intent,kind:'demand'},[]);
  const goal=new URL(enrollmentGuideHref(demand,'zh','ai_chat'),'https://example.invalid');
  assert.equal(enrollmentDemandPrefill(goal.searchParams).level,'other');
  assert.equal(goal.pathname,'/enrollment/interest');
});

test('a matching class answers the schedule and budget in text before relying on a card',async()=>{
  const {enrollmentReply}=await import('../server/portal/chatEnrollment');
  const intent=normalizeEnrollmentIntent({kind:'recommend',level:'HSK 3',period:'mixed',fields:['weekly'],referenceIds:['requested']})!;
  const mixed=sample({id:'requested',level:'HSK 3',period:'mixed',sessions:42,price:4158000,firstLesson:'2026-12-18T19:00',
    weeklySchedule:{days:[5,6],start:'19:00',startByDay:{5:'19:00',6:'15:00'},lessons:2}});
  const schedule=matchEnrollmentGuidance(intent,[{...mixed,id:'earlier',firstLesson:'2026-11-27T19:00'},mixed]);
  assert.deepEqual(schedule.rows?.map(row=>row.id),['requested']);
  assert.match(enrollmentReply(schedule,'zh'),/^下方班次的每周课表符合你给出的时间。[\s\S]*五 19:00–20:30；周六 15:00–16:30 WIB.*每次 2 节，共 90 分钟/);
  assert.match(enrollmentReply(schedule,'en'),/Fri 19:00–20:30 \/ Sat 15:00–16:30 WIB/);
  assert.match(enrollmentReply(schedule,'id'),/Jum 19:00–20:30 \/ Sab 15:00–16:30 WIB/);
  const budget=matchEnrollmentGuidance(normalized({maximumTotal:1000000}),[sample(),sample({id:'over-budget',price:1100000})]);
  assert.deepEqual(budget.rows?.map(row=>row.id),['fixture-a']);
  assert.match(enrollmentReply(budget,'zh'),/^.*可以先看 HSK1.*标准班.*Rp 1,000,000 以内[\s\S]*实付总价 Rp 920,000/);
  assert.match(enrollmentReply({...budget,question:'starting_point'},'zh'),/^按你的预算.*标准班.*Rp 1,000,000/);
});

test('current questions are answered using verified facts, allowed actions and destinations',async()=>{
  const {enrollmentReply}=await import('../server/portal/chatEnrollment');
  const classAction=matchEnrollmentGuidance(normalized(),[sample({availability:'limited'})]);
  assert.match(enrollmentReply({...classAction,question:'reserve'},'zh'),/^我无法在聊天里帮你锁位。[\s\S]*余位不多[\s\S]*无需先验证邮箱/);
  assert.doesNotMatch(enrollmentReply({...classAction,question:'reserve',intakePaused:true},'zh'),/提交申请/);
  const full=matchEnrollmentGuidance(normalized({question:'reserve'}),[sample({availability:'full'})]);
  assert.match(enrollmentReply(full,'zh'),/^我无法在聊天里帮你锁位。[\s\S]*已满[\s\S]*候补/);
  assert.match(enrollmentReply({...classAction,question:'period_unit',detailFields:['price']},'zh'),
    /^报价按一节 45 分钟计算。[\s\S]*每节 Rp 40,000/);
  assert.match(enrollmentReply({...classAction,detailFields:['price']},'zh'),/实付总价 Rp 920,000.*标准总价 Rp 1,150,000.*每节 Rp 40,000/);
  assert.match(enrollmentReply({...classAction,question:'view_without_contact',detailFields:['weekly']},'zh'),
    /^可以。查看公开课表、学费和余位无需填电话或验证邮箱。[\s\S]*15:00–15:45 WIB/);
  assert.match(enrollmentReply({...classAction,question:'apply',inspection:true,detailFields:['duration','price']},'zh'),
    /共 23 节，每节 45 分钟[\s\S]*实付总价 Rp 920,000[\s\S]*填写报名资料并提交/);
  assert.match(enrollmentReply({...classAction,question:'starting_point'},'zh'),/^如果你从零开始.*HSK 1.*打开一个班次.*每周时间/);
  const appointment={kind:'quote' as const,question:'appointment' as const,quotes:[{id:'private-a',level:'HSK 1',format:'one-on-one',periods:23,minutes:45,
    actual:350000,unitPriced:true}]};
  assert.match(enrollmentReply(appointment,'zh'),/^一对一由 UPER 顾问约课，不能直接选固定班报名。[\s\S]*每节 Rp 350,000/);
  assert.doesNotMatch(enrollmentReply({...appointment,kind:'appointment'},'zh'),/Rp/);
  assert.match(enrollmentGuideHref(appointment,'zh','ai_chat'),/^\/enrollment\/help\/one-on-one\?.*appointment=private-a/);
  const records={kind:'records' as const};
  const unpaid=normalizeEnrollmentIntent({kind:'records',question:'unpaid_enrollment_status'})?.question;
  assert.equal(enrollmentReply({...records,question:unpaid},'zh'),
    '还没转账、也没上传凭证，报名尚未成功。 在「我的报名」可直接查看本浏览器已授权的订单；查看其他历史订单时，再验证对应报名邮箱。');
  assert.match(enrollmentReply({...records,question:'cancel_unpaid'},'zh'),/^订单仍在付款期限内[\s\S]*自行取消/);
  assert.match(enrollmentReply({...records,question:'avoid_duplicate_payment'},'zh'),/^不用再付.*另一个账户/);
  assert.match(enrollmentReply({...records,question:'original_transfer_proof'},'zh'),/^请用原转账回单.*流水号[\s\S]*入口已关闭/);
  assert.match(enrollmentReply({...records,question:'cancelled_transfer_payment_and_proof'},'en'),/^Do not pay again[\s\S]*original transfer receipt/);
  assert.match(enrollmentReply({...records,question:'proof_after_cancellation'},'zh'),/暂勿再次付款[\s\S]*如果订单仍有[\s\S]*如果入口已关闭/);
  assert.match(enrollmentReply({...records,question:'refund'},'zh'),/CRM 管理者批准.*财务.*原支付渠道/);
  assert.match(enrollmentGuideHref(records,'zh','ai_chat'),/^\/enrollment\/mine\?/);
  assert.equal(normalizeEnrollmentIntent({kind:'records',question:'invented_action'})?.question,undefined);
});

test('identical class facts are stated once and first dates and differences stay tied to the right class',async()=>{
  const {enrollmentReply}=await import('../server/portal/chatEnrollment');
  const second=sample({id:'fixture-b',batchNumber:2,firstLesson:'2027-01-02T15:00'});
  const first=sample({batchNumber:1});
  const same=matchEnrollmentGuidance(normalized(),[second,first]);
  const reply=enrollmentReply(same,'zh');
  assert.equal(reply.split('15:00–15:45').length-1,1);
  assert.equal(reply.split('Rp 920,000').length-1,1);
  assert.match(reply,/12月19日.*2026-12-19/);
  assert.match(reply,/1月2日.*2027-01-02/);
  assert.deepEqual(same.rows?.map(row=>row.id),['fixture-a','fixture-b']);
  const different=matchEnrollmentGuidance(normalized({fields:['weekly','price','first']}),[first,{
    ...second,price:1000000,weeklySchedule:{days:[6,7],start:'16:00',lessons:1},
  }]);
  assert.match(enrollmentReply(different,'zh'),/12月19日.*15:00–15:45.*Rp 920,000/);
  assert.match(enrollmentReply(different,'zh'),/1月2日.*16:00–16:45.*Rp 1,000,000/);
});

test('clarifying the price unit does not repeat tuition unless the learner requests the amount',async()=>{
  const {enrollmentReply}=await import('../server/portal/chatEnrollment');
  const quote={kind:'quote' as const,question:'period_unit' as const,quotes:[
    {id:'group',level:'HSK 3',format:'standard' as const,periods:42,minutes:45,actual:4158000,unitPriced:false},
    {id:'private',level:'HSK 3',format:'one-on-one' as const,periods:42,minutes:45,actual:750000,unitPriced:true},
  ]};
  const unit='报价按一节 45 分钟计算。一次上课如果安排两节，就计两节。';
  assert.equal(enrollmentReply(quote,'zh'),unit);
  assert.match(enrollmentReply({...quote,detailFields:['price']},'zh'),/^报价按一节 45 分钟计算。[^\n]*\n\n- [\s\S]*Rp/);
  const compound=normalizeEnrollmentIntent({kind:'quote',question:'period_unit',fields:['appointment']})!;
  const withAppointment={...quote,detailFields:compound.detailFields,classId:'group'};
  const compoundReply=enrollmentReply(withAppointment,'zh');
  assert.ok(compoundReply.startsWith(unit));
  assert.match(compoundReply,/一对一由 UPER 顾问约课/);
  assert.doesNotMatch(compoundReply,/Rp/);
  const href=new URL(enrollmentGuideHref(withAppointment,'zh','ai_chat'),'https://example.invalid');
  assert.equal(href.pathname,'/enrollment/help/one-on-one');
  assert.equal(href.searchParams.get('appointment'),'private');
  const classAction=matchEnrollmentGuidance(normalized({question:'period_unit'}),[sample()]);
  assert.equal(enrollmentReply(classAction,'zh'),unit);
  const classPrice=matchEnrollmentGuidance(normalized({question:'period_unit',fields:['price']}),[sample()]);
  const classPriceReply=enrollmentReply(classPrice,'zh');
  assert.ok(classPriceReply.startsWith(unit));
  assert.match(classPriceReply,/实付总价 Rp 920,000.*标准总价 Rp 1,150,000.*每节 Rp 40,000/);
});

test('a follow-up about quoted amounts uses the previous tuition and maps each amount to its unit',async()=>{
  const {previousTuitionReply}=await import('../server/portal/chatEnrollment');
  const old=matchEnrollmentGuidance(normalized({fields:['price']}),[sample()]);
  assert.match(previousTuitionReply(old,[],'zh'),/Rp 920,000 是整班实付总价（共 23 节），Rp 40,000 是每节 45 分钟的单价/);
  assert.doesNotMatch(previousTuitionReply(old,[],'zh'),/Rp 1,150,000/);
  assert.match(previousTuitionReply(old,['other-record'],'zh'),/^你指的是哪项报价/);
  const quote={kind:'quote' as const,quotes:[
    {id:'small',level:'HSK 1',format:'small',periods:23,minutes:45,actual:2760000,unitPriced:false},
    {id:'private',level:'HSK 1',format:'one-on-one',periods:23,minutes:45,actual:350000,unitPriced:true},
  ]};
  assert.match(previousTuitionReply(quote,['private'],'zh'),/Rp 350,000 是每节 45 分钟的单价，Rp 8,050,000 是按 23 节估算的整级参考价/);
  assert.doesNotMatch(previousTuitionReply(quote,['private'],'zh'),/整班实付|Rp 2,760,000/);
  assert.match(previousTuitionReply({ ...quote, question:'period_unit' },[],'zh'),/^你指的是哪项报价/);
  assert.match(previousTuitionReply({...quote,question:'group_overview'},[],'zh'),/Rp 2,760,000 是整班实付总价，Rp 120,000 是每节 45 分钟的折合单价/);
});

test('a tuition follow-up keeps all prior options and carries a separate one-to-one booking request',async()=>{
  const {previousTuitionFollowUp}=await import('../server/portal/chatEnrollment');
  const previous:EnrollmentGuideAction={kind:'quote',quotes:[
    {id:'standard',level:'HSK 1',format:'standard',periods:23,minutes:45,actual:920000,unitPriced:false},
    {id:'small',level:'HSK 1',format:'small',periods:23,minutes:45,actual:2760000,unitPriced:false},
    {id:'private',level:'HSK 1',format:'one-on-one',periods:23,minutes:45,actual:350000,unitPriced:true},
  ]};
  const query={kind:'quote',question:'quoted_price_unit',referenceIds:['standard','small','private']};
  const intent=normalizeEnrollmentIntent({...query,fields:['appointment']})!;
  assert.deepEqual(intent.referenceIds,query.referenceIds);
  assert.deepEqual(normalizeEnrollmentIntent({...query,kind:'inspect',question:'apply'})!.referenceIds,['standard','small']);
  const combined=previousTuitionFollowUp(previous,intent,'你刚才说的价格按什么算？一对一怎么约？','zh');
  assert.match(combined.reply,/Rp 920,000[\s\S]*Rp 2,760,000[\s\S]*Rp 350,000[\s\S]*Rp 8,050,000/);
  assert.equal(combined.appointment?.kind,'appointment');
  assert.equal(combined.appointment?.level,'HSK 1');
  const broad=normalizeEnrollmentIntent({...query,referenceIds:['standard'],quoteReferenceEvidence:'旧消息里的要求'})!;
  const all=previousTuitionFollowUp(previous,broad,'这些报价按什么算？','zh');
  assert.equal(all.reply,combined.reply);
  assert.equal(all.appointment,undefined);
  const narrow=normalizeEnrollmentIntent({...query,referenceIds:['private'],quoteReferenceEvidence:'只问一对一'})!;
  const single=previousTuitionFollowUp(previous,narrow,'只问一对一，这两个金额怎么区分？','zh');
  assert.match(single.reply,/Rp 350,000.*Rp 8,050,000/);
  assert.doesNotMatch(single.reply,/Rp 920,000|Rp 2,760,000/);
  const unknown=normalizeEnrollmentIntent({...query,referenceIds:['unknown'],quoteReferenceEvidence:'只问一对一'})!;
  assert.match(previousTuitionFollowUp(previous,unknown,'只问一对一','zh').reply,/^你指的是哪项报价/);
});

test('navigation turns address the specific request while the enrollment state stays intact',async()=>{
  const {enrollmentReply}=await import('../server/portal/chatEnrollment');
  const form=matchEnrollmentGuidance(normalizeEnrollmentIntent({kind:'demand',level:'HSK 2',question:'link_only'})!,[]);
  assert.equal(enrollmentReply(form,'zh'),'选课需求表在下方。');
  assert.match(enrollmentGuideHref(form,'zh','ai_chat'),/^\/enrollment\/interest\?.*level=2/);
  const other=matchEnrollmentGuidance(normalizeEnrollmentIntent({kind:'demand',level:'HSK 6'})!,[]);
  assert.match(enrollmentReply(other,'zh'),/带入：HSK 6.*「其他」，并在备注中填写了所需级别/);
  assert.doesNotMatch(enrollmentReply(other,'zh'),/不确定我的级别/);
  assert.match(enrollmentGuideHref(other,'zh','ai_chat'),/level=other.*requestedLevel=HSK\+6/);
  const records={kind:'records' as const};
  assert.equal(enrollmentReply({...records,question:'records_location'},'zh'),'在「我的报名」可直接查看本浏览器已授权的订单；查看其他历史订单时，再验证对应报名邮箱。');
  assert.match(enrollmentReply({...records,question:'expired_unpaid'},'zh'),/超过付款期限后订单会终止，席位会释放/);
  assert.doesNotMatch(enrollmentReply({kind:'paused',question:'link_only'},'zh'),/选课需求表在下方/);
});

test('public class answers use advertised size and give repeat cards only when the visible status changes',async()=>{
  const {enrollmentReply}=await import('../server/portal/chatEnrollment');
  const rows=enrollmentGuideRows([sample({classSize:{usualMinimum:10,maximum:15},teacher:'安老师',learningOutcomes:'练习自我介绍'})]);
  const action={kind:'class' as const,inspection:true,rows,detailFields:['class_size','teacher','outcomes','seats']};
  assert.match(enrollmentReply(action,'zh'),/10–15 人.*上限 15 人.*安老师.*自我介绍.*查询时有余位/);
  const question=normalizeEnrollmentIntent({kind:'inspect',question:'private_seat_counts'})?.question;
  const counts={...action,question,detailFields:[]};
  for(const [language,publicStatus] of [['zh','查询时有余位'],['en','Seats available when checked'],['id','Tempat tersedia saat diperiksa']] as const){
    const reply=enrollmentReply(counts,language);
    assert.ok(reply.includes(publicStatus));
    assert.doesNotMatch(reply,/不公开|don’t publish|tidak dipublikasikan|占席人数|实收人数|开班门槛/);
  }
  assert.match(enrollmentReply({...counts,rows:[{...rows[0],availability:'full'}]},'zh'),/已满/);
  const timezone=matchEnrollmentGuidance(normalizeEnrollmentIntent({kind:'browse',question:'clarify_timezone'})!,[]);
  assert.equal(timezone.kind,'catalog');
  assert.match(enrollmentReply(timezone,'zh'),/雅加达时间.*当地的时间.*城市或时区/);
  assert.match(enrollmentReply({...timezone,question:'clarify_local_timezone'},'zh'),/^你在哪个城市或时区/);
  assert.match(enrollmentReply({kind:'demand',question:'compare_waitlist'},'zh'),/^建议登记选课需求。候补只等那个班的空位/);
  assert.deepEqual(repeatedEnrollmentCards(action,[action]),['fixture-a']);
  const changed={...action,rows:[{...rows[0],availability:'full' as const}]};
  assert.deepEqual(repeatedEnrollmentCards(changed,[action]),[]);
  assert.match(enrollmentReply({...action,rows:[sample({availability:undefined})]},'zh'),/人数上限暂未公布.*姓名尚未公布.*成果暂未公布.*余位暂无法核实/);
});

test('class comparisons represent each level before limiting cards and name missing levels',async()=>{
  const {enrollmentReply}=await import('../server/portal/chatEnrollment');
  const records=[sample(),sample({id:'duplicate-level'}),sample({id:'level-2',level:'HSK 2'}),sample({id:'level-3',level:'HSK 3'})];
  const levels=['HSK 1','HSK 2','HSK 3','HSK 4'];
  const {rows,missingClassLevels}=enrollmentClassComparison(levels,records);
  assert.deepEqual(rows.map(row=>row.id),['fixture-a','level-2','level-3']);
  assert.deepEqual(missingClassLevels,['HSK 4']);
  assert.match(enrollmentReply({kind:'class',rows:enrollmentGuideRows(rows,levels.length),missingClassLevels,detailFields:['materials']},'zh'),
    /HSK3[\s\S]*HSK 4 目前没有符合这些条件/);
  assert.match(enrollmentReply({kind:'unavailable',missingClassLevels:levels},'zh'),/HSK 1、HSK 2、HSK 3、HSK 4 目前没有/);
});

test('group overview answers size and tuition without selecting a particular batch',async()=>{
  const {enrollmentQuoteRows,enrollmentReply}=await import('../server/portal/chatEnrollment');
  const intent=normalizeEnrollmentIntent({kind:'quote',question:'group_overview',format:'small',level:'HSK 1'})!;
  const quotes=enrollmentQuoteRows(intent,[sample({format:'small',batchNumber:2,price:2760000,classSize:{usualMinimum:4,maximum:6}})],[]);
  const action={kind:'quote' as const,question:intent.question,level:intent.level,format:intent.format,quotes};
  const answer=enrollmentReply(action,'zh');
  assert.match(answer,/^HSK 1 小班为4–6 人。.*Rp 2,760,000.*Rp 120,000/);
  assert.doesNotMatch(answer,/第 2 期/);
  assert.match(enrollmentGuideHref(action,'zh','ai_chat'),/^\/enrollment\?.*format=small/);
});

test('a browse intent that asks to apply verifies intake before giving application, waitlist, or preference links',async()=>{
  const {chatEnrollmentAction,enrollmentReply}=await import('../server/portal/chatEnrollment');
  const keys=['PORTAL_ENV','TRIAL_DATASET','PORTAL_LOCAL_CUTOVER','MYSQL_TRIAL_SOCKET',
    'PORTAL_DEPLOYMENT','PORTAL_ENROLLMENT_SIMULATION_MAILBOX'] as const;
  const saved=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  Object.assign(process.env,{PORTAL_ENV:'dev',TRIAL_DATASET:'local-crm',PORTAL_LOCAL_CUTOVER:'true',
    MYSQL_TRIAL_SOCKET:'/private/tmp/uper-crm-mysql-local3000.sock',PORTAL_DEPLOYMENT:'',
    PORTAL_ENROLLMENT_SIMULATION_MAILBOX:'/tmp/chat-apply-fixture'});
  const broad={kind:'browse',question:'apply'};
  const scoped={...broad,level:'HSK 1',period:'weekend',format:'standard'};
  const run=async(intent:unknown,rows:PublicEnrollmentClass[],references:string[]=[])=>{
    const result=await chatEnrollmentAction({query:async(sql,args)=>{
      if(sql.startsWith("SELECT value FROM portal_settings WHERE id='enrollment_rules'"))return {rows:[{value:{enrollmentEnabled:true}}]};
      if(sql.includes('enrollment_mail_configuration'))return {rows:[{revision:1,config:{accounts:[],delivery:{mode:'simulation',generation:'fixture'}}}]};
      assert.match(sql,/FROM enrollment_classes e/);
      assert.deepEqual(args,[references.length?1:null,references,1,0]);
      return {rows:rows.filter(row=>!references.length||references.includes(row.id)).map(({id,availability,...data})=>
        ({id,data:{...data,capacity:15},opened:0,seats:availability==='full'?15:0}))};
    }},intent,false,false,references);
    assert.ok(result);
    return result;
  };
  try{
    const open=await run(broad,[sample()]);
    assert.equal(open.kind,'catalog');
    assert.match(enrollmentReply(open,'zh'),/^现在可以报名。/);
    const available=await run(scoped,[sample()]);
    assert.equal(available.kind,'class');
    assert.match(enrollmentReply(available,'zh'),/^现在可以报名/);
    const full=await run(scoped,[sample({availability:'full'})]);
    assert.equal(full.kind,'waitlist');
    assert.match(enrollmentReply(full,'zh'),/^符合条件的班次目前已满。.*候补/);
    const none=await run(scoped,[sample({period:'weekday-evening'})]);
    assert.equal(none.kind,'demand');
    assert.match(enrollmentGuideHref(none,'zh','ai_chat'),/^\/enrollment\/interest\?/);
    const tuitionIntent={kind:'quote',question:'matching_tuition',level:'HSK 1'};
    const quoteReads:string[]=[];
    const quote=await chatEnrollmentAction({query:async(sql)=>{
      if(sql.startsWith("SELECT value FROM portal_settings WHERE id='enrollment_rules'"))return {rows:[{value:{enrollmentEnabled:true}}]};
      quoteReads.push(sql);
      assert.match(sql,/FROM enrollment_classes e/);
      const group=sample({weeklySchedule:{days:[6],start:'15:00',lessons:1}});
      return {rows:[{id:group.id,data:group,opened:0,seats:0}]};
    }},tuitionIntent,false,false);
    assert.equal(quote?.kind,'class');
    assert.equal(quoteReads.length,1);
    for(const extra of [{needsReview:true},{level:'unknown'}]){
      let reads=0;
      const unresolved=await chatEnrollmentAction({query:async()=>{
        reads++;
        return {rows:[]};
      }},{...tuitionIntent,...extra},false,false);
      assert.equal(unresolved?.kind,'unavailable');
      assert.equal(reads,0);
    }
    assert.equal((await run(tuitionIntent,[])).kind,'demand');
    const closedQuote=await chatEnrollmentAction({query:async(sql)=>{
      if(sql.startsWith("SELECT value FROM portal_settings WHERE id='enrollment_rules'"))return {rows:[{value:{enrollmentEnabled:true}}]};
      assert.match(sql,/enrollment_classes|enrollment_bank|enrollment_mail_configuration/);
      return {rows:[]};
    }},tuitionIntent,false,false);
    assert.equal(closedQuote?.kind,'catalog');
    const referenceIds=['selected-class'];
    const selected=sample({id:referenceIds[0],availability:'full'});
    const unrelated=sample({id:'unrelated-class',availability:'available'});
    const explicit={...scoped,referenceIds};
    const waitlist=await run(explicit,[selected,unrelated],referenceIds);
    assert.equal(waitlist.kind,'waitlist');
    assert.deepEqual(waitlist.rows?.map(row=>row.id),referenceIds);
    const missing=await run(explicit,[unrelated],referenceIds);
    assert.equal(missing.kind,'unavailable');
    assert.equal(missing.referenceUnavailable,true);
    const recommendation=await run({kind:'recommend',level:'HSK 1',period:'weekend',referenceIds},
      [{...selected,availability:'available'},unrelated],referenceIds);
    assert.deepEqual(recommendation.rows?.map(row=>row.id),referenceIds);
    const failure=await chatEnrollmentAction({query:async()=>{throw Error('query failed');}},broad,false,false);
    assert.equal(failure?.kind,'unavailable');
    assert.match(enrollmentReply(failure!,'zh'),/^暂时无法确认现在能否报名/);
    const paused=await chatEnrollmentAction({query:async(sql)=>{
      if(sql.startsWith("SELECT value FROM portal_settings WHERE id='enrollment_rules'"))return {rows:[{value:{enrollmentEnabled:true}}]};
      assert.match(sql,/enrollment_bank|enrollment_mail_configuration/);return {rows:[]};
    }},broad,false,false);
    assert.equal(paused?.kind,'paused');
    assert.deepEqual(paused?.readinessReasons,['bank_required','mail_required']);
    assert.match(enrollmentReply(paused!,'zh'),/^收款资料尚未就绪.*验证码邮件暂不可用/);
    assert.match(enrollmentGuideHref(paused!,'zh','ai_chat'),/^\/enrollment\/mine\?/);
    const recordsIntent={kind:'records',question:'records_location'};
    const readRecords=async()=>{
      const calls:string[]=[];
      const result=await chatEnrollmentAction({query:async(sql)=>{
      if(sql.startsWith("SELECT value FROM portal_settings WHERE id='enrollment_rules'"))return {rows:[{value:{enrollmentEnabled:true}}]};
        calls.push(sql);
        throw Error('Mail or payment configuration is unavailable');
      }},recordsIntent,false,false);
      assert.deepEqual(calls,[]);
      assert.ok(result);
      return result;
    };
    const records=await readRecords();
    assert.equal(records.kind,'records');
    assert.match(enrollmentGuideHref(records,'zh','ai_chat'),/^\/enrollment\/mine\?/);
    process.env.PORTAL_DEPLOYMENT='remote-dev';
    const disabled=await chatEnrollmentAction({query:async()=>assert.fail('Should not query')},broad,false,false);
    assert.equal(disabled?.recordsAvailable,false);
    assert.deepEqual(disabled?.readinessReasons,['service_disabled']);
    assert.doesNotMatch(enrollmentGuideHref(disabled!,'zh','ai_chat'),/\/mine/);
    const support=await readRecords();
    assert.equal(support.kind,'advisor');
    assert.doesNotMatch(enrollmentGuideHref(support,'zh','ai_chat'),/\/mine/);
  }finally{
    for(const key of keys)if(saved[key]===undefined)delete process.env[key];else process.env[key]=saved[key];
  }
});

test('explicit Chat inspection scopes the availability lookup and keeps reference order', async()=>{
  const {chatEnrollmentAction}=await import('../server/portal/chatEnrollment');
  const ids=['second-class','first-class'];
  const result=await chatEnrollmentAction({query:async(sql,args)=>{
      if(sql.startsWith("SELECT value FROM portal_settings WHERE id='enrollment_rules'"))return {rows:[{value:{enrollmentEnabled:true}}]};
    assert.match(sql,/e.id IN \(:p2\)/);
    assert.deepEqual(args,[1,ids,1,0]);
    return {rows:[{id:ids[1],data:{...sample(),capacity:15},opened:0,seats:2},
      {id:ids[0],data:{...sample(),capacity:15},opened:0,seats:15}]};
  }},{kind:'inspect',question:'compare_classes',referenceIds:ids},false,false,ids);
  assert.equal(result?.kind,'class');
  assert.deepEqual(result?.rows?.map(row=>[row.id,row.availability]),[[ids[0],'full'],[ids[1],'available']]);
});

test('public appointments preserve quoted prices and exclude incomplete or inactive entries',async()=>{
  const {readPublicEnrollmentAppointments}=await import('../server/portal/enrollmentCatalog');
  const template={id:'valid',courseId:'course-valid',teacherType:'local',saleUnitPrice:125000,standardUnitPrice:150000};
  const introduction={en:{audience:'Beginners'},id:{audience:'Pemula'},zh:{audience:'零基础学员'}};
  const course={name:'Mandarin',sessions:12,active:true,teaching:{level:'HSK 1',minutes:45,material:'New Concept Chinese',introduction}};
  const result=await readPublicEnrollmentAppointments({query:async(sql:string)=>{
    assert.match(sql,/JOIN crm_courses/);
    assert.match(sql,/ORDER BY t.id/);
    return {rows:[
      {template:{...template,id:'inactive'},course:{...course,active:false}},
      {template:{...template,id:'missing-price',saleUnitPrice:null},course},
      {template:{...template,id:'missing-teaching'},course:{...course,teaching:null}},
      {template,course},
    ]};
  }});
  assert.deepEqual(result,[{id:'valid',level:'HSK 1',course:'Mandarin',teacherType:'local',
    metaCourse:{courseId:'course-valid',templateId:'valid',level:'HSK 1',format:'one-on-one',teacherOrigin:'indonesia'},
    lessons:12,minutes:45,price:125000,standardPrice:150000}]);
  const detail=await readPublicEnrollmentAppointments({query:async(sql:string,args:unknown[])=>{
    assert.match(sql,/t.id=:p2/);
    assert.equal(args[1],'enrollment_template:valid');
    return {rows:[{template,course}]};
  }},'valid');
  assert.deepEqual(detail,[{...result[0],material:'New Concept Chinese',introduction}]);
});

test('mixed tuition quotes skip availability reads and retain group totals and private unit prices',async()=>{
  const {chatEnrollmentAction}=await import('../server/portal/chatEnrollment');
  const group=sample();
  const lookups:string[]=[];
  const result=await chatEnrollmentAction({query:async(sql,args)=>{
      if(sql.startsWith("SELECT value FROM portal_settings WHERE id='enrollment_rules'"))return {rows:[{value:{enrollmentEnabled:true}}]};
    if(sql.includes('FROM enrollment_classes e')){
      lookups.push('classes');
      assert.deepEqual(args,[null,[],0,0]);
      return {rows:[{id:group.id,data:group,opened:0,seats:null}]};
    }
    lookups.push('appointments');
    assert.match(sql,/JOIN crm_courses/);
    return {rows:[{
      template:{id:'private',teacherType:'local',saleUnitPrice:125000,standardUnitPrice:150000},
      course:{name:'Mandarin',sessions:12,active:true,teaching:{level:group.level,minutes:45}},
    }]};
  }},{kind:'quote',formats:[group.format,'one-on-one']},false,false);
  assert.deepEqual(lookups,['classes','appointments']);
  assert.deepEqual(result?.quotes?.map(row=>[row.id,row.actual,row.unitPriced]),
    [[group.id,group.price,false],['private',125000,true]]);
});

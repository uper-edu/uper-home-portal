import './helpers/mockPortalDatabase.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import type {Express,Request,Response} from 'express';
import {enrollmentRuleDefaults} from '../src/utils/enrollmentRules';
import {enrollmentGuideHref} from '../src/utils/enrollmentGuidance';
import {publicEnrollmentEnabledSql} from '../server/portal/enrollmentOpeningSql';
import {mountEnrollmentRules,readEnrollmentRules} from '../server/portal/enrollmentRules';
import {readPublicEnrollmentClasses,readPublicEnrollmentAppointments,readPublicEnrollmentClassReference} from '../server/portal/enrollmentCatalog';
import {chatEnrollmentAction,enrollmentReply} from '../server/portal/chatEnrollment';
import {publicEnrollmentHistory,readEnrollmentCourseOffers} from '../server/portal/chatEnrollmentOfferings';
import {enrollmentReadiness} from '../server/portal/enrollmentApplication';

test('missing, legacy and malformed switches stay closed; only boolean true opens enrollment',async()=>{
  for(const value of [undefined,{}, {enrollmentEnabled:false},{enrollmentEnabled:'true'},{enrollmentEnabled:1},{enrollmentEnabled:true}]){
    const c={query:async()=>({rows:value?[{value}]:[]})};
    assert.equal((await readEnrollmentRules(c)).enrollmentEnabled,value?.enrollmentEnabled===true);
  }
  let query='';
  await readEnrollmentRules({query:async sql=>{query=sql;return {rows:[]};}},true);
  assert.match(query,/FOR SHARE$/);
});

test('all public catalog readers gate groups, direct references and private offers in the database',async()=>{
  const queries:string[]=[];
  const c={query:async(sql:string)=>{queries.push(sql);assert.ok(sql.includes(publicEnrollmentEnabledSql));return {rows:[]};}};
  assert.deepEqual(await readPublicEnrollmentClasses(c),[]);
  assert.deepEqual(await readPublicEnrollmentClasses(c,{classIds:['old-link'],summaryOnly:true}),[]);
  assert.deepEqual(await readPublicEnrollmentAppointments(c),[]);
  assert.deepEqual(await readPublicEnrollmentAppointments(c,'private-link'),[]);
  assert.equal(await readPublicEnrollmentClassReference(c,'old-link'),null);
  assert.equal(queries.length,5);
});

test('the switch preserves servicing, and simulation cannot bypass closure',async()=>{
  const c={query:async(sql:string)=>{
    assert.match(sql,/enrollment_rules/);
    return {rows:[]};
  }};
  const policy={simulation:true,servicing:true,maintenance:false};
  assert.deepEqual(await enrollmentReadiness(c,policy),{accepting:false,servicing:true,reasons:['enrollment_closed']});
});

test('switch saves enforce authorization, type, revision, audit and request idempotency',async()=>{
  const handlers=new Map<string,(q:Request,r:Response)=>Promise<unknown>>();
  let stored={...enrollmentRuleDefaults,revision:0},allowed=true,writes=0,audits=0;
  const operations=new Map<string,{fingerprint:unknown;result:unknown}>();
  const c={query:async(sql:string,args:unknown[]=[])=>{
    if(sql.startsWith('SELECT * FROM crm_operations'))return {rows:operations.has(String(args[1]))?[operations.get(String(args[1]))]:[]};
    if(sql.includes('SELECT value FROM portal_settings'))return {rows:[{value:structuredClone(stored)}]};
    if(sql.startsWith('UPDATE portal_settings')){stored=structuredClone(args[0]) as typeof stored;writes++;}
    else if(sql.startsWith('INSERT INTO portal_audit'))audits++;
    else if(sql.startsWith('INSERT INTO crm_operations'))operations.set(String(args[1]),{fingerprint:args[2],result:args[3]});
    else assert.match(sql,/INSERT INTO portal_settings/);
    return {rows:[]};
  }};
  mountEnrollmentRules({get:(p:string,h:any)=>handlers.set('GET '+p,h),post:(p:string,h:any)=>handlers.set('POST '+p,h)} as unknown as Express,
    {wrap:fn=>fn,transact:work=>work(c),authorize:async()=>{
      if(!allowed)throw Object.assign(Error('forbidden'),{status:403});return {id:'operator'};
    }});
  const call=async(body:object)=>{
    let result:any;
    const response={set(){return this;},json(data:unknown){result=data;}} as unknown as Response;
    await handlers.get('POST /api/crm/enrollment/rules')!({body,headers:{origin:'http://localhost:3000'},protocol:'http',
      get:()=> 'localhost:3000',is:()=>true} as unknown as Request,response);
    return result;
  };
  const opening={...enrollmentRuleDefaults,enrollmentEnabled:true,revision:0,requestId:'open'};
  allowed=false;
  await assert.rejects(call(opening),{status:403});
  allowed=true;
  await assert.rejects(call({...opening,enrollmentEnabled:'true'}),{message:'enrollment_rules_invalid'});
  assert.equal(writes,0);
  assert.equal((await call(opening)).rules.enrollmentEnabled,true);
  assert.equal((await call(opening)).replayed,true);
  assert.deepEqual([writes,audits],[1,1]);
  await assert.rejects(call({...opening,enrollmentEnabled:false,requestId:'stale'}),{status:409});
  // Older clients updating numeric rules retain the current switch.
  assert.equal((await call({paymentHours:25,replyHours:48,revision:1,requestId:'legacy'})).rules.enrollmentEnabled,true);
  assert.equal((await call({...opening,enrollmentEnabled:false,revision:2,requestId:'close'})).rules.enrollmentEnabled,false);
  assert.deepEqual([writes,audits],[3,3]);
});

const template={id:'course-offer',format:'standard',teacherType:'local',capacity:15,saleUnitPrice:100000,standardUnitPrice:120000};
const course={active:true,name:'HSK 1',sessions:20,teaching:{level:'HSK 1',minutes:45}};
const closedClient={query:async(sql:string)=>{
  if(sql.startsWith('SELECT value FROM portal_settings'))return {rows:[{value:{enrollmentEnabled:false}}]};
  assert.doesNotMatch(sql,/enrollment_classes|first_lesson|weeklySchedule/);
  return {rows:[{template,course}]};
}};

test('closed Chat prices come from course offers, without a batch, timetable or enrollment target',async()=>{
  const action=await chatEnrollmentAction(closedClient,{kind:'quote',level:'HSK 1',format:'standard'},false,false);
  assert.equal(action?.kind,'quote');
  assert.deepEqual(action?.readinessReasons,['enrollment_closed']);
  assert.equal(action?.quotes?.[0].actual,2000000);
  assert.equal(action?.rows,undefined);
  assert.equal(action?.classId,undefined);
  assert.equal(action?.quotes?.[0].batchNumber,undefined);
  assert.equal(action?.quotes?.[0].period,undefined);
  assert.match(enrollmentReply(action!,'zh'),/报名暂未开放/);
  assert.match(enrollmentReply(action!,'zh'),/2,000,000/);
  assert.doesNotMatch(enrollmentGuideHref(action!,'zh','ai_chat'),/course-offer|apply=|appointment=/);
  for(const kind of ['inspect','specifications','viewing']){
    const result=await chatEnrollmentAction(closedClient,{kind,level:'HSK 1',referenceIds:['old-class']},false,false,['old-class']);
    assert.equal(result?.kind,'paused');
    assert.equal(result?.rows,undefined);
  }
});

test('course offers exclude inactive or incomplete prices and preserve private per-period pricing',async()=>{
  const result=await readEnrollmentCourseOffers({query:async()=>({rows:[
    {template,course:{...course,active:false}},
    {template:{...template,saleUnitPrice:null},course},
    {template:{...template,id:'private',format:'one-on-one',capacity:1},course},
  ]})});
  assert.equal(result.length,1);
  assert.equal(result[0].actual,100000);
  assert.equal(result[0].unitPriced,true);
});

test('closed provider history excludes previous class replies while retaining learner messages and general course quotes',()=>{
  const history=[
    {role:'user',content:'旧班次还能报名吗？'},
    {role:'assistant',content:'旧课表',metadata:{enrollment:{rows:[{firstLesson:'2027-01-01T19:00'}]}}},
    {role:'assistant',content:'通用课程报价',metadata:{enrollment:{intakePaused:true}}},
    {role:'assistant',content:'学习建议'},
  ];
  assert.equal(publicEnrollmentHistory(history,true),history);
  assert.deepEqual(publicEnrollmentHistory(history,false).map(m=>m.content),['旧班次还能报名吗？','通用课程报价','学习建议']);
  assert.equal(history.length,4);
});

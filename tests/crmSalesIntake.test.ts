import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {stubModules} from './helpers/moduleStubs.mjs';
import {canCreateSalesCustomer,intakeIdentity,parseSalesIntake} from '../src/utils/crmSalesIntake.ts';
import {validateQuestionnaireAnswers} from '../src/utils/crmQuestionnaire.ts';
import {projectInteractionTimeline} from '../src/utils/crmInteractionTimeline.ts';
import {leadAnalyticRow} from '../src/utils/crmLeadAnalytics.ts';
import {crmValue} from '../src/utils/crmLanguage.ts';
import {CrmSalesIntake,initialIntake,intakeBody} from '../src/components/crm/CrmSalesIntake.tsx';
import {progressContactTime} from '../src/utils/crmProgressDraft.ts';
import {viewerTimeZone} from '../src/utils/crmOperatingTime.ts';

const hook=stubModules([['/cloud/mysql/runtime.mjs',`
  const unused=()=>{throw Error('Unexpected database connection');};
  export const pool={},nativePool={},connection=unused,initialize=unused,tx=unused,event=unused,id=unused;
`]]);
const {mountEnrollmentCrm}=await import('../server/portal/enrollmentCrm.ts');
const {saveSimpleSalesWorkflow}=await import('../server/portal/simpleSalesWorkflow.ts');
hook.deregister();

const actor={id:'rep',active:true,teams:['sales'],roles:['sales'],scope:'own',permissions:['crm.read','crm.write','crm.followup','crm.own'],
  grants:{'crm.read':['own'],'crm.write':['own'],'crm.followup':['own'],'crm.own':['own']}};
const contact={fullName:'Dewi',whatsapp:'0812-1234-5678',email:'Dewi@Example.org'};
const requestId=randomUUID();
const phone={...contact,requestId,source:'转介绍',kind:'discussed',channel:'Phone Call',contactDirection:'sales',
  occurrenceMode:'specified',occurredAt:'2026-01-10T10:30:00+07:00',summary:'希望提升工作口语。\n周末能上课，级别尚未确定。',
  needs:{goal:'工作口语',availability:'周末'}};
const route='/api/crm/sales-intake';
const origin='http://localhost:3000';

// Exercise the real handlers, registry lookup, workflow, evidence, opportunity link and operation.
// Only the underlying SQL client and HTTP transport are in memory.
function fixture(servicing=true){
  let db={profiles:new Map<string,any>(),opps:new Map<string,any>(),ops:new Map<string,any>(),tasks:new Map<string,any>(),reminders:new Map<string,string>(),facts:[] as any[],audit:[] as any[],jobs:[] as any[]};
  const routes=new Map<string,Function>();
  const queries:string[]=[];
  const app={get:(p:string,f:Function)=>routes.set('GET '+p,f),post:(p:string,f:Function)=>routes.set('POST '+p,f)};
  let failReceipt=false;
  let tail=Promise.resolve();
  const transact=(work:Function)=>{
    const result=tail.then(async()=>{
      const staged=structuredClone(db);
      const client={async query(sql:string,args:any[]=[]){
        queries.push(sql);
        const [a,b,c,d,e]=args;
        const rows=(...rows:any[])=>({rows,rowCount:rows.length});
        if(sql.startsWith('SELECT GET_LOCK')){assert.equal(a,'crm-identity-registry-v1');return rows({acquired:true});}
        if(sql.startsWith('SELECT result FROM crm_operations')||sql.startsWith('SELECT * FROM crm_operations')){
          const op=staged.ops.get(a+':'+b);return op?rows(op):rows();
        }
        if(sql.startsWith('INSERT INTO crm_operations')){
          if(failReceipt)throw Error('receipt unavailable');
          assert.ok(!staged.ops.has(a+':'+b));staged.ops.set(a+':'+b,{fingerprint:c,result:d});return rows();
        }
        if(sql.includes('REGEXP_REPLACE')){
          return rows(...[...staged.profiles].filter(([id,p])=>id!==a&&((b&&p.email?.toLowerCase()===b)||
            JSON.parse(c).includes(p.whatsapp?.replace(/\D/g,'')))).map(([id,profile])=>({id,profile})));
        }
        if(sql.includes('AS targets)'))return rows(...JSON.parse(a).filter((id:string)=>staged.profiles.has(id)).map((id:string)=>({id,profile:staged.profiles.get(id)})));
        if(sql.startsWith('INSERT INTO portal_leads')){
          const business_number='20260110-001';staged.profiles.set(a,{...b,businessNumber:business_number});return rows({business_number});
        }
        if(sql.startsWith('SELECT profile FROM portal_leads')||sql.startsWith('SELECT id,profile FROM portal_leads')){
          const profile=staged.profiles.get(a);return profile?rows({id:a,profile}):rows();
        }
        if(sql.startsWith('UPDATE portal_leads SET profile=')){staged.profiles.set(a,b);return rows();}
        if(sql.startsWith('INSERT INTO enrollment_opportunities')){
          staged.opps.set(a,{id:a,lead_id:b,level:c,sales_stage:'progress:unreached',revision:0});return rows();
        }
        if(sql.startsWith('SELECT o.* FROM enrollment_opportunities'))return rows(...[...staged.opps.values()].filter(o=>o.lead_id===a&&o.level===b&&o.sales_stage!=='progress:closed'));
        if(sql.startsWith('SELECT * FROM enrollment_opportunities'))return rows(staged.opps.get(a));
        if(sql.startsWith('UPDATE enrollment_opportunities')){
          const item=staged.opps.get(b);item.sales_stage=a??item.sales_stage;item.revision++;return rows();
        }
        if(sql.includes('FROM identity_candidates i')||sql.includes('FROM enrollment_customer_records r'))return rows();
        if(sql.startsWith('SELECT * FROM followup_tasks'))return rows(...[...staged.tasks.values()].filter(t=>t.lead===a&&t.state==='open'));
        if(sql.startsWith("UPDATE followup_tasks SET status='completed'")){
          Object.assign(staged.tasks.get(a),{state:'completed',outcome:b});return rows({});
        }
        if(sql.startsWith("UPDATE notification_jobs SET state='cancelled'")){
          if(staged.reminders.get(a)!=='pending')return rows();
          staged.reminders.set(a,'cancelled');return rows({});
        }
        if(sql.startsWith('SELECT display_name'))return rows({display_name:'销售甲'});
        if(sql.startsWith('INSERT INTO crm_facts')){staged.facts.push({id:a,leadId:b,kind:c,actor:d,data:e});return rows();}
        if(sql.startsWith('INSERT INTO crm_ai_extractions')){staged.jobs.push(args[7]);return rows();}
        if(sql.startsWith('INSERT INTO portal_audit')){staged.audit.push(args);return rows();}
        throw Error('Unexpected SQL '+sql);
      }};
      const value=await work(client);db=staged;return value;
    });
    tail=result.then(()=>{},()=>{});
    return result;
  };
  mountEnrollmentCrm(app as any,{wrap:fn=>fn,staff:async(q:any)=>q.actor,transact,saveProgress:saveSimpleSalesWorkflow,servicing});
  const call=async(body:any,action='create',who:any=actor,requestOrigin=origin)=>{
    const method=action==='receipt'?'GET':'POST';
    const endpoint=route+(method==='GET'?'/:requestId':action==='preview'?'/preview':'');
    const handler=routes.get(method+' '+endpoint)!;
    let result:any;
    await handler({actor:who,method,body,params:{requestId:body.requestId},protocol:'http',get:()=> 'localhost:3000',headers:{origin:requestOrigin},is:()=>true},
      {set(key:string,value:string){assert.deepEqual([key,value],['Cache-Control','no-store']);return this;},json(data:any){result=data;}});
    return result;
  };
  return {call,queries,get db(){return db;},fail:()=>{failReceipt=true;}};
}

test('sales intake authorizes all own-record capabilities, rejects forged fields and foreign origins before querying',async()=>{
  const f=fixture();
  assert.ok(canCreateSalesCustomer(actor));
  for(const denied of [{...actor,active:false},...actor.permissions.map(key=>({...actor,grants:{...actor.grants,[key]:[]}})),
    ...actor.permissions.map(key=>({...actor,permissions:actor.permissions.filter(p=>p!==key)}))]){
    for(const action of ['preview','create','receipt'])await assert.rejects(f.call(phone,action,denied),{status:403});
  }
  for(const action of ['preview','create'])await assert.rejects(f.call(phone,action,actor,'https://wrong.example'),{status:403});
  for(const key of ['owner','ownerId','currentStage','tier','enrollmentEmailVerified','campaignId','leadId','contactState','opportunityId','connectStatus','sourceRefs'])
    await assert.rejects(f.call({...phone,[key]:'injected'}),{status:400});
  assert.equal(f.queries.length,0);
  assert.throws(()=>validateQuestionnaireAnswers({entryPoint:'sales_manual'}),{status:400});
  assert.throws(()=>validateQuestionnaireAnswers({manualIntake:{actor:'fake'}}),{status:400});
});

test('contact, need and course input use CRM rules and reject inconsistent times and fabricated business facts',()=>{
  assert.equal(intakeIdentity(contact).whatsapp,'+6281212345678');
  assert.equal(intakeIdentity({...contact,whatsapp:''}).email,'dewi@example.org');
  assert.equal(intakeIdentity({...contact,email:''}).email,'');
  for(const change of [{fullName:' '},{email:'abc'},{whatsapp:'not a phone'},{whatsapp:'',email:''},{level:'HSK 9'},
    {summary:' '},{kind:'internal'},{requestId:'x'},{occurredAt:'2026-02-30T20:10:00Z'},{occurredAt:'2026-02-01T13:00'},
    {occurredAt:'2999-01-01T00:00Z'},{occurrenceMode:'unknown'},{occurrenceMode:'now'},{contactDirection:'unknown'},
    {channel:'fake'},{needs:{tier:'Hot'}},{needs:{goal:'a'.repeat(501)}}])
    assert.throws(()=>parseSalesIntake({...phone,...change}),{status:400});
  for(const change of [{level:'HSK 1'},{needs:{availability:'周末'}}])
    assert.throws(()=>parseSalesIntake({...contact,requestId,kind:'internal',...change}),/intake_summary/);
});

test('a backdated real call saves exactly one log and the explicit profile fields without creating a premature opportunity',async()=>{
  const f=fixture();
  assert.deepEqual(await f.call(contact,'preview'),{status:'new'});
  assert.ok(f.queries.every(sql=>sql.startsWith('SELECT')&&!sql.includes('FOR UPDATE')));
  const result=await f.call(phone);
  const p=f.db.profiles.get(result.leadId);
  assert.equal(p.owner,actor.id);assert.equal(p.currentStage,'progress:discovery');assert.equal(p.tier,'Unqualified');
  assert.equal(p.entryPoint,'sales_manual');assert.equal(p.manualIntake.source,phone.source);
  assert.equal(p.enrollmentEmailVerified,undefined);assert.equal(p.followUpLogs.length,1);
  assert.equal(p.goal,'工作口语');assert.equal(p.availability,'周末');
  assert.equal(p.profileFieldMeta.goal.sourceType,'sales_contact');
  assert.equal(p.lastContactedAt,'2026-01-10T03:30:00.000Z');
  assert.equal(f.db.jobs.length,1);assert.deepEqual(f.db.jobs[0].explicitFields,['goal','availability']);
  const tracks=projectInteractionTimeline(p);
  assert.equal(tracks.communication?.text,phone.summary);assert.equal(tracks.sales?.at,p.lastContactedAt);
  assert.equal(tracks.customer,null);assert.equal(tracks.sales?.channel,'Phone Call');
  const metrics=leadAnalyticRow(p,Date.now());
  assert.equal(metrics.contactBeforeRegistration,true);assert.equal(metrics.responseMs,null);
  assert.equal(f.db.opps.size,0);assert.equal(result.opportunityId,null);
  assert.equal(f.db.facts.filter(f=>f.kind==='followup.recorded').length,1);
  assert.equal(f.db.audit.length,2);assert.ok(!JSON.stringify(result).includes(contact.fullName));
  assert.ok(!f.queries.some(q=>/^(INSERT|UPDATE).*(notification|followup_tasks|visitor_sessions|meta_|enrollment_orders|crm_users)/i.test(q)));
});

test('an explicit opportunity links the same real conversation, is replay-safe and keeps unknown time unknown',async()=>{
  const f=fixture();
  const input={...phone,channel:'WhatsApp',contactDirection:'customer',occurrenceMode:'unknown',occurredAt:undefined,
    level:'HSK 2',summary:'客户希望报 HSK 2 周末班。'};
  const results=await Promise.all(Array.from({length:10},()=>f.call(input)));
  const [result]=results;
  assert.ok(results.slice(1).every(v=>v.replayed&&v.opportunityId===result.opportunityId));
  assert.equal(f.db.profiles.size,1);assert.equal(f.db.opps.size,1);
  assert.equal(f.db.ops.size,1);assert.equal(f.db.jobs.length,1);
  const o=f.db.opps.get(result.opportunityId),p=f.db.profiles.get(result.leadId);
  assert.deepEqual([o.lead_id,o.level,o.sales_stage,o.revision],[p.id,'HSK 2','progress:discovery',1]);
  assert.equal(p.followUpLogs.length,1);assert.equal(p.followUpLogs[0].result.opportunity.id,o.id);
  assert.equal(p.followUpLogs[0].id,result.logId);assert.equal(p.lastContactedAt,undefined);
  const timeline=projectInteractionTimeline(p);
  assert.equal(timeline.sales,null);assert.equal(timeline.customer?.timeBasis,'unrecorded');assert.equal(timeline.communication?.at,undefined);
  const count=f.db.audit.length;
  assert.deepEqual(await f.call({requestId},'receipt'),result);
  await assert.rejects(f.call({...input,level:'HSK 3'}),{status:409});
  await assert.rejects(f.call({requestId},'receipt',{...actor,id:'other'}),{status:404});
  f.db.profiles.get(p.id).owner='other';
  await assert.rejects(f.call({requestId},'receipt'),{status:403});
  await assert.rejects(f.call(input),{status:403});
  assert.equal(f.db.audit.length,count);
});

test('profile-only and internal-note saves never assert a real contact',async()=>{
  for(const extra of [{},{summary:'线下转交的 HSK 1 购课意向',level:'HSK 1'}]){
    const f=fixture();
    const result=await f.call({fullName:'Dewi',email:contact.email,requestId,kind:'internal',...extra});
    const p=f.db.profiles.get(result.leadId);
    assert.equal(projectInteractionTimeline(p).communication,null);
    assert.equal(leadAnalyticRow(p,Date.now()).engaged,false);
    assert.equal(p.currentStage,'progress:unreached');
    assert.equal(f.db.jobs.length,extra.level?1:0);assert.equal(f.db.opps.size,extra.level?1:0);
  }
});

test('unique visible matches only link to the authorized record, shared or restricted contacts return no details',async()=>{
  const f=fixture();
  const add=(id:string,p:any)=>f.db.profiles.set(id,{id,owner:actor.id,businessNumber:'TEST',fullName:'A',...p});
  add('original',{whatsapp:'+6281212345678'});
  add('alias',{email:contact.email,identityMergedInto:'original'});
  assert.deepEqual(await f.call(contact,'preview'),{status:'blocked'});
  add('original',{whatsapp:'+6281212345678',email:contact.email});
  assert.deepEqual(await f.call(contact,'preview'),{status:'existing',target:{leadId:'original',revision:0,opportunityId:null,opportunityRevision:null},fullName:'A',businessNumber:'TEST'});
  add('original',{whatsapp:'6281212345678',owner:'other'});
  assert.deepEqual(await f.call(contact,'preview'),{status:'blocked'});
  add('original',{whatsapp:'6281212345678',identityLifecycle:'pending'});
  assert.deepEqual(await f.call(contact,'preview'),{status:'blocked'});
  add('original',{whatsapp:'6281212345678'});
  add('shared',{email:contact.email});
  assert.deepEqual(await f.call(contact,'preview'),{status:'blocked'});
  await assert.rejects(f.call(phone),/intake_duplicate/);
  assert.equal(f.db.facts.length,0);assert.equal(f.db.opps.size,0);
});

test('after a clean preview the registry lock and repeat check reject the second seller without taking ownership',async()=>{
  const f=fixture();
  assert.equal((await f.call(contact,'preview')).status,'new');
  const attempts=await Promise.allSettled([f.call(phone),f.call({...phone,requestId:randomUUID(),email:'',whatsapp:'+62 812 1234 5678'},'create',{...actor,id:'rep2'})]);
  assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(f.db.profiles.size,1);assert.equal(f.db.jobs.length,1);
  const lock=f.queries.findIndex(s=>s.startsWith('SELECT GET_LOCK'));
  const recheck=f.queries.findIndex(s=>s.includes('REGEXP_REPLACE')&&s.endsWith('FOR UPDATE'));
  assert.ok(lock>=0&&lock<recheck&&recheck<f.queries.findIndex(s=>s.startsWith('INSERT INTO portal_leads')));
});

test('failed receipt rolls back the customer, opportunity, profile, evidence and extraction together',async()=>{
  const f=fixture();f.fail();
  await assert.rejects(f.call({...phone,level:'HSK 1'}),/receipt unavailable/);
  for(const store of Object.values(f.db))assert.equal(store instanceof Map?store.size:store.length,0);
});

test('Chinese desktop drawer and draft conversion keep conditional inputs and actual wall clock separate',()=>{
  const html=renderToStaticMarkup(createElement(CrmSalesIntake,{lang:'zh',isLight:true,ownerName:'销售甲',onClose(){},onSaved(){},onBusy(){},onDirty(){}}));
  assert.match(html,/录入客户/);assert.match(html,/自动查重/);assert.match(html,/至少填一项/);
  for(const label of ['客户姓名','手机号','邮箱','沟通方式','沟通内容与中文学习需求','明确购课意向','保存客户'])assert.ok(html.includes(label),label);
  assert.equal(html.match(/<form /g)?.length,1);
  assert.equal(html.match(/<dialog /g)?.length,1);
  assert.doesNotMatch(html,/href=|下一步<|核对客户|<details/);
  assert.match(html,/data-editor="drawer"/);assert.match(html,/aria-required="true"/);
  assert.equal(crmValue('sales_manual','zh'),'销售手工录入');
  const draft={...phone,localTime:'2026-01-10T10:30',...phone.needs,level:'HSK 2'};
  assert.equal(intakeBody(draft,requestId).occurredAt,progressContactTime(draft.localTime,viewerTimeZone()));
  const internal=intakeBody({...draft,kind:'internal'},requestId);
  assert.equal('channel' in internal,false);assert.equal('occurredAt' in internal,false);
});

test('same form appends a real call to an explicitly confirmed customer and reuses only the unique same-level opportunity',async()=>{
  const f=fixture();
  const initial=await f.call({...phone,level:'HSK 2'});
  f.db.opps.get(initial.opportunityId).sales_stage='progress:proposal';
  const preview=await f.call({whatsapp:contact.whatsapp,level:'HSK 2'},'preview');
  assert.equal(preview.status,'existing');
  assert.equal(preview.target.opportunityId,initial.opportunityId);
  const draft={...initialIntake,...contact,kind:'discussed',channel:'Phone Call',contactDirection:'sales',
    occurrenceMode:'now',summary:'希望把周末改为工作日晚上',level:'HSK 2',fullName:'不应覆盖',source:'不应覆盖',goal:'不应覆盖'};
  const append=intakeBody(draft,randomUUID(),preview.target);
  const result=await f.call(JSON.parse(JSON.stringify(append)));
  assert.equal(result.customerCreated,false);assert.equal(result.opportunityCreated,false);
  assert.equal(result.opportunityId,initial.opportunityId);
  assert.equal(f.db.opps.size,1);assert.equal(f.db.profiles.size,1);
  const profile=f.db.profiles.get(initial.leadId);
  assert.equal(profile.followUpLogs.length,2);
  assert.equal(profile.followUpLogs[1].summary,draft.summary);
  assert.equal(profile.goal,phone.needs.goal);assert.equal(profile.fullName,contact.fullName);
  assert.equal(profile.manualIntake.source,phone.source);
  assert.equal(f.db.opps.get(initial.opportunityId).sales_stage,'progress:proposal');
  assert.equal((await f.call(append)).replayed,true);
  await assert.rejects(f.call({...append,requestId:randomUUID()}),{status:409});
  const next=await f.call({whatsapp:contact.whatsapp,level:'HSK 3'},'preview');
  assert.equal(next.target.opportunityId,null);
  const other=await f.call(intakeBody({...draft,level:'HSK 3'},randomUUID(),next.target));
  assert.equal(other.customerCreated,false);assert.equal(other.opportunityCreated,true);
  assert.equal(f.db.profiles.size,1);assert.equal(f.db.opps.size,2);
});

test('no implicit updates on stale previews, cross-owner changes, shared contacts, stopped contact or multiple matching opportunities',async()=>{
  const f=fixture();
  const first=await f.call({...phone,level:'HSK 2'});
  const lookup={whatsapp:contact.whatsapp,level:'HSK 2'};
  const matched=await f.call(lookup,'preview');
  const original=f.db.profiles.get(first.leadId);
  const input={...lookup,kind:'internal',summary:'有 HSK 2 意向',target:matched.target,sameLearner:true,requestId:randomUUID()};
  for(const extra of [{owner:'someone-else'},{identityLifecycle:'pending'},{contactArrangement:{state:'stopped'}},{enrollmentEmailPending:true}]){
    f.db.profiles.set(first.leadId,{...original,...extra});
    assert.deepEqual(await f.call(lookup,'preview'),{status:'blocked'});
    await assert.rejects(f.call(input),{status:409});
  }
  f.db.profiles.set(first.leadId,original);
  for(const change of [{leadId:'other'},{opportunityId:'other'},{revision:0},{opportunityRevision:0}])
    await assert.rejects(f.call({...input,target:{...input.target,...change}}),{status:409});
  for(const change of [{fullName:'overwrite'},{needs:{goal:'change'}},{source:'change'}])
    await assert.rejects(f.call({...input,...change}),{status:400});
  f.db.opps.set('other',{...f.db.opps.get(first.opportunityId),id:'other'});
  assert.deepEqual(await f.call(lookup,'preview'),{status:'ambiguous'});
  await assert.rejects(f.call(input),{status:409});
  assert.equal(f.db.profiles.get(first.leadId).followUpLogs.length,1);
  const noLevel=await f.call({whatsapp:contact.whatsapp},'preview');
  const result=await f.call({...input,level:'',target:noLevel.target,sameLearner:undefined});
  assert.equal(result.opportunityId,null);
  assert.equal(f.db.profiles.get(first.leadId).followUpLogs.length,2);
});

test('an older intake or an undated conversation never replaces the last known contact on an existing profile',async()=>{
  const f=fixture();
  const first=await f.call(phone);
  const original=f.db.profiles.get(first.leadId);
  original.entryPoint='web';
  delete original.manualIntake;
  original.connectStatus='No Response';
  for(const time of [{occurrenceMode:'specified',occurredAt:'2026-01-08T01:00:00Z'},{occurrenceMode:'unknown'}]){
    const {target}=await f.call({email:phone.email},'preview');
    await f.call({target,email:phone.email,requestId:randomUUID(),kind:'discussed',channel:'WhatsApp',contactDirection:'customer',
      summary:'补录此前沟通',...time});
    const p=f.db.profiles.get(first.leadId);
    assert.equal(p.lastContactedAt,original.lastContactedAt);
    assert.equal(p.connectStatus,'No Response');
    assert.equal(p.followUpLogs.at(-1).connectStatus,'Connected');
  }
});

test('internal notes leave open consultations alone and a real call completes only this customer’s first contact task',async()=>{
  const f=fixture();
  const customer=await f.call({...contact,requestId,kind:'internal'});
  for(const id of ['mine','unrelated']){
    f.db.tasks.set(id,{id,lead:id==='mine'?customer.leadId:'other',state:'open',due_at:'2026-01-12T00:00:00Z'});
    f.db.reminders.set(id,'pending');
  }
  const target=async()=>(await f.call({email:phone.email},'preview')).target;
  await f.call({email:phone.email,target:await target(),kind:'internal',summary:'整理了课程资料',requestId:randomUUID()});
  assert.equal(f.db.tasks.get('mine').state,'open');
  assert.equal(f.db.reminders.get('mine'),'pending');
  await f.call({email:phone.email,target:await target(),kind:'discussed',summary:'客户希望周末上课',
    occurrenceMode:'now',channel:'Phone Call',contactDirection:'sales',requestId:randomUUID()});
  assert.equal(f.db.tasks.get('mine').state,'completed');
  assert.equal(f.db.tasks.get('mine').outcome,'connected');
  assert.equal(f.db.reminders.get('mine'),'cancelled');
  assert.equal(f.db.tasks.get('unrelated').state,'open');
  assert.equal(f.db.reminders.get('unrelated'),'pending');
});

test('intake respects disabled enrollment servicing without blocking CRM-only contact saves',async()=>{
  const f=fixture(false);
  const input={...phone,level:'HSK 2'};
  assert.deepEqual(await f.call({...contact,level:'HSK 2'},'preview'),{status:'unavailable'});
  await assert.rejects(f.call(input),{status:409});
  assert.equal(f.db.profiles.size,0);
  assert.equal(f.db.opps.size,0);
  const saved=await f.call(phone);
  assert.equal(saved.customerCreated,true);
  assert.equal(saved.opportunityId,null);
  assert.ok(saved.logId);
});

test('same-level reuse requires confirming the learner and never reconciles unrelated historical orders',async()=>{
  const f=fixture();
  const first=await f.call({...phone,level:'HSK 2'});
  f.db.opps.get(first.opportunityId).learner_name='Sari';
  const lookup={email:phone.email,level:'HSK 2'};
  const {target,learnerName}=await f.call(lookup,'preview');
  assert.equal(learnerName,'Sari');
  const input={...lookup,requestId:randomUUID(),target,kind:'internal',summary:'周末班'};
  for(const sameLearner of [undefined,false,'yes'])await assert.rejects(f.call({...input,sameLearner}),{status:400});
  assert.equal(f.db.profiles.get(first.leadId).followUpLogs.length,1);
  const saved=await f.call({...input,sameLearner:true});
  assert.equal(saved.opportunityId,first.opportunityId);
  assert.ok(!f.queries.some(q=>q.includes('r.opportunity_id IS NULL')||q.startsWith('UPDATE enrollment_customer_records')));
});

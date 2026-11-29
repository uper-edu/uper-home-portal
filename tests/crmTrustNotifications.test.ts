import {syntheticGroupWebhook} from "./helpers/larkGroupWebhook.ts";
import test from 'node:test';
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
if(!process.env.MYSQL_NATIVE_TEST_ENV)test('agreement delivery chain requires approved isolation',{skip:'Synthetic isolated MySQL only'},()=>{});
else await test('current agreement workflow: schedule, retry, deduplicate and cancel without replay',async t=>{
 const {setupNativeTest}=await import('./helpers/mysql.mjs');const f=await setupNativeTest('agreement_chain');
 process.env.PLATFORM_MODE='local';process.env.TEST_AGREEMENT_WEBHOOK='https://open.larksuite.com/open-apis/bot/v2/hook/fixture-crmTrustNotifications-1';
 const {pool,tx}=await import('../server/portal/store.ts');const {saveSimpleSalesWorkflow}=await import('../server/portal/simpleSalesWorkflow.ts');const {tick}=await import('../server/portal/worker.ts');const {defaults}=await import('../server/portal/policy.ts');
 // Lark is off unless the environment's switch is on (tests switch environments); these suites drive the live
 // path with intercepted transport, which is the behaviour from before the switch existed.
 for(const env of ['dev','test','prod'])await pool.query("INSERT INTO portal_settings(id,value) VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE value=:p2",['lark_delivery:'+env,{enabled:true}]);
 // The database remains synthetic. Enable the live branch only while transport is intercepted.
 const oldFetch=globalThis.fetch;let calls=0;
 globalThis.fetch=async(url)=>{assert.equal(String(url),process.env.TEST_AGREEMENT_WEBHOOK);calls++;return new Response(JSON.stringify({code:calls===1?11232:0}),{status:200,headers:{'retry-after':'90'}})};
 process.env.TRIAL_DATASET='local-crm';
 t.after(async()=>{globalThis.fetch=oldFetch;process.env.TRIAL_DATASET='synthetic';delete process.env.TEST_AGREEMENT_WEBHOOK;await pool.end();const c=await mysql.createConnection({user:'root',socketPath:f.socket});try{await c.query('DROP DATABASE IF EXISTS `'+f.name+'`');await c.query('DROP USER IF EXISTS '+mysql.escape(new URL(process.env.MYSQL_TRIAL_URL!).username)+'@localhost');}finally{await c.end()}});
 const now=new Date(),due=new Date(now.getTime()+3600000),lead='synthetic-agreement';
 await pool.query('INSERT INTO portal_leads(id,profile) VALUES(:p1,:p2)',[lead,{id:lead,fullName:'Maya Putri',owner:'synthetic-sales',simpleRevision:0,identityLifecycle:'independent',currentStage:'progress:proposal',followUpLogs:[]}]);
 await pool.query("INSERT INTO notification_channels(id,config) VALUES('synthetic-channel',:p1)",[{mode:'live',encryptedWebhook:syntheticGroupWebhook('synthetic-channel',process.env.TEST_AGREEMENT_WEBHOOK!),maxPerHour:100}]);
 const rule={...defaults,event:'commitment.due',group:'synthetic-channel',channels:['lark'],recipient:'owner',sources:[],tiers:[],states:[],calendarMode:'custom',businessOnly:false,days:[0,1,2,3,4,5,6],start:'00:00',end:'23:59',timezone:'UTC',timing:'immediate',dedupeMinutes:0,retries:[1,5,15],language:'en'};
 await pool.query("INSERT INTO notification_rules(id,version,config,enabled,effective_at) VALUES('synthetic-rule',1,:p1,true,'2020-01-01')",[rule]);
 const save=(revision:number,requestId:string,extra:any)=>tx(c=>saveSimpleSalesWorkflow(c,lead,'synthetic-sales',{workflowVersion:3,recordKind:'internal',expectedRevision:revision,requestId,summary:'TEST customer confirmed course discussion',...extra},()=>true,now));
 const created=await save(0,'create',{commitment:{action:'Confirm course schedule',at:due.toISOString(),timezone:'UTC'}});const agreement=created.lead.commitments[0];
 await tick(now);assert.equal(calls,0);assert.equal((await pool.query('SELECT * FROM notification_jobs')).rows.length,0);
 await tick(new Date(due.getTime()+1000));let jobs=(await pool.query('SELECT * FROM notification_jobs')).rows;assert.equal(jobs.length,1);const id=jobs[0].id;assert.equal(jobs[0].state,'pending',jobs[0].result);assert.equal(Number(jobs[0].attempts),1);assert.equal(calls,1);
 // Worker backoff is wall-clock based: explicitly read its persisted next attempt.
 const retryAt=new Date(jobs[0].due_at);await tick(new Date(retryAt.getTime()-1000));assert.equal(calls,1);
 await tick(new Date(Math.max(due.getTime()+2000,retryAt.getTime()+1000)));jobs=(await pool.query('SELECT * FROM notification_jobs')).rows;assert.equal(jobs[0].id,id);assert.equal(jobs[0].state,'accepted');assert.equal(Number(jobs[0].attempts),2);assert.equal(calls,2);
 for(let i=0;i<3;i++)await tick(new Date(due.getTime()+60000));assert.equal(calls,2);assert.equal((await pool.query('SELECT * FROM notification_jobs')).rows.length,1);
 await save(1,'cancel',{commitmentChange:{id:agreement.id,status:'cancelled',reason:'Customer withdrew agreement'}});await tick(new Date(due.getTime()+120000));assert.equal(calls,2);assert.equal((await pool.query('SELECT * FROM notification_jobs')).rows[0].state,'accepted','accepted history is preserved');
 const next=await save(2,'replacement',{commitment:{action:'Review another course',at:due.toISOString(),timezone:'UTC'}});const second=next.lead.commitments[1];
 await save(3,'cancel-before-due',{commitmentChange:{id:second.id,status:'cancelled'}});await tick(new Date(due.getTime()+180000));assert.equal(calls,2);assert.equal((await pool.query('SELECT * FROM notification_jobs')).rows.length,1);
 const third=await save(4,'pending-create',{commitment:{action:'Confirm revised class',at:due.toISOString(),timezone:'UTC'}});
 globalThis.fetch=async()=>{calls++;return new Response(JSON.stringify({code:11232}),{status:200,headers:{'retry-after':'90'}})};
 await tick(new Date(due.getTime()+240000));assert.equal(calls,3);let pending=(await pool.query("SELECT * FROM notification_jobs WHERE state='pending'")).rows;assert.equal(pending.length,1);
 await save(5,'cancel-backoff',{commitmentChange:{id:third.lead.commitments[2].id,status:'cancelled'}});
 await tick(new Date(due.getTime()+86400000));assert.equal(calls,3,'cancelled agreement cannot retry');assert.equal((await pool.query('SELECT * FROM notification_jobs WHERE id=:p1',[pending[0].id])).rows[0].state,'cancelled');
 assert.equal((await pool.query('SELECT * FROM followup_tasks')).rows.length,0);
});

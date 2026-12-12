import assert from 'node:assert/strict';
import test from 'node:test';
import {receptionHelpProposal,receptionInstruction} from '../src/utils/reception.ts';
import {issueCopy} from '../src/utils/receptionIssueDisplay.ts';
import {receptionWork,receptionMessageIssues} from '../src/utils/receptionWork.ts';
import {raiseReceptionHelp} from '../server/portal/reception.ts';
import {projectReceptionHelp} from '../server/portal/receptionWork.ts';
import {markReceptionIssueReplies,receptionIssueReplySources} from '../src/utils/receptionIssueReply.ts';

const at=new Date('2026-12-12T08:10:00Z');
const base={needed:true,reason:'The customer asks about monthly cost.',category:'knowledge_gap',blocking:false};
const title={zh:'确认小班费用',en:'Check class fees',id:'Periksa biaya kelas'};
const nextStep={zh:'核对整期总价和付款方式。',en:'Check total fees and payment options.',id:'Periksa total biaya dan metode pembayaran.'};
test('optional guidance is bounded plain data and cannot force a routing decision',()=>{
 assert.match(receptionInstruction,/nextStep/);
 assert.deepEqual(receptionHelpProposal(base),base);
 assert.deepEqual(receptionHelpProposal({...base,title,nextStep}),{...base,title,nextStep});
 assert.deepEqual(receptionHelpProposal({...base,title:'bad',nextStep:{zh:2,en:'x'.repeat(161),id:'  '}}),base);
 assert.deepEqual(receptionHelpProposal({...base,needed:false,title,nextStep}),{...base,needed:false});
 assert.deepEqual(receptionHelpProposal({...base,title:{zh:' \n确认  费用 ',id:'x'.repeat(49),fr:'x'},nextStep:{zh:'\u202eabc'},status:'verified',evidenceId:'wrong'}),{...base,title:{zh:'确认 费用'}});
 assert.equal(receptionHelpProposal({...base,blocking:'yes',title,nextStep}),undefined);
});
test('legacy questions and missing translations retain their original reason',()=>{
 const existing:any={id:'help',reason:base.reason,evidenceId:'m1',createdAt:at.toISOString(),state:'waiting'};
 const original=structuredClone(existing);
 const legacy=projectReceptionHelp(existing)!.issues![0];
 for(const lang of ['zh','en','id'] as const){
  assert.ok(issueCopy(legacy,lang).title);
  assert.equal(issueCopy(legacy,lang).step,base.reason);
  assert.deepEqual(issueCopy({...legacy,title,nextStep},lang),{title:title[lang],step:nextStep[lang]});
 }
 assert.equal(issueCopy({...legacy,nextStep:{zh:'仅中文'}},'id').step,base.reason);
 assert.deepEqual(existing,original);
});
for(const channel of ['web','whatsapp'] as const)test(channel+' persists per-question guidance without changing routing, idempotence or delivery',async()=>{
 const before=process.env.PORTAL_ENV;process.env.PORTAL_ENV='dev';
 try{
  const row:any={channel,conversation_id:'fake',owner_id:null,mode:'auto',revision:0,data:{}};
  // In-memory adapter. No connection, workers or external services.
  const db={async query(sql:string,params:any[]){
   if(sql.startsWith('SELECT * FROM reception_threads'))return {rows:[structuredClone(row)]};
   if(sql.startsWith('UPDATE reception_threads'))row.data=structuredClone(params[5]);
   else assert.match(sql,/^(INSERT INTO reception_(threads|activities)|SELECT value FROM portal_settings)/);
   return {rows:[]};
  }};
  const parsed=receptionHelpProposal({...base,title,nextStep})!;
  const add=(id:string)=>raiseReceptionHelp(db,channel,'fake',parsed.reason,id,null,at,{guidance:parsed,category:parsed.category,blocking:parsed.blocking,evidenceIds:[id]});
  await add('m1');await add('m1');await add('m2');
  const help=projectReceptionHelp(row.data.help)!;
  assert.equal(help.issues!.length,2);
  const [a,b]=help.issues!;
  assert.deepEqual(a.title,title);assert.deepEqual(a.nextStep,nextStep);
  assert.equal(a.id,'m1:knowledge_gap');assert.equal(a.reason,base.reason);
  assert.equal(a.status,'open');assert.equal(help.state,'waiting');assert.equal(row.mode,'auto');assert.equal(row.data.automation.paused,undefined);
  const plain=structuredClone(row);for(const i of plain.data.help.issues){delete i.title;delete i.nextStep}
  assert.deepEqual(receptionWork({help,canReply:true},'sales',+at),receptionWork({help:plain.data.help,canReply:true},'sales',+at));
  assert.deepEqual(receptionMessageIssues(help,{id:'m1',direction:'out'}),[]);
  assert.deepEqual(receptionMessageIssues(help,{id:'m1',direction:'in'}),[a]);
  assert.deepEqual(receptionIssueReplySources(help,[b.id],['m1','m2']),['m2']);
  const reply={helpId:help.id,messageId:'new',actor:'sales',at:at.toISOString()};
  for(const state of ['failed','accepted','unknown'])assert.deepEqual(markReceptionIssueReplies(help,[a.id],state,reply),[]);
  assert.deepEqual(markReceptionIssueReplies(help,[a.id],'delivered',reply),[a.id]);
  assert.equal(b.status,'open');assert.equal(receptionMessageIssues(help,{id:'m1',direction:'in'}).length,0);
 }finally{if(before===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=before}
});

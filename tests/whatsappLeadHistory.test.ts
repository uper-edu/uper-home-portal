import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assessHistory,manualSql} from '../scripts/whatsapp-lead-history.mts';

const providers=[{provider:'openai',model:'fixture',url:'https://fixture.invalid',key:'synthetic'}];
const turn=(id:string,body:string,direction='in')=>({id,body,direction,created_at:new Date(),kind:'text',prefill:'0'});
const first=turn('opening','  hI  '),answer=turn('ai','Would you like to book a trial?','out');
const question=turn('real','Are there weekend Mandarin classes?');
const transcript=[first,answer,question,turn('later','Thanks')];
const reply=(source=question,qualification='qualified')=>async()=>Response.json({choices:[{finish_reason:'stop',message:{
 content:JSON.stringify({consultation:{version:'consultation-v3',qualification,subject:'uncertain',subjectChanged:false,
 summary:'synthetic',evidence:[{messageId:source.id,quote:source.body}],facts:[],nextAction:'wait_return',contactInvitation:'none'}})}}]});

test('historical prefill, captured prefill and incomplete transcripts cannot become conversions',async()=>{
 const noModel=async()=>{throw Error('unexpected request')};
 for(const t of [first,{...first,body:'Earlier campaign copy',prefill:'1'}]){
  assert.equal((await assessHistory([t,answer],['Hi'],providers,noModel)).action,'release');
 }
 for(const history of [[],[answer],[{...first,kind:'audio'}],Array(101).fill(first)]){
  assert.equal((await assessHistory(history,['Hi'],providers,noModel)).action,'review');
 }
});
test('review requires a verbatim customer quote outside the prefill and retains the first real turn',async()=>{
 const result=await assessHistory(transcript,['Hi'],providers,async(_,init)=>{
  const prompt=JSON.parse(String(init?.body)).messages[0].content;
  assert.match(prompt,/FIRST genuine course enquiry/);
  assert.match(prompt,/WhatsApp acquisition/);
  return reply()();
 });
 assert.equal(result.action,'qualified');
 assert.equal(result.evidence?.id,'real');
 for(const source of [first,answer,{...question,body:'fabricated'}]){
  assert.equal((await assessHistory(transcript,['Hi'],providers,reply(source))).action,'review');
 }
});
test('only confirmed non-enquiries release a claim, uncertain results and AI failures keep it',async()=>{
 const job=turn('job','Are you hiring?');
 assert.equal((await assessHistory([job],[],providers,reply(job,'not_qualified'))).action,'release');
 for(const request of [reply(question,'uncertain'),reply(question,'withdrawn'),async()=>new Response('',{status:503})]){
  assert.equal((await assessHistory(transcript,['Hi'],providers,request)).action,'review');
 }
 assert.throws(()=>manualSql({action:'review'}));
});
test('manual history SQL is identical to its release increment in each environment',()=>{
 for(const env of ['dev','test','prod']){
  const dir='releases/v20261217223159/'+env+'/sql/';
  const sql=readFileSync(dir+'full.sql','utf8');
  assert.equal(sql,readFileSync(dir+'increments/v20261218022720_whatsapp_history.sql','utf8'));
  assert.ok(sql.includes("p.env='"+env+"'"));
  assert.match(sql,/e.attempts=0/);
  assert.match(sql,/FOR UPDATE OF l,e,s,c,m/);
  assert.match(sql,/INTERVAL 7 DAY/);
 }
});

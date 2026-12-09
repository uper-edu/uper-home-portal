import test from 'node:test';import assert from 'node:assert/strict';
import {recognizeConsultation} from '../server/portal/consultationRecognition';
const text='I want an HSK1 weekend class. My budget is IDR 1000000 for the whole course.';
const messages=[{id:'current',text}],history=[{role:'user',content:text}];
const providers=[{provider:'openai',model:'fixture-primary',url:'https://primary.invalid',key:'PRIVATE-key'},{provider:'openai',model:'fixture-fallback',url:'https://fallback.invalid',key:'PRIVATE-key'}];
const decision=(extra:any={})=>({version:'consultation-v3',qualification:'qualified',subject:'contact',subjectChanged:false,summary:'HSK1 weekends',evidence:[{messageId:'current',quote:text}],facts:[],nextAction:'continue',contactInvitation:'none',...extra});
const response=(value:any)=>Response.json({choices:[{message:{content:JSON.stringify(value)},finish_reason:'stop'}]});
const base={messages,currentMessageIds:['current'],history,providers};
test('a valid current record does not call a model again',async()=>{
 const r=await recognizeConsultation({...base,value:decision(),request:async()=>{throw Error('Unexpected model call');}});assert.equal(r.repair,'not_needed');assert.equal(r.decision?.qualification,'qualified');
});
test('missing metadata is repaired from the current customer turn, never by regenerating its reply',async()=>{
 let calls=0;const r=await recognizeConsultation({...base,value:undefined,request:async(_url,init)=>{calls++;const b=JSON.parse(String(init?.body));assert.match(b.messages[0].content,/Do not write or change a customer reply/);assert.match(b.messages[0].content,/current/);return response({consultation:decision()});}});
 assert.equal(calls,1);assert.equal(r.repair,'recovered');assert.equal(r.model,'fixture-primary');assert.equal(r.decision?.qualification,'qualified');
});
test('a provider failure falls back for recognition only, recording safe metering and failure codes',async()=>{
 const failures:any[]=[],purposes:string[]=[];const r=await recognizeConsultation({...base,value:undefined,request:async(url)=>String(url).includes('primary')?new Response('PRIVATE provider body',{status:429}):response({consultation:decision()}),onCall:(_attempt,purpose)=>purposes.push(purpose),onFailure:f=>failures.push(f)});
 assert.equal(r.repair,'recovered');assert.equal(r.model,'fixture-fallback');assert.deepEqual(purposes,['consultation_record','consultation_record']);assert.equal(failures[0].code,'provider_http_429');assert.doesNotMatch(JSON.stringify(failures),/PRIVATE/);
});
test('old, fabricated or other-customer evidence cannot qualify a failed extraction',async()=>{
 for(const evidence of [[{messageId:'old',quote:text}],[{messageId:'current',quote:'I have paid'}],[{messageId:'foreign',quote:text}]]){
  const r=await recognizeConsultation({...base,value:undefined,request:async()=>response({consultation:decision({evidence})})});assert.equal(r.repair,'failed');assert.equal(r.decision,undefined);assert.ok(r.issues.length);
 }
});
test('unclear intent and contact refusal are explicit model decisions rather than keyword fallbacks',async()=>{
 for(const qualification of ['not_qualified','uncertain','withdrawn']){const r=await recognizeConsultation({...base,value:undefined,request:async()=>response({consultation:decision({qualification,contactInvitation:'declined'})})});assert.equal(r.decision?.qualification,qualification);assert.equal(r.decision?.contactInvitation,'declined');}
});

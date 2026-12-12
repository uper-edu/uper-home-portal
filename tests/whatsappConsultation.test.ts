import test from 'node:test';
import assert from 'node:assert/strict';
import {stubModules} from './helpers/moduleStubs.mjs';
const hooks=stubModules(new Map([
 ['/server/portal/aiServiceConfig.ts',`export const runtimeProviders=async db=>db.providers;`],
 ['/server/portal/enrollmentCatalog.ts',`export const readPublicEnrollmentClasses=async db=>db.classes??[];`],
 ['/server/portal/chatEnrollmentOfferings.ts',`export const readEnrollmentCourseOffers=async()=>[];`],
 ['/server/portal/enrollmentRules.ts',`export const readEnrollmentRules=async()=>({enrollmentEnabled:true});`],
]));
const {whatsappConsultation}=await import('../server/portal/whatsappConsultation.ts');hooks.deregister();
const providers=[{provider:'openai',model:'test-primary',url:'https://primary.invalid',key:'PRIVATE-primary'},{provider:'openai',model:'test-fallback',url:'https://fallback.invalid',key:'PRIVATE-fallback'}];
const db={providers},messages=[{id:'old',direction:'in',body:'SYNTHETIC please connect a person',kind:'text'},{id:'new',direction:'in',body:'SYNTHETIC what is the class schedule?',kind:'text'}];
const valid=(extra:Record<string,unknown>={})=>({reply:'The published classes are live online.',consultation:{version:'consultation-v3',qualification:'qualified',subject:'contact',subjectChanged:false,summary:'Class schedule enquiry',evidence:[{messageId:'new',quote:messages[1].body}],facts:[],nextAction:'continue',contactInvitation:'none'},language:'en',humanRequested:false,courseEnquiry:false,stopContact:false,contact:{},classIds:[],evidenceMessageIds:['new'],...extra});
const response=(content:unknown)=>Response.json({choices:[{message:{content:JSON.stringify(content)},finish_reason:'stop'}]});
test('fallback success retains primary HTTP failure, roles, purpose and per-call state without secrets',async()=>{
 const r=await whatsappConsultation(db,messages,async(url)=>String(url).startsWith('https://primary')?new Response('PRIVATE-provider-body',{status:429}):response(valid()),{currentMessageIds:['new']});
 assert.equal(r.reply,valid().reply);assert.deepEqual(r.failures,[{provider:'openai',model:'test-primary',role:'primary',purpose:'consultation',stage:'request',code:'provider_http_429'}]);
 assert.deepEqual(r.usage?.map(u=>[u.role,u.purpose,u.status,u.errorCode]),[['primary','consultation','error','provider_http_429'],['fallback','consultation','received',undefined]]);
 assert.ok(!JSON.stringify({usage:r.usage,failures:r.failures}).includes('PRIVATE'));
});
test('reference validation failure retains exact safe issue after fallback success',async()=>{
 let primary=0;const r=await whatsappConsultation(db,messages,async(url)=>String(url).startsWith('https://primary')?response(++primary===1?{referenceTopic:'exams_and_programmes'}:valid({classIds:['invented']})):response(valid()));
 assert.deepEqual(r.usage?.map(u=>[u.role,u.purpose,u.status]),[['primary','consultation','received'],['primary','reference','received'],['fallback','consultation','received']]);
 assert.deepEqual(r.failures?.[0],{provider:'openai',model:'test-primary',role:'primary',purpose:'reference',stage:'validation',code:'whatsapp_ai_contract_invalid',issues:['class_ids_invalid']});
});
test('all providers failing preserves each reason and metering, never raw response text',async()=>{
 let failure:any;try{await whatsappConsultation(db,messages,async(url)=>String(url).startsWith('https://primary')?new Response('PRIVATE-auth-error',{status:401}):response(valid({reply:'PRIVATE https://example.invalid'})));}catch(e){failure=e;}
 assert.equal(failure?.message,'whatsapp_ai_unavailable');assert.equal(failure.usage.length,2);assert.equal(failure.failures[0].code,'provider_http_401');assert.deepEqual(failure.failures[1].issues,['reply_contains_url']);
 assert.ok(!JSON.stringify({usage:failure.usage,failures:failure.failures}).includes('PRIVATE'));
});
test('old transfer evidence cannot be used as the current turn; valid current evidence recovers',async()=>{
 let sawPrompt=false;const r=await whatsappConsultation(db,messages,async(url,init)=>{
  const body=JSON.parse(String(init?.body));sawPrompt=body.messages[0].content.includes('currentMessageIds')&&body.messages[0].content.includes('Older transfer requests');
  assert.equal(JSON.parse(body.messages[1].content).currentTurn,false);assert.equal(JSON.parse(body.messages[2].content).currentTurn,true);
  return response(valid({evidenceMessageIds:String(url).startsWith('https://primary')?['old']:['new']}));
 },{currentMessageIds:['new']});assert.ok(sawPrompt);assert.deepEqual(r.failures?.[0].issues,['current_evidence_invalid']);assert.equal(r.humanRequested,false);
});
test('malformed structured responses fail with safe field codes rather than incidental parser exceptions',async()=>{
 for(const bad of [null,[],{reply:3,classIds:{}},valid({contact:42})]){
  let error:any;try{await whatsappConsultation({providers:providers.slice(0,1)},messages,async()=>response(bad));}catch(e){error=e;}
  assert.equal(error?.message,'whatsapp_ai_unavailable');assert.ok(error.failures[0].issues?.length,'A diagnostic must identify a failed contract field');
 }
});

test('a valid class action with missing decision is repaired once by the model rather than silently dropped',async()=>{
 let calls=0;const local={providers,classes:[{id:'class-a'}]};
 const r=await whatsappConsultation(local,messages,async()=>response(++calls===1?valid({classIds:['class-a']}):valid({classIds:['class-a'],courseDecision:{purpose:'recommend',repeat:'none'}})),{currentMessageIds:['new']});
 assert.deepEqual(r.classIds,['class-a']);assert.equal(r.courseDecision?.purpose,'recommend');assert.deepEqual(r.usage?.map(c=>c.purpose),['consultation','course_contract']);assert.equal(r.failures?.length,0);
});

test('WhatsApp course questions read the same active course introduction as Chat',async()=>{
 const introduction={en:{audience:'SYNTHETIC returning beginners',topics:'SYNTHETIC textbook chapters',practice:'SYNTHETIC guided practice',outcomes:'SYNTHETIC everyday phrases'}};
 const queries:string[]=[];
 const source={providers,query:async(sql:string,args:any[])=>{queries.push(sql);assert.deepEqual(args,[['HSK 1']]);return {rows:[{level:'HSK 1',introduction}]};}};
 const {chatCourseContentReply,normalizeChatCourseContent}=await import('../server/portal/chatCourseContent.ts');
 const courseContent={scope:'level',levels:['HSK 1'],fields:['topics','practice']};
 const chat=await chatCourseContentReply(source,normalizeChatCourseContent(courseContent)!,'en');
 const wa=await whatsappConsultation(source,messages,async(_url,init)=>{assert.ok(JSON.parse(String(init?.body)).messages[0].content.includes('New visitors may submit'));return response(valid({reply:'',courseContent}));});
 for(const value of ['SYNTHETIC textbook chapters','SYNTHETIC guided practice']){assert.ok(chat.includes(value));assert.ok(wa.reply.includes(value));}
 assert.ok(!wa.reply.includes('####'));assert.deepEqual(wa.classIds,[]);assert.equal(wa.workspaceEntry,undefined);assert.equal(queries.length,2);
});
test('unsupported course fields are rejected and an unoffered class cannot expose its introduction',async()=>{
 await assert.rejects(whatsappConsultation(db,messages,async()=>response(valid({courseContent:{scope:'level',levels:['HSK 1'],fields:['invented']}}))),/whatsapp_ai_unavailable/);
 const result=await whatsappConsultation(db,messages,async()=>response(valid({reply:'',courseContent:{scope:'class',referenceIds:['not-shown'],fields:['topics']}})));
 assert.match(result.reply,/could not be verified|unavailable/);assert.ok(!result.reply.includes('SYNTHETIC textbook'));
});
test('an explicit assessment action shares the website workspace and ordinary replies add no assessment',async()=>{
 const result=await whatsappConsultation(db,messages,async()=>response(valid({reply:'Use the free assessment button.',workspaceAction:'assessment'})));
 assert.deepEqual(result.workspaceEntry,{action:'assessment',language:'en'});assert.deepEqual(result.classIds,[]);
 const ordinary=await whatsappConsultation(db,messages,async()=>response(valid()));assert.equal(ordinary.workspaceEntry,undefined);
 for(const workspaceAction of ['https://other.invalid','learning_profile',{}])await assert.rejects(whatsappConsultation(db,messages,async()=>response(valid({workspaceAction}))),/whatsapp_ai_unavailable/);
});

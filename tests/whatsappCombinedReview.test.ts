import test from 'node:test';
import assert from 'node:assert/strict';
import {stubModules} from './helpers/moduleStubs.mjs';
import {canCombineReview} from '../server/portal/whatsappContactReview.ts';

// Real worker, model response parser, contact review and policy application.
// No network, credentials, clocks or customer tables. Fail on any unexpected write.
const stubs=stubModules(new Map(Object.entries({
 'aiServiceConfig':'export const runtimeProviders=db=>db.providers;',
 'enrollmentCatalog':'export const readPublicEnrollmentClasses=async()=>[];',
 'chatEnrollmentOfferings':'export const readEnrollmentCourseOffers=async()=>[];',
 'enrollmentRules':'export const readEnrollmentRules=async()=>({enrollmentEnabled:true});',
 'receptionWork':'export const receptionVerifiedContext=()=>undefined;',
 'receptionPending':'export const deferReceptionMessages=(db,id,ids,why)=>db.events.push(why),markReceptionMessageCoverage=()=>{};',
 'reception':'export const receptionThread=db=>db.thread,saveReception=()=>{},receptionActivity=()=>{},raiseReceptionHelp=db=>db.events.push("help"),maintainReceptionHelp=()=>{},pauseReceptionAutomation=()=>{};',
 'receptionEvents':'export const publishReceptionChange=()=>{};',
 'whatsappSettings':'export const waEnvironment=()=>"dev",readWhatsAppSettings=db=>({mode:"simulation",revision:db.settings}),whatsAppCredential=()=>{throw Error("unexpected credentials")};',
 'whatsappDelivery':'export const dispatchWhatsApp=()=>{throw Error("no sends")};',
 'whatsappClassMessages':'export const resolveWhatsAppClassSelection=()=>null,prepareWhatsAppClassMessage=(db,row,result)=>({body:result.reply,kind:"text",data:{}});',
 'whatsappConversions':'export const dispatchWhatsAppConversions=()=>{throw Error("no events")};',
 'whatsappPrivacy':'export const maintainWhatsAppEvidence=()=>{};',
 'enrollmentWhatsAppNotices':'export const dispatchEnrollmentWhatsAppNotices=()=>{throw Error("no notices")};',
 'consultationServices':'export const applyWhatsAppConsultationService=()=>{throw Error("no services")};',
 'consultationRecords':'export const recordConsultationDecision=()=>undefined,consultationModelContext=()=>({channel:"whatsapp"}),readConsultationRecord=()=>undefined;',
 'consultationAcquisition':'export const recordConsultationAcquisition=()=>{throw Error("no acquisition")};',
 'consultationMonitorTelemetry':'export const recordMonitorCalls=(db,ch,c,id,calls)=>db.usage.push(...calls);',
 'trustWorkflow':'export const fact=()=>{},invalid=code=>{throw Error(code)};',
 'identityReview':'export const discoverIdentity=()=>false;',
 'identityConsolidation':'export const lockIdentityRegistry=()=>{},canonicalIdentity=db=>db.lead,assertIdentitySalesAllowed=()=>{};'
}).map(([k,v])=>['/server/portal/'+k+'.ts',v])));
const {processWhatsApp}=await import('../server/portal/whatsappWorker.ts');
const {whatsappConsultation}=await import('../server/portal/whatsappConsultation.ts');
const {reviewContactInstructions}=await import('../server/portal/contactUnderstanding.ts');
stubs.deregister();

const clock=new Date('2026-12-12T10:15:00Z');
function fixture(body='What is the tuition?'){
 const msg={id:'m1',kind:'text',direction:'in',body,created_at:clock,data:{contactReview:{state:'pending'}}};
 const row={id:'demo',lead_id:'lead1',revision:1,control:'ai',owner_id:null};
 const evidence=[{messageId:msg.id,quote:body}];
 const decision:any={stop:'none',followup:'answer',service:true,evidence};
 const opts={reference:false,late:false,suggest:false,override:undefined as unknown,missing:false,conflict:false,lost:false,failReply:false,failReview:false,during:()=>{}};
 const db:any={events:[] as string[],usage:[],providers:[{provider:'openai',model:'demo',url:'https://never.invalid',key:'unused'}],
  thread:{data:{contactReviewVersion:1},mode:'auto'},settings:1,lead:{id:'lead1',profile:{}},
  query:async(sql:string,params:any[])=>{
   const rows=(...data:any[])=>({rows:data});
   if(sql.startsWith('SELECT j.id FROM whatsapp_jobs j JOIN'))return opts.lost?rows():rows({id:'j1'});
   if(sql.startsWith('SELECT j.id,j.conversation_id'))return rows({id:'j1',conversation_id:'demo'});
   if(sql.startsWith('SELECT * FROM whatsapp_conversations'))return rows({...row});
   if(sql.startsWith('SELECT id FROM whatsapp_jobs')&&sql.includes('claimed_at=:p3'))return opts.lost?rows():rows({id:'j1'});
   if(sql.startsWith('SELECT id FROM whatsapp_jobs'))return rows();
   if(sql.startsWith('SELECT id,message_id,created_at FROM whatsapp_jobs'))return rows({id:'j1',message_id:'m1',created_at:clock});
   if(sql==='SELECT profile FROM portal_leads WHERE id=:p1 FOR UPDATE')return rows(db.lead);
   if(sql.startsWith('SELECT id,profile FROM portal_leads'))return rows(db.lead);
   if(sql.includes("direction IN ('in','out')"))assert.ok(sql.includes("state NOT IN ('failed','cancelled','pending','sending','unknown')"));
   if(opts.late&&sql.includes("direction IN ('in','out')"))return rows({id:'newer',direction:'out',actor:'ai',kind:'text',body:'A newer reply',created_at:new Date(clock.getTime()+2500),data:{}},msg);
   if(opts.suggest&&sql.includes("direction IN ('in','out')"))return rows(msg,{id:'earlier',direction:'out',body:'Welcome',kind:'text',data:{}});
   if(sql.startsWith('SELECT id,direction,body')||sql.startsWith('SELECT id,created_at,data FROM whatsapp_messages'))return rows(msg);
   if(sql.startsWith('UPDATE whatsapp_jobs'))return rows();
   if(sql.startsWith('UPDATE portal_leads SET profile')){db.lead.profile=params[1];db.events.push('profile');return rows()}
   if(sql.startsWith('UPDATE whatsapp_messages SET data=JSON_SET')){
    if(sql.includes('contactReview.diagnostics'))db.events.push(params[3].source);
    if(sql.includes("'reviewed'"))db.events.push('reviewed');
    if(sql.includes("'needs_review'"))db.events.push('needs_review');
    return rows();
   }
   if(sql.startsWith('UPDATE whatsapp_conversations SET control='))return rows();
   if(sql.startsWith('INSERT INTO whatsapp_messages')){db.events.push('outbox');db.outgoing=params;return rows()}
   throw Error('Unexpected SQL '+sql);
  }
 };
 const calls:string[]=[];
 const response=(v:any)=>Response.json({choices:[{message:{content:JSON.stringify(v)},finish_reason:'stop'}]});
 const consult=async (d:any,m:any,_req:any,context:any)=>{
  assert.equal(context.combinedReview,true);
  opts.during();
  return whatsappConsultation(d,m,async (_url,req)=>{
   calls.push('consultation');
   if(opts.failReply)return new Response(null,{status:503});
   if(opts.reference&&calls.length===1)return response({referenceTopic:'office_and_careers',stopContact:false,
     consultation:{contactControl:{...decision,service:false,followup:'none'}}});
   assert.match(String(req?.body),/ALWAYS include consultation.contactControl/);
   assert.match(String(req?.body),/Never ask for promotional consent/);
   return response({...(opts.suggest?{permissionHint:{topic:'timetable',messageId:'m1'},receptionHelp:{needed:false,reason:''}}:{}),reply:'Let me check.',language:'en',humanRequested:false,courseEnquiry:false,contact:{},classIds:[],evidenceMessageIds:['m1'],
    stopContact:opts.conflict||['whatsapp','all'].includes(decision.stop),
    consultation:{version:'consultation-v3',qualification:opts.suggest?'qualified':'uncertain',subject:'contact',subjectChanged:false,
     summary:'Test',evidence,facts:[],nextAction:'continue',contactInvitation:'none',...(!opts.missing?{contactControl:decision}:{})}});
  },context);
 };
 const contactReview=(d:any,m:any,ids:string[])=>reviewContactInstructions(d,m,ids,async(_url,req)=>{
  assert.match(String(req?.body),/A bare yes or ambiguous reply alone must never grant marketing permission/);
  calls.push('review');return opts.failReview?new Response(null,{status:500}):response(opts.override??decision);
 });
 const run=()=>processWhatsApp({clock,transaction:async work=>work(db),consult,contactReview});
 return {run,decision,db,calls,row,opts,msg};
}
test('one provider request produces both reply and permission, reviewed before the outbox',async()=>{
 const f=fixture('Please send monthly timetables via WhatsApp.');
 Object.assign(f.decision,{followup:'marketing',advice:{topics:['timetable'],frequency:'ongoing'}});
 assert.equal((await f.run())?.state,'queued');
 assert.deepEqual(f.calls,['consultation']);
 assert.deepEqual(f.db.events,['combined','profile','reviewed','outbox']);
 assert.deepEqual(f.db.usage.map((u:any)=>u.purpose),['consultation']);
 assert.equal(f.db.lead.profile.contactPreferences.requests.marketing.advice.topics[0],'timetable');
});
for(const stop of ['whatsapp','all'])test(stop+' stops before any queued reply',async()=>{
 const f=fixture('Please stop contacting me.');Object.assign(f.decision,{stop,service:false,followup:'none'});
 await f.run();assert.deepEqual(f.calls,['consultation']);assert.equal(f.db.lead.profile.contactPreferences.stops[stop].quote,f.msg.body);
 assert.ok(!f.db.events.includes('outbox'));
});
test('marketing refusal does not suppress a current service question',async()=>{
 const f=fixture('No more promotions. How much is HSK 1?');f.decision.stop='whatsapp_marketing';
 await f.run();assert.ok(f.db.lead.profile.contactPreferences.stops.whatsapp_marketing);
 assert.deepEqual(f.calls,['consultation']);assert.ok(f.db.events.includes('outbox'));
});
test('a reference lookup may refine a service request without manufacturing an opt-out',async()=>{
 const f=fixture('Are there teaching vacancies?');f.opts.reference=true;
 assert.equal((await f.run())?.state,'queued');
 assert.deepEqual(f.calls,['consultation','consultation','review']);
 assert.ok(f.db.events.includes('outbox'));
 assert.ok(!f.db.events.includes('needs_review'));
});
test('missing control falls back once and reuses the generated reply',async()=>{
 const f=fixture();f.opts.missing=true;await f.run();
 assert.deepEqual(f.calls,['consultation','review']);assert.ok(f.db.events.includes('outbox'));
 assert.deepEqual(f.db.usage.map((u:any)=>u.purpose),['consultation','contact_preferences']);
});
for(const mode of ['conflict','failReview','invalidQuote','failReply','lost','newTurn','takeover','config','withdrawal','identity'])test('no outgoing message on '+mode,async()=>{
 const f=fixture();
 if(mode==='invalidQuote')f.decision.evidence=[{messageId:'m1',quote:'unrelated text'}];
 if(mode==='failReview'){f.opts.missing=true;f.opts.failReview=true}
 if(mode==='failReply')f.opts.failReply=true;
 if(mode==='lost')f.opts.lost=true;
 if(mode==='conflict')f.opts.conflict=true;
 if(mode==='newTurn')f.opts.during=()=>{f.row.revision++};
 if(mode==='takeover')f.opts.during=()=>{f.db.thread.mode='manual'};
 if(mode==='withdrawal')f.opts.during=()=>{f.db.lead.profile.contactPreferences={version:1,requests:{},stops:{whatsapp_marketing:{at:clock.toISOString()}}}};
 if(mode==='identity')f.opts.during=()=>{f.row.lead_id='new-customer'};
 if(mode==='config')f.opts.during=()=>{f.db.settings++};
 await f.run();assert.ok(!f.db.events.includes('outbox'));
 if(['conflict','failReview','invalidQuote'].includes(mode))assert.ok(f.db.events.includes('needs_review'));
 if(['lost','newTurn','identity','withdrawal'].includes(mode))assert.ok(!f.db.events.includes('profile'));
});
test('already assigned and previously stopped conversations retain independent analysis',async()=>{
 for(const mode of ['manual','stopped']){
  const f=fixture();
  if(mode==='manual')f.db.thread.mode='manual';
  else f.db.lead.profile.whatsappContactStoppedAt='2026-12-01T11:00:00.000Z';
  await f.run();assert.deepEqual(f.calls,['review']);assert.ok(!f.db.events.includes('outbox'));
 }
});
test('mixed batch, product selection and attachment never take the combined branch',()=>{
 const f=fixture(),state={control:'ai',channel:'whatsapp',mode:'auto' as const};
 assert.equal(canCombineReview(state,{},[f.msg],2),false);
 assert.equal(canCombineReview({...state,channel:'web'},{},[f.msg],1),false);
 for(const kind of ['interactive','image','audio'])assert.equal(canCombineReview(state,{},[{...f.msg,kind}],1),false);
});
test('losing a separate review claim cannot overwrite a newer judgement',async()=>{
 const f=fixture();
 f.db.thread.mode='manual';f.opts.lost=true;
 assert.equal((await f.run())?.state,'superseded');
 assert.deepEqual(f.calls,['review']);
 assert.deepEqual(f.db.events,[]);
});

test('unsupported or empty advisory data is never interpreted as a topic',async()=>{
 const f=fixture();f.decision.advice={topics:['trial'],frequency:'ongoing'};
 await f.run();
 const r=f.db.lead.profile.contactPreferences.requests;
 assert.ok(r.answer);assert.equal(r.answer.advice,undefined);
 assert.equal(r.marketing,undefined);
});
test('an independent stop always wins over a generated draft without a control',async()=>{
 const f=fixture('Stop WhatsApp messages.');
 f.opts.missing=true;
 f.opts.override={...f.decision,stop:'whatsapp',followup:'none',service:false};
 assert.equal((await f.run())?.state,'contact_reviewed');
 assert.deepEqual(f.calls,['consultation','review']);
 assert.ok(f.db.lead.profile.contactPreferences.stops.whatsapp);
 assert.ok(!f.db.events.includes('outbox'));
});

test('a marketing restriction with mismatched evidence cannot silently become permission',async()=>{
 const f=fixture('Stop promotions.');
 f.opts.override={...f.decision,followup:'marketing'};
 f.decision.stop='whatsapp_marketing';
 f.decision.evidence=[{messageId:'wrong',quote:f.msg.body}];
 await f.run();
 assert.ok(f.db.events.includes('needs_review'));
 assert.ok(!f.db.events.includes('outbox')&&!f.db.events.includes('profile'));
});

test('one call stores only a private topic pointer and leaves the outgoing answer unchanged',async()=>{
 const f=fixture('I am looking for HSK 2 classes. What schedules do you have?');
 f.opts.suggest=true;
 await f.run();
 assert.deepEqual(f.calls,['consultation']);
 assert.equal(f.db.outgoing[5],'Let me check.');
 assert.deepEqual(f.db.outgoing[6].permissionHint,{topic:'timetable',messageId:'m1'});
 assert.equal(f.db.lead.profile.contactPreferences.requests.marketing,undefined);
});
test('marketing opt-out cannot produce a sales hint even if the model proposes one',async()=>{
 const f=fixture('Please stop promotions. What is the price?');
 f.opts.suggest=true;f.decision.stop='whatsapp_marketing';
 await f.run();
 assert.equal(f.db.outgoing[6].permissionHint,undefined);
 assert.ok(f.db.lead.profile.contactPreferences.stops.whatsapp_marketing);
});

test('a short acknowledgement marked ambiguous by review never grants ongoing permission',async()=>{
 const f=fixture('可以');
 f.db.thread.mode='manual';
 Object.assign(f.decision,{followup:'none',service:false,advice:{topics:['trial'],frequency:'ongoing'}});
 await f.run();
 assert.deepEqual(f.calls,['review']);
 assert.equal(f.db.lead.profile.contactPreferences?.requests?.marketing,undefined);
 assert.ok(!f.db.events.includes('outbox'));
});
test('the first inbound cannot generate an optional topic even with a qualified model response',async()=>{
 const f=fixture('Which courses are available?');
 f.opts.suggest=true;
 const query=f.db.query;
 f.db.query=async(sql:string,p:any[])=>sql.includes("direction IN ('in','out')")?{rows:[f.msg]}:query(sql,p);
 await f.run();
 assert.deepEqual(f.calls,['consultation']);
 assert.equal(f.db.outgoing[6].permissionHint,undefined);
});

test('a delayed first message still gets its contact review without an automatic reply',async()=>{
 const f=fixture('Please stop contacting me on WhatsApp.');
 f.opts.late=true;
 Object.assign(f.decision,{stop:'whatsapp',followup:'none',service:false});
 assert.equal((await f.run())?.state,'contact_reviewed');
 assert.deepEqual(f.calls,['review']);
 assert.ok(f.db.lead.profile.contactPreferences.stops.whatsapp);
 assert.ok(f.db.events.includes('reviewed'));
 assert.ok(!f.db.events.includes('outbox'));
});

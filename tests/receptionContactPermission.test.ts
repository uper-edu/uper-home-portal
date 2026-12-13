import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {currentInquiryHint,inquiryAvailable,permissionQuestions,readInquiryHint,selectedInquiry,withInquiryDraft} from '../src/utils/contactInquiry.ts';
import {permissionHistory,contactSummary,contactTemplateAdvice,wakeTemplates} from '../src/utils/receptionContactPermission.ts';
import {readContactDecision,templateContactBasis} from '../src/utils/contactPreferences.ts';
import {withTemplateAdviceVersion} from '../server/portal/whatsappTemplateAdvice.ts';

const css=registerHooks({load(url,context,next){return url.endsWith('.css')?{format:'module',source:'export default {}',shortCircuit:true}:next(url,context);}});
const {PermissionRecords,PermissionOverview,TemplateAdviceList}=await import('../src/components/crm/ReceptionContactPermission.tsx');
const {ReceptionPermissionInquiry}=await import('../src/components/crm/ReceptionPermissionInquiry.tsx');
const {ReceptionTemplateComposer}=await import('../src/components/crm/ReceptionTemplateComposer.tsx');
const {ReceptionCustomerWorkspace}=await import('../src/components/crm/ReceptionCustomerWorkspace.tsx');
css.deregister();

const channel='whatsapp',id='sample';
const evidence={channel,conversationId:id,actor:'ai',messageId:'m1',quote:'Please send trial invitations and schedules.',at:'2026-12-11T11:00:00Z'};
const marketing={...evidence,id:'sub',purpose:'marketing',advice:{topics:['trial','timetable'],frequency:'ongoing'}};
const answer={...evidence,id:'answer',quote:'What does it cost?',purpose:'answer'};
const stop={...evidence,quote:'Stop marketing messages.',at:'2026-12-10T08:00:00Z'};
const profile=(requests:object,stops:object={})=>({contactPreferences:{version:1,requests,stops}});
const summary=(requests:object,stops:object={})=>contactSummary({channel,id,profile:profile(requests,stops)});
const templates=wakeTemplates.map(({name})=>({name,status:'APPROVED',language:'id',category:'MARKETING',adviceVerified:true,data:{components:[{type:'BODY',text:'Example {{1}}'}]}}));
const guidance=(s:ReturnType<typeof contactSummary>)=>templates.map(t=>contactTemplateAdvice(s,t,'zh')?.kind).join(' ');
const noop=()=>{};
for(const [scenario,s,state,expected] of [
 ['explicit topics',summary({marketing}),'scoped','match avoid match avoid'],
 ['an ad enquiry',summary({answer}),'request','avoid avoid avoid avoid'],
 ['a requested class',summary({schedule:{...answer,purpose:'schedule'}}),'request','avoid avoid avoid avoid'],
 ['marketing refusal and later question',summary({answer},{whatsapp_marketing:stop}),'stop','stop stop stop stop'],
 ['ambiguous historical consent',summary({marketing:{...marketing,quote:'Ya',advice:undefined}}),'review','check check check check'],
 ['two topics with conditions',summary({marketing:{...marketing,advice:{frequency:'limited',topics:['business_video','interest_check']}}}),'limited','avoid check avoid check']
] as const)test('four suggestions for '+scenario,()=>{
 assert.equal(s.state,state);assert.equal(guidance(s),expected);
 for(const t of templates)assert.ok(contactTemplateAdvice(s,t,'zh')?.reason);
});

test('no permission is inferred for a web profile, other thread, missing evidence or unverified scope',()=>{
 assert.equal(summary({marketing:{...marketing,channel:'web'}}).state,'missing');
 assert.equal(guidance(summary({marketing},{web_marketing:stop})),'match avoid match avoid');
 for(const patch of [{actor:'staff'},{conversationId:'other'},{messageId:''},{quote:''},{at:'bad'},{fulfilledBy:'a'},{claimedBy:'b'},{advice:{topics:['unknown'],frequency:'ongoing'}}]){
  assert.equal(guidance(summary({marketing:{...marketing,...patch}})),'check check check check');
 }
 assert.equal(summary({answer:{...answer,fulfilledBy:'sent'}}).state,'missing');
 assert.equal(summary({},{all:stop}).state,'stop');
 assert.equal(summary({},{marketing:stop}).state,'stop');
 assert.equal(guidance(contactSummary({channel,id,profile:profile({marketing}),contactReviewPending:true})),'check check check check');
 assert.equal(contactTemplateAdvice(contactSummary({channel:'web',id}),templates[0],'zh'),undefined);
});

test('only a reviewed body, language, status and category can inherit advice',()=>{
 const s=summary({marketing}),t=templates[0];
 assert.equal(contactTemplateAdvice(s,withTemplateAdviceVersion(t),'zh')?.kind,'check');
 for(const patch of [{language:'en'},{status:'PAUSED'},{category:'UTILITY'},{name:'unknown'}]){
  assert.equal(contactTemplateAdvice(s,{...t,...patch},'zh'),undefined);
 }
 const more={...t,data:{components:[...t.data.components,{type:'FOOTER',text:'Extra'}]}};
 assert.equal(withTemplateAdviceVersion(more).adviceVerified,false);
});

test('advice never creates a request, changes its purpose or relaxes a hard check',()=>{
 const existing=profile({marketing}),before=structuredClone(existing);
 assert.equal(templateContactBasis(existing,'MARKETING','answer').allowed,false);
 assert.equal(templateContactBasis(existing,'MARKETING','marketing').allowed,true);
 const noRequest={stop:'none',service:true,followup:'none',advice:marketing.advice,evidence:[{messageId:'m1',quote:evidence.quote}]};
 assert.equal(readContactDecision(noRequest,[{id:'m1',body:evidence.quote}],['m1'])?.advice,undefined);
 assert.equal(templateContactBasis(profile({answer},{whatsapp_marketing:stop}),'MARKETING','answer').allowed,false);
 assert.deepEqual(existing,before);
});

test('overview and records display evidence only in the original conversation',()=>{
 const render=(conversationId:string)=>renderToStaticMarkup(React.createElement(PermissionRecords,{lang:'zh',summary:summary({marketing:{...marketing,conversationId}}),onLocate:noop,onBack:noop}));
 assert.match(render(id),/定位原话/);assert.match(render(id),/Please send/);
 assert.doesNotMatch(render('sibling'),/定位原话|Please send/);
 const overview=renderToStaticMarkup(React.createElement(PermissionOverview,{lang:'zh',summary:summary({marketing}),onOpen:noop}));
 assert.match(overview,/免费试课邀请 · 本月课程表/);assert.match(overview,/持续接收/);
 const list=renderToStaticMarkup(React.createElement(TemplateAdviceList,{lang:'zh',summary:summary({marketing}),templates,selected:'',isLight:true}));
 assert.equal(list.match(/aria-pressed=/g)?.length,4);assert.doesNotMatch(list,/aria-pressed="true"/);
});

test('composer keeps topic match separate from the chosen purpose and original send gate',()=>{
 const render=(purpose:string)=>renderToStaticMarkup(React.createElement(ReceptionTemplateComposer,{
  summary:summary({marketing}),profile:profile({marketing}),templates,lang:'zh',isLight:true,busy:false,
  draft:JSON.stringify({selected:templates[0].name+'|id',purpose,parameters:['Rani']}),onDraft:noop,onSend:async()=>false
 }));
 assert.match(render('answer'),/可考虑发送/);
 assert.match(render('answer'),/所选用途「答复本次咨询」缺少对应联系记录/);
 assert.match(render('answer'),/reception-template-send-button" disabled/);
 assert.match(render('marketing'),/所选用途有对应记录/);
 assert.doesNotMatch(render('marketing'),/reception-template-send-button" disabled/);
});
test('sales can inspect evidence after pending questions, transcript-only viewers see neither records nor suggestions',()=>{
 const render=(hasProfile:boolean)=>renderToStaticMarkup(React.createElement(ReceptionCustomerWorkspace,{
  detail:{thread:{id,channel,profile:profile({marketing}),help:{issues:[{id:'help',status:'open'}]}},activities:[],pending:[],conversions:[],templates,
   ...(hasProfile?{canRecordContact:false}:{})},
  lang:'zh',isLight:true,now:Date.parse(evidence.at),issues:'pending-question',contactControls:'staff-control',emailControl:null,
  onDenied:noop,onDiagnostics:noop,onInteract:noop,onLocate:noop
 }));
 const html=render(true);
 assert.ok(html.includes('pending-question')&&html.indexOf('pending-question')<html.indexOf('联系许可与偏好'));
 assert.match(html,/匹配 2\/4/);assert.match(html,/Please send trial invitations/);
 assert.doesNotMatch(render(false),/联系许可与偏好|Please send trial invitations|模板发送建议|staff-control/);
});

test('new timetable subscription after opt-out changes only the renewed topic and retains the old refusal',()=>{
 const renewed={...marketing,advice:{frequency:'ongoing',topics:['timetable']}};
 const restrictions={whatsapp_marketing:stop};
 const s=summary({marketing:renewed},restrictions);
 assert.equal(s.renewed,true);
 assert.equal(s.state,'scoped');
 assert.equal(guidance(s),'stop stop match stop');
 assert.equal(s.records.length,2);
 assert.equal(templateContactBasis(profile({marketing:renewed},restrictions),'MARKETING','marketing',undefined,false,false,id,templates[2]).allowed,true);
 for(const update of [{at:stop.at},{at:'unavailable'},{quote:''},{conversationId:'different'},{actor:'staff'},{messageId:''}]){
  const requests={marketing:{...renewed,...update}};
  assert.equal(summary(requests,restrictions).state,'stop');
  assert.equal(templateContactBasis(profile(requests,restrictions),'MARKETING','marketing',undefined,false,false,id,templates[2]).allowed,false);
 }
 const newer={...stop,at:'2026-12-12T08:00:00Z'};
 for(const additional of [{all:newer},{marketing:{...stop,at:'?'}}]){
  const stops={...restrictions,...additional};
  assert.equal(summary({marketing},stops).state,'stop');
  assert.equal(templateContactBasis(profile({marketing},stops),'MARKETING','marketing').allowed,false);
 }
 assert.equal(summary({answer},restrictions).state,'stop');
 assert.equal(templateContactBasis(profile({answer},restrictions),'MARKETING','answer').allowed,false);
});

test('timeline retains displaced evidence, de-duplicates snapshots, and separates staff review from opt-in',()=>{
 const s=summary({marketing});
 const events=[
  {recordedAt:evidence.at,evidence:marketing,followup:'marketing'},
  {recordedAt:stop.at,evidence:stop,stop:'whatsapp_marketing'},
  {recordedAt:evidence.at,confirmed:true,reviewer:'Test staff',evidence:{...evidence,actor:'u1',messageId:'u2',quote:'Please help'}},
  {recordedAt:stop.at,evidence:{...stop,conversationId:'other',quote:'foreign'},stop:'all'}
 ];
 const history=permissionHistory(s,events);
 assert.equal(history.length,3);
 assert.equal(history.at(-1)?.scope,'whatsapp_marketing');
 assert.equal(history.filter(e=>e.request?.purpose==='marketing').length,1);
 const html=renderToStaticMarkup(React.createElement(PermissionRecords,{summary:s,events,onLocate:noop,onBack:noop,lang:'zh'}));
 assert.match(html,/客户原话/);assert.match(html,/AI 判断/);assert.match(html,/人工确认 · 仅继续本次咨询/);assert.match(html,/Test staff/);
 assert.match(html,/Stop marketing messages/);assert.doesNotMatch(html,/foreign/);
 assert.match(html,/许可变更记录/);
});
const now=Date.parse(evidence.at)+2000;
const active={id,channel,profile:profile({answer}),lastInboundAt:evidence.at};
const hint={topic:'timetable',messageId:'m1'} as const;
const inbound={id:'m1',direction:'in',kind:'text',body:'Schedule'};
const outbound={id:'r1',direction:'out',actor:'ai',state:'delivered',data:{permissionHint:hint}};
test('only new ordinary WhatsApp service replies can ask; no permission or draft is written',()=>{
 assert.ok(inquiryAvailable(active,now));
 for(const patch of [{channel:'web'},{lastInboundAt:'unknown'},{lastInboundAt:new Date(now-86400000).toISOString()},{contactReviewPending:true},{contactReviewRequired:true},{profile:profile({marketing})},{profile:profile({},{all:stop})},{profile:profile({},{whatsapp_marketing:stop})}]){
  assert.equal(inquiryAvailable({...active,...patch},now),false);
 }
 const before=structuredClone(active);
 for(const {topic} of wakeTemplates){
  const draft=withInquiryDraft('existing',topic,'zh')!;
  assert.ok(draft.startsWith('existing\n\n'));assert.ok(draft.endsWith(permissionQuestions[topic].zh));
  assert.equal(selectedInquiry(topic,draft),topic);
  assert.equal(selectedInquiry(topic,'edited beyond recognition'),undefined);
  assert.equal(withInquiryDraft(draft,'trial','zh'),undefined);
  assert.equal(withInquiryDraft('x'.repeat(3988),topic,'zh'),undefined);
 }
 const render=(thread:typeof active)=>renderToStaticMarkup(React.createElement(ReceptionPermissionInquiry,{thread,messages:[inbound,outbound],lang:'zh',now,draft:'',isLight:true,onInsert:()=>assert.fail('unexpected insertion')}));
 assert.match(render(active),/询问联系意愿/);assert.equal(render({...active,channel:'web'}),'');
 assert.deepEqual(active,before);
});
test('AI hint must be current, delivered and scoped and cannot override refusals',()=>{
 assert.deepEqual(currentInquiryHint(active,[inbound,outbound],now),hint);
 assert.equal(currentInquiryHint(active,[inbound,outbound,{...inbound,id:'m2'}],now),undefined);
 assert.equal(currentInquiryHint(active,[inbound,{...outbound,state:'failed'}],now),undefined);
 assert.equal(currentInquiryHint({...active,profile:profile({},{whatsapp:stop})},[inbound,outbound],now),undefined);
 assert.equal(readInquiryHint({...hint,topic:'unsafe'},[inbound],['m1']),undefined);
 assert.equal(readInquiryHint(hint,[inbound],['m1','m2']),undefined);
 assert.deepEqual(readInquiryHint({...hint,text:'invalid'},[inbound],['m1']),hint);
});
test('content mismatch prompts manual verification while pending review continues to block send',()=>{
 const draft=JSON.stringify({selected:templates[0].name+'|id',purpose:'answer',parameters:['Test']});
 const render=(pending:boolean)=>renderToStaticMarkup(React.createElement(ReceptionTemplateComposer,{
  summary:contactSummary({...active,contactReviewPending:pending}),conversationId:id,profile:active.profile,templates,lang:'zh',isLight:true,busy:false,
  draft,onDraft:noop,onSend:async()=>{assert.fail('no real sends')}
 }));
 assert.match(render(false),/用途有记录，但未能确认/);
 assert.match(render(true),/新来信的联系要求待核对/);
 assert.match(render(true),/reception-template-send-button" disabled/);
});

test('a manual follow-up is not a subscription and a later refusal blocks it at dispatch',()=>{
 const empty=profile({});
 const manual=templateContactBasis(empty,'MARKETING','marketing',undefined,false,true,id);
 assert.equal(manual.basisId,'manual-marketing');
 assert.equal(templateContactBasis(empty,'MARKETING','marketing',undefined,true,false,id).allowed,false);
 assert.equal(templateContactBasis(profile({},{whatsapp_marketing:stop}),'MARKETING','marketing','out',true,true,id).allowed,false);
 assert.equal(templateContactBasis(empty,'UTILITY','answer',undefined,true,false,id).basisId,'current-service-window');
 assert.equal(templateContactBasis(empty,'UTILITY','answer','out',false,false,id).allowed,false);
 const renewed=profile({marketing},{whatsapp_marketing:stop});
 assert.equal(templateContactBasis(renewed,'MARKETING','marketing','out',false,true,'another',templates[0]).allowed,false);
 assert.equal(templateContactBasis(renewed,'MARKETING','marketing','out',false,true,id,templates[0]).basisId,marketing.id);
});

test('after a stop only reviewed, re-requested topics can be sent, regardless of manual confirmation',()=>{
 const stops={whatsapp_marketing:stop};
 for(const [i,entry] of wakeTemplates.entries()){
  const record={...marketing,advice:{topics:[entry.topic],frequency:'ongoing'}};
  const customer=profile({marketing:record,answer,schedule:{...answer,purpose:'schedule'},price:{...answer,purpose:'price'}},stops);
  for(const [j,template] of templates.entries()){
   for(const purpose of ['answer','marketing','schedule','price'] as const){
    const allowed=i===j&&purpose==='marketing';
    for(const mid of [undefined,'queued'])assert.equal(templateContactBasis(customer,'MARKETING',purpose,mid,true,true,id,template).allowed,allowed);
    const html=renderToStaticMarkup(React.createElement(ReceptionTemplateComposer,{
     profile:customer,summary:summary({marketing:record},stops),templates,conversationId:id,lang:'zh',isLight:true,busy:false,
     draft:JSON.stringify({selected:template.name+'|id',purpose,parameters:['Test']}),onDraft:noop,onSend:async()=>false
    }));
    assert.equal(html.includes('reception-template-send-button" disabled'),!allowed);
    if(i!==j)assert.match(html,/不在客户已确认的重新订阅范围内/);
   }
  }
 }
});

test('invalid evidence, an unknown topic or unverified template cannot reopen a marketing opt-out',()=>{
 const t=templates[2];
 for(const scope of ['all','marketing','whatsapp','whatsapp_marketing']){
  const stops={[scope]:stop},customer=profile({marketing},stops);
  for(const variant of [undefined,{...t,adviceVerified:false},{...t,name:'other'},{...t,language:'en'},{...t,status:'PAUSED'},{...t,category:'UTILITY'}]){
   assert.equal(templateContactBasis(customer,'MARKETING','marketing',undefined,true,true,id,variant).allowed,false);
  }
  for(const change of [{id:''},{advice:undefined},{advice:{topics:['timetable','other'],frequency:'ongoing'}},{advice:{topics:['trial'],frequency:'once'}}]){
   assert.equal(templateContactBasis(profile({marketing:{...marketing,...change}},stops),'MARKETING','marketing',undefined,true,true,id,t).allowed,false);
  }
  assert.equal(templateContactBasis(customer,'MARKETING','marketing',undefined,false,false,undefined,t).allowed,false);
  assert.equal(contactTemplateAdvice(summary({marketing},stops),{...t,adviceVerified:false},'zh')?.kind,'stop');
 }
});

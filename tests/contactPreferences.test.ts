import test from 'node:test';import assert from 'node:assert/strict';
import {contactPreferences,contactStop,contactStops,contactScopeAffects,templateContactBasis,readContactDecision,contactServiceReplyAllowed} from '../src/utils/contactPreferences.ts';
import {renderWhatsAppTemplate,whatsappTemplateDefinition} from '../src/utils/whatsappTemplate.ts';
import * as contactPolicy from '../src/utils/contactPreferences.ts';
import {receptionServicePolicy,receptionVisibleReplyIds} from '../src/utils/receptionService.ts';
const stopped={channel:'whatsapp',conversationId:'one',actor:'customer',quote:'Do not contact me',at:'2026-12-09T10:00:00Z'};
const request={...stopped,id:'request',purpose:'schedule' as const,quote:'Let me know when a weekend class opens',at:'2026-12-09T11:00:00Z'};
test('stops have scoped effects; legacy service contact does not grant marketing',()=>{
 const p={contactPreferences:{version:1,stops:{marketing:stopped},requests:{}}};assert.equal(contactStop(p),undefined);assert.equal(contactStop(p,'whatsapp',true)?.quote,stopped.quote);assert.equal(contactStop(p,'email',true)?.quote,stopped.quote);assert.equal(contactStop(p,'email',false),undefined);
 assert.equal(templateContactBasis({whatsappFollowupAllowed:true},'UTILITY','answer').allowed,true);assert.equal(templateContactBasis({whatsappFollowupAllowed:true},'MARKETING','marketing').allowed,false);
 assert.ok(contactStop({whatsappContactStoppedAt:stopped.at}));assert.equal(templateContactBasis({whatsappContactStoppedAt:stopped.at,whatsappFollowupAllowed:true},'UTILITY','answer').allowed,false);
});
test('a new actual service enquiry permits only its reply while the stop remains',()=>{
 const p={contactPreferences:{version:1,stops:{all:stopped},requests:{}}};const returned={messageIds:['new-question'],at:request.at,stopAt:stopped.at};
 assert.equal(contactServiceReplyAllowed(p,['new-question'],returned),true);assert.equal(contactServiceReplyAllowed(p,['old-question'],returned),false);assert.equal(contactServiceReplyAllowed(p,['new-question'],{...returned,at:stopped.at}),false);assert.equal(contactServiceReplyAllowed(p,['new-question'],{...returned,stopAt:'wrong'}),false);assert.ok(contactStop(p));
 assert.equal(templateContactBasis(p,'MARKETING','marketing').allowed,false);
});
test('a specific new follow-up request is scoped, claimable once, and never grants unrelated marketing',()=>{
 const p={contactPreferences:{version:1,stops:{whatsapp:stopped},requests:{schedule:request}}};
 // A schedule request can authorize a service notice, never reopen a marketing topic.
 assert.equal(templateContactBasis(p,'MARKETING','schedule').allowed,false);
 assert.equal(templateContactBasis(p,'UTILITY','schedule').allowed,true);assert.equal(templateContactBasis(p,'MARKETING','marketing').allowed,false);
 p.contactPreferences.requests.schedule={...request,claimedBy:'message-a'} as any;assert.equal(templateContactBasis(p,'UTILITY','schedule','message-a').allowed,true);assert.equal(templateContactBasis(p,'UTILITY','schedule','message-b').allowed,false);
 p.contactPreferences.requests.schedule={...request,fulfilledBy:'message-a'} as any;assert.equal(templateContactBasis(p,'UTILITY','schedule').allowed,false);
});
test('model meaning must be supported by exact current-customer evidence',()=>{
 const body='No promotions please, but how much is HSK1?',messages=[{id:'new',body},{id:'old',body:'Please contact me'}];const value={stop:'marketing',service:true,followup:'answer',evidence:[{messageId:'new',quote:body}]};assert.ok(readContactDecision(value,messages,['new']));
 assert.equal(readContactDecision({...value,evidence:[{messageId:'old',quote:'Please contact me'}]},messages,['new']),undefined);assert.equal(readContactDecision({...value,evidence:[{messageId:'new',quote:'I agree to marketing'}]},messages,['new']),undefined);assert.equal(readContactDecision({...value,stop:'all'},messages,['new']),undefined);assert.equal(readContactDecision({...value,evidence:[]},messages,['new']),undefined);
});
test('approved text templates support exact body and URL-button previews, excluding unsupported structures',()=>{
 const data={components:[{type:'BODY',text:'Hi {{1}}, your requested class starts {{2}}.'},{type:'BUTTONS',buttons:[{type:'URL',text:'View classes',url:'https://uperedu.com/enrollment?level={{1}}'}]}]};
 const result=renderWhatsAppTemplate(data,{parameters:['Learner','Monday'],buttonParameters:{'0':'1'}})!;assert.equal(result.text,'Hi Learner, your requested class starts Monday.');assert.equal(result.links[0].href,'https://uperedu.com/enrollment?level=1');assert.equal(result.components[1].type,'button');
 assert.equal(renderWhatsAppTemplate(data,{parameters:['Learner']}),null);assert.equal(renderWhatsAppTemplate(data,{parameters:['Learner','Monday'],buttonParameters:{'0':'1','9':'unknown'}}),null);assert.equal(whatsappTemplateDefinition({components:[{type:'HEADER',format:'IMAGE'},{type:'BODY',text:'Hi'}]}),null);
 assert.equal(whatsappTemplateDefinition({components:[{type:'BODY',text:'Hi {{name}}'}]}),null);
});

test('template URL parameters cannot change the approved destination or inject credentials',()=>{
 const host={components:[{type:'BODY',text:'Hi'},{type:'BUTTONS',buttons:[{type:'URL',text:'Details',url:'https://{{1}}'}]}]};
 assert.equal(renderWhatsAppTemplate(host,{parameters:[],buttonParameters:{'0':'elsewhere.example'}}),null);
 const data={components:[{type:'HEADER',format:'TEXT',text:'UPER'},{type:'BODY',text:'Hi {{1}}'},{type:'FOOTER',text:'Your course request'},{type:'BUTTONS',buttons:[{type:'URL',text:'View',url:'https://uperedu.com/enrollment?ref={{1}}'}]}]};
 const definition=whatsappTemplateDefinition(data)!;assert.equal(definition.header,'UPER');assert.equal(definition.footer,'Your course request');assert.deepEqual(definition.buttonLabels,['View']);
 assert.equal(renderWhatsAppTemplate(data,{parameters:['TEST'],buttonParameters:{'0':'bad parameter'}}),null);
 assert.equal(renderWhatsAppTemplate(data,{parameters:['TEST'],buttonParameters:{'0':'1'}})?.components.length,2);
});

test('local service and marketing stops do not leak across website Chat, WhatsApp or email',()=>{
 const e={...stopped,channel:'web'};
 for(const channel of ['web','whatsapp'] as const){
  const other=channel==='web'?'whatsapp':'web';
  const full={contactPreferences:{version:1,stops:{[channel]:e},requests:{}}};
  assert.ok(contactStop(full,channel));assert.equal(contactStop(full,other),undefined);assert.equal(contactStop(full,'email',true),undefined);
  const marketing={contactPreferences:{version:1,stops:{[channel+'_marketing']:e},requests:{}}};
  assert.equal(contactStop(marketing,channel),undefined);assert.ok(contactStop(marketing,channel,true));assert.equal(contactStop(marketing,other,true),undefined);assert.equal(contactStop(marketing,'email',true),undefined);
 }
 const global={contactPreferences:{version:1,stops:{all:e,marketing:{...e,at:request.at}},requests:{}}};
 for(const channel of ['web','whatsapp','email']){assert.ok(contactStop(global,channel));assert.equal(contactStops(global,channel,true).length,2);}
});
test('website service return answers only current website messages and preserves global/legacy restrictions',()=>{
 const profile={contactPreferences:{version:1,stops:{web:stopped},requests:{}}},returned={messageIds:['web-new'],stopAt:stopped.at,at:request.at};
 assert.equal(contactServiceReplyAllowed(profile,['web-old'],returned,'web'),false);
 assert.equal(contactServiceReplyAllowed(profile,['web-new'],returned,'web'),true);
 assert.equal(contactServiceReplyAllowed(profile,['wa-new'],undefined,'whatsapp'),true);
 assert.ok(contactStop(profile,'web'));assert.ok(contactStop({whatsappContactStoppedAt:stopped.at},'whatsapp'));
 assert.equal(contactStop({whatsappContactStoppedAt:stopped.at},'web'),undefined);
});
test('the reply composer preserves a channel stop after AI answers a returning enquiry',()=>{
 const profile={contactPreferences:{version:1,stops:{web:stopped},requests:{}}};
 const returned={messageIds:['web-new'],stopAt:stopped.at,at:request.at};
 const message=(state:string)=>({id:'web-new',direction:'in',data:{handling:{version:receptionServicePolicy,state}}});
 const restriction=(state:string,replyIds=receptionVisibleReplyIds([message(state)]))=>contactPolicy.contactReplyRestriction(profile,replyIds,returned,'web',[message(state)]);
 assert.equal(restriction('answered'),'answered');
 assert.equal(restriction('deferred'),undefined);
 assert.equal(restriction('deferred',['unrelated']),'stopped');
 assert.equal(restriction('queued'),'stopped');
 assert.equal(contactPolicy.contactReplyRestriction(profile,[],returned,'web',[]),'stopped');
 assert.equal(contactPolicy.contactReplyRestriction(profile,['unrelated'],undefined,'whatsapp',[]),undefined);
 assert.equal(contactPolicy.contactReplyRestriction(profile,['web-new'],{...returned,stopAt:'old-stop'},'web',[message('answered')]),'stopped');
});
test('a thread-level stop is not hidden by other preferences on an associated customer',()=>{
 const profile={fullName:'Fixture',contactPreferences:{version:1,stops:{whatsapp:stopped,web:stopped},requests:{schedule:request}}};
 const recent={...stopped,channel:'web',at:request.at};
 const scoped=contactPolicy.withThreadContactStops(profile,{version:1,stops:{web:recent},requests:{}});
 assert.deepEqual(contactStop(scoped,'web'),recent);
 assert.deepEqual(contactStop(scoped,'whatsapp'),stopped);
 assert.deepEqual(scoped.contactPreferences.requests.schedule,request);
 assert.equal(scoped.fullName,'Fixture');
 assert.deepEqual(contactStop(profile,'web'),stopped);
});
test('a website follow-up request cannot authorize a WhatsApp template',()=>{
 const profile={contactPreferences:{version:1,stops:{},requests:{schedule:{...request,channel:'web'}}}};
 assert.equal(templateContactBasis(profile,'MARKETING','schedule').allowed,false);
 profile.contactPreferences.requests.schedule.channel='whatsapp';assert.equal(templateContactBasis(profile,'MARKETING','schedule').allowed,true);
});
test('every applicable marketing restriction is checked, including an older global opt-out',()=>{
 const profile={contactPreferences:{version:1,stops:{marketing:stopped,whatsapp:{...stopped,at:'2026-12-09T10:30:00Z'}},requests:{answer:{...request,purpose:'answer'}}}};
 assert.equal(templateContactBasis(profile,'MARKETING','answer').allowed,false);
 assert.equal(templateContactBasis(profile,'UTILITY','answer').allowed,true);
 assert.ok(contactScopeAffects('marketing','email',true));assert.equal(contactScopeAffects('web_marketing','whatsapp',true),false);
});
test('new scoped decisions retain exact current evidence and do not accept service during a full stop',()=>{
 const body='Please stop website Chat promotions',messages=[{id:'m',body}];
 for(const scope of ['web','whatsapp','web_marketing','whatsapp_marketing','marketing','all']){
  const value={stop:scope,service:false,followup:'none',evidence:[{messageId:'m',quote:body}]};
  assert.equal(readContactDecision(value,messages,['m'])?.stop,scope);
  assert.equal(readContactDecision({...value,service:true},messages,['m'])!==undefined,!['web','whatsapp','all'].includes(scope));
 }
 assert.equal(readContactDecision({stop:'email',service:false,followup:'none',evidence:[{messageId:'m',quote:body}]},messages,['m']),undefined);
});
test('one-off manual marketing does not grant automation permission or override stops',()=>{
 const profile={contactPreferences:{version:1,stops:{},requests:{}}};
 assert.equal(templateContactBasis(profile,'MARKETING','marketing',undefined,false,true).basisId,'manual-marketing');
 assert.equal(templateContactBasis(profile,'MARKETING','marketing').allowed,false);
 for(const scope of ['all','marketing','whatsapp','whatsapp_marketing']){
  const blocked={contactPreferences:{...profile.contactPreferences,stops:{[scope]:stopped}}};
  assert.equal(templateContactBasis(blocked,'MARKETING','marketing','out',true,true).allowed,false);
 }
});

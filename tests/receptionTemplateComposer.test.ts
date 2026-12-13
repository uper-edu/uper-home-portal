import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {bindTemplateSource,editTemplateVariable,readTemplateDraft,selectTemplateClass,templateLanguage,templateLinkSuffix,templatePartialPreview,templateSourceValues,supportedTemplate} from '../src/utils/receptionTemplateComposer.ts';
import {renderWhatsAppTemplate} from '../src/utils/whatsappTemplate.ts';
import {registerHooks} from 'node:module';
// SSR checks markup; real styles are verified in the isolated browser.
registerHooks({load(url,context,next){return url.endsWith('.css')?{format:'module',source:'export default {}',shortCircuit:true}:next(url,context);}});
const {ReceptionTemplateComposer}=await import('../src/components/crm/ReceptionTemplateComposer.tsx');
const first:any={id:'class-a',level:'HSK 1',format:'small',firstLesson:'2027-01-09T15:00',timeZone:'Asia/Jakarta',weeklySchedule:{days:[6,7],start:'15:00',lessons:1},minutes:45,price:2760000};
const second:any={...first,id:'class-b',level:'HSK 2',firstLesson:'2027-02-09T19:00',weeklySchedule:{days:[1,3],start:'19:00',lessons:1},price:3600000};
const template={name:'course_update',status:'APPROVED',category:'MARKETING',language:'id',data:{components:[{type:'BODY',text:'Halo {{1}}, {{2}}. Jadwal: {{3}}.'},{type:'BUTTONS',buttons:[{type:'URL',text:'Lihat kelas',url:'https://uperedu.com/enrollment/{{1}}'}]}]}};
const profile={fullName:'Nadia',contactPreferences:{version:1,stops:{},requests:{schedule:{id:'req-a',channel:'whatsapp',at:'2026-12-10T01:00:00Z',quote:'Please send a suitable weekend class'}}}};
test('explicit data binding uses template language; manual edits survive a different class',()=>{
 let d=selectTemplateClass(readTemplateDraft(''),first,profile,'id');let values=templateSourceValues(profile,first,'id');
 d=bindTemplateSource(d,0,'name',values);d=bindTemplateSource(d,1,'course',values);d=bindTemplateSource(d,2,'schedule',values);
 assert.equal(d.parameters[0],'Nadia');assert.match(d.parameters[1],/Kelas Kecil/);assert.match(d.parameters[2],/Sab, Min/);
 d=editTemplateVariable(d,2,'Customer confirmed 16:00');d={...d,buttonParameters:{0:'old'},classLink:'https://uperedu.com/old'};
 d=selectTemplateClass(d,second,profile,'id');assert.match(d.parameters[1],/HSK2/);assert.equal(d.parameters[2],'Customer confirmed 16:00');assert.equal(d.parameters[0],'Nadia');assert.deepEqual(d.buttonParameters,{});assert.equal(d.classLink,undefined);
});
test('missing class data clears bound values without inventing facts or touching handwritten text',()=>{
 let d=readTemplateDraft(JSON.stringify({parameters:['Nadia','old class','manual'],bindings:{0:'name',1:'course'},classId:first.id}));d=selectTemplateClass(d,undefined,profile,'id');assert.deepEqual(d.parameters,['Nadia','','manual']);
 assert.equal(bindTemplateSource(d,1,'price',templateSourceValues(profile,undefined,'id')),d);
});
test('draft reader rejects malformed shapes, retains arbitrary customer words and isolates source bindings',()=>{
 assert.equal(readTemplateDraft('null').purpose,'answer');assert.deepEqual(readTemplateDraft('{').parameters,[]);
 const d=readTemplateDraft(JSON.stringify({selected:'x',parameters:['真实手填',null],purpose:'evil',buttonParameters:{0:'a',__bad:'b'},bindings:{0:'name',1:'guessed'}}));assert.equal(d.purpose,'answer');assert.deepEqual(d.parameters,['真实手填','']);assert.deepEqual(d.bindings,{0:'name'});assert.deepEqual(d.buttonParameters,{0:'a'});
});
test('class link retains all attribution and rejects another origin, prefix, controls or oversized suffix',()=>{
 const href='https://uperedu.com/enrollment/class-a?enrollment_via=whatsapp&wa_context=synthetic-context&p=ad';const suffix=templateLinkSuffix('https://uperedu.com/enrollment/',href);assert.equal('https://uperedu.com/enrollment/'+suffix,href);
 for(const url of ['https://evil.invalid/enrollment/a','https://uperedu.com@evil.invalid/enrollment/a','https://uperedu.com/other/a','https://uperedu.com/enrollment/a\nB','https://uperedu.com/enrollment/'+ 'a'.repeat(1001)])assert.equal(templateLinkSuffix('https://uperedu.com/enrollment/',url),undefined);
 const rendered=renderWhatsAppTemplate(template.data,{parameters:['Nadia','HSK1','Sabtu'],buttonParameters:{0:suffix!}})!;assert.equal(rendered.links[0].href,href);
});
test('live partial preview is literal, cannot inject HTML and keeps unfilled variables recognizable',()=>{
 assert.equal(templatePartialPreview(template.data,['<script>']), 'Halo <script>, {{2}}. Jadwal: {{3}}.');assert.equal(templateLanguage('id_ID','zh'),'id');assert.equal(templateLanguage('en_US','zh'),'en');assert.equal(templateLanguage('unknown','zh'),'zh');
 for(const status of ['PENDING','PAUSED','REJECTED','DISABLED','UNAVAILABLE'])assert.equal(supportedTemplate({...template,status}),false);
 assert.equal(supportedTemplate(template),true);assert.equal(supportedTemplate({...template,name:'hello_world'}),false);
});
const render=(extra:any={})=>renderToStaticMarkup(React.createElement(ReceptionTemplateComposer,{templates:[template],profile,lang:'zh',isLight:true,busy:false,draft:JSON.stringify({selected:'course_update|id',purpose:'schedule',parameters:['Nadia','HSK1','Sabtu'],buttonParameters:{0:'class-a?enrollment_via=whatsapp&wa_context=synthetic'}}),billing:{previews:[{category:'marketing',state:'paid'}]},onDraft:()=>{},onSend:async()=>true,...extra}));
test('approved template UI shows variables, literal customer preview and category cost with one send action',()=>{
 const html=render();for(const label of ['发送模板消息','获批模板','填写变量','客户将收到','Halo Nadia','Lihat kelas','本次预计计费1条'])assert.ok(html.includes(label),label);
 assert.equal((html.match(/reception-template-send-button/g)||[]).length,1);assert.ok(!html.includes('暂无可发送的获批模板'));assert.ok(!html.includes('href="javascript:'));
});
test('missing, revoked, stopped and incomplete states cannot present an enabled template send action',()=>{
 const missing=render({templates:[]});assert.ok(missing.includes('暂无可发送的获批模板'));assert.ok(!missing.includes('reception-template-send-button'));
 for(const extra of [{profile:{...profile,contactPreferences:{...profile.contactPreferences,stops:{whatsapp:{at:'2030-01-01'}}}}},{draft:JSON.stringify({selected:'course_update|id',purpose:'schedule',parameters:['Nadia']})},{busy:true}])assert.match(render(extra),/class="crm-work-button reception-template-send-button" disabled=""/);
});

test('uncertain link creation can still be checked after its class leaves the available catalog',()=>{
 const html=render({conversationId:'test-conversation',draft:JSON.stringify({selected:'course_update|id',purpose:'schedule',classId:'unavailable-class',parameters:['Nadia','HSK1','Sabtu'],pendingLink:{requestId:'original-request',classId:'unavailable-class'}})});
 assert.ok(html.includes('核对链接结果'));assert.match(html,/class="crm-work-button reception-template-send-button" disabled=""/);
});

test('a current enquiry permits utility answers only until the service window expires',()=>{
 const now=Date.parse('2026-12-10T12:00:00Z');
 const options={now,profile:{},lastInboundAt:'2026-12-09T12:00:01Z',draft:JSON.stringify({selected:'course_update|id',purpose:'answer',parameters:['Nadia','HSK1','Sabtu'],buttonParameters:{0:'class-a?enrollment_via=whatsapp&wa_context=synthetic'}})};
 const utility={...options,templates:[{...template,category:'UTILITY'}]};
 assert.match(render(utility),/reception-template-send-button"(?![^>]*disabled)/);
 assert.match(render({...utility,now:now+1000}),/没有可用的回复依据/);
 assert.match(render(options),/刚刚聊天不代表同意营销/);
});
test('ordinary reply limit is explained only when known, with and without approved templates',()=>{
 const now=Date.parse('2026-12-10T12:00:00Z');
 for(const templates of [[template],[]]){
  const open=render({now,lastInboundAt:'2026-12-09T12:00:01Z',templates});
  assert.match(open,/当前可普通回复/);
  assert.doesNotMatch(open,/无法确认客户上次来信时间|只能发获批模板/);
  const closed=render({now,lastInboundAt:'2026-12-09T12:00:00Z',templates});
  assert.match(closed,/距客户上次来信已满 24 小时/);
  assert.match(closed,/只能发获批模板/);
  assert.match(closed,/客户再次来信后可恢复普通回复/);
  assert.doesNotMatch(closed,/窗口已结束/);
  const unknown=render({now,templates});
  assert.match(unknown,/无法确认客户上次来信时间/);
  assert.doesNotMatch(unknown,/已满 24 小时/);
 }
});

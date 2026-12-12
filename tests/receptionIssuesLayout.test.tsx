import test from 'node:test';import assert from 'node:assert/strict';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
import {ReceptionIssues} from '../src/components/crm/ReceptionIssues.tsx';
const help={id:'h',issues:[{id:'a',reason:'Can my paid course move to another date?',category:'business_action',status:'open',createdAt:'2026-12-09T12:00:00Z'}]};
const props:any={help,messages:[],lang:'zh',canVerify:false,busy:false,drafts:{},onDraft:()=>{},onVerify:()=>{},onLocate:()=>{},onEdit:()=>{},onReply:()=>{}};
test('a specific question has a direct takeover/reply action only for the allowed handler',()=>{
 assert.match(renderToStaticMarkup(<ReceptionIssues {...props} canReply/>),/接手并回复/);
 assert.match(renderToStaticMarkup(<ReceptionIssues {...props} canReply replying/>),/去回复/);
 assert.doesNotMatch(renderToStaticMarkup(<ReceptionIssues {...props}/>),/接手并回复|去回复/);
});
test('closed questions retain resolution and do not offer another reply or mandatory outcome form',()=>{
 const markup=renderToStaticMarkup(<ReceptionIssues {...props} canReply help={{...help,issues:[{...help.issues[0],status:'responded',resolution:{text:'Sent answer',actor:'staff',at:'2026-12-09T12:01:00Z'}}]}}/>);
 assert.doesNotMatch(markup,/接手并回复|textarea/);assert.match(markup,/已处理/);
});

test('card prioritises the guidance, retains old reasons as a fallback, and respects the WhatsApp window',()=>{
 const issue={...help.issues[0],evidenceId:'m1',title:{zh:'确认小班费用'},nextStep:{zh:'核对整期总价。'}};
 const render=(extra:any)=>renderToStaticMarkup(<ReceptionIssues {...props} canReply replying help={{...help,issues:[issue]}} messages={[{id:'m1',body:'多少钱？'}]} {...extra}/>);
 const html=render({});
 assert.match(html,/确认小班费用/);assert.match(html,/核对整期总价/);
 assert.match(html,/定位原话/);assert.doesNotMatch(html,/多少钱|paid course/);
 assert.match(render({windowState:'template'}),/选择模板/);
 assert.match(render({windowState:'unavailable'}),/查看限制/);
 assert.doesNotMatch(render({windowState:'unavailable'}),/去回复|选择模板/);
 assert.match(render({selected:['a']}),/继续写回复/);
 assert.match(render({selected:['b']}),/一起回复/);
 assert.match(render({help}),/paid course/);
 assert.doesNotMatch(render({canReply:false,canVerify:false}),/去回复|补充核实信息|保存核实信息/);
});

test('each pending issue has one expandable header including the time and chevron, separate from details',()=>{
 const issues=[...help.issues,{...help.issues[0],id:'b'}];
 const html=renderToStaticMarkup(<ReceptionIssues {...props} help={{...help,issues}}/>);
 const toggles=Array.from(html.matchAll(/<button [^>]*class="reception-ticket-toggle"[^>]*>.*?<\/button>/g),m=>m[0]);
 assert.equal(toggles.length,2);
 assert.match(toggles[0],/aria-expanded="true".*<time.*chevron-up/);
 assert.match(toggles[1],/aria-expanded="false".*<time.*chevron-down/);
 for(const toggle of toggles)assert.doesNotMatch(toggle,/reception-ticket-more/);
});

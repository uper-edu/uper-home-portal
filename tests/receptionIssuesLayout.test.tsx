import test from 'node:test';import assert from 'node:assert/strict';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
import {ReceptionIssues} from '../src/components/crm/ReceptionIssues.tsx';
const help={id:'h',issues:[{id:'a',reason:'Can my paid course move to another date?',category:'business_action',status:'open',createdAt:'2026-12-09T12:00:00Z'}]};
const props:any={help,messages:[],lang:'zh',canVerify:false,busy:false,drafts:{},onDraft:()=>{},onVerify:()=>{},onLocate:()=>{},onEdit:()=>{},onReply:()=>{}};
test('a specific question has a direct takeover/reply action only for the allowed handler',()=>{
 assert.match(renderToStaticMarkup(<ReceptionIssues {...props} canReply/>),/接手并答复/);
 assert.match(renderToStaticMarkup(<ReceptionIssues {...props} canReply replying/>),/答复这个问题/);
 assert.doesNotMatch(renderToStaticMarkup(<ReceptionIssues {...props}/>),/接手并答复|答复这个问题/);
});
test('closed questions retain resolution and do not offer another reply or mandatory outcome form',()=>{
 const markup=renderToStaticMarkup(<ReceptionIssues {...props} canReply help={{...help,issues:[{...help.issues[0],status:'responded',resolution:{text:'Sent answer',actor:'staff',at:'2026-12-09T12:01:00Z'}}]}}/>);
 assert.doesNotMatch(markup,/接手并答复|textarea/);assert.match(markup,/已处理/);
});

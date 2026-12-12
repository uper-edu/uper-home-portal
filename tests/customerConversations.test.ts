import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {customerConversationMessage,customerConversationSelection,customerConversationAuthor,mergeCustomerConversationMessages} from '../src/utils/customerConversations.ts';
import {conversationGroups,conversationRequestSource} from '../src/utils/crmConversations.ts';
import {CrmConversationTimeline} from '../src/components/crm/CrmConversationTimeline.tsx';
const web={id:'web/same',conversationId:'same',channel:'web' as const,source:'standalone_chat',latestAt:'2026-12-08T00:00:00Z'};
const wa={...web,id:'whatsapp/same',channel:'whatsapp' as const,source:'whatsapp'};
const incoming={id:'one',request_id:'request-one',direction:'in',actor:'user',kind:'text',body:'Original 原文 😀',state:'received',created_at:'2026-12-08T00:00:00Z',data:{}};
test('equal-time messages loaded from different pages retain the server sequence instead of UUID or page arrival order',()=>{
 const at='2026-12-08T00:00:00.000000Z';
 const user=customerConversationMessage({...incoming,id:'z-user',historyAt:at,historyKey:'m:00000000000000000001:z-user'},web);
 const answer=customerConversationMessage({...incoming,id:'a-answer',direction:'out',actor:'ai',historyAt:at,historyKey:'m:00000000000000000002:a-answer'},web);
 const combined=mergeCustomerConversationMessages([answer],[user]);
 assert.deepEqual(conversationGroups(combined,[web])[0].messages.map(m=>m.id),['z-user','a-answer']);
});
test('cross-channel identical IDs remain separate; repeated refresh updates status without merging identical text',()=>{
 const first=customerConversationMessage(incoming,web),second=customerConversationMessage(incoming,wa);
 const merged=mergeCustomerConversationMessages([first,second],[{...second,status:'read'}]);
 assert.equal(merged.length,2);assert.equal(merged[0].status,'received');assert.equal(merged[1].status,'read');
 const groups=conversationGroups(merged,[web,wa]);assert.equal(groups.length,2);assert.ok(groups.every(g=>g.messages.length===1));
 assert.equal(first.conversation_id,'same');assert.equal(first.request_id,'request-one');assert.equal(first.content,incoming.body);
});
test('plain historical notification IDs only resolve website threads; unknown context never falls back to another channel',()=>{
 assert.equal(customerConversationSelection([wa,web],{conversationId:'same'}),web.id);
 assert.equal(customerConversationSelection([wa],{conversationId:'same'}),'');
 assert.equal(customerConversationSelection([wa,web],{conversationId:wa.id}),wa.id);
 assert.equal(customerConversationSelection([wa,web],{conversationId:'missing'}),'');
 assert.equal(customerConversationSelection([web,wa],undefined,wa.id),wa.id);
});
test('legacy unknown time, system receipts, staff identity and private notes survive shared history projection',()=>{
 const unknown=customerConversationMessage({...incoming,state:'legacy',error:JSON.stringify({timestampKnown:false}),created_at:'2000-01-01T00:00:00Z'},web);assert.equal(unknown.timestampKnown,false);
 const staff=customerConversationMessage({...incoming,direction:'out',actor:'staff-a',data:{employeeName:'Sales Alice',humanService:true}},web);
 const ai=customerConversationMessage({...incoming,direction:'out',actor:'ai'},wa);
 const note=customerConversationMessage({...incoming,direction:'note',actor:'staff-a',data:{employeeName:'Sales Alice'}},wa);
 const system=customerConversationMessage({...incoming,direction:'out',actor:'system'},web);
 for(const lang of ['zh','en','id'] as const){assert.equal(customerConversationAuthor(staff,lang),'Sales Alice');assert.equal(customerConversationAuthor(note,lang),'Sales Alice');assert.notEqual(customerConversationAuthor(ai,lang),customerConversationAuthor(system,lang));}
 assert.equal(note.metadata?.internalNote,true);assert.equal(note.role,'system');assert.equal(system.role,'system');
 const receipt=customerConversationMessage({...incoming,id:'receipt',direction:'out',actor:'system',data:{followupAction:'handoff'}},web);
 assert.equal(conversationRequestSource(receipt,[customerConversationMessage(incoming,web)])?.id,'one');
 assert.equal(conversationGroups([unknown],[{...web,latestAt:null}])[0].latest,0,'Unknown original time never inherits a storage update time');
});
test('customer history visibly separates staff, AI, internal notes, channel and delivery status in all copy variants',()=>{
 const rows=[customerConversationMessage(incoming,wa),customerConversationMessage({...incoming,id:'ai',direction:'out',actor:'ai',state:'read'},wa),customerConversationMessage({...incoming,id:'staff',direction:'out',actor:'sales-a',state:'unknown',data:{employeeName:'Sales Alice'}},wa),customerConversationMessage({...incoming,id:'note',direction:'note',actor:'sales-a',state:'saved',data:{employeeName:'Sales Alice'}},wa)];
 for(const lang of ['zh','en','id'] as const){const html=renderToStaticMarkup(React.createElement(CrmConversationTimeline,{lead:{id:'customer'} as any,messages:rows,conversations:[wa,web],tasks:[],lang,timezone:'UTC',isLight:true,onOpenTask(){},history:{selectedId:wa.id,onSelect(){},loading:false,hasOlder:true,olderBusy:false,onLoadOlder(){},onRefresh(){}}}));
  assert.match(html,/WhatsApp/);assert.match(html,/Sales Alice/);assert.match(html,/data-internal="true"/);assert.match(html,/data-state="read"/);assert.match(html,/data-state="unknown"/);assert.match(html,/Original 原文 😀/);assert.doesNotMatch(html,/<textarea|发送给客户/);
 }
});

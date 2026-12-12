import test from 'node:test';
import assert from 'node:assert/strict';
import {authorizedReceptionIssues,receptionReplyIssueIds,markReceptionIssueReplies,receptionIssueReplySources} from '../src/utils/receptionIssueReply.ts';
import {receptionNeedsAttention,receptionTiming} from '../src/utils/reception.ts';
import {receptionWork} from '../src/utils/receptionWork.ts';
const at='2026-12-09T12:00:00Z';
const make=():any=>({id:'h',reason:'Two questions',createdAt:at,state:'claimed',owner:'staff',claimSeconds:60,replySeconds:180,issues:[{id:'a',evidenceId:'ma',reason:'Confirm class policy',category:'knowledge_gap',status:'open',createdAt:at},{id:'b',evidenceId:'mb',reason:'Confirm private timetable',category:'business_action',status:'open',createdAt:at}]});
const reply={helpId:'h',messageId:'reply',actor:'staff',at:'2026-12-09T12:01:00Z',text:'Verified class policy answer'};
test('only open issues matching authorised return messages are offered for this reply',()=>{
 const help=make();
 assert.deepEqual(authorizedReceptionIssues(help,['other']),[]);
 assert.deepEqual(authorizedReceptionIssues(help,['ma']).map(issue=>issue.id),['a']);
 assert.deepEqual(authorizedReceptionIssues(help,['ma','mb']).map(issue=>issue.id),['a','b']);
 markReceptionIssueReplies(help,['a'],'delivered',reply);
 assert.deepEqual(authorizedReceptionIssues(help,['ma','mb']).map(issue=>issue.id),['b']);
});
test('selecting one issue limits pending-message coverage to that issue, while an ordinary reply retains its scope',()=>{
 const h=make();assert.deepEqual(receptionIssueReplySources(h,['a'],['ma','mb','new']),['ma']);assert.deepEqual(receptionIssueReplySources(h,['a'],['mb','new']),[]);assert.deepEqual(receptionIssueReplySources(h,[],['ma','mb']),['ma','mb']);assert.deepEqual(receptionIssueReplySources(h,['a'],[],['ma']),['ma']);assert.deepEqual(receptionIssueReplySources(h,['a'],[],['mb']),[]);assert.deepEqual(receptionIssueReplySources(h,[],[],['ma']),['ma']);assert.deepEqual(receptionIssueReplySources(h,[],['new'],['ma']),['new','ma']);assert.deepEqual(receptionIssueReplySources(h,[],[],['other']),[]);
});
test('staff issue selection rejects another conversation, closed issues and malformed IDs',()=>{
 const h=make();assert.deepEqual(receptionReplyIssueIds(h,['a','a']),['a']);assert.deepEqual(receptionReplyIssueIds(h,undefined),[]);
 for(const value of [['foreign'],['b',5],'a',Array(33).fill('a')])assert.throws(()=>receptionReplyIssueIds(h,value),/reception_issue_unavailable/);
 h.issues[0].status='verified';assert.throws(()=>receptionReplyIssueIds(h,['a']),/reception_issue_unavailable/);
});
test('a draft, saved send, platform acceptance or unknown result does not answer the selected question',()=>{
 for(const state of ['saved','pending','accepted','sent','failed','unknown','cancelled']){const h=make();assert.deepEqual(markReceptionIssueReplies(h,['a'],state,reply),[]);assert.equal(h.issues[0].status,'open');}
});
test('delivery settles only explicit issues, retains other questions, and records the actual response',()=>{
 const h=make();assert.deepEqual(markReceptionIssueReplies(h,['a'],'delivered',reply),['a']);assert.equal(h.issues[0].status,'responded');assert.equal(h.issues[0].resolution.messageId,'reply');assert.equal(h.issues[1].status,'open');assert.equal(receptionNeedsAttention(h),true);
 assert.deepEqual(markReceptionIssueReplies(h,['a'],'read',reply),[]);assert.deepEqual(markReceptionIssueReplies(h,['b'],'delivered',{...reply,helpId:'old-help'}),[]);
});
test('simulation can settle the selected fixture without fabricating real delivery or verification',()=>{
 const h=make();markReceptionIssueReplies(h,['a','b'],'simulated',reply);h.response={messageId:'reply',actor:'staff',state:'simulated',at:reply.at};assert.equal(receptionNeedsAttention(h),false);assert.equal(h.firstReplyAt,undefined);assert.equal(h.issues[0].status,'responded');
});
test('a delivered reply cannot freeze another open question or remove it from my pending work',()=>{
 const h=make();markReceptionIssueReplies(h,['a'],'delivered',reply);h.response={messageId:'reply',actor:'staff',state:'delivered',at:reply.at};h.firstReplyAt=reply.at;
 const now=Date.parse('2026-12-09T12:05:00Z');assert.equal(receptionTiming(h,now).elapsed,300);assert.equal(receptionTiming(h,now).done,false);
 assert.equal(receptionWork({help:h,ownerId:'staff',canReply:true,pendingCount:0},'staff',now).state,'mine_waiting');
});

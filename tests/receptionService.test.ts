import test from 'node:test';
import assert from 'node:assert/strict';
import {receptionServiceState,receptionServicePolicy,receptionReplyDelivered,receptionFailureCode,readWhatsAppReaction,receptionReactionSummary} from '../src/utils/receptionService.ts';
import {receptionFollowTarget,receptionHelpProposal} from '../src/utils/reception.ts';
const help={id:'h',reason:'Verify a fact',state:'waiting' as const,createdAt:'2026-12-07T00:00:00Z',claimSeconds:60,replySeconds:180};
test('a help request does not itself pause verified answers; legacy transport waiting remains visible',()=>{
 assert.deepEqual(receptionServiceState({channel:'whatsapp',control:'ai',mode:'auto',help,automation:{version:receptionServicePolicy}}),{state:'automatic_help',canGenerate:true,canResume:false});
 assert.equal(receptionServiceState({channel:'whatsapp',control:'waiting',mode:'auto',help}).state,'paused');
 assert.equal(receptionServiceState({channel:'web',mode:'auto',help}).canGenerate,false);
 assert.equal(receptionServiceState({channel:'web',mode:'auto',help,automation:{version:receptionServicePolicy}}).canGenerate,true);
});
test('manual ownership, explicit human requests, delivery uncertainty and stop-contact never generate',()=>{
 for(const channel of ['web','whatsapp']){
 assert.equal(receptionServiceState({channel,mode:'auto',ownerId:'staff'}).canGenerate,false);
 for(const kind of ['human_requested','colleague_queue','ai_failure','delivery_failure','delivery_unknown','contact_stopped'] as const){
 const state=receptionServiceState({channel,mode:'auto',automation:{version:receptionServicePolicy,paused:{kind,code:kind,at:'2026-12-07T00:00:00Z',recoverOnInbound:false}}});assert.equal(state.canGenerate,false);assert.equal(state.canResume,kind!=='contact_stopped');
 }
 }
});
test('only actual delivery or explicitly labelled simulation stops the reply timer',()=>{
 for(const state of ['saved','pending','sending','accepted','sent','unknown','failed','cancelled'])assert.equal(receptionReplyDelivered(state),false);
 for(const state of ['delivered','read','simulated'])assert.equal(receptionReplyDelivered(state),true);
});
test('reaction protocol accepts emoji and removal, keeps latest per original message and rejects malformed input',()=>{
 assert.deepEqual(readWhatsAppReaction({message_id:'wamid.1',emoji:'👍🏽'}),{messageId:'wamid.1',emoji:'👍🏽'});
 assert.deepEqual(readWhatsAppReaction({message_id:'wamid.1',emoji:''}),{messageId:'wamid.1',emoji:''});
 for(const input of [null,{}, {message_id:'x',emoji:3},{message_id:'',emoji:'👍'}])assert.equal(readWhatsAppReaction(input),undefined);
 const map=receptionReactionSummary([{kind:'reaction',data:{reaction:{messageId:'1',emoji:'👍'}}},{kind:'reaction',data:{reaction:{messageId:'1',emoji:''}}}]);assert.equal(map.get('1').emoji,'');
});
test('structured help categories and failure diagnostics do not guess intent from prose',()=>{
 assert.equal(receptionHelpProposal({needed:true,reason:'x',category:'keyword'}),undefined);
 assert.equal(receptionHelpProposal({needed:true,reason:'x',category:'business_action'})?.category,'business_action');
 assert.equal(receptionFailureCode(new SyntaxError('private provider text')),'provider_json_invalid');
 assert.equal(receptionFailureCode(new Error('private provider text')),'provider_request_failed');
});
test('follow accepts a nonblocking help reply but excludes a genuinely paused reply',()=>{
 const row={channel:'whatsapp',id:'1',mode:'auto',help,lastAutoReplyId:'a',lastAutoReplyAt:'2026-12-07T00:00:00Z'};
 assert.ok(receptionFollowTarget([{...row,service:{canGenerate:true}}]));
 assert.equal(receptionFollowTarget([{...row,service:{canGenerate:false}}]),undefined);
});

test('staff evidence covers only visible new questions, excluding unknown sends, queued replies, reactions and old history',async()=>{
 const {receptionVisibleReplyIds}=await import('../src/utils/receptionService.ts');
 const history=Array.from({length:201},(_,i)=>({id:String(i),direction:'in',kind:'text',data:{handling:{version:receptionServicePolicy,state:'deferred'}}}));
 const visible=history.slice(-100);assert.deepEqual(receptionVisibleReplyIds(visible),visible.map(m=>m.id));assert.ok(!receptionVisibleReplyIds(visible).includes('0'));
 for(const state of ['queued','delivery_unknown','answered'])assert.deepEqual(receptionVisibleReplyIds([{...visible[0],data:{handling:{version:receptionServicePolicy,state}}}]),[]);
 assert.deepEqual(receptionVisibleReplyIds([{...visible[0],kind:'reaction'},{...visible[0],direction:'note'},{...visible[0],data:{}}]),[]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {receptionWork,compareReceptionWork,receptionMatchesQueue,receptionIssues,attachmentUnsupportedNotice,isReceptionAttachment,receptionMessageIssues,receptionAttentionTone} from '../src/utils/receptionWork';
import {projectReceptionHelp,receptionVerifiedContext} from '../server/portal/receptionWork';
const now=Date.parse('2026-12-07T10:10:00Z'),at='2026-12-07T10:00:00Z';
const help:any={id:'h',reason:'Verify the actual published schedule',category:'knowledge_gap',createdAt:at,claimSeconds:60,replySeconds:180,state:'waiting',issues:[{id:'i',evidenceId:'m',reason:'Can the paid class be changed?',category:'knowledge_gap',createdAt:at,status:'open'}]};
const row=(extra:any={})=>({channel:'whatsapp',id:'one',canReply:true,help,service:{state:'automatic_help'},updatedAt:at,...extra});
test('automatic assistance, blocked issue and genuine waiting human stay distinct',()=>{
 const assistance=receptionWork(row(),'a',now);assert.equal(assistance.state,'assistance');assert.equal(assistance.rank,2);assert.equal(assistance.canVerify,true);
 const blocked=receptionWork(row({help:{...help,issues:[{...help.issues[0],blocking:true}]}}),'a',now);assert.equal(blocked.state,'assistance_blocked');assert.equal(blocked.rank,1);
 const waiting=receptionWork(row({service:{state:'waiting_human'}}),'a',now);assert.equal(waiting.state,'waiting_human');assert.equal(waiting.canClaim,true);assert.equal(waiting.tone,'danger');
});
test('colleague is read only while my unanswered work differs from my delivered reply',()=>{
 const other=receptionWork(row({ownerId:'b',pendingCount:2,pendingSince:at}),'a',now);assert.equal(other.state,'colleague');assert.equal(other.canClaim,false);assert.equal(other.canVerify,false);assert.equal(other.rank,1);
 assert.equal(receptionWork(row({ownerId:'a',pendingCount:2,pendingSince:at}),'a',now).state,'mine_waiting');
 assert.equal(receptionWork(row({ownerId:'a',pendingCount:0,help:{...help,issues:[]}}),'a',now).state,'mine_replied');
});
test('stop and unknown delivery cannot become ordinary claim actions',()=>{
 for(const [kind,state] of [['contact_stopped','stopped'],['delivery_unknown','unknown']]){const work=receptionWork(row({automation:{paused:{kind}}}),'a',now);assert.equal(work.state,state);assert.equal(work.canClaim,false);}
});
test('claiming does not reset original pending time and response targets differ from resolution',()=>{
 const waiting=receptionWork(row({service:{state:'waiting_human'},pendingCount:1,pendingSince:at}),'a',now);
 const claimed=receptionWork(row({ownerId:'a',pendingCount:1,pendingSince:at,help:{...help,claimedAt:new Date(now).toISOString()}}),'a',now);
 assert.equal(claimed.since,waiting.since);assert.equal(claimed.expired,true);assert.equal(claimed.issueCount,1);
});
test('priority uses overdue and old pending evidence; recent uses visible message activity only',()=>{
 const normal=row({id:'new',help:undefined,service:{state:'automatic'},updatedAt:'2026-12-07T10:09:59Z'}),assist=row({id:'assist'}),waiting=row({id:'waiting',service:{state:'waiting_human'},pendingSince:at,pendingCount:1});
 assert.deepEqual([normal,assist,waiting].sort((a,b)=>compareReceptionWork(a,b,'a','priority',now)).map(r=>r.id),['waiting','assist','new']);
 assert.deepEqual([assist,normal].sort((a,b)=>compareReceptionWork(a,b,'a','recent',now)).map(r=>r.id),['new','assist']);
 const readBump={...assist,updatedAt:'2037-01-01T00:00:00Z',lastActivityAt:at};assert.ok(compareReceptionWork(readBump,normal,'a','recent',now)>0);
 assert.equal(compareReceptionWork(normal,{...normal},'a','priority',now),0);
});
test('multiple original questions project without backfill and verified facts remain conversation scoped',()=>{
 const old={...help,issues:undefined};const events=[{kind:'help.identified',created_at:at,data:{helpId:'h',evidenceId:'m1',reason:'Question one'}},{kind:'help.evidence',created_at:at,data:{helpId:'h',evidenceId:'m2',reason:'Question two'}},{kind:'help.evidence',created_at:at,data:{helpId:'h',evidenceId:'m2',reason:'Question two'}}];
 assert.equal(receptionIssues(projectReceptionHelp(old,events)).length,2);assert.equal(old.issues,undefined);
 assert.equal(receptionVerifiedContext({}), '');assert.match(receptionVerifiedContext({data:{verifiedNotes:[{text:'Verified class fact'}]}}),/conversation only/);
});
test('all supported attachment metadata types are detected, captions remain text and notices are single language',()=>{
 for(const kind of ['image','audio','video','document','sticker'])assert.equal(isReceptionAttachment({kind}),true);
 assert.equal(isReceptionAttachment({kind:'text',data:{media:{id:'x'}}}),true);assert.equal(isReceptionAttachment({kind:'reaction'}),false);
 assert.ok(!attachmentUnsupportedNotice('id').includes('Your attachment'));assert.match(attachmentUnsupportedNotice('en',true),/question you wrote/);assert.match(attachmentUnsupportedNotice('zh'),/文字/);
});

test('queue drill-downs separate waiting for staff, my active handling and continuing AI support',()=>{
 const waiting=row({id:'waiting',service:{state:'waiting_human'}}),minePending=row({id:'mine-pending',ownerId:'a',pendingCount:1}),mineReplied=row({id:'mine-replied',ownerId:'a',pendingCount:0,help:{...help,issues:[]}}),other=row({id:'other',ownerId:'b',pendingCount:2,pendingSince:at}),blocked=row({id:'blocked',help:{...help,issues:[{...help.issues[0],blocking:true}]}}),paused=row({id:'paused',service:{state:'paused'}}),unknown=row({id:'unknown',ownerId:'a',automation:{paused:{kind:'delivery_unknown'}}}),closed=row({id:'closed',ownerId:'a',control:'closed'}),stopped=row({id:'stopped',ownerId:'a',automation:{paused:{kind:'contact_stopped'}}}),normal=row({id:'normal',help:undefined,service:{state:'automatic'}}),assistance=row({id:'assistance'});
 const items=[waiting,minePending,mineReplied,other,blocked,paused,unknown,closed,stopped,normal,assistance];
 const ids=(queue:string)=>items.filter(r=>receptionMatchesQueue(r,'a',queue,now)).map(r=>r.id);
 assert.deepEqual(ids('pending'),['waiting','mine-pending','other']);
 assert.deepEqual(ids('urgent'),['waiting']);
 assert.deepEqual(ids('mine'),['mine-pending','mine-replied','unknown']);
 assert.deepEqual(ids('mine_waiting'),['mine-pending']);
 assert.deepEqual(ids('assistance'),['blocked','assistance']);
 assert.equal(ids('all').length,items.length);
 assert.deepEqual(ids('unknown-queue'),[]);
});

test('question highlight uses open incoming evidence only, never similar text or a resolved issue',()=>{
 const source={...help,issues:[...help.issues,{...help.issues[0],id:'b',evidenceId:undefined,evidenceIds:['m','other']},{...help.issues[0],id:'done',status:'responded'}]},before=structuredClone(source);
 assert.deepEqual(receptionMessageIssues(source,{id:'m',direction:'in'}).map(i=>i.id),['i','b']);
 assert.equal(receptionMessageIssues(source,{id:'m',direction:'out'}).length,0);
 assert.equal(receptionMessageIssues(source,{id:'unrelated',direction:'in'}).length,0);
 assert.equal(receptionMessageIssues({...help,issues:[{...help.issues[0],status:'verified'}]},{id:'m',direction:'in'}).length,0);
 assert.deepEqual(source,before);
 assert.equal(receptionAttentionTone('assistance',help.issues),'warning');assert.equal(receptionAttentionTone('waiting_human',help.issues),'danger');assert.equal(receptionAttentionTone('mine_waiting',help.issues),'info');assert.equal(receptionAttentionTone('assistance',[{...help.issues[0],blocking:true}]),'danger');
});
test('unanswered colleague work precedes new AI activity, old replied work does not',()=>{
 const older={id:'old',ownerId:'me',updatedAt:'2026-12-09T00:00:00Z'};
 const recent={id:'recent',updatedAt:'2026-12-12T00:00:00Z'};
 const colleague={...older,id:'waiting',ownerId:'other',pendingCount:1};
 assert.deepEqual([older,recent,colleague].sort((left,right)=>compareReceptionWork(left,right,'me')).map(row=>row.id),['waiting','recent','old']);
 assert.ok(receptionMatchesQueue(colleague,'me','pending'));
 assert.ok(!receptionMatchesQueue({...older,unread:true},'me','pending'));
 assert.ok(!receptionMatchesQueue({...recent,pendingCount:1},'me','pending'));
});

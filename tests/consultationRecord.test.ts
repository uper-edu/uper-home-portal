import test from 'node:test';
import assert from 'node:assert/strict';
import {consultationDecisionVersion,groundRequestedComparison,readConsultationDecision,mergeConsultationFacts,validConsultationFactValue,type ConsultationDecision,type ConsultationFact} from '../src/utils/consultationRecord.ts';
const messages=[{id:'earlier',text:'I used to want HSK2.'},{id:'current',text:'I want HSK1 on weekends. My budget is IDR 1000000 for the whole course. Send the comparison to rina@example.invalid.'}];
const evidence={messageId:'current',quote:'I want HSK1 on weekends.'};
const decision=(extra:Record<string,unknown>={}):ConsultationDecision=>({version:consultationDecisionVersion,qualification:'qualified',subject:'contact',subjectChanged:false,summary:'HSK1 weekends',evidence:[evidence],facts:[],nextAction:'continue',contactInvitation:'none',...extra} as ConsultationDecision);
const fact=(extra:Partial<ConsultationFact>={}):ConsultationFact=>({field:'level',value:['HSK 1'],operation:'set',certainty:'stated',evidence,...extra});

test('an explicit comparison can reuse the pair shown in the immediately preceding reply',()=>{
 const offer={kind:'comparison',reason:'Save the comparison',evidence,classIds:[],classReference:'previous_pair',requested:true};
 const requested=decision({offer});
 assert.deepEqual(groundRequestedComparison(requested,['second','first'])?.offer?.classIds,['second','first']);
 for(const pair of [[],['first'],['first','first'],['first','second','third']])assert.equal(groundRequestedComparison(requested,pair),requested);
 for(const record of [decision({offer:{...offer,classReference:undefined}}),decision({offer:{...offer,kind:'summary'}}),decision({offer:{...offer,requested:false}}),decision({offer:{...offer,classIds:['other']}}),decision({offer:{...offer,existingOfferId:'existing'}}),decision({offer,subjectChanged:true})]){
  assert.equal(groundRequestedComparison(record,['first','second']),record);
 }
});

test('same current evidence contract qualifies an anonymous course enquiry without contacts',()=>{
 const r=readConsultationDecision(decision(),messages,['current']);assert.deepEqual(r.issues,[]);assert.equal(r.decision?.qualification,'qualified');assert.equal(r.decision?.contact,undefined);
 assert.equal(readConsultationDecision(decision({qualification:'not_qualified',summary:'Greeting',evidence:[]}),messages,['current']).decision?.qualification,'not_qualified');
});
test('old, assistant-written, fabricated and foreign message evidence cannot assert acquisition',()=>{
 for(const e of [{messageId:'earlier',quote:'I used to want HSK2.'},{messageId:'assistant',quote:'HSK1 is best'},{messageId:'current',quote:'confirmed my booking'},{messageId:'other-customer',quote:'I want HSK1 on weekends.'}]){
  const r=readConsultationDecision(decision({evidence:[e]}),messages,['current']);assert.equal(r.decision,undefined);assert.ok(r.issues.includes('consultation_evidence'));
 }
 assert.equal(readConsultationDecision(decision({evidence:[]}),messages,['current']).decision,undefined);
});
test('contact provenance rejects a learner or invented address; supported explicit contact is normalized',()=>{
 const contact={owner:'contact',email:'rina@example.invalid',evidence:{messageId:'current',quote:'Send the comparison to rina@example.invalid.'}};
 const good=readConsultationDecision(decision({contact}),messages,['current']);assert.equal(good.decision?.contact?.email,'rina@example.invalid');
 assert.deepEqual(readConsultationDecision(good.decision,messages,['current']),good,'validated channel output retains contact provenance for the persistence check');
 for(const wrong of [{...contact,owner:'another_learner'},{...contact,email:'somebody@example.invalid'},{...contact,evidence:{...evidence}},{...contact,phone:'unregistered field'}])assert.equal(readConsultationDecision(decision({contact:wrong}),messages,['current']).decision,undefined);
});
test('budget has explicit currency and units, never implicit monthly-to-course conversion',()=>{
 assert.equal(validConsultationFactValue('budget',{maximum:1000000,currency:'IDR',unit:'course'}),true);
 assert.equal(validConsultationFactValue('budget',{maximum:300000,currency:'IDR',unit:'month'}),true);
 for(const value of [{maximum:1000000},{maximum:-1,currency:'IDR',unit:'course'},{minimum:20,maximum:10,currency:'IDR',unit:'course'},{maximum:1000000,currency:'IDR',unit:'course',accepted:true}])assert.equal(validConsultationFactValue('budget',value),false);
});
test('invalid schedules and arbitrary profile fields cannot enter the shared record',()=>{
 assert.equal(validConsultationFactValue('schedule',{days:[6,7],periods:['afternoon'],timeZone:'Asia/Jakarta'}),true);
 for(const value of [{days:[0]},{earliest:'24:01'},{timeZone:'not-a-zone'},{owner:'manager'},{days:[]}])assert.equal(validConsultationFactValue('schedule',value),false);
 assert.equal(readConsultationDecision(decision({facts:[fact({field:'owner' as any,value:'manager'})]}),messages,['current']).decision,undefined);
});
test('recommendations remain separate; omitted and uncertain fields do not erase stated preferences',()=>{
 const a=mergeConsultationFacts(undefined,decision({facts:[fact()]}),'2026-12-09T10:00:00Z');
 const b=mergeConsultationFacts(a,decision({facts:[fact({value:['HSK 2'],certainty:'recommended'})]}),'2026-12-09T10:01:00Z');
 assert.deepEqual(b.current.level?.fact.value,['HSK 1']);assert.deepEqual(b.recommendations.level?.fact.value,['HSK 2']);
 const c=mergeConsultationFacts(b,decision({facts:[fact({value:['HSK 3'],certainty:'uncertain'})]}),'2026-12-09T10:02:00Z');assert.deepEqual(c,b);
 assert.deepEqual(mergeConsultationFacts(c,decision(),'2026-12-09T10:03:00Z'),c);
});
test('explicit additions, removals and withdrawals retain history and do not alter original records',()=>{
 const a=mergeConsultationFacts(undefined,decision({facts:[fact()]}),'2026-12-09T10:00:00Z');
 const b=mergeConsultationFacts(a,decision({facts:[fact({operation:'add',value:['HSK 2']})]}),'2026-12-09T10:01:00Z');assert.deepEqual(b.current.level?.fact.value,['HSK 1','HSK 2']);assert.deepEqual(a.current.level?.fact.value,['HSK 1']);
 const c=mergeConsultationFacts(b,decision({facts:[fact({operation:'remove',value:['HSK 1']})]}),'2026-12-09T10:02:00Z');assert.deepEqual(c.current.level?.fact.value,['HSK 2']);
 const d=mergeConsultationFacts(c,decision({facts:[fact({operation:'clear',value:null})]}),'2026-12-09T10:03:00Z');assert.equal(d.current.level,undefined);assert.equal(d.history.length,4);
});
test('identical evidence is idempotent; late old facts cannot overwrite later preferences',()=>{
 const a=mergeConsultationFacts(undefined,decision({facts:[fact()]}),'2026-12-09T10:02:00Z');assert.deepEqual(mergeConsultationFacts(a,decision({facts:[fact()]}),'2026-12-09T10:03:00Z'),a);
 const b=mergeConsultationFacts(a,decision({facts:[fact({value:['HSK 2']})]}),'2026-12-09T10:01:00Z');assert.deepEqual(b,a);
});
test('switching learners clears the current view, preserving the earlier evidence history',()=>{
 const a=mergeConsultationFacts(undefined,decision({facts:[fact()]}),'2026-12-09T10:00:00Z');
 const b=mergeConsultationFacts(a,decision({subject:'another_learner',subjectChanged:true,facts:[]}), '2026-12-09T10:01:00Z');assert.equal(b.current.level,undefined);assert.equal(b.history.length,1);
 assert.deepEqual(mergeConsultationFacts(a,decision({subjectChanged:true}), '2026-12-09T09:59:00Z'),a);
});
test('invalid service offers fail instead of inventing a delivery action',()=>{
 const offer={kind:'comparison',reason:'Take away the comparison',evidence,classIds:['published-class'],requested:false};
 assert.equal(readConsultationDecision(decision({offer}),messages,['current']).decision?.offer?.kind,'comparison');
 for(const bad of [{...offer,kind:'free_discount'},{...offer,evidence:{messageId:'earlier',quote:'I used to want HSK2.'}},{...offer,requested:'yes'},{...offer,sendNow:true}])assert.equal(readConsultationDecision(decision({offer:bad}),messages,['current']).decision,undefined);
});
test('duplicate array additions and clear operations preserve a single history fact',()=>{
 const base=mergeConsultationFacts(undefined,decision({facts:[fact()]}),'2026-12-09T10:00:00Z');
 const add=decision({facts:[fact({operation:'add',value:['HSK 2']})]});
 const added=mergeConsultationFacts(base,add,'2026-12-09T10:01:00Z');assert.deepEqual(mergeConsultationFacts(added,add,'2026-12-09T10:02:00Z'),added);
 const clear=decision({facts:[fact({operation:'clear',value:null})]});
 const cleared=mergeConsultationFacts(added,clear,'2026-12-09T10:03:00Z');assert.deepEqual(mergeConsultationFacts(cleared,clear,'2026-12-09T10:04:00Z'),cleared);
});

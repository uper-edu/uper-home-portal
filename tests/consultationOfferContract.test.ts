import test from 'node:test';import assert from 'node:assert/strict';
import {consultationOfferContractIssues} from '../src/utils/consultationPolicy.ts';
test('structured offers cannot silently lose their course action because decision metadata is missing',()=>{
 for(const v of [{enrollment:{kind:'recommend'}},{enrollment:{kind:'browse'}}])assert.deepEqual(consultationOfferContractIssues(v,'web'),['course_decision_required']);
 for(const v of [{classIds:['class']},{classIds:[],enrollmentBrowse:{}}])assert.deepEqual(consultationOfferContractIssues(v,'whatsapp'),['course_decision_required']);
});
test('ordinary greetings, quotes and existing inspections do not acquire a guessed recommendation',()=>{
 for(const v of [{reply:'hello'},{enrollment:{kind:'quote'}},{enrollment:{kind:'inspect'}}])assert.deepEqual(consultationOfferContractIssues(v,'web'),[]);
 assert.deepEqual(consultationOfferContractIssues({classIds:[]},'whatsapp'),[]);
 for(const channel of ['web','whatsapp'] as const)assert.deepEqual(consultationOfferContractIssues({enrollment:{kind:'recommend'},classIds:['class'],courseDecision:{purpose:'recommend',repeat:'none'}},channel),[]);
});
test('undisplayed catalogue IDs are not treated as previously shown references or a missing prior class',()=>{
 assert.deepEqual(consultationOfferContractIssues({enrollment:{kind:'inspect',referenceIds:['undisplayed']}},'web',['shown']),['class_reference_not_presented']);
 assert.deepEqual(consultationOfferContractIssues({courseContent:{scope:'class',referenceIds:['undisplayed']}},'web',[]),['class_reference_not_presented']);
 assert.deepEqual(consultationOfferContractIssues({enrollment:{kind:'inspect',referenceIds:['shown']}},'web',['shown']),[]);
});

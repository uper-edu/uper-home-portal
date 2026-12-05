import test from 'node:test';import assert from 'node:assert/strict';
import {parseEnrollmentIntent,enrollmentIntentContactParts,enrollmentIntentFingerprintParts,enrollmentIntentStage,enrollmentIntentCohort,enrollmentEmailAttemptCounts} from '../src/utils/enrollmentIntent.ts';
const input={requestId:'12345678-1234-1234-1234-123456789abc',classId:'class-1',email:' A@EXAMPLE.COM ',name:' Example Learner ',phone:'+6281234567890',forAnother:false,priority:false,language:'en'};
test('explicit enrollment intent validates contact and option types, independent of free text intent inference',()=>{
 const parsed=parseEnrollmentIntent(input)!;assert.equal(parsed.email,'a@example.com');assert.equal(parsed.name,'Example Learner');
 for(const change of[{email:'bad'},{phone:'123'},{name:''},{requestId:'arbitrary'},{forAnother:'false'},{classId:'bad/path'},{priority:undefined}])assert.equal(parseEnrollmentIntent({...input,...change}),null);
 assert.deepEqual(enrollmentIntentContactParts(parsed),enrollmentIntentContactParts({...parsed,phone:'081234567890'}));
 assert.notDeepEqual(enrollmentIntentFingerprintParts(parsed),enrollmentIntentFingerprintParts({...parsed,classId:'class-2'}));
 assert.notDeepEqual(enrollmentIntentContactParts(parsed),enrollmentIntentContactParts({...parsed,forAnother:true}));
});
test('24-hour timeout does not erase contact, promote identity or override terminal intent',()=>{
 const now=Date.parse('2026-12-04T12:00:00Z'),start='2026-12-03T12:00:00Z';
 assert.equal(enrollmentIntentStage('pending',start,null,null,false,now),'timeout');
 assert.equal(enrollmentIntentStage('pending','2026-12-04T11:00:00Z',null,null,false,now),'pending');
 assert.equal(enrollmentIntentStage('verified',start,start,null,true,now),'identity_pending');
 assert.equal(enrollmentIntentStage('ordered',start,start,'order',true,now),'ordered');
 assert.equal(enrollmentIntentStage('superseded',start,null,null,false,now),'superseded');
});
test('cohort rates deduplicate intents, distinguish contacts, and separate mature from observing submissions',()=>{
 const a={id:'a',customerId:'contact',createdAt:'2026-12-03T10:00:00Z',verifiedAt:'2026-12-03T10:02:00Z',identityReadyAt:'2026-12-03T10:02:00Z',orderId:'order'};
 const b={...a,id:'b',createdAt:'2026-12-04T11:59:00Z',verifiedAt:null,identityReadyAt:null,orderId:null};
 const x=enrollmentIntentCohort([a,a,b],Date.parse('2026-12-04T12:00:00Z'));
 assert.equal(x.submitted,2);assert.equal(x.customers,1);assert.equal(x.verified,1);assert.equal(x.orderRate,.5);assert.equal(x.matureUnverified,0);assert.equal(x.matureSubmitted,1);assert.equal(x.medianVerificationSeconds,120);
 assert.equal(enrollmentIntentCohort([]).verificationRate,null);
});

test('shared mailbox access diagnostics are counted once across several intents',()=>{
 const mailHistory=[{challengeId:'first',at:'2030-01-01',state:'accepted'},{challengeId:'second',at:'2030-01-02',state:'rejected'}];
 const row={attempts:2,acceptedAttempts:1,mailHistory};assert.deepEqual(enrollmentEmailAttemptCounts([row,row]),{attempts:2,acceptedAttempts:1});
 assert.deepEqual(enrollmentEmailAttemptCounts([{attempts:5,acceptedAttempts:3,mailHistory}]),{attempts:5,acceptedAttempts:3});
});

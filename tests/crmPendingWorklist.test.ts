import test from 'node:test';import assert from 'node:assert/strict';
import {defaultLeadFilters,filterAndSummarize,parseLeadFilters,restoreLeadFilterPreferences} from '../src/utils/crmLeadFilters.ts';
import {worklistPriority} from '../src/utils/crmWorklistPriority.ts';
import {emailVerificationPending,customerQualifiedAt} from '../src/utils/crmEmailVerification.ts';
const now=Date.parse('2026-12-05T07:00:00Z'),zone='Asia/Jakarta';
const row=(id:string,extra:any={})=>({id,owner:'sales',fullName:id,submittedAt:'2026-12-05T06:00:00Z',currentStage:'progress:unreached',attention:{tasks:[]},...extra});
test('pending contacts appear by default and in explicit verification filters without becoming qualified Leads',()=>{
 const p=row('pending',{enrollmentEmailPending:true}),v=row('verified',{enrollmentEmailVerified:true});
 const all=filterAndSummarize([p,v],defaultLeadFilters('all'),'sales',zone,now);assert.equal(all.total,2);assert.equal(all.stats.qualified,1);assert.equal(all.stats.emailPending,1);
 assert.deepEqual(filterAndSummarize([p,v],parseLeadFilters({verification:'pending'}),'sales',zone,now).leads.map(l=>l.id),['pending']);
 assert.equal(emailVerificationPending({enrollmentEmailVerified:false}),false,'old missing/unverified fields never fabricate a new pending classification');assert.equal(customerQualifiedAt(p),null);
});
test('deadline and explicit help precede identity review; contact restrictions remain below contactable customers',()=>{
 const expired=row('late',{attention:{tasks:[{status:'open',kind:'consultation',dueAt:'2026-12-05T06:59:00Z'}]}});
 const help=row('help',{enrollmentEmailPending:true,enrollmentEmailVerification:{state:'accepted',acceptedAttempts:2,lastMailAt:'2026-12-05T06:50:00Z'}});
 const identity=row('identity',{identityReview:{pending:true}}),stopped={...expired,id:'stop',contactArrangement:{state:'stopped'}};
 const order=filterAndSummarize([identity,stopped,help,expired],defaultLeadFilters('all'),'sales',zone,now).leads.map(l=>l.id);assert.deepEqual(order,['late','help','identity','stop']);
 assert.equal(worklistPriority(row('x',{enrollmentEmailPending:true,enrollmentEmailVerification:{state:'accepted',acceptedAttempts:1}}),zone,now).reason,'first_contact');
});
test('actual active commitments affect ranking, withdrawn commitments and guessed deadlines do not',()=>{
 const a=row('a',{commitments:[{id:'promise',status:'active',at:'2026-12-05T06:00:00Z'}]});assert.equal(worklistPriority(a,zone,now).reason,'agreement_overdue');
 assert.equal(worklistPriority({...a,commitments:[{...a.commitments[0],status:'withdrawn'}]},zone,now).reason,'routine');
});
test('Sales and Manager defaults differ; versioned manual filters are not silently overwritten',()=>{
 assert.equal(defaultLeadFilters('own').ownership,'mine');assert.equal(defaultLeadFilters('all').ownership,'all');assert.equal(parseLeadFilters({}).sort,'priority');
 const all={...defaultLeadFilters('own'),ownership:'all'};assert.equal(restoreLeadFilterPreferences({version:3,filters:all},null,'own').ownership,'all');
});

test('guest customer can be processable and email-unverified at the same time',()=>{const guest=row('guest',{enrollmentEmailPending:true,enrollmentGuestSubmission:true,enrollmentQualifiedAt:'2026-12-05T06:00:00Z'});const report=filterAndSummarize([guest],defaultLeadFilters('all'),'sales',zone,now);assert.equal(report.stats.qualified,1);assert.equal(report.stats.emailPending,1);assert.equal(customerQualifiedAt(guest),guest.enrollmentQualifiedAt);const conflict={...guest,identityLifecycle:'pending'};assert.equal(filterAndSummarize([conflict],defaultLeadFilters('all'),'sales',zone,now).stats.qualified,0);});

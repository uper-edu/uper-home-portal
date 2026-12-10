import test from 'node:test';
import assert from 'node:assert/strict';
import {emailLanguageChoice,renderBrandEmail,readMailBrand,mailBrandDefaults} from '../src/utils/mailBrand';
import {renderEnrollmentEmail,enrollmentEmailSubjects} from '../server/portal/enrollmentEmail';
import {renderConsultationEmail} from '../server/portal/consultationEmail';
import {enrollmentMailStillCurrent} from '../server/portal/enrollmentMailEligibility';
const origin='https://test.example.invalid';
test('mail language respects explicit and saved preferences before context, with an Indonesian default',()=>{
 assert.deepEqual(emailLanguageChoice({explicit:'en',saved:'id',context:'id'}),{language:'en',source:'explicit'});
 assert.deepEqual(emailLanguageChoice({saved:'en',context:'id'}),{language:'en',source:'saved'});
 assert.deepEqual(emailLanguageChoice({context:'en',conversation:'id'}),{language:'en',source:'context'});
 assert.deepEqual(emailLanguageChoice({conversation:'id',fallback:'en'}),{language:'id',source:'conversation'});
 for(const conversation of ['zh','mixed','unknown',null])assert.deepEqual(emailLanguageChoice({conversation}),{language:'id',source:'default'});
 assert.deepEqual(emailLanguageChoice({context:'zh',allowChinese:true,fallback:'en'}),{language:'en',source:'default'});
 assert.deepEqual(emailLanguageChoice({explicit:'zh',allowChinese:true}),{language:'zh',source:'explicit'});
 assert.deepEqual(emailLanguageChoice({explicit:'zh'}),{language:'id',source:'default'});
});
test('the shared layout escapes untrusted content and cannot turn an unsafe URL into a button',()=>{
 const message=renderBrandEmail({subject:'UPER · <script>x</script>',intro:'<img src=x onerror=alert(1)>',paragraphs:['A & B'],primary:{label:'Click',url:'javascript:alert(1)'},language:'en',origin});
 assert.doesNotMatch(message.html,/<script|onerror=alert\(1\)>|href="javascript:/);
 assert.match(message.html,/&lt;img/);assert.match(message.html,/A &amp; B/);
 assert.match(message.html,/alt="UPER"/);assert.match(message.text,/Official website/);
 assert.equal(readMailBrand({websiteUrl:'https://u:p@evil.invalid',logoUrl:'javascript:alert(1)'}).websiteUrl,mailBrandDefaults.websiteUrl);
 assert.equal(readMailBrand({websiteUrl:'https://example.invalid/other'}).websiteUrl,mailBrandDefaults.websiteUrl);
});
test('all enrollment variants share the same four platform links, never marketing controls',()=>{
 const footers=[];
 for(const kind of Object.keys(enrollmentEmailSubjects) as (keyof typeof enrollmentEmailSubjects)[]){
  const message=renderEnrollmentEmail(kind,{language:'id',code:'123456',url:'/enrollment/recover?private=one-order',orderId:'private-order',price:920000,received:920000},{PORTAL_ENV:'test',PORTAL_PUBLIC_ORIGIN:origin});
  const footer=message.html.slice(message.html.indexOf('data-email-footer="standard"'));
  const links=[...footer.matchAll(/href="([^"]+)"/g)].map(m=>m[1]);footers.push(links);
  assert.doesNotMatch(footer,/private-order|private=|123456|unsubscribe/);
  assert.ok(message.text.includes('Pendaftaran saya'));assert.match(message.html,/<html lang="id"/);
 }
 assert.ok(footers.every(links=>JSON.stringify(links)===JSON.stringify(footers[0])));
});
test('summary, subscription confirmation and marketing keep their purposes separate',()=>{
 const shared={record:{data:{facts:{current:{level:{fact:{value:['HSK 1']}}}}}},language:'en' as const,brand:mailBrandDefaults,origin};
 const summary=renderConsultationEmail({...shared,kind:'summary'});
 assert.doesNotMatch(summary.html,/Unsubscribe|Confirm subscription/);
 const confirm=renderConsultationEmail({...shared,kind:'newsletter',confirmUrl:origin+'/confirm/purpose',unsubscribeUrl:origin+'/cancel/purpose'});
 assert.match(confirm.text,/24 hours/);assert.match(confirm.text,/Marketing emails remain off/);assert.doesNotMatch(confirm.text,/HSK 1/);
 assert.throws(()=>renderConsultationEmail({...shared,kind:'course_update',classes:[{level:'HSK 1'}]}),/subscription_controls|Invalid/);
});
test('newly queued notices cannot send stale payment or proof instructions',async()=>{
 let row:any={state:'awaiting_payment',price:920000,received:0,class_state:'published',payment_due_at:'2027-01-01 00:00:00'};
 const statements:string[]=[];const db={query:async(sql:string)=>{statements.push(sql);return {rows:row?[row]:[]};}};
 const notice={kind:'seat_reserved',subject_id:'one-order',payload:{price:920000}};
 assert.equal(await enrollmentMailStillCurrent(db,notice,0),true);
 for(const state of ['proof_review','paid','recovered','expired','ended','refunding','refunded']){row.state=state;assert.equal(await enrollmentMailStillCurrent(db,notice,0),false,state);}
 row.state='partial';row.received=400000;assert.equal(await enrollmentMailStillCurrent(db,notice,0),false);
 assert.equal(await enrollmentMailStillCurrent(db,{...notice,payload:{price:520000}},0),true);
 row.state='paid';row.received=920000;assert.equal(await enrollmentMailStillCurrent(db,{...notice,kind:'proof_received'},0),false);
 assert.equal(await enrollmentMailStillCurrent(db,{...notice,kind:'payment_confirmed'},0),true);
 row.class_state='cancelled';assert.equal(await enrollmentMailStillCurrent(db,{...notice,kind:'payment_confirmed'},0),false);
 row=null;assert.equal(await enrollmentMailStillCurrent(db,notice,0),false);
 assert.ok(statements.every(s=>s.startsWith('SELECT')));
});

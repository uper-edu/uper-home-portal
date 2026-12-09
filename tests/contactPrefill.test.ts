import test,{before,after} from 'node:test';import assert from 'node:assert/strict';
import {mergeContactPrefill,submittedContactPrefill} from '../src/utils/contactPrefill.ts';
import {readBrowserContactPrefill} from '../server/portal/contactPrefill.ts';
import {readConsultationDecision} from '../src/utils/consultationRecord.ts';
const original=process.env.PORTAL_ENV;before(()=>{process.env.PORTAL_ENV='dev';});after(()=>{if(original===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=original;});
test('partial email/phone, explicit withdrawal and replacing the contact do not combine unrelated identities',()=>{
 let c=mergeContactPrefill({},{whatsapp:'081234567890'});assert.equal(c.whatsapp,'+6281234567890');assert.equal(c.email,undefined);
 c=mergeContactPrefill(c,{email:' ALICE@EXAMPLE.INVALID '});assert.equal(c.email,'alice@example.invalid');assert.equal(c.whatsapp,'+6281234567890');
 c=mergeContactPrefill(c,{email:null});assert.equal(c.email,undefined);assert.ok(c.whatsapp);
 c=mergeContactPrefill(c,{replace:true,email:'bob@example.invalid'});assert.deepEqual(c,{email:'bob@example.invalid'});
 assert.deepEqual(mergeContactPrefill(c,{whatsapp:'not a number',email:'bad'}),c);
 assert.deepEqual(submittedContactPrefill({forAnother:true,name:'Student Ali',contactName:'Parent Lina',email:'parent@example.invalid',phone:'+6281234567890'}),{fullName:'Parent Lina',email:'parent@example.invalid',whatsapp:'+6281234567890'});
});
test('server reads only own visitor sources, applies corrections and keeps contact versus learner roles',async()=>{
 const db={query:async(sql:string,args:any[])=>{
  assert.ok(args.includes('visitor-A'));assert.ok(!sql.includes('FROM portal_leads'));
  if(sql.includes('FROM site_submissions'))return {rows:[{id:'form',kind:'registration',ordinal:1,payload:{lead:{fullName:'Old',email:'old@example.invalid',whatsapp:'+6281234567890'},contactInput:{fullName:'Lina',email:'lina@example.invalid'}}}]};
  if(sql.includes('FROM enrollment_application_intents'))return {rows:[]};
  assert.ok(sql.includes('c.visitor_id=:p2')&&sql.includes("r.channel='web'"));return {rows:[{id:'c2',ordinal:3,data:{decision:{subject:'another_learner',contact:{owner:'contact',email:null}}}},{id:'c1',ordinal:2,data:{decision:{subject:'contact',contact:{owner:'contact',whatsapp:'+6281234567890'}}}}]};
 }};
 const result=await readBrowserContactPrefill(db,'visitor-A');assert.deepEqual(result.contact,{fullName:'Lina',whatsapp:'+6281234567890',forAnother:true});assert.equal(result.available,true);
});
test('legacy own questionnaire snapshots work without consulting a matched customer profile',async()=>{
 const db={query:async(sql:string)=>({rows:sql.includes('FROM site_submissions')?[{id:'own',kind:'registration',ordinal:1,payload:{lead:{fullName:'Lina',email:'lina@example.invalid',whatsapp:'+6281234567890'}}}]:[]})};
 assert.deepEqual((await readBrowserContactPrefill(db,'own-cookie')).contact,{fullName:'Lina',email:'lina@example.invalid',whatsapp:'+6281234567890',forAnother:false});
});
test('contact name, null withdrawal and contact replacement require current exact evidence',()=>{
 const message={id:'new',text:'我是联系人Lina。不要再带入我的邮箱；现在由我来联系。'};
 const base={version:'consultation-v3',qualification:'not_qualified',subject:'another_learner',subjectChanged:true,summary:'Parent contact',evidence:[],facts:[],nextAction:'continue',contactInvitation:'none'};
 assert.ok(readConsultationDecision({...base,contact:{owner:'contact',fullName:'Lina',email:null,replace:true,evidence:{messageId:'new',quote:message.text}}},[message],['new']).decision);
 assert.ok(!readConsultationDecision({...base,contact:{owner:'contact',fullName:'Other Person',evidence:{messageId:'new',quote:message.text}}},[message],['new']).decision);
 assert.ok(!readConsultationDecision({...base,contact:{owner:'student',email:'lina@example.invalid',evidence:{messageId:'new',quote:message.text}}},[message],['new']).decision);
});

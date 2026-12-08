import test from 'node:test';import assert from 'node:assert/strict';
import {courseOfferAllowed,readCourseDecision,classOfferFingerprint,consultationPolicyInstruction} from '../src/utils/consultationPolicy.ts';
import {chatConsultationCore} from '../server/portal/chatConsultationKnowledge.ts';
import {mergeWhatsAppContactPrefill,statedWhatsAppContact,parseWhatsAppPrefillText,whatsAppPrefillText} from '../src/utils/whatsappPrefill.ts';

test('website and WhatsApp knowledge entry includes one shared policy for coherent replies and useful guiding questions',()=>{
 assert.ok(chatConsultationCore.includes(consultationPolicyInstruction));assert.match(consultationPolicyInstruction,/one coherent reply/);assert.match(consultationPolicyInstruction,/ONE useful guiding question/);
 assert.match(consultationPolicyInstruction,/Do not repeat an already offered menu/);
});
test('ordinary answers, clarification and aftercare cannot carry fresh promotional offers',()=>{
 for(const purpose of ['answer','clarify','aftercare'] as const)for(const kind of ['browse','class'] as const)assert.equal(courseOfferAllowed(kind,'new',undefined,{purpose,repeat:'none'},'A factual question'),false);
 assert.equal(readCourseDecision({purpose:'sell-always',repeat:'none'}),undefined);
 assert.equal(courseOfferAllowed('class','new',undefined,undefined,'A question'),false);
});
test('repeat requires current evidence; an explicit product selection remains available',()=>{
 const base={purpose:'recommend' as const,repeat:'none' as const};assert.equal(courseOfferAllowed('class','same','same',base,'How long is one lesson?'),false);
 assert.equal(courseOfferAllowed('class','same','same',{...base,repeat:'requested',evidence:'show again'},'Please show again'),true);
 assert.equal(courseOfferAllowed('class','same','same',{...base,repeat:'changed',evidence:'for my daughter'},'This is for my daughter'),true);
 assert.equal(courseOfferAllowed('class','same','same',{...base,repeat:'requested',evidence:'show again'},'I do not need another menu'),false);
 assert.equal(courseOfferAllowed('class','same','same',base,'Selected row',true),true);
 assert.equal(courseOfferAllowed('class','changed','same',base,'My conditions changed'),true);
});
test('fingerprint ignores menu ordering and changes when the actual price or schedule changes',()=>{
 const a={id:'a',price:920000,schedule:'Sat'},b={id:'b',price:2760000,schedule:'Sun'};
 assert.equal(classOfferFingerprint([a,b]),classOfferFingerprint([b,a]));assert.notEqual(classOfferFingerprint([a]),classOfferFingerprint([{...a,price:930000}]));
});
test('contact observation retains only attributed current contact fields; it does not scrape another learner from text',()=>{
 const messages=[{id:'m1',direction:'in',body:'My email is parent@example.invalid. My daughter uses child@example.invalid.'},{id:'old',direction:'in',body:'Old Name'}];
 const observation=statedWhatsAppContact({email:'parent@example.invalid'},['m1'],messages);assert.equal(observation?.email,'parent@example.invalid');assert.equal(observation?.subject,'contact');assert.equal(observation?.name,undefined);
 assert.equal(statedWhatsAppContact({name:'Old Name'},['m1'],messages),undefined);
 assert.equal(statedWhatsAppContact({email:'invented@example.invalid'},['m1'],messages),undefined);
});
test('prefill is an atomic contact merge: empty or matching only; edits and uncertain contacts are preserved',()=>{
 const incoming={email:'learner@example.invalid',phone:'+628000001234',contactName:'Contact Name'};
 assert.deepEqual(mergeWhatsAppContactPrefill({},incoming).patch,incoming);
 assert.equal(mergeWhatsAppContactPrefill({email:'another@example.invalid'},incoming).state,'conflict');
 assert.equal(mergeWhatsAppContactPrefill({email:'existing@example.invalid'},{phone:incoming.phone}).state,'conflict');
 assert.deepEqual(mergeWhatsAppContactPrefill({email:'LEARNER@example.invalid'},incoming).patch,{phone:incoming.phone,contactName:incoming.contactName});
 assert.equal(mergeWhatsAppContactPrefill({},incoming,{email:true}).patch.email,undefined);
 assert.equal('name' in mergeWhatsAppContactPrefill({},incoming).patch,false);
});
test('confirmation protocol is exact; quoted, modified and ordinary user text cannot grant access',()=>{
 const nonce='x'.repeat(32),control=whatsAppPrefillText(nonce);assert.equal(parseWhatsAppPrefillText(control),nonce);
 for(const text of ['I confirm', 'Someone said '+control,control+' please','[UPER-PREFILL:'+nonce+']'])assert.equal(parseWhatsAppPrefillText(text),undefined);
});

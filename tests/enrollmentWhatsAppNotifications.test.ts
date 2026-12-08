import test from 'node:test';import assert from 'node:assert/strict';
import {enrollmentWhatsAppDefaults,enrollmentWhatsAppSettings,enrollmentNoticeMessage,enrollmentWhatsAppKinds,enrollmentNoticeTemplateBody,enrollmentNoticeButton,enrollmentNoticeTemplateValid,enrollmentNoticePermissionText,parseEnrollmentNoticePermission,enrollmentNoticeTransport,enrollmentNoticeReason} from '../src/utils/enrollmentWhatsAppNotifications.ts';
import {sendWhatsApp} from '../server/portal/whatsappDelivery.ts';
const origin='https://uperedu.com',link='a'.repeat(64)+'.'+'t'.repeat(43),url=origin+'/go/enrollment/notice/'+link;
const facts={orderCode:'A123B456',className:'HSK 1 · Standard · 10 Jan',price:100000,received:100000,firstLesson:'2027-01-10T19:00',deadline:'2027-01-09T12:00:00Z',timeZone:'Asia/Jakarta',replyBy:'2027-01-09T12:00:00Z',expected:100000,installment:40000};
test('legacy configuration keeps order notifications off; unknown fields and wrong language mappings cannot enable them',()=>{
 assert.equal(enrollmentWhatsAppSettings(undefined).enabled,false);const a=enrollmentWhatsAppDefaults(),b=enrollmentWhatsAppDefaults();a.templates.en.name='changed';assert.equal(b.templates.en.name,'uper_enrollment_update_v1');
 for(const value of [null,{enabled:true,templates:{}},{...b,enabled:'yes'},{...b,secret:'x'},{...b,templates:{...b.templates,en:{name:'okay',language:'id'}}}])assert.throws(()=>enrollmentWhatsAppSettings(value),/whatsapp_enrollment_settings_invalid/);
});
for(const lang of ['zh','en','id'] as const){
 test('transactional notices have accurate concise '+lang+' text, no raw URLs and no payment claims for proof',()=>{
  for(const kind of enrollmentWhatsAppKinds){const message=enrollmentNoticeMessage(kind,facts,lang);assert.equal(message.parameters.length,4);assert.ok([...message.body].length<=1024);assert.ok([...message.button].length<=25);assert.doesNotMatch(message.body,/https?:|wa_context|bank account|银行账号/);assert.ok(!message.body.includes('{{'));}
  const proof=enrollmentNoticeMessage('proof_received',facts,lang).body;assert.ok(proof.includes(lang==='zh'?'不代表已确认到账':lang==='en'?'not yet been confirmed':'belum dikonfirmasi'));
  const refund=enrollmentNoticeMessage('refund_recorded',facts,lang).body;assert.ok(refund.includes(lang==='zh'?'到账以银行为准':lang==='en'?'bank receipt is not confirmed':'belum dikonfirmasi'));
 });
 test('only the exact '+lang+' Utility contract and scoped order-link button are compatible',()=>{
  const template={components:[{type:'BODY',text:enrollmentNoticeTemplateBody[lang]},{type:'BUTTONS',buttons:[{type:'URL',text:enrollmentNoticeButton(lang),url:origin+'/go/enrollment/notice/{{1}}'}]}]};
  assert.equal(enrollmentNoticeTemplateValid(template,origin,lang),true);
  const altered=structuredClone(template);altered.components[0].text+=' SALE';assert.equal(enrollmentNoticeTemplateValid(altered,origin,lang),false);
  const external=structuredClone(template);external.components[1].buttons![0].url='https://other.invalid/{{1}}';assert.equal(enrollmentNoticeTemplateValid(external,origin,lang),false);
  assert.equal(enrollmentNoticeTemplateValid(template,'https://test.uperedu.com',lang),false);
  const control=enrollmentNoticePermissionText('n'.repeat(32),lang);assert.equal(parseEnrollmentNoticePermission(control),'n'.repeat(32));assert.equal(parseEnrollmentNoticePermission('Quoted: '+control),undefined);assert.equal(parseEnrollmentNoticePermission(control+'\n'),undefined);
  assert.ok(enrollmentNoticeReason('permission_revoked',lang));
 });
}
test('within the service window the complete update uses one CTA, without exposing a long URL in its body',()=>{
 const message=enrollmentNoticeMessage('seat_reserved',facts,'en'),payload=enrollmentNoticeTransport(origin,{body:message.body,data:{enrollmentNotice:{actionUrl:url,button:message.button}}}) as any;
 assert.equal(payload.type,'interactive');assert.equal(payload.interactive.action.parameters.url,url);assert.equal(payload.interactive.action.parameters.display_text,'View payment details');assert.doesNotMatch(payload.interactive.body.text,/https?:/);
});
test('outside the window the approved template carries positional body fields and a separate dynamic URL suffix',async()=>{
 const text=enrollmentNoticeMessage('payment_confirmed',facts,'en'),calls:any[]=[];
 const result=await sendWhatsApp({mode:'test',testRecipients:['628000001234'],enrollmentOrigin:origin,apiVersion:'v27.0',phoneNumberId:'synthetic-phone'},{accessToken:'synthetic-only'},{waId:'628000001234'},{id:'enrollment:'+'a'.repeat(64),kind:'text',body:text.body,data:{enrollmentNotice:{actionUrl:url,button:text.button},template:{name:'uper_enrollment_update_v1',language:'en_US',parameters:text.parameters,buttonValue:link}}},async(target,init)=>{calls.push({target,payload:JSON.parse(String(init?.body))});return new Response(JSON.stringify({messages:[{id:'wamid.synthetic'}]}),{status:200});});
 assert.equal(result.state,'accepted');assert.equal(calls.length,1);assert.equal(calls[0].payload.type,'template');assert.equal(calls[0].payload.template.components[0].parameters.length,4);assert.deepEqual(calls[0].payload.template.components[1],{type:'button',sub_type:'url',index:'0',parameters:[{type:'text',text:link}]});assert.equal(calls[0].payload.biz_opaque_callback_data,'enrollment:'+'a'.repeat(64));
});
test('a forged external button or mismatched template suffix cannot reach the provider',async()=>{
 const text=enrollmentNoticeMessage('seat_reserved',facts,'en');let calls=0;const request=async()=>{calls++;throw Error('Network must remain closed');};
 for(const data of [{enrollmentNotice:{actionUrl:'https://other.invalid/'+link,button:text.button}},{enrollmentNotice:{actionUrl:url,button:text.button},template:{name:'uper_enrollment_update_v1',language:'en_US',parameters:text.parameters,buttonValue:'b'.repeat(64)+'.'+'t'.repeat(43)}}]){
  const result=await sendWhatsApp({enrollmentOrigin:origin,mode:'simulation'},{},{waId:'628000001234'},{id:'synthetic',kind:'text',body:text.body,data},request);assert.equal(result.state,'failed');
 }
 assert.equal(calls,0);
});

test('first opt-in for an unpaid order delivers the actionable payment summary instead of a redundant acknowledgement',()=>{
 for(const lang of ['en','id','zh'] as const){const facts={orderCode:'SYNTHETIC',className:'HSK1',orderState:'awaiting_payment',price:100000,deadline:'2037-01-01T00:00:00Z'};const first=enrollmentNoticeMessage('subscription_confirmed',facts,lang),payment=enrollmentNoticeMessage('seat_reserved',facts,lang);assert.deepEqual(first,payment);assert.ok(first.body.includes('100'));}
});

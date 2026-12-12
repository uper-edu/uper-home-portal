import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {validWhatsAppSignature,waMessageIdentity} from '../server/portal/whatsappProtocol.ts';
import {emptyWhatsAppSettings,whatsAppSettings,customerWindow,advanceDelivery,waRecipient,publicWaAttachment} from '../src/utils/whatsapp.ts';
import {promotionJourneyUrl,promotionIdentity} from '../src/utils/promotionNavigation.ts';

test('WhatsApp verifies exact raw bytes and rejects empty, forged and malformed signatures',()=>{
  const body=Buffer.from('{"entry":[]}'),secret='synthetic-app-secret';
  const signed='sha256='+createHmac('sha256',secret).update(body).digest('hex');
  assert.ok(validWhatsAppSignature(body,signed,secret));
  for(const [bytes,signature,key] of [[body,signed,''],[Buffer.from('{ "entry": [] }'),signed,secret],[body,'sha256='+'0'.repeat(64),secret],[body,'',secret],[body,null,secret]] as const)
    assert.equal(validWhatsAppSignature(bytes,signature,key),false);
});
test('BSUID works without a phone; a username is never a phone number or identity key',()=>{
  assert.deepEqual(waMessageIdentity({from_user_id:'ID.person-1'},{username:'Learner'}),{key:'ID.person-1',bsuid:'ID.person-1',waId:undefined});
  assert.deepEqual(waRecipient({bsuid:'ID.person-1',waId:'628123456789'}),{recipient:'ID.person-1'});
  assert.deepEqual(waRecipient({waId:'628123456789'}),{to:'628123456789'});
  assert.throws(()=>waRecipient({waId:'a-username'}));
  assert.throws(()=>waMessageIdentity({},{username:'Someone'}));
});
test('service window uses original time, closes at exactly 24h and rejects a future timestamp',()=>{
  const now=Date.parse('2026-12-06T12:00:00Z');
  assert.equal(customerWindow('2026-12-05 12:00:01',now),true);
  assert.equal(customerWindow('2026-12-05 12:00:00',now),false);
  assert.equal(customerWindow('2026-12-06T12:00:01Z',now),false);
  assert.equal(customerWindow(undefined,now),false);
});
test('late receipts cannot regress delivered/read; an unknown send can be reconciled by a receipt',()=>{
  assert.equal(advanceDelivery('read','sent'),'read');
  assert.equal(advanceDelivery('delivered','failed'),'delivered');
  assert.equal(advanceDelivery('accepted','sent'),'sent');
  assert.equal(advanceDelivery('unknown','delivered'),'delivered');
});
test('settings default to simulation; credentials and arbitrary origins cannot be smuggled into settings',()=>{
  const defaults=emptyWhatsAppSettings();assert.equal(defaults.mode,'simulation');
  assert.deepEqual(whatsAppSettings(defaults),defaults);
  assert.throws(()=>whatsAppSettings({...defaults,accessToken:'secret'}));
  assert.throws(()=>whatsAppSettings({...defaults,enrollmentOrigin:'https://evil.invalid'}));
  assert.throws(()=>whatsAppSettings({...defaults,enrollmentOrigin:'https://uperedu.com/x'}));
  assert.throws(()=>whatsAppSettings({...defaults,mode:'test'}));
  assert.equal(whatsAppSettings({...defaults,enrollmentOrigin:'http://localhost:5000'}).enrollmentOrigin,'http://localhost:5000');
});
test('media denies HTML, SVG, oversize and unknown content',()=>{
  assert.ok(publicWaAttachment({mime:'application/pdf',size:100}));
  for(const mime of ['text/html','image/svg+xml','application/octet-stream',undefined])assert.equal(publicWaAttachment({mime,size:100}),false);
  assert.equal(publicWaAttachment({mime:'image/png',size:11*1024*1024}),false);
});
test('source context survives enrollment navigation without claiming a CRM promotion or granting identity',()=>{
  const params=new URLSearchParams({wa_context:'OpaqueContext',lang:'en'});
  const url=new URL(promotionJourneyUrl('/enrollment/class-1',params),'https://uperedu.com');
  assert.equal(url.searchParams.get('wa_context'),'OpaqueContext');
  assert.equal(url.searchParams.has('email'),false);assert.equal(url.searchParams.has('lead'),false);
  assert.equal(promotionIdentity(params).tagged,false);
});

test('Cloud API request uses BSUID, stable callback correlation and explicit provider acceptance',async()=>{
  const {sendWhatsApp}=await import('../server/portal/whatsappDelivery.ts');let sent:any;
  const result=await sendWhatsApp({...emptyWhatsAppSettings(),phoneNumberId:'789'},{accessToken:'synthetic-token'},
    {bsuid:'ID.synthetic-user'},{id:'synthetic-local-message',body:'TEST reply',data:{}},async(_url,init)=>{
      sent=JSON.parse(String(init?.body));return Response.json({messages:[{id:'wamid.mock-provider'}]});
    });
  assert.equal(sent.recipient,'ID.synthetic-user');assert.equal(sent.to,undefined);
  assert.equal(sent.biz_opaque_callback_data,'synthetic-local-message');assert.equal(sent.text.preview_url,false);
  assert.equal(result.state,'accepted');assert.equal(result.providerId,'wamid.mock-provider');
});
test('only an explicit rate rejection is retryable; timeouts and ambiguous receipts remain unknown',async()=>{
  const {sendWhatsApp}=await import('../server/portal/whatsappDelivery.ts');
  const run=(request:typeof fetch)=>sendWhatsApp({...emptyWhatsAppSettings(),phoneNumberId:'789'},{accessToken:'synthetic-token'},{waId:'628000001234'},{id:'synthetic-local-message',body:'TEST',data:{}},request);
  const limited=await run(async()=>Response.json({error:{code:130429}},{status:429}));assert.equal(limited.retryable,true);
  const denied=await run(async()=>Response.json({error:{code:190}},{status:401}));assert.equal(denied.state,'failed');assert.equal(denied.retryable,false);
  assert.equal((await run(async()=>{throw Error('Synthetic transport loss');})).state,'unknown');
  assert.equal((await run(async()=>Response.json({ok:true}))).state,'unknown');
  assert.equal((await run(async()=>Response.json({error:{code:1}},{status:503}))).state,'unknown');
});

test('test delivery addresses an explicitly allowlisted observed phone even when BSUID is present',async()=>{
  const {sendWhatsApp}=await import('../server/portal/whatsappDelivery.ts');let sent:any;
  const phone='628000001234';
  await sendWhatsApp({...emptyWhatsAppSettings(),mode:'test',phoneNumberId:'789',testRecipients:[phone]},
    {accessToken:'synthetic-token'},{waId:phone,bsuid:'ID.synthetic-person'},
    {id:'synthetic-local-message',body:'TEST reply',data:{}},async(_url,init)=>{
      sent=JSON.parse(String(init?.body));return Response.json({messages:[{id:'wamid.mock-provider'}]});
    });
  assert.equal(sent.to,phone);assert.equal(sent.recipient,undefined);
});
test('test delivery never substitutes an unallowlisted phone or invents a missing phone',async()=>{
  const {sendWhatsApp}=await import('../server/portal/whatsappDelivery.ts');
  for(const identity of [{waId:'628000001234',bsuid:'ID.synthetic-person'},{bsuid:'ID.synthetic-person'}]){
    let sent:any;
    await sendWhatsApp({...emptyWhatsAppSettings(),mode:'test',phoneNumberId:'789',testRecipients:['ID.synthetic-person']},
      {accessToken:'synthetic-token'},identity,{id:'synthetic-local-message',body:'TEST reply',data:{}},async(_url,init)=>{
        sent=JSON.parse(String(init?.body));return Response.json({messages:[{id:'wamid.mock-provider'}]});
      });
    assert.equal(sent.recipient,'ID.synthetic-person');assert.equal(sent.to,undefined);
  }
});
test('production delivery retains BSUID even if a phone also appears in the test recipient list',async()=>{
  const {sendWhatsApp}=await import('../server/portal/whatsappDelivery.ts');let sent:any;
  await sendWhatsApp({...emptyWhatsAppSettings(),mode:'live',phoneNumberId:'789',testRecipients:['628000001234']},
    {accessToken:'synthetic-token'},{waId:'628000001234',bsuid:'ID.synthetic-person'},
    {id:'synthetic-local-message',body:'TEST reply',data:{}},async(_url,init)=>{
      sent=JSON.parse(String(init?.body));return Response.json({messages:[{id:'wamid.mock-provider'}]});
    });
  assert.equal(sent.recipient,'ID.synthetic-person');assert.equal(sent.to,undefined);
});

test('template adapter rejects unsupported media headers, named parameters and nonconsecutive slots',async()=>{
  const {whatsAppTemplateText}=await import('../src/utils/whatsapp.ts');
  assert.equal(whatsAppTemplateText({components:[{type:'BODY',text:'Hello {{1}}'}]},['TEST']),'Hello TEST');
  for(const components of [[{type:'BODY',text:'Hello {{name}}'}],[{type:'BODY',text:'Hello {{2}}'}],[{type:'HEADER',format:'IMAGE'},{type:'BODY',text:'Hello'}],
    [{type:'BODY',text:'Hello'},{type:'BUTTONS',buttons:[{type:'URL',url:'https://example.invalid/{{1}}'}]}]])assert.equal(whatsAppTemplateText({components}),null);
});

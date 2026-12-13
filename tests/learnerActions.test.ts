import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {learnerAction,paymentPath} from '../src/utils/learnerAction.ts';
import {learnerButton} from '../server/portal/learnerActions.ts';
import {whatsAppNativeContent} from '../server/portal/whatsappDelivery.ts';

const order={id:randomUUID(),balance:true};
const link={payments:[order],query:'enrollment_via=whatsapp&utm_source=facebook&meta_ad_id=123',reference:'consultation',salesReference:'sales',language:'id' as const};
const origin='https://uperedu.com';
for(const path of ['/enrollment','/enrollment/mine','/enrollment/interest','/chat','/faq','/hsk',paymentPath(order)]){
  test(`Sales CTA preserves attribution and binds the destination to the message: ${path.split('?')[0]}`,()=>{
    const id=randomUUID();
    const body=learnerAction(path,link.language)!.text;
    const data=learnerButton(link,path,body,{},id,origin,new Date());
    const message={id,kind:'interactive',body,data};
    const native=whatsAppNativeContent({enrollmentOrigin:origin},message);
    assert.ok(native?.type==='cta_url');
    const url=new URL(native.action.parameters.url);
    assert.equal(url.pathname,path.split('?')[0]);
    for(const [key,value] of new URLSearchParams(link.query))assert.equal(url.searchParams.get(key),value);
    assert.equal(url.searchParams.get('sales_ref'),'sales');
    assert.equal(url.searchParams.get('consult_ref'),'consultation');
    if(path.includes('payment')){
      assert.equal(url.searchParams.get('order'),order.id);
      assert.equal(url.searchParams.get('proof'),'balance');
    }
    assert.throws(()=>whatsAppNativeContent({enrollmentOrigin:origin},{...message,id:randomUUID()}));
    assert.ok(data.interactive.type==='cta_url');
    data.interactive.action.parameters.url+='&extra=1';
    assert.throws(()=>whatsAppNativeContent({enrollmentOrigin:origin},message));
  });
}
test('An agent can edit the text without changing the student button',()=>{
  const id=randomUUID(),body='你好，欢迎选课！\n请查看下方课程。';
  const data=learnerButton(link,'/hsk',body,{},id,origin,new Date());
  const native=whatsAppNativeContent({enrollmentOrigin:origin},{id,kind:'interactive',body,data});
  assert.ok(native?.type==='cta_url');
  assert.equal(native.body.text,body);
  assert.equal(native.action.parameters.display_text,learnerAction('/hsk',link.language)!.label);
  assert.equal(new URL(native.action.parameters.url).pathname,'/hsk');
  for(const invalidText of ['   ','a'.repeat(1025)])assert.throws(()=>learnerButton(link,'/hsk',invalidText,{},id,origin,new Date()),/reception_link_unavailable/);
});
test('Reject arbitrary URLs, injected parameters and stale orders',()=>{
  for(const path of ['https://example.com','/faq?extra=1',paymentPath(order)]){
    const text=learnerAction(path,link.language)?.text??'invalid';
    assert.throws(()=>learnerButton({...link,payments:[]},path,text,{},randomUUID(),origin,new Date()),/reception_link_unavailable/);
  }
});

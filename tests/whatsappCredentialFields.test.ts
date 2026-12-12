import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {WhatsAppCredentialFields} from '../src/components/WhatsAppCredentialFields.tsx';

test('Webhook verification has one required field separate from the messaging pair',()=>{
  const render=(retaining:boolean,webhook=false)=>renderToStaticMarkup(createElement(WhatsAppCredentialFields,
    {lang:'zh',values:{},retaining,webhook,busy:false,onChange:()=>{}}));
  const initial=render(false),update=render(true);
  assert.match(update,/消息收发/);assert.match(update,/消息签名/);
  assert.match(update,/只填写需要更换的项/);
  assert.equal((initial.match(/ required=""/g)||[]).length,2);
  assert.doesNotMatch(update,/ required=""/);
  for(const html of [initial,update]){
    assert.match(html,/WhatsApp Access Token/);assert.match(html,/Meta App Secret/);
    assert.doesNotMatch(html,/Verify Token/);
    assert.equal((html.match(/type="password"/g)||[]).length,2);
  }
  const html=render(false,true);
  assert.match(html,/Webhook Verify Token/);
  assert.doesNotMatch(html,/App Secret|Access Token/);
  assert.match(html,/required=""/);assert.match(html,/minLength="20"/i);
  assert.equal((html.match(/type="password"/g)||[]).length,1);
});

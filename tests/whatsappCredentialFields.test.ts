import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {WhatsAppCredentialFields} from '../src/components/WhatsAppCredentialFields.tsx';

test('WhatsApp credential groups require all three only for initial setup',()=>{
  const render=(retaining:boolean,lang:'zh'|'en'|'id'='zh')=>renderToStaticMarkup(createElement(WhatsAppCredentialFields,{lang,values:{},retaining,busy:false,onChange:()=>{}}));
  const initial=render(false),update=render(true);
  assert.match(update,/消息收发/);assert.match(update,/回调验证/);
  assert.match(update,/只填写需要更换的项/);
  assert.equal((initial.match(/ required=""/g)||[]).length,3);
  assert.equal((update.match(/ required=""/g)||[]).length,0);
  assert.equal((update.match(/type="password"/g)||[]).length,3);
  assert.equal((update.match(/value=""/g)||[]).length,3);
  for(const lang of ['en','id','zh'] as const){
    const html=render(true,lang);
    for(const label of ['WhatsApp Access Token','Meta App Secret','Webhook Verify Token'])assert.ok(html.includes(label));
    assert.equal((html.match(/type="password"/g)||[]).length,3);
  }
});

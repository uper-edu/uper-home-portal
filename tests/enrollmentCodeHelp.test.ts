import test from 'node:test';import assert from 'node:assert/strict';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
import {confirmedCodeSends,enrollmentCodeHelpHref,enrollmentCodeHelpCopy} from '../src/utils/enrollmentCodeHelp.ts';
import {EnrollmentCodeDeliveryHelp} from '../src/components/EnrollmentCodeDeliveryHelp.tsx';
test('first confirmed send displays full instructions, second adds exactly one WhatsApp escape route in all languages',()=>{
 for(const [index,lang]of ['zh','en','id'].entries()){
  const render=(n:number)=>renderToStaticMarkup(React.createElement(EnrollmentCodeDeliveryHelp,{language:lang,successfulSends:n}));
  assert.equal(render(0),'');const first=render(1),second=render(2);
  assert.ok(first.includes(enrollmentCodeHelpCopy.title[index]));assert.match(first,/uperedu\.com/);assert.doesNotMatch(first,/<details|<a /);assert.doesNotMatch(second,/<details/);
  assert.ok(second.indexOf(enrollmentCodeHelpCopy.still[index])<second.indexOf('<p>'));assert.ok(second.indexOf('<a ')<second.indexOf('<p>'));assert.equal((second.match(/<a /g)||[]).length,1);assert.ok(second.includes(enrollmentCodeHelpCopy.help[index]));assert.match(second,/target="_blank"/);assert.match(second,/rel="noopener noreferrer"/);
 }
});
test('successful send count survives saved drafts and deduplicated challenge responses; it never depends on a click or error',()=>{
 assert.equal(confirmedCodeSends(undefined,'one'),1);assert.equal(confirmedCodeSends({challengeId:'one'},'one'),1);
 assert.equal(confirmedCodeSends({challengeId:'one',successfulSends:1},'two'),2);assert.equal(confirmedCodeSends({challengeId:'two',successfulSends:2},'two'),2);
 assert.equal(confirmedCodeSends({challengeId:'two',successfulSends:-9},'three'),2);
});
test('support uses the existing official URL and a scoped, non-personal draft; navigation does not send a WhatsApp message',()=>{
 for(const lang of ['zh','en','id']){const u=new URL(enrollmentCodeHelpHref('https://wa.me/123456',lang));assert.equal(u.hostname,'wa.me');assert.equal(u.pathname,'/123456');assert.ok(u.searchParams.get('text')!.length>30);assert.doesNotMatch(u.searchParams.get('text')!,/@|123456/);}
});

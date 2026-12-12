import test from 'node:test';
import assert from 'node:assert/strict';
import {consultationEntryCue} from '../src/utils/consultationEntry.ts';
test('entry hints never expose tracking, contact or order access query parameters',()=>{
 const hint=consultationEntryCue('web','standalone_chat',{page:'/chat?utm_campaign=HSK1%20weekends&utm_content=Beginner&email=private@example.invalid&wa_context=SECRET&fbclid=PRIVATE'});
 assert.equal(hint?.kind,'entry_context');assert.equal((hint as any).campaign,'HSK1 weekends');
 assert.ok(!JSON.stringify(hint).includes('SECRET'));assert.ok(!JSON.stringify(hint).includes('private'));assert.ok(!JSON.stringify(hint).includes('fbclid'));
});
test('WhatsApp entry takes the latest actual ad context without copying sender or click identity',()=>{
 const hint=consultationEntryCue('whatsapp',{first:{source_type:'ad',headline:'Earlier'},last:{source_type:'ad',headline:'HSK 2\nEvenings',body:'Course enquiry',ctwa_clid:'PRIVATE',source_id:'123',phone:'+123'}});
 assert.equal(hint?.headline,'HSK 2 Evenings');assert.equal(hint?.description,'Course enquiry');assert.ok(!JSON.stringify(hint).includes('PRIVATE'));assert.ok(!JSON.stringify(hint).includes('123'));
});
test('unknown and direct entries provide no invented advertising cue and untrusted strings are bounded',()=>{
 assert.equal(consultationEntryCue('web','homepage_widget',{}),undefined);assert.equal(consultationEntryCue('whatsapp',{first:{kind:'direct'}}),undefined);
 assert.equal(consultationEntryCue('whatsapp',{source_type:'ad',headline:'x'.repeat(1000)})?.headline?.length,180);
});

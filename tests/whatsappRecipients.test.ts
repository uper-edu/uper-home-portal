import test from 'node:test';import assert from 'node:assert/strict';
import {parseWhatsAppTestRecipients} from '../src/utils/whatsappRecipients.ts';
import {emptyWhatsAppSettings,whatsAppSettings} from '../src/utils/whatsapp.ts';
test('test recipient lists accept pasted newlines and English or Chinese commas without losing identifiers',()=>{
 assert.deepEqual(parseWhatsAppTestRecipients('16725152000, 6281110061317，ID.synthetic\r\n\n16725152000\n'),['16725152000','6281110061317','ID.synthetic']);
 assert.deepEqual(parseWhatsAppTestRecipients('\n, ， '),[]);
 assert.deepEqual(parseWhatsAppTestRecipients(' ID.person-1\n'),['ID.person-1']);
});
test('formatting does not hide an invalid recipient or bypass existing list validation',()=>{
 const testRecipients=parseWhatsAppTestRecipients('16725152000, bad value');
 assert.equal(testRecipients[1],'bad value');assert.throws(()=>whatsAppSettings({...emptyWhatsAppSettings(),testRecipients}),/whatsapp_test_recipients_invalid/);
 assert.throws(()=>whatsAppSettings({...emptyWhatsAppSettings(),testRecipients:parseWhatsAppTestRecipients(Array.from({length:31},(_,i)=>'ID.'+i).join(','))}),/whatsapp_test_recipients_invalid/);
});

test('WhatsApp copy/paste direction controls are removed without altering phone digits, separators or BSUIDs',()=>{
 assert.deepEqual(parseWhatsAppTestRecipients('628000001234\u202c,\u206616700001234\u2069\n\u200fID.synthetic'),['628000001234','16700001234','ID.synthetic']);
 assert.deepEqual(parseWhatsAppTestRecipients('+628000001234'),['+628000001234']);
});

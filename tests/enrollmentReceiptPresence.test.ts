import {strict as assert} from 'node:assert';
import test from 'node:test';
import {classifyReceiptText, inspectEnrollmentReceipt} from '../server/portal/enrollmentReceiptPresence.ts';

test('receipt text is present for a reference label, long number, or transfer code', async () => {
  assert.equal(classifyReceiptText('Reference No. 952712026120712480830 2TRF1852177520'), 'present');
  assert.equal(classifyReceiptText('Reference No.'), 'present');
  assert.equal(classifyReceiptText('Nomor Referensi'), 'present');
  assert.equal(classifyReceiptText('2TRF1852177520'), 'present');
  assert.equal(classifyReceiptText('952712026120712480830'), 'present');
  assert.equal(classifyReceiptText('0712/FTSCY/WS95031'), 'missing');
  assert.equal(classifyReceiptText('Transfer Successful 07 Dec 2026'), 'missing');
  assert.equal(classifyReceiptText('Account 1234567890 Amount 250000'), 'missing');
  assert.equal(await inspectEnrollmentReceipt(Buffer.from('unused'), 'application/pdf', async () => { throw Error('unreadable'); }), 'unavailable');
  assert.equal(await inspectEnrollmentReceipt(Buffer.from('unused'), 'image/png', async () => ''), 'unavailable');
  assert.equal(await inspectEnrollmentReceipt(Buffer.from('unused'), 'image/png', async () => '2TRF1852177520'), 'present');
  assert.equal(await inspectEnrollmentReceipt(Buffer.from('unused'), 'image/png', () => new Promise(() => {}), 20), 'unavailable');
});

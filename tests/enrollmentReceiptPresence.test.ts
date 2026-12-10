import {strict as assert} from 'node:assert';
import test from 'node:test';
import sharp from 'sharp';
import {classifyReceiptText, inspectEnrollmentReceipt} from '../server/portal/enrollmentReceiptPresence.ts';

test('receipt text accepts a reference label, continuous long number, or transfer code', () => {
  assert.equal(classifyReceiptText('Reference No. 952712026120712480830 2TRF1852177520'), 'present');
  assert.equal(classifyReceiptText('Reference No.'), 'present');
  assert.equal(classifyReceiptText('Nomor Referensi'), 'present');
  assert.equal(classifyReceiptText('2TRF1852177520'), 'present');
  assert.equal(classifyReceiptText('952712026120712480830'), 'present');
});

test('only channel codes, account numbers, amounts and dates do not count as references', () => {
  assert.equal(classifyReceiptText('0712/FTSCY/WS95031'), 'missing');
  assert.equal(classifyReceiptText('Reference No. 0712 / FTSCY / WS95031'), 'missing');
  assert.equal(classifyReceiptText('Reference No.\n0712/FTSCY/WS95031'), 'missing');
  assert.equal(classifyReceiptText('Transfer Successful 07 Dec 2026'), 'missing');
  assert.equal(classifyReceiptText('Account 1234567890 Amount 250000'), 'missing');
  assert.equal(classifyReceiptText('Account 1234567890123456'), 'missing');
  assert.equal(classifyReceiptText('Nomor Rekening 9876543210123456'), 'missing');
  assert.equal(classifyReceiptText('2026-12-07 12:48:08\n1234567890\n250000'), 'missing');
});

test('empty text and reader failures are unavailable and the deadline still resolves', async () => {
  assert.equal(await inspectEnrollmentReceipt(Buffer.from('unused'), 'application/pdf', async () => { throw Error('unreadable'); }), 'unavailable');
  assert.equal(await inspectEnrollmentReceipt(Buffer.from('unused'), 'image/png', async () => ''), 'unavailable');
  assert.equal(await inspectEnrollmentReceipt(Buffer.from('unused'), 'image/png', () => new Promise(() => {}), 20), 'unavailable');
});

function receiptImage(line: string) {
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1050" height="210">
    <rect width="100%" height="100%" fill="white"/>
    <text x="38" y="80" font-size="48" font-family="sans-serif">Transfer successful</text>
    <text x="38" y="148" font-size="48" font-family="sans-serif">${line}</text>
  </svg>`));
}

function receiptPdf(lines: string[]) {
  const stream = `BT /F1 20 Tf 42 750 Td ${lines.map(line => `(${line}) Tj 0 -28 Td`).join(' ')} ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object,index) => {
    const start = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return start;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10,'0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}

test('the local OCR model checks PNG and JPEG, and timed-out workers release their slots', async () => {
  const image = receiptImage('Reference No. 2TRF1923456789');
  const png = await image.png().toBuffer();
  const jpeg = await image.jpeg().toBuffer();
  assert.deepEqual(await Promise.all([
    inspectEnrollmentReceipt(png,'image/png',undefined,1),
    inspectEnrollmentReceipt(jpeg,'image/jpeg',undefined,1),
  ]),['unavailable','unavailable']);
  assert.deepEqual(await Promise.all([
    inspectEnrollmentReceipt(png,'image/png'),
    inspectEnrollmentReceipt(jpeg,'image/jpeg'),
  ]),['present','present']);
  assert.equal(await inspectEnrollmentReceipt(await receiptImage('0712/FTSCY/WS95031').png().toBuffer(),'image/png'),'missing');
});

test('PDF text is checked locally and blank or damaged PDF is unavailable', async () => {
  assert.equal(await inspectEnrollmentReceipt(receiptPdf(['Transfer successful','Reference No.','2TRF1923456789']),'application/pdf'),'present');
  assert.equal(await inspectEnrollmentReceipt(receiptPdf(['Transfer successful','Reference No.','0712/FTSCY/WS95031']),'application/pdf'),'missing');
  assert.equal(await inspectEnrollmentReceipt(receiptPdf([]),'application/pdf'),'unavailable');
  assert.equal(await inspectEnrollmentReceipt(Buffer.from('%PDF-1.4\ninvalid receipt'),'application/pdf'),'unavailable');
});

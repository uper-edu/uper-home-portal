import {strict as assert} from 'node:assert';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {EnrollmentPayment} from '../src/components/EnrollmentPayment';
import {matchEnrollmentFinanceOrder} from '../src/utils/enrollmentLearnerPayments.ts';
import {createFinanceReference, createPaymentRemark, isPaymentRemark, jakartaDateParts, manualReferenceIssue, normalizeManualReference, resolveEnrollmentLookup} from '../server/portal/enrollmentPaymentRemark.ts';

const orderId = '11111111-1111-4111-8111-111111111111';
const remark = 'UP12087K4M9Q';

test('payment remarks keep the calendar date and reject confusing characters outside it', () => {
  const sequence = [4, 16, 1, 17, 6, 13];
  const generated = createPaymentRemark(new Date('2026-12-08T16:30:00Z'), size => {
    const next = sequence.shift();
    if (next === undefined || next >= size) throw Error('fixture');
    return next;
  });
  assert.equal(generated, remark);
  assert.equal(isPaymentRemark(generated), true);
  assert.equal(isPaymentRemark('UP01027K4M9Q'), true);
  assert.equal(isPaymentRemark('UP7K4M9Q1208'), true);
  assert.equal(isPaymentRemark('UP01234A1208'), false);
  assert.equal(isPaymentRemark('UP12081234A7'), false);
  assert.equal(isPaymentRemark('UP7K4M911208'), false);
  assert.equal(jakartaDateParts(new Date('2026-12-08T17:30:00Z')).mmdd, '1209');
  assert.equal(manualReferenceIssue(normalizeManualReference(' 0712/ftscy/ws95031 ')), 'channel');
  assert.equal(manualReferenceIssue('FIN-20261208-ABCDEF'), 'internal');
  assert.equal(resolveEnrollmentLookup(' up12087k4m9q ')?.value, remark);
  assert.equal(resolveEnrollmentLookup(' up7k4m9q1208 ')?.value, 'UP7K4M9Q1208');
  assert.equal(resolveEnrollmentLookup('UP7K4M'), undefined);
  assert.equal(resolveEnrollmentLookup('  ' + orderId.toUpperCase() + ' ')?.value, orderId);
  assert.match(createFinanceReference(new Date('2026-12-08T03:00:00Z'), () => 0), /^FIN-20261208-333333$/);
});

test('learner payment page copies the short remark and shows the masked receipt example', () => {
  const render = (paymentRemark?: string, language: 'zh' | 'en' | 'id' = 'zh') => renderToStaticMarkup(createElement(EnrollmentPayment, {
    order: {
      id: orderId, classId: 'class', status: 'awaiting_payment', restored: false, price: 920000, received: 0,
      deadline: '2027-12-02T00:00:00Z', paymentRemark,
      bank: {name: 'BCA', accountName: 'UPER', accountNumber: '1234567890'},
    },
    language, status: '待付款', canUpload: true, busy: false, proofTransfer: {amount: '1000', reference: ''},
    setFile() {}, onProofTransferChange() {}, upload() {},
  }));
  const withRemark = render(remark);
  assert.match(withRemark, new RegExp('报名编号 · '+orderId));
  assert.match(withRemark, new RegExp('<dt>转账备注[^<]*</dt><dd><span>'+remark+'</span>'));
  assert.match(withRemark, /Berita \/ Remarks/);
  assert.match(withRemark, /name="bankReference"(?![^>]*required)/);
  assert.match(withRemark, /src="\/images\/enrollment\/receipt-example\.svg"/);
  assert.match(render(undefined), new RegExp(orderId));
  assert.match(render(remark, 'en'), /Berita \/ Remarks/);
  assert.match(render(remark, 'id'), /Berita \/ Remarks/);
});

test('finance lists select the short remark and receipt lookup uses the matched order', async () => {
  const source = await readFile(new URL('../server/portal/enrollmentApplication.ts', import.meta.url), 'utf8');
  assert.match(source, /SELECT o\.id,o\.payment_remark,o\.state,o\.price/);
  assert.match(source, /uploaded_by AS uploadedBy/);
  assert.match(source, /FROM enrollment_proofs WHERE order_id=:p1[\s\S]*?\[detailOrderId\]/);
  assert.match(source, /rows\.length===1&&rows\[0\]\.proof_id&&\(bankLookup\|\|rows\[0\]\.id===orderId\)/);
  const orders=[{id:'11111111-1111-4111-8111-111111111111',paymentRemark:'UP7K4M9Q1208'}];
  assert.equal(matchEnrollmentFinanceOrder(orders, orders[0].id, false)?.id, orders[0].id);
  assert.equal(matchEnrollmentFinanceOrder(orders, 'UP7K4M9Q1208', true)?.id, orders[0].id);
  assert.equal(matchEnrollmentFinanceOrder(orders, 'UP7K4M', true), undefined);
  assert.equal(matchEnrollmentFinanceOrder(orders, 'UP7K4M9Q1208', false), undefined);
  const example = await readFile(new URL('../public/images/enrollment/receipt-example.svg', import.meta.url), 'utf8');
  assert.match(example, /Remarks/);
  assert.match(example, /Reference No\./);
  assert.doesNotMatch(example, /\d{12}|0712\/FTSCY|2TRF1852177520/);
});

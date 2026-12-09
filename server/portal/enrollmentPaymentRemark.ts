import {randomInt} from 'node:crypto';

export const paymentRemarkAlphabet = '3456789ABCDEFGHJKMNPQRSTUVWXY';
export const paymentRemarkLetters = 'ABCDEFGHJKMNPQRSTUVWXY';
const channelCode = /^\d{4}\/[A-Z0-9]+\/[A-Z0-9]+$/;

export function jakartaDateParts(now: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const value = (type: string) => parts.find(part => part.type === type)?.value ?? '';
  const year = value('year');
  const month = value('month');
  const day = value('day');
  return {mmdd: month + day, yyyymmdd: year + month + day};
}

function draw(alphabet: string, source?: (size: number) => number) {
  const index = (source ?? randomInt)(alphabet.length);
  return alphabet[index] ?? '';
}

const paymentRemarkBody = `[${paymentRemarkAlphabet}]{5}[${paymentRemarkLetters}]`;
const currentPaymentRemark = new RegExp(`^UP\\d{4}${paymentRemarkBody}$`);
const issuedPaymentRemark = new RegExp(`^UP(?:\\d{4}${paymentRemarkBody}|${paymentRemarkBody}\\d{4})$`);

export function createPaymentRemark(now = new Date(), source?: (size: number) => number) {
  let random = '';
  for (let index = 0; index < 5; index += 1) random += draw(paymentRemarkAlphabet, source);
  const letter = draw(paymentRemarkLetters, source);
  const remark = `UP${jakartaDateParts(now).mmdd}${random}${letter}`;
  if (!currentPaymentRemark.test(remark)) throw Error('enrollment_payment_remark_invalid');
  return remark;
}

export function isPaymentRemark(value: string) {
  return issuedPaymentRemark.test(value);
}

export function normalizeManualReference(value: string) {
  return value.trim().replace(/\s+/g, ' ').toUpperCase();
}

export function manualReferenceIssue(value: string) {
  if (!value) return 'empty' as const;
  if (channelCode.test(value)) return 'channel' as const;
  if (value.startsWith('FIN-')) return 'internal' as const;
}

export function createFinanceReference(now = new Date(), source?: (size: number) => number) {
  let suffix = '';
  for (let index = 0; index < 6; index += 1) suffix += draw(paymentRemarkAlphabet, source);
  return `FIN-${jakartaDateParts(now).yyyymmdd}-${suffix}`;
}

export function resolveEnrollmentLookup(value: string) {
  const trimmed = value.trim();
  const uuid = trimmed.toLowerCase();
  if (/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(uuid)) return {kind: 'uuid' as const, value: uuid};
  const remark = trimmed.toUpperCase();
  if (isPaymentRemark(remark)) return {kind: 'remark' as const, value: remark};
}

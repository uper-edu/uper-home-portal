export type ReceiptPresence = 'present' | 'missing' | 'unavailable';

const referenceLabel = /REFERENCE\s*NO|NOMOR\s+REFERENSI|NO\.\s*REFERENSI/;

export function classifyReceiptText(text: string): Exclude<ReceiptPresence, 'unavailable'> {
  const withoutChannels = text.toUpperCase().replace(/\b\d{4}\/[A-Z0-9]+\/[A-Z0-9]+\b/g, ' ');
  const compact = withoutChannels.replace(/[^0-9A-Z]+/g, '');
  const hasLabel = referenceLabel.test(withoutChannels);
  const hasTransferCode = /\d+TRF\d+/.test(compact);
  const hasLongNumber = /\d{12,}/.test(compact);
  return hasLabel || hasTransferCode || hasLongNumber ? 'present' : 'missing';
}

export async function inspectEnrollmentReceipt(
  bytes: Buffer,
  mime: string,
  readText: (bytes: Buffer, mime: string) => Promise<string> = readReceiptText,
  timeoutMs = 8000,
): Promise<ReceiptPresence> {
  try {
    const text = await withTimeout(readText(bytes, mime), timeoutMs);
    if (!text.trim()) return 'unavailable';
    return classifyReceiptText(text);
  } catch {
    return 'unavailable';
  }
}

function withTimeout<T>(work: Promise<T>, timeoutMs: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Error('receipt_check_timeout')), timeoutMs);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

async function readReceiptText(bytes: Buffer, mime: string) {
  if (mime === 'application/pdf') return readPdfText(bytes);
  if (mime === 'image/png' || mime === 'image/jpeg') return readImageText(bytes);
  return '';
}

async function readPdfText(bytes: Buffer) {
  const {getDocument} = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const document = await getDocument({data: new Uint8Array(bytes), disableWorker: true} as never).promise;
  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    pages.push(content.items.map(item => 'str' in item ? item.str : '').join(' '));
  }
  return pages.join('\n');
}

async function readImageText(bytes: Buffer) {
  const loader = new Function('return import("tesseract.js")') as () => Promise<{recognize: (input: Buffer, language: string) => Promise<{data: {text: string}}>}>;
  const tesseract = await loader();
  const result = await tesseract.recognize(bytes, 'eng');
  return result.data.text ?? '';
}

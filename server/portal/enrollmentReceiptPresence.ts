import {createRequire} from 'node:module';
import {dirname,join,sep} from 'node:path';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';

export type ReceiptPresence = 'present' | 'missing' | 'unavailable';

const channelCode = /\b\d{4}\s*\/\s*[A-Z0-9]+\s*\/\s*[A-Z0-9]+\b/g;
const referenceLabel = /\b(?:REFERENCE[ \t]*NO\b\.?|NOMOR[ \t]+REFERENSI\b|NO\.[ \t]*REFERENSI\b)/;
const accountAmountOrTime = /^(?:ACCOUNT\b|NOMOR REKENING\b|NO\.?\s+REKENING\b|REKENING\b|AMOUNT\b|NOMINAL\b|TOTAL\b|DATE\b|TIME\b|TANGGAL\b|WAKTU\b|JAM\b)/;
const referenceNumber = /\b\d{12,}\b|\b[A-Z0-9]*TRF[A-Z]*\d[A-Z0-9]*\b/;

export function classifyReceiptText(text: string): Exclude<ReceiptPresence, 'unavailable'> {
  const lines = text.toUpperCase().split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  for (const [index,line] of lines.entries()) {
    const withoutChannels = line.replace(channelCode, '').trim();
    const label = referenceLabel.exec(withoutChannels);
    if (label) {
      const afterLabel = withoutChannels.slice(label.index + label[0].length);
      const next = lines[index + 1] ?? '';
      const nextWithoutChannels = next.replace(channelCode, '').trim();
      const onlyChannel = !/[A-Z0-9]/.test(afterLabel) && (
        withoutChannels !== line || (!!next && !/[A-Z0-9]/.test(nextWithoutChannels))
      );
      if (!onlyChannel) return 'present';
    }
    if (!accountAmountOrTime.test(withoutChannels) && referenceNumber.test(withoutChannels)) return 'present';
  }
  return 'missing';
}

const receiptWorkerTask = 'enrollment-receipt';
const maxActiveChecks = 2;
const require = createRequire(import.meta.url);
let activeChecks = 0;

export async function inspectEnrollmentReceipt(
  bytes: Buffer,
  mime: string,
  readText?: (bytes: Buffer, mime: string) => Promise<string>,
  timeoutMs = 8000,
): Promise<ReceiptPresence> {
  if (readText) {
    try {
      const text = await withDeadline(readText(bytes,mime), timeoutMs, '');
      return text.trim() ? classifyReceiptText(text) : 'unavailable';
    } catch {
      return 'unavailable';
    }
  }
  if (activeChecks >= maxActiveChecks) return 'unavailable';
  activeChecks++;
  let worker: Worker | undefined;
  try {
    worker = new Worker(new URL(import.meta.url), {
      // Node 24 can load the source file locally. The package uses the compiled .mjs.
      execArgv: [], workerData: {task: receiptWorkerTask, bytes: new Uint8Array(bytes), mime},
    });
    const result = new Promise<ReceiptPresence>(resolve => {
      worker!.once('message',resolve);
      worker!.once('error',() => resolve('unavailable'));
      worker!.once('exit',() => resolve('unavailable'));
    });
    return await withDeadline(result, timeoutMs, 'unavailable');
  } catch {
    return 'unavailable';
  } finally {
    try {
      await worker?.terminate();
    } finally {
      activeChecks--;
    }
  }
}

function withDeadline<T>(work: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>(resolve => {
    timer = setTimeout(() => resolve(fallback), timeoutMs);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

async function readReceiptText(bytes: Uint8Array, mime: string): Promise<string> {
  if (mime === 'application/pdf') return readPdfText(bytes);
  if (mime === 'image/png' || mime === 'image/jpeg') return readImageText(bytes);
  return '';
}

async function readPdfText(bytes: Uint8Array) {
  const {getDocument} = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdfAssets = dirname(require.resolve('pdfjs-dist/package.json'));
  const loading = getDocument({
    data: bytes,
    stopAtErrors: true,
    cMapUrl: join(pdfAssets,'cmaps') + sep,
    standardFontDataUrl: join(pdfAssets,'standard_fonts') + sep,
  });
  try {
    const document = await loading.promise;
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(content.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join(''));
      page.cleanup();
    }
    return pages.join('\n');
  } finally {
    await loading.destroy();
  }
}

async function readImageText(bytes: Uint8Array) {
  const {default: tesseract} = await import('tesseract.js');
  const model = dirname(require.resolve('@tesseract.js-data/eng/package.json'));
  const worker = await tesseract.createWorker('eng',tesseract.OEM.LSTM_ONLY,{
    langPath: join(model,'4.0.0_best_int'),
    cacheMethod: 'none',
    errorHandler: () => {},
  });
  try {
    const result = await worker.recognize(Buffer.from(bytes));
    return result.data.text ?? '';
  } finally {
    await worker.terminate();
  }
}

if (!isMainThread && workerData?.task === receiptWorkerTask) {
  void readReceiptText(workerData.bytes,workerData.mime).then(text => {
    parentPort?.postMessage(text.trim() ? classifyReceiptText(text) : 'unavailable');
  },() => parentPort?.postMessage('unavailable'));
}

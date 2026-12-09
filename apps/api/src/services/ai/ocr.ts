import path from 'node:path';
import sharp from 'sharp';
import { createWorker, type Worker } from 'tesseract.js';
import { env } from '../../config/env.js';

export interface OcrResult {
  text: string;
  /** 0..1 */
  confidence: number;
  engine: string;
  pages?: number;
}

export interface OcrProvider {
  readonly name: string;
  supports(mime: string): boolean;
  recognize(buf: Buffer, mime: string): Promise<OcrResult>;
}

/* ------------------------------ Tesseract (free, local) ------------------------------ */

let workerPromise: Promise<Worker> | null = null;
function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = createWorker('eng', 1, {
      cachePath: path.resolve('.tesseract-cache'),
      errorHandler: (e: unknown) => console.warn('[tesseract]', e),
    }).catch((e) => {
      workerPromise = null;
      throw e;
    });
  }
  return workerPromise;
}

// Tesseract workers process one image at a time; serialise calls.
let chain: Promise<unknown> = Promise.resolve();

class TesseractOcr implements OcrProvider {
  readonly name = 'tesseract';

  supports(mime: string) {
    return ['image/jpeg', 'image/png', 'image/webp'].includes(mime);
  }

  async recognize(buf: Buffer): Promise<OcrResult> {
    // Normalise orientation, contrast and size — this materially improves accuracy on phone photos.
    const prepared = await sharp(buf)
      .rotate()
      .resize({ width: 1800, withoutEnlargement: false, fit: 'inside' })
      .grayscale()
      .normalise()
      .sharpen()
      .png()
      .toBuffer();
    const run = chain.then(async () => {
      const worker = await getWorker();
      const { data } = await worker.recognize(prepared);
      return { text: data.text ?? '', confidence: (data.confidence ?? 0) / 100, engine: 'tesseract' };
    });
    chain = run.catch(() => undefined);
    return run;
  }
}

/* ------------------------------ PDF text layer ------------------------------ */

class PdfTextExtractor implements OcrProvider {
  readonly name = 'pdf-text';

  supports(mime: string) {
    return mime === 'application/pdf';
  }

  async recognize(buf: Buffer): Promise<OcrResult> {
    const { extractText, getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const { text, totalPages } = await extractText(pdf, { mergePages: true });
    const merged = Array.isArray(text) ? text.join('\n') : text;
    // Digital PDFs have a reliable text layer; scanned PDFs have none and need an image-capable AI provider.
    const usable = merged.replace(/\s/g, '').length > 20;
    return { text: merged, confidence: usable ? 0.95 : 0, engine: 'pdf-text', pages: totalPages };
  }
}

const tesseract = new TesseractOcr();
const pdfText = new PdfTextExtractor();

export function ocrProviderFor(mime: string): OcrProvider | null {
  if (pdfText.supports(mime)) return pdfText;
  if (env.OCR_PROVIDER === 'tesseract' && tesseract.supports(mime)) return tesseract;
  return null;
}

export async function shutdownOcr() {
  if (workerPromise) await (await workerPromise).terminate().catch(() => undefined);
}

/* ------------------------------ perceptual hash ------------------------------ */

/** 64-bit difference hash (dHash) as 16 hex chars, used for near-duplicate image detection. */
export async function imageDHash(buf: Buffer): Promise<string | null> {
  try {
    const { data } = await sharp(buf).rotate().grayscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
    let bits = '';
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += data[y * 9 + x] > data[y * 9 + x + 1] ? '1' : '0';
    let hex = '';
    for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    return hex;
  } catch {
    return null;
  }
}

/** Writes sample receipts (PNG + PDF) to ../../samples/receipts for manual upload testing. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { SAMPLE_RECEIPTS, receiptPdf, receiptPng } from './sampleReceipts.js';

const out = path.resolve(process.argv[2] ?? '../../samples/receipts');
await fs.mkdir(out, { recursive: true });
for (const r of SAMPLE_RECEIPTS) {
  const base = r.merchant.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  await fs.writeFile(path.join(out, `${base}.pdf`), await receiptPdf(r));
  await fs.writeFile(path.join(out, `${base}.png`), await receiptPng(r));
}
console.info(`Wrote ${SAMPLE_RECEIPTS.length * 2} sample receipts to ${out}`);

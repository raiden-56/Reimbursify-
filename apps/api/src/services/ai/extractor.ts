import { z } from 'zod';
import {
  DEFAULT_CATEGORIES,
  isValidGstin,
  parseReceiptText,
  suggestedPurposeFor,
  toMinor,
  type ExtractedField,
  type ReceiptExtraction,
} from '@reimbursify/shared';
import { geminiEnabled, geminiGenerate } from './gemini.js';

/**
 * Turns OCR text and/or the original image into structured fields.
 * - "heuristic" always works offline from OCR text.
 * - "gemini" reads the image directly when configured; its JSON is schema-validated and
 *   GSTINs are re-verified locally. On any failure we fall back to the heuristic result.
 */

const numOrNull = z.preprocess((v) => (typeof v === 'string' ? Number.parseFloat(v.replace(/[^\d.]/g, '')) : v), z.number().finite().nullable()).catch(null);
const strOrNull = z.string().trim().min(1).nullable().catch(null);

const geminiSchema = z.object({
  merchantName: strOrNull,
  merchantAddress: strOrNull,
  invoiceNumber: strOrNull,
  receiptDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().catch(null),
  purchaseTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().catch(null),
  totalAmount: numOrNull,
  taxAmount: numOrNull,
  cgst: numOrNull,
  sgst: numOrNull,
  igst: numOrNull,
  gstin: strOrNull,
  currency: z.string().length(3).nullable().catch(null),
  paymentMethod: strOrNull,
  invoiceType: strOrNull,
  categoryCode: strOrNull,
  items: z
    .array(z.object({ description: z.string(), quantity: z.number().nullable().catch(null), amount: numOrNull }))
    .catch([]),
  confidence: z.record(z.number().min(0).max(1)).catch({}),
});

const PROMPT = `You extract data from a single purchase receipt or invoice for an expense reimbursement system in India.
Return ONLY a JSON object with these keys:
merchantName, merchantAddress, invoiceNumber, receiptDate (YYYY-MM-DD; Indian receipts use day/month order),
purchaseTime (HH:mm 24h), totalAmount (final amount paid, number in major units), taxAmount, cgst, sgst, igst,
gstin (15-char supplier GSTIN), currency (ISO 4217), paymentMethod (UPI|CARD|CASH|NET_BANKING|WALLET),
invoiceType (TAX_INVOICE|BILL_OF_SUPPLY|INVOICE|RECEIPT|TICKET|BILL),
categoryCode (one of: ${DEFAULT_CATEGORIES.map((c) => c.code).join(', ')}),
items (array of {description, quantity, amount}),
confidence (object mapping each key above to a 0..1 confidence).
Rules: use null for anything not clearly visible. Never guess or invent values. Do not compute missing taxes.`;

export interface ExtractionOutcome {
  extraction: ReceiptExtraction;
  provider: string;
  inputTokens?: number;
  outputTokens?: number;
  error?: string;
}

export async function extractFields(input: {
  ocrText: string | null;
  ocrConfidence: number | null;
  image?: { data: Buffer; mime: string } | null;
}): Promise<ExtractionOutcome> {
  const heuristic = input.ocrText ? parseReceiptText(input.ocrText, { ocrConfidence: input.ocrConfidence ?? undefined, engine: 'heuristic' }) : null;

  if (geminiEnabled() && (input.image || input.ocrText)) {
    try {
      const r = await geminiGenerate({
        prompt: input.image ? PROMPT : `${PROMPT}\n\nReceipt text (from OCR):\n${input.ocrText}`,
        image: input.image ?? undefined,
        json: true,
      });
      const parsed = geminiSchema.parse(JSON.parse(r.text));
      return { extraction: fromGemini(parsed, heuristic), provider: 'gemini', inputTokens: r.inputTokens, outputTokens: r.outputTokens };
    } catch (e) {
      if (heuristic) return { extraction: heuristic, provider: 'heuristic', error: `AI extraction failed, used rules instead: ${(e as Error).message}` };
      throw e;
    }
  }
  if (!heuristic) throw new Error('No text could be read from this document');
  return { extraction: heuristic, provider: 'heuristic' };
}

function fromGemini(g: z.infer<typeof geminiSchema>, fallback: ReceiptExtraction | null): ReceiptExtraction {
  const c = (k: string, v: unknown) => (v === null || v === undefined ? 0 : Math.min(0.97, g.confidence[k] ?? 0.8));
  const f = <T>(k: string, v: T | null): ExtractedField<T> => ({ value: v, confidence: c(k, v), source: 'gemini' });
  const money = (k: string, v: number | null): ExtractedField<number> => f(k, v === null ? null : toMinor(v));
  const validCategory = DEFAULT_CATEGORIES.some((d) => d.code === g.categoryCode) ? g.categoryCode : null;
  const gstinValid = g.gstin ? isValidGstin(g.gstin) : false;
  const warnings: string[] = [];
  if (g.gstin && !gstinValid) warnings.push('The GSTIN read from the receipt failed checksum validation — verify it.');

  const out: ReceiptExtraction = {
    merchantName: f('merchantName', g.merchantName),
    merchantAddress: f('merchantAddress', g.merchantAddress),
    invoiceNumber: f('invoiceNumber', g.invoiceNumber),
    receiptDate: f('receiptDate', g.receiptDate),
    purchaseTime: f('purchaseTime', g.purchaseTime),
    totalAmount: money('totalAmount', g.totalAmount),
    taxAmount: money('taxAmount', g.taxAmount),
    cgst: money('cgst', g.cgst),
    sgst: money('sgst', g.sgst),
    igst: money('igst', g.igst),
    gstin: { value: g.gstin?.toUpperCase() ?? null, confidence: g.gstin ? (gstinValid ? 0.95 : 0.4) : 0, source: 'gemini' },
    currency: f('currency', g.currency?.toUpperCase() ?? null),
    paymentMethod: f('paymentMethod', g.paymentMethod),
    invoiceType: f('invoiceType', g.invoiceType),
    category: validCategory ? f('categoryCode', validCategory) : fallback?.category ?? { value: 'MISC', confidence: 0.2 },
    items: g.items.map((i) => ({ description: i.description, quantity: i.quantity, amount: i.amount === null ? null : toMinor(i.amount) })),
    suggestedPurpose: suggestedPurposeFor(validCategory ?? fallback?.category.value ?? null),
    overallConfidence: 0,
    engine: 'gemini',
    warnings,
  };
  const key = [out.totalAmount, out.receiptDate, out.merchantName];
  out.overallConfidence = Number((key.reduce((s, x) => s + (x.value === null ? 0 : x.confidence), 0) / key.length).toFixed(2));
  if (!out.totalAmount.value) warnings.push('Total amount could not be found.');
  if (!out.receiptDate.value) warnings.push('Receipt date could not be found.');
  return out;
}

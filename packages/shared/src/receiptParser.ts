import { toISODate } from './dates.js';
import { DEFAULT_CATEGORIES } from './enums.js';
import { findGstins } from './gst.js';
import { parseAmount, toMinor } from './money.js';

/**
 * Heuristic parser that turns raw OCR text into structured receipt fields.
 * Every field carries its own confidence (0..1). Fields that could not be found are null —
 * the UI must show them as "Not found" rather than inventing values.
 */

export interface ExtractedField<T> {
  value: T | null;
  confidence: number;
  source?: string;
}

export interface ExtractedLineItem {
  description: string;
  quantity: number | null;
  amount: number | null;
}

export interface ReceiptExtraction {
  merchantName: ExtractedField<string>;
  merchantAddress: ExtractedField<string>;
  invoiceNumber: ExtractedField<string>;
  receiptDate: ExtractedField<string>;
  purchaseTime: ExtractedField<string>;
  totalAmount: ExtractedField<number>;
  taxAmount: ExtractedField<number>;
  cgst: ExtractedField<number>;
  sgst: ExtractedField<number>;
  igst: ExtractedField<number>;
  gstin: ExtractedField<string>;
  currency: ExtractedField<string>;
  paymentMethod: ExtractedField<string>;
  invoiceType: ExtractedField<string>;
  items: ExtractedLineItem[];
  category: ExtractedField<string>;
  suggestedPurpose: string | null;
  overallConfidence: number;
  engine: string;
  warnings: string[];
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

const AMOUNT_RE = /(?:₹|rs\.?|inr|\$|€|£)?\s*(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+\.\d{1,2}|\d+)(?!\s*%)/gi;

const empty = <T>(): ExtractedField<T> => ({ value: null, confidence: 0 });

function amountsOnLine(line: string): number[] {
  const out: number[] = [];
  for (const m of line.matchAll(AMOUNT_RE)) {
    // skip percentages like "2.5%" and quantities glued to x
    const after = line.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 2);
    if (after.trim().startsWith('%')) continue;
    const n = parseAmount(m[1]);
    if (n !== null) out.push(n);
  }
  return out;
}

function validDate(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getMonth() !== m - 1) return null;
  return toISODate(dt);
}

export function extractDate(text: string): ExtractedField<string> {
  const candidates: { iso: string; conf: number; src: string }[] = [];
  const push = (iso: string | null, conf: number, src: string) => iso && candidates.push({ iso, conf, src });

  for (const m of text.matchAll(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) push(validDate(+m[1], +m[2], +m[3]), 0.9, m[0]);
  // Indian convention: day first
  for (const m of text.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/g)) {
    const iso = validDate(+m[3], +m[2], +m[1]);
    push(iso, m[3].length === 4 ? 0.85 : 0.7, m[0]);
  }
  for (const m of text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?[\s\-/.,]*([A-Za-z]{3,9})[\s\-/.,']*(\d{2,4})\b/g)) {
    const mon = MONTHS[m[2].slice(0, 4).toLowerCase()] ?? MONTHS[m[2].slice(0, 3).toLowerCase()];
    if (mon) push(validDate(+m[3], mon, +m[1]), 0.9, m[0]);
  }
  for (const m of text.matchAll(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/g)) {
    const mon = MONTHS[m[1].slice(0, 3).toLowerCase()];
    if (mon) push(validDate(+m[3], mon, +m[2]), 0.85, m[0]);
  }
  // Prefer dates on lines labelled "date"
  const labelled = text.split('\n').find((l) => /\b(date|dt|dated)\b/i.test(l));
  if (labelled) {
    const best = candidates.find((c) => labelled.includes(c.src));
    if (best) return { value: best.iso, confidence: Math.min(0.97, best.conf + 0.07), source: labelled.trim() };
  }
  const best = candidates.sort((a, b) => b.conf - a.conf)[0];
  return best ? { value: best.iso, confidence: best.conf, source: best.src } : empty();
}

function extractTime(text: string): ExtractedField<string> {
  const m = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\s*(am|pm)?\b/i);
  if (!m) return empty();
  let h = +m[1];
  if (m[3]?.toLowerCase() === 'pm' && h < 12) h += 12;
  if (m[3]?.toLowerCase() === 'am' && h === 12) h = 0;
  return { value: `${String(h).padStart(2, '0')}:${m[2]}`, confidence: 0.8, source: m[0] };
}

function extractInvoiceNumber(lines: string[]): ExtractedField<string> {
  const re = /\b(?:tax\s+)?(?:invoice|inv|bill|receipt|order|txn|transaction)\s*(?:no|number|num|#|id)\.?\s*[:\-#]?\s*([A-Z0-9][A-Z0-9/\-_]{2,24})/i;
  for (const l of lines) {
    const m = l.match(re);
    if (m && /\d/.test(m[1])) return { value: m[1].toUpperCase(), confidence: 0.85, source: l.trim() };
  }
  return empty();
}

const TOTAL_LABELS: { re: RegExp; conf: number }[] = [
  { re: /\b(grand\s*total|total\s*payable|amount\s*payable|net\s*payable|bill\s*amount|net\s*amount|total\s*amount|amount\s*due|total\s*due)\b/i, conf: 0.92 },
  { re: /\b(total|amount\s*paid|paid)\b/i, conf: 0.75 },
];

function extractTotal(lines: string[]): ExtractedField<number> {
  for (const { re, conf } of TOTAL_LABELS) {
    // Search from the bottom — totals are usually near the end.
    for (let i = lines.length - 1; i >= 0; i--) {
      const l = lines[i];
      if (!re.test(l) || /\b(sub\s*-?\s*total|total\s*(tax|gst|qty|items?|quantity)|savings|discount)\b/i.test(l)) continue;
      let amounts = amountsOnLine(l.replace(re, ' '));
      if (!amounts.length && lines[i + 1]) amounts = amountsOnLine(lines[i + 1]);
      const v = amounts.length ? amounts[amounts.length - 1] : null;
      if (v !== null && v > 0) return { value: toMinor(v), confidence: conf, source: l.trim() };
    }
  }
  // Fallback: the largest currency-looking amount
  let max = 0;
  let src = '';
  for (const l of lines) {
    if (/\b(gstin|phone|ph|mob|tel|pin|fssai|cin|pan|a\/c|account)\b/i.test(l)) continue;
    for (const a of amountsOnLine(l)) if (a > max && a < 10_000_000) {
      max = a;
      src = l;
    }
  }
  return max > 0 ? { value: toMinor(max), confidence: 0.35, source: src.trim() } : empty();
}

function extractTaxComponent(lines: string[], label: RegExp): ExtractedField<number> {
  for (const l of lines) {
    if (!label.test(l)) continue;
    const amounts = amountsOnLine(l.replace(/@?\s*\d+(\.\d+)?\s*%/g, ' '));
    const v = amounts.length ? amounts[amounts.length - 1] : null;
    if (v !== null && v > 0) return { value: toMinor(v), confidence: 0.8, source: l.trim() };
  }
  return empty();
}

function extractCurrency(text: string): ExtractedField<string> {
  if (/₹|\brs\.?\s*\d|\binr\b|\brupees?\b/i.test(text)) return { value: 'INR', confidence: 0.9 };
  if (/\bus\$|\busd\b|\$\s*\d/i.test(text)) return { value: 'USD', confidence: 0.8 };
  if (/€|\beur\b/i.test(text)) return { value: 'EUR', confidence: 0.8 };
  if (/£|\bgbp\b/i.test(text)) return { value: 'GBP', confidence: 0.8 };
  if (/\baed\b|\bdirhams?\b/i.test(text)) return { value: 'AED', confidence: 0.8 };
  if (/\bsgd\b|\bs\$/i.test(text)) return { value: 'SGD', confidence: 0.8 };
  if (/gstin|cgst|sgst|igst/i.test(text)) return { value: 'INR', confidence: 0.75 };
  return { value: 'INR', confidence: 0.4, source: 'default' };
}

function extractPaymentMethod(text: string): ExtractedField<string> {
  const t = text.toLowerCase();
  if (/\bupi\b|gpay|google pay|phonepe|paytm|bhim|@ok(axis|hdfc|icici|sbi)|@ybl|@upi/.test(t)) return { value: 'UPI', confidence: 0.85 };
  if (/\b(visa|mastercard|master card|rupay|amex|credit card|debit card|card no|xxxx\s?\d{4}|\*{4}\s?\d{4})\b/.test(t))
    return { value: 'CARD', confidence: 0.8 };
  if (/net\s*banking|neft|imps/.test(t)) return { value: 'NET_BANKING', confidence: 0.75 };
  if (/\bcash\b/.test(t)) return { value: 'CASH', confidence: 0.7 };
  if (/wallet/.test(t)) return { value: 'WALLET', confidence: 0.6 };
  return empty();
}

function extractInvoiceType(text: string): ExtractedField<string> {
  const t = text.toLowerCase();
  if (/tax\s*invoice/.test(t)) return { value: 'TAX_INVOICE', confidence: 0.9 };
  if (/bill\s*of\s*supply/.test(t)) return { value: 'BILL_OF_SUPPLY', confidence: 0.9 };
  if (/e-?ticket|boarding pass|pnr/.test(t)) return { value: 'TICKET', confidence: 0.8 };
  if (/\binvoice\b/.test(t)) return { value: 'INVOICE', confidence: 0.75 };
  if (/\breceipt\b/.test(t)) return { value: 'RECEIPT', confidence: 0.7 };
  if (/\bbill\b/.test(t)) return { value: 'BILL', confidence: 0.6 };
  return empty();
}

const NOT_MERCHANT = /\b(tax\s*invoice|invoice|receipt|bill|cash\s*memo|gstin|gst|date|time|tel|phone|mob|email|www\.|http|welcome|thank|original|duplicate|copy|customer|table|order|token|fssai)\b/i;

function extractMerchant(lines: string[]): { name: ExtractedField<string>; address: ExtractedField<string> } {
  let nameIdx = -1;
  for (let i = 0; i < Math.min(lines.length, 8); i++) {
    const l = lines[i].trim();
    const letters = l.replace(/[^A-Za-z]/g, '').length;
    if (letters < 3 || NOT_MERCHANT.test(l) || /^\d/.test(l) || letters / Math.max(l.length, 1) < 0.5) continue;
    nameIdx = i;
    break;
  }
  if (nameIdx < 0) return { name: empty(), address: empty() };
  const raw = lines[nameIdx].trim().replace(/\s{2,}/g, ' ');
  const name = raw
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\b(Pvt|Ltd|Llp)\b/g, (s) => s + (s.endsWith('.') ? '' : ''));
  const addressLines: string[] = [];
  for (let i = nameIdx + 1; i < Math.min(lines.length, nameIdx + 5); i++) {
    const l = lines[i].trim();
    if (!l || /gstin|invoice|bill\s*no|date|tel|phone|mob/i.test(l)) break;
    if (/\d{6}\b|road|rd\.|street|st\.|nagar|layout|sector|floor|marg|lane|main|cross|block|phase|mumbai|delhi|bengaluru|bangalore|chennai|hyderabad|pune|kolkata|gurgaon|gurugram|noida/i.test(l))
      addressLines.push(l);
  }
  return {
    name: { value: name, confidence: nameIdx === 0 ? 0.7 : 0.55, source: raw },
    address: addressLines.length ? { value: addressLines.join(', '), confidence: 0.6 } : empty(),
  };
}

function extractItems(lines: string[]): ExtractedLineItem[] {
  const items: ExtractedLineItem[] = [];
  const skip = /\b(total|subtotal|sub total|tax|gst|cgst|sgst|igst|cess|discount|round|change|cash|card|upi|balance|amount|date|time|invoice|bill|gstin|phone|thank|paid|tender|qty|rate|description|item|hsn)\b/i;
  for (const l of lines) {
    const t = l.trim();
    if (t.length < 4 || skip.test(t)) continue;
    const m = t.match(/^(.*?[A-Za-z].*?)\s+(?:(\d{1,3})\s*(?:x|nos|pcs|@)?\s+)?(?:[\d,.]+\s+)?(\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})|\d+(?:\.\d{1,2})?)\s*$/i);
    if (!m) continue;
    const desc = m[1].replace(/[^\w\s&()\-/.]/g, '').trim();
    if (desc.replace(/[^A-Za-z]/g, '').length < 2) continue;
    const amount = parseAmount(m[3]);
    items.push({ description: desc.slice(0, 80), quantity: m[2] ? +m[2] : null, amount: amount !== null ? toMinor(amount) : null });
    if (items.length >= 25) break;
  }
  return items;
}

/* ------------------------------ categorisation ------------------------------ */

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  FOOD: ['restaurant', 'cafe', 'café', 'coffee', 'food', 'kitchen', 'dhaba', 'bistro', 'biryani', 'pizza', 'burger', 'swiggy', 'zomato', 'meal', 'dining', 'bakery', 'sweets', 'canteen', 'starbucks', 'chai', 'tiffin', 'thali', 'paneer', 'naan', 'masala', 'dosa', 'idli'],
  TRANSPORT: ['uber', 'ola', 'rapido', 'metro', 'taxi', 'cab', 'auto', 'parking', 'toll', 'fastag', 'bus', 'ride'],
  TRAVEL: ['indigo', 'air india', 'vistara', 'akasa', 'spicejet', 'airline', 'airways', 'flight', 'boarding', 'pnr', 'irctc', 'railway', 'train', 'makemytrip', 'cleartrip', 'yatra', 'redbus'],
  ACCOMMODATION: ['hotel', 'inn', 'resort', 'oyo', 'stay', 'lodge', 'suites', 'residency', 'room tariff', 'check-in', 'checkout', 'marriott', 'taj', 'hyatt', 'airbnb', 'guest house'],
  FUEL: ['petrol', 'diesel', 'fuel', 'indian oil', 'iocl', 'bharat petroleum', 'bpcl', 'hpcl', 'hindustan petroleum', 'shell', 'nayara', 'cng', 'litre', 'ltr'],
  MEDICAL: ['pharmacy', 'chemist', 'medical', 'hospital', 'clinic', 'apollo', 'medplus', 'diagnostic', 'pathology', 'doctor', 'consultation', 'tablet', 'capsule', 'netmeds', '1mg', 'pharmeasy'],
  INTERNET: ['broadband', 'fibernet', 'fiber', 'fibre', 'internet', 'jiofiber', 'xstream', 'act fibernet', 'hathway', 'wifi', 'data plan'],
  MOBILE: ['postpaid', 'prepaid', 'recharge', 'mobile bill', 'airtel', 'jio', 'vodafone', ' vi ', 'bsnl'],
  ELECTRICITY: ['electricity', 'bescom', 'tata power', 'adani electricity', 'msedcl', 'tneb', 'kseb', 'bses', 'units consumed', 'kwh'],
  OFFICE_EQUIPMENT: ['laptop', 'monitor', 'keyboard', 'mouse', 'headphone', 'headset', 'webcam', 'printer', 'chair', 'desk', 'croma', 'reliance digital', 'vijay sales', 'dell', 'lenovo', 'logitech', 'ssd', 'charger', 'usb'],
  SOFTWARE: ['subscription', 'saas', 'github', 'figma', 'adobe', 'notion', 'slack', 'jetbrains', 'microsoft 365', 'google workspace', 'zoom', 'license', 'licence', 'cloud', 'aws', 'azure'],
  EDUCATION: ['course', 'udemy', 'coursera', 'tuition', 'training', 'workshop', 'book', 'books', 'learning', 'pluralsight', 'o\'reilly'],
  CERTIFICATION: ['certification', 'certified', 'exam fee', 'examination', 'pmp', 'pearson vue', 'prometric', 'credential'],
  RELOCATION: ['packers', 'movers', 'relocation', 'shifting', 'transport of goods'],
  CONFERENCE: ['conference', 'summit', 'expo', 'registration fee', 'delegate', 'meetup', 'event pass'],
  CLIENT_ENTERTAINMENT: ['client', 'entertainment', 'banquet', 'lounge', 'bar & grill'],
};

export function categorizeText(text: string): ExtractedField<string> {
  const t = ` ${text.toLowerCase()} `;
  let best: { code: string; hits: string[] } = { code: 'MISC', hits: [] };
  for (const [code, words] of Object.entries(CATEGORY_KEYWORDS)) {
    const hits = words.filter((w) => t.includes(w));
    if (hits.length > best.hits.length) best = { code, hits };
  }
  if (!best.hits.length) return { value: 'MISC', confidence: 0.25, source: 'no keywords matched' };
  return { value: best.code, confidence: Math.min(0.92, 0.55 + best.hits.length * 0.12), source: best.hits.slice(0, 4).join(', ') };
}

export function suggestedPurposeFor(categoryCode: string | null): string | null {
  if (!categoryCode) return null;
  return DEFAULT_CATEGORIES.find((c) => c.code === categoryCode)?.suggestedPurpose ?? null;
}

/* ------------------------------ entry point ------------------------------ */

export function parseReceiptText(rawText: string, opts: { ocrConfidence?: number; engine?: string } = {}): ReceiptExtraction {
  const text = rawText.replace(/\r/g, '').replace(/[|]/g, ' ');
  const lines = text
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const warnings: string[] = [];
  const ocrFactor = opts.ocrConfidence !== undefined ? Math.max(0.3, Math.min(1, opts.ocrConfidence)) : 1;
  const scale = <T>(f: ExtractedField<T>): ExtractedField<T> => ({ ...f, confidence: Number((f.confidence * ocrFactor).toFixed(2)) });

  const merchant = extractMerchant(lines);
  const gstins = findGstins(text);
  const gstin: ExtractedField<string> = gstins.length
    ? { value: gstins[0].value, confidence: gstins[0].valid ? 0.95 : 0.45 }
    : empty();
  if (gstins.length && !gstins[0].valid) warnings.push('A GSTIN-like value was found but its checksum is invalid — it may have been misread.');

  const cgst = extractTaxComponent(lines, /\bc\.?\s?gst\b/i);
  const sgst = extractTaxComponent(lines, /\b(s|u)\.?\s?gst\b/i);
  const igst = extractTaxComponent(lines, /\bi\.?\s?gst\b/i);
  let tax: ExtractedField<number> = empty();
  const componentSum = (cgst.value ?? 0) + (sgst.value ?? 0) + (igst.value ?? 0);
  if (componentSum > 0) tax = { value: componentSum, confidence: Math.min(cgst.confidence || 1, sgst.confidence || 1, igst.confidence || 1) * 0.95 };
  else tax = extractTaxComponent(lines, /\b(total\s*tax|tax\s*amount|gst|vat|tax)\b/i);

  const total = extractTotal(lines);
  if (total.value !== null && tax.value !== null && tax.value >= total.value) {
    warnings.push('Tax appears larger than the total; tax values were discarded.');
    tax = empty();
  }
  const category = categorizeText(text);
  const date = extractDate(text);
  if (!total.value) warnings.push('Total amount could not be found.');
  if (!date.value) warnings.push('Receipt date could not be found.');

  const fields = {
    merchantName: scale(merchant.name),
    merchantAddress: scale(merchant.address),
    invoiceNumber: scale(extractInvoiceNumber(lines)),
    receiptDate: scale(date),
    purchaseTime: scale(extractTime(text)),
    totalAmount: scale(total),
    taxAmount: scale(tax),
    cgst: scale(cgst),
    sgst: scale(sgst),
    igst: scale(igst),
    gstin: scale(gstin),
    currency: extractCurrency(text),
    paymentMethod: scale(extractPaymentMethod(text)),
    invoiceType: extractInvoiceType(text),
    category: scale(category),
  };

  // Key fields drive overall confidence; missing key fields pull it down hard.
  const key = [fields.totalAmount, fields.receiptDate, fields.merchantName];
  const overall = key.reduce((s, f) => s + (f.value === null ? 0 : f.confidence), 0) / key.length;

  return {
    ...fields,
    items: extractItems(lines),
    suggestedPurpose: suggestedPurposeFor(category.value),
    overallConfidence: Number(overall.toFixed(2)),
    engine: opts.engine ?? 'heuristic',
    warnings,
  };
}

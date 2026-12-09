/**
 * GSTIN helpers. A GSTIN is 15 characters:
 *  2-digit state code + 10-char PAN + entity number + 'Z' (default) + checksum.
 * The checksum is a base-36 weighted mod check. We validate it so OCR misreads are caught.
 */

const GSTIN_PATTERN = /\b(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/g;
const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export const GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand',
  '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim',
  '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya',
  '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh',
  '24': 'Gujarat', '26': 'Dadra and Nagar Haveli and Daman and Diu', '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa',
  '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry', '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
};

export function gstinChecksumChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = CHARS.indexOf(first14[i]);
    if (v < 0) return '?';
    const product = v * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

export function isValidGstin(gstin: string | null | undefined): boolean {
  if (!gstin) return false;
  const g = gstin.trim().toUpperCase();
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return false;
  if (!GST_STATE_CODES[g.slice(0, 2)] && g.slice(0, 2) !== '97' && g.slice(0, 2) !== '99') return false;
  return gstinChecksumChar(g.slice(0, 14)) === g[14];
}

export function findGstins(text: string): { value: string; valid: boolean }[] {
  const out: { value: string; valid: boolean }[] = [];
  const upper = text.toUpperCase();
  for (const m of upper.matchAll(new RegExp(GSTIN_PATTERN.source, 'g'))) {
    if (!out.some((o) => o.value === m[1])) out.push({ value: m[1], valid: isValidGstin(m[1]) });
  }
  return out.sort((a, b) => Number(b.valid) - Number(a.valid));
}

export function gstStateName(gstin: string): string | null {
  return GST_STATE_CODES[gstin.slice(0, 2)] ?? null;
}

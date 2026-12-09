/**
 * Duplicate receipt detection. Pure functions; the API supplies candidate records
 * from the same organization. A match is a warning for the user to review — never an automatic rejection.
 */

export interface DuplicateRecord {
  id: string;
  invoiceNumber?: string | null;
  merchant?: string | null;
  date?: string | null;
  /** minor units */
  total?: number | null;
  sha256?: string | null;
  /** 64-bit difference hash as 16 hex chars */
  phash?: string | null;
  claimId?: string | null;
}

export type DuplicateLevel = 'EXACT' | 'LIKELY' | 'POSSIBLE';

export interface DuplicateMatch {
  id: string;
  claimId?: string | null;
  score: number;
  level: DuplicateLevel;
  reasons: string[];
}

export function normalizeMerchant(s: string | null | undefined): string {
  return (s ?? '')
    .toLowerCase()
    .replace(/\b(pvt|private|ltd|limited|llp|inc|co|the|restaurant|cafe|store|stores)\b/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

export function merchantSimilarity(a: string | null | undefined, b: string | null | undefined): number {
  const x = normalizeMerchant(a);
  const y = normalizeMerchant(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const lev = 1 - levenshtein(x, y) / Math.max(x.length, y.length);
  const tx = new Set(x.split(' '));
  const ty = new Set(y.split(' '));
  const inter = [...tx].filter((t) => ty.has(t)).length;
  const jaccard = inter / new Set([...tx, ...ty]).size;
  return Math.max(lev, jaccard);
}

export function hammingHex(a: string, b: string): number {
  if (a.length !== b.length) return 64;
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}

const normInvoice = (s: string | null | undefined) => (s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export function findDuplicates(candidate: DuplicateRecord, existing: DuplicateRecord[]): DuplicateMatch[] {
  const matches: DuplicateMatch[] = [];
  for (const e of existing) {
    if (e.id === candidate.id) continue;
    const reasons: string[] = [];
    let score = 0;

    if (candidate.sha256 && e.sha256 && candidate.sha256 === e.sha256) {
      matches.push({ id: e.id, claimId: e.claimId, score: 1, level: 'EXACT', reasons: ['The same file was uploaded before'] });
      continue;
    }
    if (candidate.phash && e.phash) {
      const d = hammingHex(candidate.phash, e.phash);
      if (d <= 4) {
        score += 0.55;
        reasons.push('The receipt image looks nearly identical');
      } else if (d <= 8) {
        score += 0.3;
        reasons.push('The receipt image looks similar');
      }
    }
    const ms = merchantSimilarity(candidate.merchant, e.merchant);
    const sameInvoice = normInvoice(candidate.invoiceNumber).length >= 3 && normInvoice(candidate.invoiceNumber) === normInvoice(e.invoiceNumber);
    if (sameInvoice && ms >= 0.6) {
      score += 0.6;
      reasons.push(`Same invoice number (${candidate.invoiceNumber})`);
    } else if (sameInvoice) {
      score += 0.25;
      reasons.push(`Same invoice number (${candidate.invoiceNumber}) from a different merchant`);
    }
    if (ms >= 0.8) {
      score += 0.2;
      reasons.push('Same merchant');
    }
    if (candidate.date && e.date && candidate.date.slice(0, 10) === e.date.slice(0, 10)) {
      score += 0.2;
      reasons.push('Same date');
    }
    if (candidate.total && e.total && candidate.total === e.total) {
      score += 0.25;
      reasons.push('Same amount');
    }
    score = Math.min(1, score);
    if (score >= 0.6) {
      matches.push({ id: e.id, claimId: e.claimId, score: Number(score.toFixed(2)), level: score >= 0.85 ? 'LIKELY' : 'POSSIBLE', reasons });
    }
  }
  return matches.sort((a, b) => b.score - a.score);
}

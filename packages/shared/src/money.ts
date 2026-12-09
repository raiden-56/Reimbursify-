/**
 * Money is always stored and computed in minor units (paise for INR) as integers.
 * Only convert to decimal for display or user input.
 */

const MINOR_DIGITS: Record<string, number> = { JPY: 0 };

export function minorDigits(currency = 'INR'): number {
  return MINOR_DIGITS[currency] ?? 2;
}

export function toMinor(amount: number, currency = 'INR'): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 10 ** minorDigits(currency));
}

export function fromMinor(minor: number, currency = 'INR'): number {
  return minor / 10 ** minorDigits(currency);
}

export function formatMoney(
  minor: number | null | undefined,
  currency = 'INR',
  opts: { compact?: boolean; decimals?: boolean } = {},
): string {
  if (minor === null || minor === undefined || Number.isNaN(minor)) return '—';
  const value = fromMinor(minor, currency);
  const decimals = opts.decimals ?? !Number.isInteger(value);
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency,
      notation: opts.compact ? 'compact' : 'standard',
      maximumFractionDigits: opts.compact ? 1 : decimals ? minorDigits(currency) : 0,
      minimumFractionDigits: opts.compact ? 0 : decimals ? minorDigits(currency) : 0,
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(minorDigits(currency))}`;
  }
}

/** Parse a user- or OCR-supplied amount string such as "₹1,25,000.50" or "1,250". */
export function parseAmount(input: string | null | undefined): number | null {
  if (!input) return null;
  const cleaned = input.replace(/[^\d.,-]/g, '').replace(/,/g, '');
  if (!cleaned || cleaned === '.' || cleaned === '-') return null;
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** Convert a foreign-currency minor amount into base-currency minor units using a user-entered rate. */
export function convertToBase(minor: number, fromCurrency: string, rate: number, baseCurrency = 'INR'): number {
  if (fromCurrency === baseCurrency) return minor;
  const major = fromMinor(minor, fromCurrency) * rate;
  return toMinor(major, baseCurrency);
}

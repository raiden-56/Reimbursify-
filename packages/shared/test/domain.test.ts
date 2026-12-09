import { describe, expect, it } from 'vitest';
import {
  buildClaimTimeline,
  canTransition,
  computeMileage,
  evaluateEligibility,
  financialYearOf,
  findDuplicates,
  formatMoney,
  gstinChecksumChar,
  isValidGstin,
  nextPaymentDate,
  parseAmount,
  parseReceiptText,
  resolveApprovalSteps,
  type PolicyRuleInput,
} from '../src/index.js';

const rules: PolicyRuleInput[] = [
  { id: 'r1', type: 'MAX_PER_CLAIM', categoryCode: 'FOOD', value: 150_000 },
  { id: 'r2', type: 'RECEIPT_REQUIRED_ABOVE', categoryCode: null, value: 50_000 },
  { id: 'r3', type: 'SUBMISSION_WINDOW_DAYS', categoryCode: null, value: 60 },
  { id: 'r4', type: 'MONTHLY_LIMIT', categoryCode: 'FOOD', value: 500_000 },
];

describe('eligibility engine', () => {
  const base = { categoryCode: 'FOOD', expenseDate: '2026-12-05', today: '2026-12-08', hasReceipt: true, rules };

  it('marks an in-policy meal eligible', () => {
    const r = evaluateEligibility({ ...base, amount: 125_000 });
    expect(r.status).toBe('ELIGIBLE');
    expect(r.eligibleAmount).toBe(125_000);
    expect(r.nonReimbursableAmount).toBe(0);
    expect(r.advisory).toBe(true);
  });

  it('caps a ₹2,500 meal at the ₹1,500 per-claim limit', () => {
    const r = evaluateEligibility({ ...base, amount: 250_000 });
    expect(r.status).toBe('ELIGIBLE_WITH_LIMITATIONS');
    expect(r.eligibleAmount).toBe(150_000);
    expect(r.nonReimbursableAmount).toBe(100_000);
    expect(r.findings.some((f) => f.code === 'PER_CLAIM_LIMIT')).toBe(true);
  });

  it('requires a receipt above ₹500', () => {
    const r = evaluateEligibility({ ...base, amount: 80_000, hasReceipt: false });
    expect(r.status).toBe('NEEDS_INFO');
    expect(r.missingDocuments).toContain('Itemised receipt or invoice');
  });

  it('blocks claims outside the submission window', () => {
    const r = evaluateEligibility({ ...base, amount: 50_000, expenseDate: '2026-09-01' });
    expect(r.status).toBe('LIKELY_NOT_ELIGIBLE');
    expect(r.eligibleAmount).toBe(0);
  });

  it('applies the remaining monthly limit', () => {
    const r = evaluateEligibility({ ...base, amount: 120_000, usage: { monthToDate: 450_000, yearToDate: 450_000 } });
    expect(r.eligibleAmount).toBe(50_000);
    expect(r.status).toBe('ELIGIBLE_WITH_LIMITATIONS');
  });

  it('prefers category-specific rules over global ones', () => {
    const r = evaluateEligibility({
      ...base,
      amount: 300_000,
      rules: [
        { id: 'g', type: 'MAX_PER_CLAIM', categoryCode: null, value: 100_000 },
        { id: 'c', type: 'MAX_PER_CLAIM', categoryCode: 'FOOD', value: 200_000 },
      ],
    });
    expect(r.eligibleAmount).toBe(200_000);
  });

  it('flags non-reimbursable categories', () => {
    const r = evaluateEligibility({ ...base, amount: 10_000, rules: [{ id: 'n', type: 'NOT_REIMBURSABLE', categoryCode: 'FOOD', value: null }] });
    expect(r.status).toBe('LIKELY_NOT_ELIGIBLE');
  });

  it('asks for verification when extraction confidence is low', () => {
    const r = evaluateEligibility({ ...base, amount: 10_000, extractionConfidence: 0.4 });
    expect(r.status).toBe('NEEDS_INFO');
  });
});

describe('duplicate detection', () => {
  it('detects identical files', () => {
    const m = findDuplicates({ id: 'n', sha256: 'abc' }, [{ id: 'o', sha256: 'abc', claimId: 'c1' }]);
    expect(m[0].level).toBe('EXACT');
    expect(m[0].claimId).toBe('c1');
  });

  it('detects same invoice from same merchant', () => {
    const m = findDuplicates(
      { id: 'n', invoiceNumber: 'INV-0042', merchant: 'Truffles Restaurant', date: '2026-12-01', total: 125_000 },
      [{ id: 'o', invoiceNumber: 'inv 0042', merchant: 'TRUFFLES', date: '2026-12-01', total: 125_000 }],
    );
    expect(m).toHaveLength(1);
    expect(m[0].level).toBe('LIKELY');
  });

  it('does not flag different purchases at the same merchant', () => {
    const m = findDuplicates(
      { id: 'n', merchant: 'Uber India', date: '2026-12-02', total: 34_500 },
      [{ id: 'o', merchant: 'Uber India', date: '2026-12-01', total: 29_000 }],
    );
    expect(m).toHaveLength(0);
  });
});

describe('GSTIN', () => {
  it('validates checksums', () => {
    expect(gstinChecksumChar('27AAPFU0939F1Z')).toBe('V');
    expect(isValidGstin('27AAPFU0939F1ZV')).toBe(true);
    expect(isValidGstin('27AAPFU0939F1ZX')).toBe(false);
    expect(isValidGstin('nonsense')).toBe(false);
  });
});

describe('receipt parser', () => {
  const sample = `TRUFFLES CAFE
  22 St Marks Road, Bengaluru 560001
  GSTIN: 27AAPFU0939F1ZV
  TAX INVOICE
  Bill No: TC/2026/0881     Date: 05/12/2026  Time: 13:42
  Classic Burger        2   640.00
  Cold Coffee           2   360.00
  Sub Total                 1000.00
  CGST @2.5%                  25.00
  SGST @2.5%                  25.00
  Grand Total            ₹ 1,050.00
  Paid via UPI`;

  it('extracts the key fields', () => {
    const r = parseReceiptText(sample);
    expect(r.merchantName.value).toBe('Truffles Cafe');
    expect(r.totalAmount.value).toBe(105_000);
    expect(r.receiptDate.value).toBe('2026-12-05');
    expect(r.purchaseTime.value).toBe('13:42');
    expect(r.invoiceNumber.value).toBe('TC/2026/0881');
    expect(r.gstin.value).toBe('27AAPFU0939F1ZV');
    expect(r.cgst.value).toBe(2_500);
    expect(r.sgst.value).toBe(2_500);
    expect(r.taxAmount.value).toBe(5_000);
    expect(r.currency.value).toBe('INR');
    expect(r.paymentMethod.value).toBe('UPI');
    expect(r.invoiceType.value).toBe('TAX_INVOICE');
    expect(r.category.value).toBe('FOOD');
    expect(r.items.length).toBeGreaterThanOrEqual(2);
    expect(r.overallConfidence).toBeGreaterThan(0.6);
  });

  it('returns nulls rather than guesses for unreadable text', () => {
    const r = parseReceiptText('~~ ## ..');
    expect(r.totalAmount.value).toBeNull();
    expect(r.receiptDate.value).toBeNull();
    expect(r.overallConfidence).toBe(0);
  });

  it('parses written month dates', () => {
    expect(parseReceiptText('Hotel Residency\nDate: 8 Dec 2026\nTotal 4,500.00').receiptDate.value).toBe('2026-12-08');
  });
});

describe('workflow', () => {
  it('enforces transitions', () => {
    expect(canTransition('DRAFT', 'SUBMIT')).toBe(true);
    expect(canTransition('REIMBURSED', 'APPROVE')).toBe(false);
    expect(canTransition('PAYMENT_FAILED', 'INITIATE_PAYMENT')).toBe(true);
  });

  it('routes approval steps by threshold', () => {
    const steps = resolveApprovalSteps(
      [
        { order: 1, name: 'Manager', approverType: 'REPORTING_MANAGER' },
        { order: 2, name: 'Head', approverType: 'DEPARTMENT_HEAD', minAmount: 2_500_000 },
      ],
      500_000,
      'FOOD',
    );
    expect(steps.map((s) => s.name)).toEqual(['Manager']);
  });

  it('builds a timeline', () => {
    const t = buildClaimTimeline({ status: 'PENDING_FINANCE', hasReceipt: true, events: [] });
    expect(t.find((s) => s.key === 'MANAGER_REVIEW')?.state).toBe('done');
    expect(t.find((s) => s.key === 'FINANCE_REVIEW')?.state).toBe('current');
    const failed = buildClaimTimeline({ status: 'PAYMENT_FAILED', hasReceipt: false, events: [] });
    expect(failed.find((s) => s.key === 'PAYMENT')?.state).toBe('failed');
    expect(failed[0].state).toBe('skipped');
  });
});

describe('money, dates and scheduling', () => {
  it('formats INR with Indian grouping', () => {
    expect(formatMoney(12_500_000)).toBe('₹1,25,000');
    expect(parseAmount('₹1,25,000.50')).toBe(125000.5);
  });

  it('computes Indian financial years', () => {
    expect(financialYearOf('2026-12-08')).toEqual({ start: '2026-04-01', end: '2027-03-31', label: 'FY 2026-27' });
    expect(financialYearOf('2027-02-01').label).toBe('FY 2026-27');
  });

  it('schedules monthly and weekly payouts', () => {
    expect(nextPaymentDate('2026-12-08', { frequency: 'MONTHLY', dayOfMonth: 25 })).toBe('2026-12-25');
    expect(nextPaymentDate('2026-12-24', { frequency: 'MONTHLY', dayOfMonth: 25, processingDays: 3 })).toBe('2027-01-25');
    expect(nextPaymentDate('2026-12-08', { frequency: 'WEEKLY', dayOfWeek: 5, processingDays: 0 })).toBe('2026-12-11');
  });

  it('computes mileage', () => {
    expect(computeMileage(42, 1200)).toBe(50_400);
    expect(computeMileage(42, 1200, true)).toBe(100_800);
  });
});

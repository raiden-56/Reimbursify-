import { daysBetween } from './dates.js';
import type { EligibilityStatus, PolicyRuleType } from './enums.js';
import { formatMoney } from './money.js';

/**
 * Reimbursement eligibility engine.
 *
 * This is deterministic, rule-based and ADVISORY. It predicts the likely outcome of a claim
 * against the organization's configured policy so employees can fix problems before submitting.
 * It never approves or rejects anything: the configured workflow and authorised approvers decide.
 */

export interface PolicyRuleInput {
  id: string;
  type: PolicyRuleType;
  /** null applies to every category; a category-specific rule overrides a global rule of the same type. */
  categoryCode: string | null;
  /** Minor units for money rules, days for SUBMISSION_WINDOW_DAYS, ignored otherwise. */
  value: number | null;
  message?: string | null;
}

export interface EligibilityInput {
  categoryCode: string;
  categoryName?: string;
  /** Amount in base-currency minor units. */
  amount: number;
  currency?: string;
  expenseDate: string;
  today: string;
  hasReceipt: boolean;
  hasGstin?: boolean;
  businessPurpose?: string | null;
  /** Already-claimed totals in this category, excluding the claim being evaluated. */
  usage?: { monthToDate: number; yearToDate: number };
  rules: PolicyRuleInput[];
  /** Overall extraction confidence 0..1 when fields came from OCR / AI. */
  extractionConfidence?: number | null;
  duplicateSuspected?: boolean;
}

export type FindingSeverity = 'BLOCKING' | 'LIMIT' | 'INFO_NEEDED' | 'REVIEW' | 'NOTE';

export interface EligibilityFinding {
  code: string;
  ruleId?: string;
  severity: FindingSeverity;
  message: string;
}

export interface EligibilityResult {
  status: EligibilityStatus;
  eligibleAmount: number;
  nonReimbursableAmount: number;
  findings: EligibilityFinding[];
  missingDocuments: string[];
  nextAction: string;
  explanation: string;
  appliedRules: string[];
  advisory: true;
  evaluatedAt: string;
}

export const ELIGIBILITY_DISCLAIMER =
  'This is an advisory prediction based on your organization’s configured policy. Your approver and finance team make the final decision.';

function pickRules(rules: PolicyRuleInput[], categoryCode: string): Map<PolicyRuleType, PolicyRuleInput> {
  const chosen = new Map<PolicyRuleType, PolicyRuleInput>();
  for (const r of rules) {
    if (r.categoryCode !== null && r.categoryCode !== categoryCode) continue;
    const existing = chosen.get(r.type);
    if (!existing) {
      chosen.set(r.type, r);
      continue;
    }
    // Category-specific beats global; among equals keep the stricter (lower) value.
    if (existing.categoryCode === null && r.categoryCode !== null) chosen.set(r.type, r);
    else if ((existing.categoryCode === null) === (r.categoryCode === null) && (r.value ?? Infinity) < (existing.value ?? Infinity))
      chosen.set(r.type, r);
  }
  return chosen;
}

export function evaluateEligibility(input: EligibilityInput): EligibilityResult {
  const cur = input.currency ?? 'INR';
  const fmt = (m: number) => formatMoney(m, 'INR');
  const rules = pickRules(input.rules, input.categoryCode);
  const findings: EligibilityFinding[] = [];
  const missing: string[] = [];
  const applied: string[] = [];
  const usage = input.usage ?? { monthToDate: 0, yearToDate: 0 };
  const amount = Math.max(0, Math.round(input.amount));
  let cap = amount;
  let blocked = false;
  let needsInfo = false;
  let needsReview = false;

  if (amount <= 0) {
    findings.push({ code: 'AMOUNT_MISSING', severity: 'INFO_NEEDED', message: 'Enter the amount you paid.' });
    needsInfo = true;
  }

  const notReimbursable = rules.get('NOT_REIMBURSABLE');
  if (notReimbursable) {
    applied.push(notReimbursable.id);
    blocked = true;
    findings.push({
      code: 'CATEGORY_NOT_REIMBURSABLE',
      ruleId: notReimbursable.id,
      severity: 'BLOCKING',
      message: notReimbursable.message || `${input.categoryName ?? 'This category'} is not reimbursable under your policy.`,
    });
  }

  const age = daysBetween(input.expenseDate, input.today);
  if (age < 0) {
    needsInfo = true;
    findings.push({ code: 'FUTURE_DATE', severity: 'INFO_NEEDED', message: 'The expense date is in the future. Check the date.' });
  }
  const window = rules.get('SUBMISSION_WINDOW_DAYS');
  if (window && window.value !== null) {
    applied.push(window.id);
    if (age > window.value) {
      blocked = true;
      findings.push({
        code: 'SUBMISSION_WINDOW_EXCEEDED',
        ruleId: window.id,
        severity: 'BLOCKING',
        message: window.message || `Claims must be submitted within ${window.value} days of the expense. This expense is ${age} days old.`,
      });
    } else if (window.value - age <= 5) {
      findings.push({
        code: 'SUBMISSION_WINDOW_CLOSING',
        ruleId: window.id,
        severity: 'NOTE',
        message: `Submit within ${window.value - age} day${window.value - age === 1 ? '' : 's'} to stay inside the ${window.value}-day window.`,
      });
    }
  }

  const perClaim = rules.get('MAX_PER_CLAIM');
  if (perClaim && perClaim.value !== null) {
    applied.push(perClaim.id);
    if (amount > perClaim.value) {
      cap = Math.min(cap, perClaim.value);
      findings.push({
        code: 'PER_CLAIM_LIMIT',
        ruleId: perClaim.id,
        severity: 'LIMIT',
        message: perClaim.message || `The policy reimburses up to ${fmt(perClaim.value)} per claim for ${input.categoryName ?? 'this category'}.`,
      });
    }
  }

  const monthly = rules.get('MONTHLY_LIMIT');
  if (monthly && monthly.value !== null) {
    applied.push(monthly.id);
    const remaining = Math.max(0, monthly.value - usage.monthToDate);
    if (amount > remaining) {
      cap = Math.min(cap, remaining);
      findings.push({
        code: 'MONTHLY_LIMIT',
        ruleId: monthly.id,
        severity: 'LIMIT',
        message:
          remaining === 0
            ? `You have used your full monthly limit of ${fmt(monthly.value)} for ${input.categoryName ?? 'this category'}.`
            : `Only ${fmt(remaining)} of your ${fmt(monthly.value)} monthly limit remains.`,
      });
    }
  }

  const annual = rules.get('ANNUAL_LIMIT');
  if (annual && annual.value !== null) {
    applied.push(annual.id);
    const remaining = Math.max(0, annual.value - usage.yearToDate);
    if (amount > remaining) {
      cap = Math.min(cap, remaining);
      findings.push({
        code: 'ANNUAL_LIMIT',
        ruleId: annual.id,
        severity: 'LIMIT',
        message:
          remaining === 0
            ? `You have used your full annual limit of ${fmt(annual.value)} for this financial year.`
            : `Only ${fmt(remaining)} of your ${fmt(annual.value)} annual limit remains this financial year.`,
      });
    }
  }

  const receiptRule = rules.get('RECEIPT_REQUIRED_ABOVE');
  if (receiptRule && receiptRule.value !== null) {
    applied.push(receiptRule.id);
    if (amount > receiptRule.value && !input.hasReceipt) {
      needsInfo = true;
      missing.push('Itemised receipt or invoice');
      findings.push({
        code: 'RECEIPT_REQUIRED',
        ruleId: receiptRule.id,
        severity: 'INFO_NEEDED',
        message: receiptRule.message || `A receipt is required for expenses above ${fmt(receiptRule.value)}.`,
      });
    }
  }

  const gstRule = rules.get('GST_INVOICE_REQUIRED_ABOVE');
  if (gstRule && gstRule.value !== null) {
    applied.push(gstRule.id);
    if (amount > gstRule.value && !input.hasGstin) {
      needsInfo = true;
      missing.push('GST invoice showing the supplier GSTIN');
      findings.push({
        code: 'GST_INVOICE_REQUIRED',
        ruleId: gstRule.id,
        severity: 'INFO_NEEDED',
        message: gstRule.message || `A GST invoice with the supplier’s GSTIN is required above ${fmt(gstRule.value)}.`,
      });
    }
  }

  const purposeRule = rules.get('PURPOSE_REQUIRED');
  if (purposeRule) {
    applied.push(purposeRule.id);
    if (!input.businessPurpose || input.businessPurpose.trim().length < 3) {
      needsInfo = true;
      missing.push('Business purpose');
      findings.push({
        code: 'PURPOSE_REQUIRED',
        ruleId: purposeRule.id,
        severity: 'INFO_NEEDED',
        message: purposeRule.message || 'Explain the business purpose of this expense.',
      });
    }
  }

  const approvalRule = rules.get('APPROVAL_REQUIRED_ABOVE');
  if (approvalRule && approvalRule.value !== null) {
    applied.push(approvalRule.id);
    if (amount > approvalRule.value) {
      needsReview = true;
      findings.push({
        code: 'SENIOR_APPROVAL',
        ruleId: approvalRule.id,
        severity: 'REVIEW',
        message: approvalRule.message || `Expenses above ${fmt(approvalRule.value)} need explicit approval from your manager.`,
      });
    }
  }

  if (input.extractionConfidence !== undefined && input.extractionConfidence !== null && input.extractionConfidence < 0.6) {
    needsInfo = true;
    findings.push({
      code: 'LOW_CONFIDENCE',
      severity: 'INFO_NEEDED',
      message: 'Some details were read with low confidence. Check the highlighted fields against your receipt.',
    });
  }

  if (input.duplicateSuspected) {
    needsInfo = true;
    findings.push({
      code: 'POSSIBLE_DUPLICATE',
      severity: 'INFO_NEEDED',
      message: 'This looks similar to a receipt you have already claimed. Review the match before continuing.',
    });
  }

  if (cur !== 'INR') {
    findings.push({
      code: 'FOREIGN_CURRENCY',
      severity: 'NOTE',
      message: `Paid in ${cur}. The INR amount depends on the exchange rate you entered; finance may verify it.`,
    });
  }

  const eligibleAmount = blocked ? 0 : Math.max(0, Math.min(cap, amount));
  const nonReimbursableAmount = amount - eligibleAmount;
  const limited = eligibleAmount < amount;

  let status: EligibilityStatus;
  if (blocked || (amount > 0 && eligibleAmount === 0)) status = 'LIKELY_NOT_ELIGIBLE';
  else if (needsInfo) status = 'NEEDS_INFO';
  else if (limited) status = 'ELIGIBLE_WITH_LIMITATIONS';
  else if (needsReview) status = 'REQUIRES_MANAGER_APPROVAL';
  else status = 'ELIGIBLE';

  const nextAction = (() => {
    switch (status) {
      case 'LIKELY_NOT_ELIGIBLE':
        return 'You can still submit with an explanation, but this is unlikely to be reimbursed. Consider checking with your manager first.';
      case 'NEEDS_INFO':
        return missing.length
          ? `Add the missing information: ${missing.join(', ')}.`
          : 'Review the flagged details, then continue.';
      case 'ELIGIBLE_WITH_LIMITATIONS':
        return `Submit the claim. Expect up to ${fmt(eligibleAmount)}; the remaining ${fmt(nonReimbursableAmount)} is above your policy limit.`;
      case 'REQUIRES_MANAGER_APPROVAL':
        return 'Submit the claim with a clear business purpose so your manager can approve it.';
      default:
        return 'Everything looks in order. Submit the claim.';
    }
  })();

  const explanation = (() => {
    const parts: string[] = [];
    if (status === 'ELIGIBLE') parts.push(`${fmt(amount)} is within every applicable policy rule.`);
    if (limited && !blocked) parts.push(`${fmt(eligibleAmount)} of ${fmt(amount)} is likely reimbursable.`);
    for (const f of findings) if (f.severity !== 'NOTE') parts.push(f.message);
    if (applied.length === 0) parts.push('No policy rules are configured for this category, so no limits were applied.');
    return parts.join(' ');
  })();

  return {
    status,
    eligibleAmount,
    nonReimbursableAmount,
    findings,
    missingDocuments: missing,
    nextAction,
    explanation,
    appliedRules: Array.from(new Set(applied)),
    advisory: true,
    evaluatedAt: new Date().toISOString(),
  };
}

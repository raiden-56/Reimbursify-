import type { ClaimStatus } from '@prisma/client';
import {
  evaluateEligibility,
  financialYearOf,
  monthRange,
  type EligibilityResult,
  type PolicyRuleInput,
} from '@reimbursify/shared';
import { prisma } from '../lib/prisma.js';
import { dateOnly, todayISO } from '../lib/http.js';

/** Statuses whose amounts count toward a person's limits. */
export const COUNTED_STATUSES: ClaimStatus[] = [
  'PENDING_APPROVAL',
  'INFO_REQUESTED',
  'PENDING_FINANCE',
  'APPROVED',
  'PAYMENT_PROCESSING',
  'PAYMENT_FAILED',
  'REIMBURSED',
];

export async function loadPolicyRules(orgId: string): Promise<PolicyRuleInput[]> {
  const policies = await prisma.reimbursementPolicy.findMany({
    where: { orgId, isActive: true },
    include: { rules: { include: { category: { select: { code: true } } } } },
  });
  return policies.flatMap((p) =>
    p.rules.map((r) => ({ id: r.id, type: r.type, categoryCode: r.category?.code ?? null, value: r.value, message: r.message })),
  );
}

export async function getOrgFyStart(orgId: string): Promise<number> {
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { fyStartMonth: true } });
  return org?.fyStartMonth ?? 4;
}

export async function categoryUsage(params: {
  orgId: string;
  ownerId: string;
  categoryId: string;
  dateISO: string;
  excludeClaimId?: string;
}): Promise<{ monthToDate: number; yearToDate: number }> {
  const fyStart = await getOrgFyStart(params.orgId);
  const month = monthRange(params.dateISO);
  const fy = financialYearOf(params.dateISO, fyStart);
  const base = {
    orgId: params.orgId,
    ownerId: params.ownerId,
    categoryId: params.categoryId,
    status: { in: COUNTED_STATUSES },
    deletedAt: null,
    ...(params.excludeClaimId ? { id: { not: params.excludeClaimId } } : {}),
  };
  const [m, y] = await Promise.all([
    prisma.claim.findMany({ where: { ...base, expenseDate: { gte: dateOnly(month.start), lte: dateOnly(month.end) } }, select: { amount: true, approvedAmount: true, eligibleAmount: true } }),
    prisma.claim.findMany({ where: { ...base, expenseDate: { gte: dateOnly(fy.start), lte: dateOnly(fy.end) } }, select: { amount: true, approvedAmount: true, eligibleAmount: true } }),
  ]);
  const sum = (rows: { amount: number; approvedAmount: number | null; eligibleAmount: number | null }[]) =>
    rows.reduce((s, r) => s + (r.approvedAmount ?? r.eligibleAmount ?? r.amount), 0);
  return { monthToDate: sum(m), yearToDate: sum(y) };
}

export async function evaluateForUser(params: {
  orgId: string;
  ownerId: string;
  categoryId: string;
  amount: number;
  currency?: string;
  expenseDate: string;
  hasReceipt: boolean;
  hasGstin?: boolean;
  businessPurpose?: string | null;
  extractionConfidence?: number | null;
  duplicateSuspected?: boolean;
  excludeClaimId?: string;
}): Promise<EligibilityResult> {
  const category = await prisma.expenseCategory.findFirst({ where: { id: params.categoryId, orgId: params.orgId } });
  if (!category) throw new Error('Unknown category');
  const [rules, usage] = await Promise.all([
    loadPolicyRules(params.orgId),
    categoryUsage({ orgId: params.orgId, ownerId: params.ownerId, categoryId: params.categoryId, dateISO: params.expenseDate, excludeClaimId: params.excludeClaimId }),
  ]);
  return evaluateEligibility({
    categoryCode: category.code,
    categoryName: category.name,
    amount: params.amount,
    currency: params.currency,
    expenseDate: params.expenseDate,
    today: todayISO(),
    hasReceipt: params.hasReceipt,
    hasGstin: params.hasGstin,
    businessPurpose: params.businessPurpose,
    usage,
    rules,
    extractionConfidence: params.extractionConfidence,
    duplicateSuspected: params.duplicateSuspected,
  });
}

/** Remaining allowance per category for the dashboard / assistant. */
export async function allowanceSummary(orgId: string, ownerId: string, dateISO = todayISO()) {
  const [rules, categories] = await Promise.all([
    loadPolicyRules(orgId),
    prisma.expenseCategory.findMany({ where: { orgId, isActive: true }, orderBy: { sortOrder: 'asc' } }),
  ]);
  const out: {
    categoryId: string;
    categoryCode: string;
    categoryName: string;
    monthlyLimit: number | null;
    annualLimit: number | null;
    perClaimLimit: number | null;
    usedThisMonth: number;
    usedThisYear: number;
    remainingThisMonth: number | null;
    remainingThisYear: number | null;
    notReimbursable: boolean;
  }[] = [];
  for (const c of categories) {
    const pick = (type: PolicyRuleInput['type']) =>
      rules.find((r) => r.type === type && r.categoryCode === c.code) ?? rules.find((r) => r.type === type && r.categoryCode === null);
    const monthly = pick('MONTHLY_LIMIT')?.value ?? null;
    const annual = pick('ANNUAL_LIMIT')?.value ?? null;
    const perClaim = pick('MAX_PER_CLAIM')?.value ?? null;
    const notReimbursable = rules.some((r) => r.type === 'NOT_REIMBURSABLE' && r.categoryCode === c.code);
    if (monthly === null && annual === null && perClaim === null && !notReimbursable) continue;
    const usage = await categoryUsage({ orgId, ownerId, categoryId: c.id, dateISO });
    out.push({
      categoryId: c.id,
      categoryCode: c.code,
      categoryName: c.name,
      monthlyLimit: monthly,
      annualLimit: annual,
      perClaimLimit: perClaim,
      usedThisMonth: usage.monthToDate,
      usedThisYear: usage.yearToDate,
      remainingThisMonth: monthly === null ? null : Math.max(0, monthly - usage.monthToDate),
      remainingThisYear: annual === null ? null : Math.max(0, annual - usage.yearToDate),
      notReimbursable,
    });
  }
  return out;
}

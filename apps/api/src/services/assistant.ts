import {
  CLAIM_STATUS_LABELS,
  DEFAULT_CATEGORIES,
  categorizeText,
  formatDateIN,
  formatMoney,
  OPEN_CLAIM_STATUSES,
  POLICY_RULE_LABELS,
  type PolicyRuleInput,
} from '@reimbursify/shared';
import { prisma } from '../lib/prisma.js';
import { isoDate, todayISO } from '../lib/http.js';
import { allowanceSummary, loadPolicyRules } from './policy.js';
import { getOrgSettings } from './claims.js';
import { geminiEnabled, geminiGenerate } from './ai/gemini.js';

/**
 * Policy assistant. Answers are grounded in the organization's actual policy rules and the
 * signed-in user's own claims — never other employees' data. Without an AI provider it uses
 * deterministic intent matching; with Gemini configured, the same facts are passed as context
 * and the model is told to answer only from them.
 */

interface Ctx {
  orgId: string;
  userId: string;
  memberId: string;
  name: string;
}

export interface AssistantAnswer {
  answer: string;
  sources: { label: string; link: string }[];
  grounded: boolean;
  engine: 'rules' | 'gemini';
  suggestions: string[];
}

const SUGGESTIONS = [
  'How much can I claim this month?',
  'Can I claim my internet bill?',
  'Why was my last claim rejected?',
  'Which documents are missing?',
  'When will my pending claims be paid?',
];

function describeRule(r: PolicyRuleInput): string {
  const meta = POLICY_RULE_LABELS[r.type];
  if (meta.unit === 'money') return `${meta.label}: ${formatMoney(r.value ?? 0)}`;
  if (meta.unit === 'days') return `${meta.label}: ${r.value} days`;
  return meta.label;
}

async function facts(ctx: Ctx) {
  const today = todayISO();
  const [rules, allowances, categories, open, rejected, settings, drafts] = await Promise.all([
    loadPolicyRules(ctx.orgId),
    allowanceSummary(ctx.orgId, ctx.userId, today),
    prisma.expenseCategory.findMany({ where: { orgId: ctx.orgId, isActive: true } }),
    prisma.claim.findMany({ where: { orgId: ctx.orgId, ownerId: ctx.userId, deletedAt: null, status: { in: OPEN_CLAIM_STATUSES } }, include: { category: true }, orderBy: { submittedAt: 'asc' } }),
    prisma.claim.findMany({ where: { orgId: ctx.orgId, ownerId: ctx.userId, deletedAt: null, status: 'REJECTED' }, include: { category: true }, orderBy: { statusChangedAt: 'desc' }, take: 5 }),
    getOrgSettings(ctx.orgId),
    prisma.claim.findMany({ where: { orgId: ctx.orgId, ownerId: ctx.userId, deletedAt: null, status: 'DRAFT' }, select: { id: true, title: true, eligibility: true } }),
  ]);
  return { today, rules, allowances, categories, open, rejected, settings, drafts };
}

type Facts = Awaited<ReturnType<typeof facts>>;

function matchCategory(question: string, f: Facts) {
  const q = question.toLowerCase();
  const byName = f.categories.find((c) => q.includes(c.name.toLowerCase()) || q.includes(c.code.toLowerCase().replace('_', ' ')));
  if (byName) return byName;
  const guess = categorizeText(question);
  if (guess.value && guess.value !== 'MISC') return f.categories.find((c) => c.code === guess.value) ?? null;
  const synonyms: Record<string, string> = { wifi: 'INTERNET', broadband: 'INTERNET', phone: 'MOBILE', laptop: 'OFFICE_EQUIPMENT', hotel: 'ACCOMMODATION', cab: 'TRANSPORT', taxi: 'TRANSPORT', lunch: 'FOOD', dinner: 'FOOD', meal: 'FOOD', flight: 'TRAVEL', course: 'EDUCATION', exam: 'CERTIFICATION', petrol: 'FUEL', km: 'MILEAGE', mileage: 'MILEAGE' };
  for (const [w, code] of Object.entries(synonyms)) if (q.includes(w)) return f.categories.find((c) => c.code === code) ?? null;
  return null;
}

function rulesAnswer(question: string, f: Facts): AssistantAnswer {
  const q = question.toLowerCase();
  const out = (answer: string, sources: AssistantAnswer['sources'] = [], grounded = true): AssistantAnswer => ({ answer, sources, grounded, engine: 'rules', suggestions: SUGGESTIONS.filter((s) => s.toLowerCase() !== q) });

  if (/reject|declin|why.*(not|was).*(approv|paid)/.test(q)) {
    if (!f.rejected.length) return out('You have no rejected claims. 🙂'.replace(' 🙂', ''), [{ label: 'All claims', link: '/app/claims' }]);
    const lines = f.rejected.map((c) => `• ${c.title} (${formatMoney(c.amount)}, ${c.category.name}) — ${c.rejectionReason ?? 'no reason recorded'}`);
    return out(`Your most recent rejected claim${f.rejected.length > 1 ? 's' : ''}:\n${lines.join('\n')}\n\nYou can create a new claim with the missing information if the reason can be fixed.`, f.rejected.slice(0, 3).map((c) => ({ label: c.number, link: `/app/claims/${c.id}` })));
  }

  if (/missing|document|need.*(add|upload)|what.*required/.test(q)) {
    const info = f.open.filter((c) => c.status === 'INFO_REQUESTED');
    const draftMissing = f.drafts
      .map((d) => ({ d, missing: ((d.eligibility as { missingDocuments?: string[] } | null)?.missingDocuments ?? []) }))
      .filter((x) => x.missing.length);
    if (!info.length && !draftMissing.length) return out('Nothing is missing right now. None of your claims are waiting for documents.', [{ label: 'My claims', link: '/app/claims' }]);
    const lines = [
      ...info.map((c) => `• ${c.title}: your reviewer asked — “${c.infoRequest}”`),
      ...draftMissing.map((x) => `• Draft “${x.d.title}”: ${x.missing.join(', ')}`),
    ];
    return out(`Here’s what’s needed:\n${lines.join('\n')}`, [...info.map((c) => ({ label: c.number, link: `/app/claims/${c.id}` })), ...draftMissing.map((x) => ({ label: x.d.title, link: `/app/claims/${x.d.id}` }))].slice(0, 4));
  }

  if (/when|paid|payment|process|pending|status|where.*(claim|money)/.test(q) && !/can i|eligible|allowed/.test(q)) {
    if (!f.open.length) return out('You have no claims in progress. Everything submitted has been paid or closed.', [{ label: 'History', link: '/app/claims' }]);
    const cycle = f.settings.paymentCycle;
    const cycleText = cycle.frequency === 'MONTHLY' ? `monthly on the ${cycle.dayOfMonth ?? 25}th` : cycle.frequency === 'WEEKLY' ? 'weekly' : 'every two weeks';
    const lines = f.open.map((c) => {
      const wait = Math.floor((Date.now() - c.statusChangedAt.getTime()) / 86_400_000);
      const when = c.expectedPaymentDate ? ` Expected payment: ${formatDateIN(isoDate(c.expectedPaymentDate))}.` : '';
      return `• ${c.title} (${formatMoney(c.approvedAmount ?? c.amount)}) — ${CLAIM_STATUS_LABELS[c.status]} for ${wait} day${wait === 1 ? '' : 's'}.${when}`;
    });
    return out(`${lines.join('\n')}\n\nYour organization pays approved reimbursements ${cycleText}. Dates are estimates until finance records the payment.`, f.open.slice(0, 4).map((c) => ({ label: c.number, link: `/app/claims/${c.id}` })));
  }

  const cat = matchCategory(question, f);
  if (cat && /can i|eligible|allowed|cover|claim my|reimburs|limit|allowance|remaining/.test(q)) {
    const rules = f.rules.filter((r) => r.categoryCode === cat.code);
    const general = f.rules.filter((r) => r.categoryCode === null);
    const allowance = f.allowances.find((a) => a.categoryCode === cat.code);
    if (rules.some((r) => r.type === 'NOT_REIMBURSABLE'))
      return out(`${cat.name} is not reimbursable under your organization’s policy.`, [{ label: 'Policy', link: '/app/policy' }]);
    const parts = [`Yes — ${cat.name} is a reimbursable category in your organization.`];
    if (rules.length) parts.push(`Category rules:\n${rules.map((r) => `• ${describeRule(r)}`).join('\n')}`);
    if (allowance?.remainingThisMonth !== null && allowance?.remainingThisMonth !== undefined) parts.push(`You have ${formatMoney(allowance.remainingThisMonth)} left this month (used ${formatMoney(allowance.usedThisMonth)}).`);
    if (allowance?.remainingThisYear !== null && allowance?.remainingThisYear !== undefined) parts.push(`You have ${formatMoney(allowance.remainingThisYear)} left this financial year.`);
    if (general.length) parts.push(`General rules that also apply:\n${general.map((r) => `• ${describeRule(r)}`).join('\n')}`);
    parts.push('Final approval is always up to your approver and finance team.');
    return out(parts.join('\n\n'), [{ label: 'Check a specific expense', link: '/app/eligibility' }, { label: 'Policy', link: '/app/policy' }]);
  }

  if (/how much|remaining|left|allowance|limit|eligible for/.test(q)) {
    if (!f.allowances.length) return out('Your organization hasn’t set monthly or annual limits, so there is no fixed allowance. Each claim is still checked against per-claim rules and approved by your manager.', [{ label: 'Policy', link: '/app/policy' }], false);
    const lines = f.allowances.filter((a) => !a.notReimbursable).map((a) => {
      const bits = [];
      if (a.remainingThisMonth !== null) bits.push(`${formatMoney(a.remainingThisMonth)} left of ${formatMoney(a.monthlyLimit)} this month`);
      if (a.remainingThisYear !== null) bits.push(`${formatMoney(a.remainingThisYear)} left of ${formatMoney(a.annualLimit)} this year`);
      if (!bits.length && a.perClaimLimit !== null) bits.push(`up to ${formatMoney(a.perClaimLimit)} per claim`);
      return `• ${a.categoryName}: ${bits.join('; ')}`;
    });
    return out(`Based on your claims so far and your organization’s limits:\n${lines.join('\n')}\n\nCategories without limits are not listed; they’re reviewed case by case.`, [{ label: 'Dashboard', link: '/app' }, { label: 'Policy', link: '/app/policy' }]);
  }

  if (cat) {
    const rules = f.rules.filter((r) => r.categoryCode === cat.code);
    return out(`${cat.name}: ${rules.length ? rules.map(describeRule).join('; ') : 'no category-specific limits are configured'}. Use the eligibility checker to test a specific amount before you spend.`, [{ label: 'Eligibility checker', link: '/app/eligibility' }]);
  }

  return out(
    'I can answer questions about your organization’s reimbursement policy and your own claims — for example limits, eligibility, missing documents, rejections and payment timing. I couldn’t match your question to one of those. Try rephrasing, or pick a suggestion below.',
    [{ label: 'Policy', link: '/app/policy' }],
    false,
  );
}

export async function askAssistant(ctx: Ctx, question: string): Promise<AssistantAnswer> {
  const f = await facts(ctx);
  const fallback = rulesAnswer(question, f);
  if (!geminiEnabled()) return fallback;
  const t0 = Date.now();
  try {
    const context = {
      today: f.today,
      employee: ctx.name,
      categories: f.categories.map((c) => c.name),
      policyRules: f.rules.map((r) => ({ category: r.categoryCode ? DEFAULT_CATEGORIES.find((d) => d.code === r.categoryCode)?.name ?? r.categoryCode : 'All categories', rule: describeRule(r) })),
      allowances: f.allowances.map((a) => ({ category: a.categoryName, remainingThisMonth: a.remainingThisMonth !== null ? formatMoney(a.remainingThisMonth) : null, remainingThisYear: a.remainingThisYear !== null ? formatMoney(a.remainingThisYear) : null })),
      openClaims: f.open.map((c) => ({ title: c.title, amount: formatMoney(c.amount), status: CLAIM_STATUS_LABELS[c.status], expectedPayment: isoDate(c.expectedPaymentDate), infoRequested: c.infoRequest })),
      rejectedClaims: f.rejected.map((c) => ({ title: c.title, amount: formatMoney(c.amount), reason: c.rejectionReason })),
      paymentCycle: f.settings.paymentCycle,
    };
    const r = await geminiGenerate({
      prompt: `You are the reimbursement policy assistant inside Reimbursify. Answer the employee's question using ONLY the JSON facts below.
If the facts do not contain the answer, say so plainly and suggest who to ask. Never invent limits, amounts or dates.
Remind them that eligibility is advisory and approvers decide when relevant. Reply in plain text under 120 words.

FACTS:
${JSON.stringify(context)}

QUESTION: ${question}`,
    });
    await prisma.aiUsage.create({ data: { orgId: ctx.orgId, userId: ctx.userId, kind: 'ASSISTANT', provider: 'gemini', success: true, durationMs: Date.now() - t0, inputTokens: r.inputTokens, outputTokens: r.outputTokens } }).catch(() => undefined);
    return { ...fallback, answer: r.text.trim(), engine: 'gemini' };
  } catch (e) {
    await prisma.aiUsage.create({ data: { orgId: ctx.orgId, userId: ctx.userId, kind: 'ASSISTANT', provider: 'gemini', success: false, durationMs: Date.now() - t0, error: (e as Error).message.slice(0, 300) } }).catch(() => undefined);
    return fallback;
  }
}

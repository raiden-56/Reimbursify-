import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import {
  addDays,
  CLAIM_STATUS_LABELS,
  daysBetween,
  monthKey,
  monthRange,
  OPEN_CLAIM_STATUSES,
  parseISODate,
  POLICY_RULE_LABELS,
  toISODate,
} from '@reimbursify/shared';
import { prisma } from '../lib/prisma.js';
import { badRequest, dateOnly, isoDate, notFound, paging, parseBody, todayISO } from '../lib/http.js';
import { orgCtx } from '../middleware/auth.js';
import { allowanceSummary, loadPolicyRules } from '../services/policy.js';
import { claimInclude, getOrgSettings, serializeClaim, submitClaim } from '../services/claims.js';
import { askAssistant } from '../services/assistant.js';
import { assertFeature } from '../lib/features.js';

export const workspaceRouter = Router();

/* ------------------------------ reference data ------------------------------ */

workspaceRouter.get('/categories', async (req, res) => {
  const ctx = orgCtx(req);
  res.json(await prisma.expenseCategory.findMany({ where: { orgId: ctx.orgId, isActive: true }, orderBy: { sortOrder: 'asc' }, select: { id: true, code: true, name: true, description: true } }));
});

workspaceRouter.get('/policy', async (req, res) => {
  const ctx = orgCtx(req);
  const [rules, categories, settings] = await Promise.all([
    loadPolicyRules(ctx.orgId),
    prisma.expenseCategory.findMany({ where: { orgId: ctx.orgId, isActive: true }, orderBy: { sortOrder: 'asc' } }),
    getOrgSettings(ctx.orgId),
  ]);
  res.json({
    general: rules.filter((r) => r.categoryCode === null).map((r) => ({ ...r, label: POLICY_RULE_LABELS[r.type].label, unit: POLICY_RULE_LABELS[r.type].unit })),
    categories: categories.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      description: c.description,
      rules: rules.filter((r) => r.categoryCode === c.code).map((r) => ({ ...r, label: POLICY_RULE_LABELS[r.type].label, unit: POLICY_RULE_LABELS[r.type].unit })),
    })),
    paymentCycle: settings.paymentCycle,
    claimDeadlineDay: settings.claimDeadlineDay,
    mileageRates: settings.mileageRates,
  });
});

/* ------------------------------ dashboard ------------------------------ */

workspaceRouter.get('/dashboard', async (req, res) => {
  const ctx = orgCtx(req);
  const today = todayISO();
  const month = /^\d{4}-\d{2}$/.test(String(req.query.month)) ? String(req.query.month) : today.slice(0, 7);
  const range = monthRange(`${month}-01`);
  const mine = { orgId: ctx.orgId, ownerId: ctx.userId, deletedAt: null } satisfies Prisma.ClaimWhereInput;
  const inMonth = { expenseDate: { gte: dateOnly(range.start), lte: dateOnly(range.end) } };
  const trendStart = parseISODate(`${month}-01`);
  trendStart.setMonth(trendStart.getMonth() - 5);

  const [monthClaims, trendClaims, open, recent, upcomingPayments, unsubmitted, notifications, allowances] = await Promise.all([
    prisma.claim.findMany({ where: { ...mine, ...inMonth, status: { not: 'CANCELLED' } }, select: { amount: true, approvedAmount: true, paidAmount: true, status: true, category: { select: { name: true } } } }),
    prisma.claim.findMany({ where: { ...mine, status: { notIn: ['CANCELLED', 'DRAFT'] }, expenseDate: { gte: trendStart, lte: dateOnly(range.end) } }, select: { amount: true, paidAmount: true, expenseDate: true } }),
    prisma.claim.aggregate({ where: { ...mine, status: { in: OPEN_CLAIM_STATUSES } }, _sum: { amount: true }, _count: true }),
    prisma.claim.findMany({ where: mine, include: claimInclude, orderBy: { updatedAt: 'desc' }, take: 6 }),
    prisma.claim.findMany({ where: { ...mine, status: { in: ['APPROVED', 'PAYMENT_PROCESSING'] } }, select: { id: true, title: true, approvedAmount: true, amount: true, expectedPaymentDate: true, status: true }, orderBy: { expectedPaymentDate: 'asc' }, take: 5 }),
    prisma.receipt.count({ where: { orgId: ctx.orgId, uploaderId: ctx.userId, deletedAt: null, status: { in: ['READY', 'NEEDS_MANUAL'] }, OR: [{ claim: null }, { claim: { status: 'DRAFT' } }] } }),
    prisma.notification.findMany({ where: { userId: ctx.userId }, orderBy: { createdAt: 'desc' }, take: 5 }),
    allowanceSummary(ctx.orgId, ctx.userId, today),
  ]);

  const submittedStatuses = ['PENDING_APPROVAL', 'INFO_REQUESTED', 'PENDING_FINANCE', 'APPROVED', 'PAYMENT_PROCESSING', 'PAYMENT_FAILED', 'REIMBURSED', 'REJECTED'];
  const approvedStatuses = ['APPROVED', 'PAYMENT_PROCESSING', 'PAYMENT_FAILED', 'REIMBURSED'];
  const sum = <T>(rows: T[], f: (r: T) => number) => rows.reduce((s, r) => s + f(r), 0);
  const byStatus = new Map<string, number>();
  const byCategory = new Map<string, number>();
  for (const c of monthClaims) {
    byStatus.set(c.status, (byStatus.get(c.status) ?? 0) + 1);
    byCategory.set(c.category.name, (byCategory.get(c.category.name) ?? 0) + c.amount);
  }
  const trend = new Map<string, { claimed: number; reimbursed: number }>();
  for (let i = 0; i < 6; i++) {
    const d = new Date(trendStart.getFullYear(), trendStart.getMonth() + i, 1);
    trend.set(toISODate(d).slice(0, 7), { claimed: 0, reimbursed: 0 });
  }
  for (const c of trendClaims) {
    const k = monthKey(isoDate(c.expenseDate)!);
    const t = trend.get(k);
    if (t) {
      t.claimed += c.amount;
      t.reimbursed += c.paidAmount ?? 0;
    }
  }

  res.json({
    month,
    summary: {
      totalExpenses: sum(monthClaims, (c) => c.amount),
      submittedAmount: sum(monthClaims.filter((c) => submittedStatuses.includes(c.status)), (c) => c.amount),
      submittedCount: monthClaims.filter((c) => submittedStatuses.includes(c.status)).length,
      approvedAmount: sum(monthClaims.filter((c) => approvedStatuses.includes(c.status)), (c) => c.approvedAmount ?? c.amount),
      reimbursedAmount: sum(monthClaims.filter((c) => c.status === 'REIMBURSED'), (c) => c.paidAmount ?? 0),
      rejectedCount: monthClaims.filter((c) => c.status === 'REJECTED').length,
      draftCount: monthClaims.filter((c) => c.status === 'DRAFT').length,
      pendingAmount: open._sum.amount ?? 0,
      pendingCount: open._count,
    },
    trend: [...trend.entries()].map(([m, v]) => ({ month: m, ...v })),
    statusDistribution: [...byStatus.entries()].map(([status, count]) => ({ status, label: CLAIM_STATUS_LABELS[status as keyof typeof CLAIM_STATUS_LABELS], count })),
    categories: [...byCategory.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount),
    recentClaims: await Promise.all(recent.map((c) => serializeClaim(c, ctx))),
    upcomingPayments: upcomingPayments.map((p) => ({ id: p.id, title: p.title, amount: p.approvedAmount ?? p.amount, expectedPaymentDate: isoDate(p.expectedPaymentDate), status: p.status })),
    unsubmittedReceipts: unsubmitted,
    notifications: notifications.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, link: n.link, readAt: n.readAt, createdAt: n.createdAt })),
    allowances,
    reminders: await remindersFor(ctx),
  });
});

/* ------------------------------ reminders / deadline tracker ------------------------------ */

export async function remindersFor(ctx: ReturnType<typeof orgCtx>) {
  const today = todayISO();
  const { claimDeadlineDay, approvalSlaDays } = await getOrgSettings(ctx.orgId);
  const out: { id: string; kind: string; title: string; detail: string; link: string; severity: 'info' | 'warning' | 'critical'; dueDate?: string | null }[] = [];

  const [drafts, infoReq, unsubmitted, recurring, rules] = await Promise.all([
    prisma.claim.findMany({ where: { orgId: ctx.orgId, ownerId: ctx.userId, status: 'DRAFT', deletedAt: null }, select: { id: true, title: true, createdAt: true, expenseDate: true } }),
    prisma.claim.findMany({ where: { orgId: ctx.orgId, ownerId: ctx.userId, status: 'INFO_REQUESTED', deletedAt: null }, select: { id: true, title: true, infoRequest: true, statusChangedAt: true } }),
    prisma.receipt.count({ where: { orgId: ctx.orgId, uploaderId: ctx.userId, deletedAt: null, status: { in: ['READY', 'NEEDS_MANUAL'] }, claim: null } }),
    prisma.recurringExpense.findMany({ where: { orgId: ctx.orgId, userId: ctx.userId, isActive: true, nextDueDate: { lte: dateOnly(addDays(today, 3)) } } }),
    loadPolicyRules(ctx.orgId),
  ]);
  const windowDays = rules.find((r) => r.type === 'SUBMISSION_WINDOW_DAYS' && r.categoryCode === null)?.value ?? null;

  for (const i of infoReq)
    out.push({ id: `info-${i.id}`, kind: 'INFO_REQUESTED', title: `Add information to “${i.title}”`, detail: i.infoRequest ?? 'Your reviewer needs more information.', link: `/app/claims/${i.id}`, severity: 'critical' });
  for (const d of drafts) {
    const age = daysBetween(isoDate(d.expenseDate)!, today);
    const left = windowDays !== null ? windowDays - age : null;
    out.push({
      id: `draft-${d.id}`,
      kind: 'DRAFT',
      title: `Submit draft “${d.title}”`,
      detail: left !== null ? (left < 0 ? `Expense is ${age} days old — outside the ${windowDays}-day window.` : `${left} day${left === 1 ? '' : 's'} left in the submission window.`) : 'Draft waiting to be submitted.',
      link: `/app/claims/${d.id}`,
      severity: left !== null && left <= 7 ? 'warning' : 'info',
      dueDate: left !== null ? addDays(isoDate(d.expenseDate)!, windowDays!) : null,
    });
  }
  if (unsubmitted)
    out.push({ id: 'receipts', kind: 'UNSUBMITTED_RECEIPTS', title: `${unsubmitted} scanned receipt${unsubmitted > 1 ? 's' : ''} not claimed yet`, detail: 'Turn them into claims before the deadline.', link: '/app/vault?status=unsubmitted', severity: 'info' });
  const deadline = `${today.slice(0, 8)}${String(claimDeadlineDay).padStart(2, '0')}`;
  const toDeadline = daysBetween(today, deadline);
  if (toDeadline >= 0 && toDeadline <= 5 && (drafts.length || unsubmitted))
    out.push({ id: 'deadline', kind: 'DEADLINE', title: `Monthly claim cut-off in ${toDeadline} day${toDeadline === 1 ? '' : 's'}`, detail: `Claims submitted after the ${claimDeadlineDay}th move to next month’s payment cycle.`, link: '/app/claims?status=DRAFT', severity: toDeadline <= 2 ? 'warning' : 'info', dueDate: deadline });
  for (const r of recurring)
    out.push({ id: `rec-${r.id}`, kind: 'RECURRING', title: `${r.title} is due`, detail: 'A new claim period has started. Review and submit when you have the bill.', link: `/app/recurring?prepare=${r.id}`, severity: 'info', dueDate: isoDate(r.nextDueDate) });

  if (ctx.roles.includes('MANAGER') || ctx.roles.includes('ORG_ADMIN')) {
    const pending = await prisma.claim.findMany({ where: { orgId: ctx.orgId, status: 'PENDING_APPROVAL', currentApproverId: ctx.memberId, deletedAt: null }, select: { statusChangedAt: true } });
    if (pending.length) {
      const oldest = Math.max(...pending.map((p) => Math.floor((Date.now() - p.statusChangedAt.getTime()) / 86_400_000)));
      out.push({ id: 'approvals', kind: 'APPROVALS', title: `${pending.length} claim${pending.length > 1 ? 's' : ''} waiting for your approval`, detail: `Oldest has waited ${oldest} day${oldest === 1 ? '' : 's'} (target: ${approvalSlaDays}).`, link: '/app/approvals', severity: oldest > approvalSlaDays ? 'warning' : 'info' });
    }
  }
  if (ctx.roles.includes('FINANCE')) {
    const [verify, unpaid, failed] = await Promise.all([
      prisma.claim.count({ where: { orgId: ctx.orgId, status: 'PENDING_FINANCE', deletedAt: null } }),
      prisma.claim.count({ where: { orgId: ctx.orgId, status: 'APPROVED', deletedAt: null, expectedPaymentDate: { lt: dateOnly(today) } } }),
      prisma.claim.count({ where: { orgId: ctx.orgId, status: 'PAYMENT_FAILED', deletedAt: null } }),
    ]);
    if (verify) out.push({ id: 'fin-verify', kind: 'FINANCE', title: `${verify} claim${verify > 1 ? 's' : ''} awaiting finance verification`, detail: 'Verify and schedule them for the next payment run.', link: '/app/finance/queue', severity: 'info' });
    if (unpaid) out.push({ id: 'fin-overdue', kind: 'FINANCE', title: `${unpaid} approved claim${unpaid > 1 ? 's are' : ' is'} past the expected payment date`, detail: 'Record the payment or update the employee.', link: '/app/finance/payments', severity: 'warning' });
    if (failed) out.push({ id: 'fin-failed', kind: 'FINANCE', title: `${failed} failed payment${failed > 1 ? 's' : ''} need a retry`, detail: 'Check bank details and retry.', link: '/app/finance/failed', severity: 'critical' });
  }
  const order = { critical: 0, warning: 1, info: 2 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}

workspaceRouter.get('/reminders', async (req, res) => {
  res.json(await remindersFor(orgCtx(req)));
});

/* ------------------------------ personal analytics ------------------------------ */

workspaceRouter.get('/analytics', async (req, res) => {
  const ctx = orgCtx(req);
  const months = Math.min(24, Math.max(3, Number(req.query.months) || 12));
  const start = new Date();
  start.setMonth(start.getMonth() - (months - 1), 1);
  const claims = await prisma.claim.findMany({
    where: { orgId: ctx.orgId, ownerId: ctx.userId, deletedAt: null, status: { notIn: ['DRAFT', 'CANCELLED'] }, expenseDate: { gte: start } },
    select: { amount: true, approvedAmount: true, paidAmount: true, status: true, merchant: true, expenseDate: true, rejectionReason: true, title: true, id: true, category: { select: { name: true } }, eligibilityStatus: true },
  });
  const trend = new Map<string, { claimed: number; approved: number; reimbursed: number }>();
  for (let i = 0; i < months; i++) trend.set(toISODate(new Date(start.getFullYear(), start.getMonth() + i, 1)).slice(0, 7), { claimed: 0, approved: 0, reimbursed: 0 });
  const cats = new Map<string, number>();
  const merchants = new Map<string, { count: number; amount: number }>();
  for (const c of claims) {
    const t = trend.get(monthKey(isoDate(c.expenseDate)!));
    if (t) {
      t.claimed += c.amount;
      if (['APPROVED', 'PAYMENT_PROCESSING', 'PAYMENT_FAILED', 'REIMBURSED'].includes(c.status)) t.approved += c.approvedAmount ?? c.amount;
      t.reimbursed += c.paidAmount ?? 0;
    }
    cats.set(c.category.name, (cats.get(c.category.name) ?? 0) + c.amount);
    if (c.merchant) {
      const m = merchants.get(c.merchant) ?? { count: 0, amount: 0 };
      m.count++;
      m.amount += c.amount;
      merchants.set(c.merchant, m);
    }
  }
  const rejected = claims.filter((c) => c.status === 'REJECTED');
  const partial = claims.filter((c) => c.approvedAmount !== null && c.approvedAmount < c.amount && c.status !== 'REJECTED');
  res.json({
    totals: {
      claimed: claims.reduce((s, c) => s + c.amount, 0),
      reimbursed: claims.reduce((s, c) => s + (c.paidAmount ?? 0), 0),
      outstanding: claims.filter((c) => OPEN_CLAIM_STATUSES.includes(c.status)).reduce((s, c) => s + (c.approvedAmount ?? c.amount), 0),
      rejected: rejected.reduce((s, c) => s + c.amount, 0),
      notApproved: partial.reduce((s, c) => s + (c.amount - (c.approvedAmount ?? c.amount)), 0),
      count: claims.length,
    },
    trend: [...trend.entries()].map(([month, v]) => ({ month, ...v })),
    categories: [...cats.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount),
    merchants: [...merchants.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.count - a.count || b.amount - a.amount).slice(0, 8),
    rejections: rejected.map((r) => ({ id: r.id, title: r.title, amount: r.amount, category: r.category.name, reason: r.rejectionReason })),
    partials: partial.map((r) => ({ id: r.id, title: r.title, amount: r.amount, approvedAmount: r.approvedAmount })),
  });
});

/* ------------------------------ notifications ------------------------------ */

workspaceRouter.get('/notifications', async (req, res) => {
  const { skip, take, page, pageSize } = paging(req.query, 50);
  const where: Prisma.NotificationWhereInput = { userId: req.auth!.userId, ...(req.query.unread === '1' ? { readAt: null } : {}) };
  const [items, total, unread] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId: req.auth!.userId, readAt: null } }),
  ]);
  res.json({ items, total, page, pageSize, unread });
});

workspaceRouter.post('/notifications/read', async (req, res) => {
  const { ids } = parseBody(z.object({ ids: z.array(z.string()).optional() }), req.body ?? {});
  await prisma.notification.updateMany({ where: { userId: req.auth!.userId, readAt: null, ...(ids ? { id: { in: ids } } : {}) }, data: { readAt: new Date() } });
  res.json({ ok: true });
});

/* ------------------------------ expense reports ------------------------------ */

workspaceRouter.get('/reports', async (req, res) => {
  const ctx = orgCtx(req);
  const reports = await prisma.expenseReport.findMany({ where: { orgId: ctx.orgId, ownerId: ctx.userId, deletedAt: null }, include: { claims: { where: { deletedAt: null }, select: { amount: true, status: true, approvedAmount: true, paidAmount: true } } }, orderBy: { updatedAt: 'desc' } });
  res.json(
    reports.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      claimCount: r.claims.length,
      total: r.claims.reduce((s, c) => s + c.amount, 0),
      reimbursed: r.claims.reduce((s, c) => s + (c.paidAmount ?? 0), 0),
      draftCount: r.claims.filter((c) => c.status === 'DRAFT').length,
      statuses: [...new Set(r.claims.map((c) => c.status))],
    })),
  );
});

workspaceRouter.post('/reports', async (req, res) => {
  const ctx = orgCtx(req);
  const body = parseBody(z.object({ title: z.string().trim().min(3).max(120), description: z.string().trim().max(500).optional(), claimIds: z.array(z.string()).optional() }), req.body);
  const r = await prisma.expenseReport.create({ data: { orgId: ctx.orgId, ownerId: ctx.userId, title: body.title, description: body.description } });
  if (body.claimIds?.length) await prisma.claim.updateMany({ where: { id: { in: body.claimIds }, orgId: ctx.orgId, ownerId: ctx.userId }, data: { reportId: r.id } });
  res.status(201).json({ id: r.id });
});

async function ownReport(ctx: ReturnType<typeof orgCtx>, id: string) {
  const r = await prisma.expenseReport.findFirst({ where: { id, orgId: ctx.orgId, ownerId: ctx.userId, deletedAt: null } });
  if (!r) throw notFound('Expense report');
  return r;
}

workspaceRouter.get('/reports/:id', async (req, res) => {
  const ctx = orgCtx(req);
  const r = await ownReport(ctx, req.params.id);
  const claims = await prisma.claim.findMany({ where: { reportId: r.id, deletedAt: null }, include: claimInclude, orderBy: { expenseDate: 'asc' } });
  res.json({ ...r, claims: await Promise.all(claims.map((c) => serializeClaim(c, ctx))) });
});

workspaceRouter.patch('/reports/:id', async (req, res) => {
  const ctx = orgCtx(req);
  const r = await ownReport(ctx, req.params.id);
  const body = parseBody(z.object({ title: z.string().trim().min(3).max(120).optional(), description: z.string().trim().max(500).optional(), addClaimIds: z.array(z.string()).optional(), removeClaimIds: z.array(z.string()).optional() }), req.body);
  await prisma.$transaction([
    prisma.expenseReport.update({ where: { id: r.id }, data: { title: body.title, description: body.description } }),
    prisma.claim.updateMany({ where: { id: { in: body.addClaimIds ?? [] }, orgId: ctx.orgId, ownerId: ctx.userId }, data: { reportId: r.id } }),
    prisma.claim.updateMany({ where: { id: { in: body.removeClaimIds ?? [] }, reportId: r.id }, data: { reportId: null } }),
  ]);
  res.json({ ok: true });
});

workspaceRouter.post('/reports/:id/submit', async (req, res) => {
  const ctx = orgCtx(req);
  const r = await ownReport(ctx, req.params.id);
  const drafts = await prisma.claim.findMany({ where: { reportId: r.id, status: 'DRAFT', deletedAt: null }, select: { id: true, title: true } });
  if (!drafts.length) throw badRequest('There are no draft claims in this report to submit.');
  const results: { id: string; title: string; ok: boolean; error?: string }[] = [];
  for (const d of drafts) {
    try {
      await submitClaim(d.id, ctx);
      results.push({ ...d, ok: true });
    } catch (e) {
      results.push({ ...d, ok: false, error: (e as Error).message });
    }
  }
  res.json({ results });
});

workspaceRouter.delete('/reports/:id', async (req, res) => {
  const ctx = orgCtx(req);
  const r = await ownReport(ctx, req.params.id);
  await prisma.$transaction([prisma.claim.updateMany({ where: { reportId: r.id }, data: { reportId: null } }), prisma.expenseReport.update({ where: { id: r.id }, data: { deletedAt: new Date() } })]);
  res.status(204).end();
});

/* ------------------------------ recurring expenses ------------------------------ */

const recurringSchema = z.object({
  title: z.string().trim().min(3).max(120),
  categoryId: z.string(),
  merchant: z.string().trim().max(120).optional().nullable(),
  expectedAmount: z.number().int().positive(),
  frequency: z.enum(['MONTHLY', 'QUARTERLY', 'YEARLY']),
  dayOfMonth: z.number().int().min(1).max(28),
  isActive: z.boolean().default(true),
});

function nextDue(from: string, dayOfMonth: number, frequency: 'MONTHLY' | 'QUARTERLY' | 'YEARLY', inclusive = true) {
  const d = parseISODate(from);
  let candidate = new Date(d.getFullYear(), d.getMonth(), dayOfMonth);
  const step = frequency === 'MONTHLY' ? 1 : frequency === 'QUARTERLY' ? 3 : 12;
  while (inclusive ? candidate < d : candidate <= d) candidate = new Date(candidate.getFullYear(), candidate.getMonth() + step, dayOfMonth);
  return toISODate(candidate);
}

workspaceRouter.get('/recurring', async (req, res) => {
  const ctx = orgCtx(req);
  const rows = await prisma.recurringExpense.findMany({ where: { orgId: ctx.orgId, userId: ctx.userId }, include: { category: { select: { id: true, name: true } } }, orderBy: { nextDueDate: 'asc' } });
  res.json(rows.map((r) => ({ ...r, nextDueDate: isoDate(r.nextDueDate), lastNotifiedOn: isoDate(r.lastNotifiedOn), isDue: isoDate(r.nextDueDate)! <= todayISO() })));
});

workspaceRouter.post('/recurring', async (req, res) => {
  const ctx = orgCtx(req);
  await assertFeature('recurringExpenses');
  const body = parseBody(recurringSchema, req.body);
  const cat = await prisma.expenseCategory.findFirst({ where: { id: body.categoryId, orgId: ctx.orgId } });
  if (!cat) throw badRequest('Choose a valid category.');
  const r = await prisma.recurringExpense.create({ data: { ...body, orgId: ctx.orgId, userId: ctx.userId, nextDueDate: dateOnly(nextDue(todayISO(), body.dayOfMonth, body.frequency)) } });
  res.status(201).json({ id: r.id });
});

workspaceRouter.put('/recurring/:id', async (req, res) => {
  const ctx = orgCtx(req);
  const r = await prisma.recurringExpense.findFirst({ where: { id: req.params.id, orgId: ctx.orgId, userId: ctx.userId } });
  if (!r) throw notFound('Recurring expense');
  const body = parseBody(recurringSchema, req.body);
  await prisma.recurringExpense.update({ where: { id: r.id }, data: { ...body, nextDueDate: body.dayOfMonth !== r.dayOfMonth || body.frequency !== r.frequency ? dateOnly(nextDue(todayISO(), body.dayOfMonth, body.frequency)) : undefined } });
  res.json({ ok: true });
});

workspaceRouter.delete('/recurring/:id', async (req, res) => {
  const ctx = orgCtx(req);
  const r = await prisma.recurringExpense.findFirst({ where: { id: req.params.id, orgId: ctx.orgId, userId: ctx.userId } });
  if (!r) throw notFound('Recurring expense');
  await prisma.recurringExpense.delete({ where: { id: r.id } });
  res.status(204).end();
});

/** Marks the current period as handled after the user created (not submitted) a claim for it. */
workspaceRouter.post('/recurring/:id/claimed', async (req, res) => {
  const ctx = orgCtx(req);
  const { claimId } = parseBody(z.object({ claimId: z.string() }), req.body);
  const r = await prisma.recurringExpense.findFirst({ where: { id: req.params.id, orgId: ctx.orgId, userId: ctx.userId } });
  if (!r) throw notFound('Recurring expense');
  const claim = await prisma.claim.findFirst({ where: { id: claimId, ownerId: ctx.userId, orgId: ctx.orgId } });
  if (!claim) throw notFound('Claim');
  await prisma.recurringExpense.update({ where: { id: r.id }, data: { lastClaimId: claim.id, nextDueDate: dateOnly(nextDue(isoDate(r.nextDueDate)!, r.dayOfMonth, r.frequency, false)) } });
  res.json({ ok: true });
});

/* ------------------------------ assistant ------------------------------ */

workspaceRouter.post('/assistant', async (req, res) => {
  const ctx = orgCtx(req);
  await assertFeature('assistant');
  const { question } = parseBody(z.object({ question: z.string().trim().min(2).max(500) }), req.body);
  res.json(await askAssistant(ctx, question));
});

/* ------------------------------ support ------------------------------ */

workspaceRouter.get('/support', async (req, res) => {
  const rows = await prisma.supportTicket.findMany({ where: { requesterId: req.auth!.userId }, orderBy: { createdAt: 'desc' } });
  res.json(rows);
});

workspaceRouter.post('/support', async (req, res) => {
  const body = parseBody(z.object({ subject: z.string().trim().min(4).max(140), body: z.string().trim().min(10).max(4000), priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM') }), req.body);
  const t = await prisma.supportTicket.create({ data: { ...body, requesterId: req.auth!.userId, orgId: req.auth!.orgId } });
  res.status(201).json({ id: t.id });
});


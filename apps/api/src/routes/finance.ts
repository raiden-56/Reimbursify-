import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { approvalDecisionSchema, monthKey, recordPaymentSchema } from '@reimbursify/shared';
import { prisma } from '../lib/prisma.js';
import { badRequest, dateOnly, isoDate, notFound, paging, parseBody, str, todayISO } from '../lib/http.js';
import { assertAllowedFile, safeFilename, upload } from '../lib/files.js';
import { newFileKey, storage } from '../lib/storage.js';
import { audit } from '../lib/audit.js';
import { orgCtx, requirePermission } from '../middleware/auth.js';
import { claimInclude, financeVerify, recordPayment, rejectClaim, requestInfo, serializeClaim, settlePayment } from '../services/claims.js';

export const financeRouter = Router();
financeRouter.use(requirePermission('finance:process'));

const STAGES: Record<string, Prisma.ClaimWhereInput['status']> = {
  verify: 'PENDING_FINANCE',
  payable: 'APPROVED',
  processing: 'PAYMENT_PROCESSING',
  failed: 'PAYMENT_FAILED',
  paid: 'REIMBURSED',
};

financeRouter.get('/queue', async (req, res) => {
  const ctx = orgCtx(req);
  const stage = str(req.query.stage) ?? 'verify';
  if (!STAGES[stage]) throw badRequest('Unknown stage');
  const { skip, take, page, pageSize } = paging(req.query);
  const q = str(req.query.q);
  const dept = str(req.query.departmentId);
  const where: Prisma.ClaimWhereInput = {
    orgId: ctx.orgId,
    deletedAt: null,
    status: STAGES[stage],
    ...(dept ? { departmentId: dept } : {}),
    ...(req.query.duplicates === '1' ? { AND: [{ NOT: { duplicateMatches: { equals: Prisma.DbNull } } }, { NOT: { duplicateMatches: { equals: [] } } }] } : {}),
    ...(q ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { number: { contains: q, mode: 'insensitive' } }, { owner: { name: { contains: q, mode: 'insensitive' } } }, { merchant: { contains: q, mode: 'insensitive' } }] } : {}),
  };
  const sort = str(req.query.sort);
  const dir = req.query.dir === 'desc' ? 'desc' : 'asc';
  const orderBy: Prisma.ClaimOrderByWithRelationInput = sort === 'amount' ? { amount: dir } : sort === 'owner' ? { owner: { name: dir } } : { statusChangedAt: dir };
  const [rows, total, sum] = await Promise.all([
    prisma.claim.findMany({ where, include: claimInclude, orderBy, skip, take }),
    prisma.claim.count({ where }),
    prisma.claim.aggregate({ where, _sum: { approvedAmount: true, amount: true } }),
  ]);
  // Bank details are summarised (last 4 digits + IFSC) — never the full number.
  const owners = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.ownerId) } }, select: { id: true, bankAccountLast4: true, bankIfsc: true, upiId: true } });
  res.json({
    items: await Promise.all(
      rows.map(async (r) => {
        const o = owners.find((x) => x.id === r.ownerId);
        return { ...(await serializeClaim(r, ctx)), payee: o ? { accountLast4: o.bankAccountLast4, ifsc: o.bankIfsc, upiId: o.upiId } : null };
      }),
    ),
    total,
    page,
    pageSize,
    totalAmount: sum._sum.approvedAmount ?? sum._sum.amount ?? 0,
  });
});

financeRouter.post('/claims/:id/decision', async (req, res) => {
  const ctx = orgCtx(req);
  const body = parseBody(approvalDecisionSchema, req.body);
  if (body.decision === 'APPROVE') await financeVerify(req.params.id, ctx, { approvedAmount: body.approvedAmount, comment: body.comment });
  if (body.decision === 'REJECT') await rejectClaim(req.params.id, ctx, body.reason);
  if (body.decision === 'REQUEST_INFO') await requestInfo(req.params.id, ctx, body.reason);
  await audit(req, { action: `finance.${body.decision.toLowerCase()}`, entityType: 'Claim', entityId: req.params.id, data: body as Prisma.InputJsonValue });
  const full = await prisma.claim.findUniqueOrThrow({ where: { id: req.params.id }, include: claimInclude });
  res.json(await serializeClaim(full, ctx, { detail: true }));
});

financeRouter.post('/payments', async (req, res) => {
  const ctx = orgCtx(req);
  const body = parseBody(recordPaymentSchema, req.body);
  const p = await recordPayment(ctx, body);
  await audit(req, { action: 'payment.recorded', entityType: 'Payment', entityId: p.id, data: { ...body, amount: p.amount } });
  res.status(201).json({ id: p.id, number: p.number });
});

financeRouter.post('/payments/:id/settle', async (req, res) => {
  const ctx = orgCtx(req);
  const body = parseBody(z.object({ status: z.enum(['SUCCEEDED', 'FAILED']), reference: z.string().trim().min(4).max(40).optional(), failureReason: z.string().trim().max(500).optional() }), req.body);
  await settlePayment(ctx, req.params.id, body);
  await audit(req, { action: `payment.${body.status.toLowerCase()}`, entityType: 'Payment', entityId: req.params.id, data: body });
  res.json({ ok: true });
});

financeRouter.post('/payments/:id/proof', upload.single('file'), async (req, res) => {
  const ctx = orgCtx(req);
  const p = await prisma.payment.findFirst({ where: { id: String(req.params.id), orgId: ctx.orgId } });
  if (!p) throw notFound('Payment');
  if (!req.file) throw badRequest('Choose a file.');
  const t = assertAllowedFile(req.file);
  const key = newFileKey(ctx.orgId, 'payments', t.ext);
  await storage.put(key, req.file.buffer);
  await prisma.payment.update({ where: { id: p.id }, data: { proofFileKey: key, proofName: safeFilename(req.file.originalname), proofMime: t.mime } });
  await audit(req, { action: 'payment.proof_uploaded', entityType: 'Payment', entityId: p.id });
  res.json({ ok: true });
});

financeRouter.get('/payments/:id/proof', async (req, res) => {
  const ctx = orgCtx(req);
  const p = await prisma.payment.findFirst({ where: { id: req.params.id, orgId: ctx.orgId } });
  if (!p?.proofFileKey) throw notFound('Payment proof');
  res.setHeader('content-type', p.proofMime ?? 'application/octet-stream');
  res.setHeader('cache-control', 'private, no-store');
  res.setHeader('content-disposition', `inline; filename="${p.proofName}"`);
  res.send(await storage.get(p.proofFileKey));
});

financeRouter.get('/payments', async (req, res) => {
  const ctx = orgCtx(req);
  const { skip, take, page, pageSize } = paging(req.query);
  const status = str(req.query.status);
  const reconciled = str(req.query.reconciled);
  const q = str(req.query.q);
  const where: Prisma.PaymentWhereInput = {
    orgId: ctx.orgId,
    ...(status ? { status: status as Prisma.EnumPaymentStatusFilter['equals'] } : {}),
    ...(reconciled ? { reconciled: reconciled === '1' } : {}),
    ...(q ? { OR: [{ reference: { contains: q, mode: 'insensitive' } }, { number: { contains: q, mode: 'insensitive' } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.payment.findMany({
      where,
      include: { recordedBy: { select: { name: true } }, items: { include: { claim: { select: { id: true, number: true, title: true, owner: { select: { name: true } } } } } }, transactions: { orderBy: { createdAt: 'asc' } } },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
    prisma.payment.count({ where }),
  ]);
  res.json({
    items: rows.map((p) => ({
      id: p.id,
      number: p.number,
      method: p.method,
      reference: p.reference,
      paidOn: isoDate(p.paidOn),
      amount: p.amount,
      status: p.status,
      failureReason: p.failureReason,
      notes: p.notes,
      hasProof: !!p.proofFileKey,
      reconciled: p.reconciled,
      reconciledAt: p.reconciledAt?.toISOString() ?? null,
      recordedBy: p.recordedBy.name,
      createdAt: p.createdAt.toISOString(),
      claims: p.items.map((i) => ({ id: i.claim.id, number: i.claim.number, title: i.claim.title, owner: i.claim.owner.name, amount: i.amount })),
      transactions: p.transactions.map((t) => ({ status: t.status, reference: t.reference, message: t.message, createdAt: t.createdAt.toISOString() })),
    })),
    total,
    page,
    pageSize,
  });
});

financeRouter.post('/payments/:id/reconcile', async (req, res) => {
  const ctx = orgCtx(req);
  const { reconciled } = parseBody(z.object({ reconciled: z.boolean() }), req.body);
  const p = await prisma.payment.findFirst({ where: { id: req.params.id, orgId: ctx.orgId } });
  if (!p) throw notFound('Payment');
  if (p.status !== 'SUCCEEDED' && reconciled) throw badRequest('Only successful payments can be reconciled.');
  await prisma.payment.update({ where: { id: p.id }, data: { reconciled, reconciledAt: reconciled ? new Date() : null, reconciledById: reconciled ? ctx.userId : null } });
  await audit(req, { action: reconciled ? 'payment.reconciled' : 'payment.unreconciled', entityType: 'Payment', entityId: p.id });
  res.json({ ok: true });
});

financeRouter.get('/dashboard', async (req, res) => {
  const ctx = orgCtx(req);
  const today = todayISO();
  const yearAgo = new Date();
  yearAgo.setMonth(yearAgo.getMonth() - 11, 1);
  const [byStatus, payments, unreconciled, deptRows, duplicates, depts] = await Promise.all([
    prisma.claim.groupBy({ by: ['status'], where: { orgId: ctx.orgId, deletedAt: null }, _sum: { amount: true, approvedAmount: true }, _count: true }),
    prisma.payment.findMany({ where: { orgId: ctx.orgId, status: 'SUCCEEDED', paidOn: { gte: yearAgo } }, select: { paidOn: true, amount: true } }),
    prisma.payment.aggregate({ where: { orgId: ctx.orgId, status: 'SUCCEEDED', reconciled: false }, _count: true, _sum: { amount: true } }),
    prisma.claim.groupBy({ by: ['departmentId'], where: { orgId: ctx.orgId, deletedAt: null, status: { notIn: ['DRAFT', 'CANCELLED', 'REJECTED'] }, expenseDate: { gte: dateOnly(`${today.slice(0, 7)}-01`) } }, _sum: { amount: true } }),
    prisma.claim.count({ where: { orgId: ctx.orgId, deletedAt: null, status: { in: ['PENDING_APPROVAL', 'PENDING_FINANCE', 'APPROVED'] }, AND: [{ NOT: { duplicateMatches: { equals: Prisma.DbNull } } }, { NOT: { duplicateMatches: { equals: [] } } }] } }),
    prisma.department.findMany({ where: { orgId: ctx.orgId, deletedAt: null }, select: { id: true, name: true, monthlyBudget: true } }),
  ]);
  const s = (st: string) => byStatus.find((b) => b.status === st);
  const owed = (st: string) => s(st)?._sum.approvedAmount ?? s(st)?._sum.amount ?? 0;
  const monthly = new Map<string, number>();
  for (const p of payments) monthly.set(monthKey(isoDate(p.paidOn)!), (monthly.get(monthKey(isoDate(p.paidOn)!)) ?? 0) + p.amount);
  res.json({
    pendingVerification: { count: s('PENDING_FINANCE')?._count ?? 0, amount: owed('PENDING_FINANCE') },
    approvedUnpaid: { count: s('APPROVED')?._count ?? 0, amount: owed('APPROVED') },
    processing: { count: s('PAYMENT_PROCESSING')?._count ?? 0, amount: owed('PAYMENT_PROCESSING') },
    failed: { count: s('PAYMENT_FAILED')?._count ?? 0, amount: owed('PAYMENT_FAILED') },
    liability: owed('PENDING_FINANCE') + owed('APPROVED') + owed('PAYMENT_PROCESSING') + owed('PAYMENT_FAILED') + (s('PENDING_APPROVAL')?._sum.amount ?? 0),
    paidThisMonth: monthly.get(today.slice(0, 7)) ?? 0,
    unreconciled: { count: unreconciled._count, amount: unreconciled._sum.amount ?? 0 },
    duplicatesFlagged: duplicates,
    monthlyPaid: [...monthly.entries()].sort().map(([month, amount]) => ({ month, amount })),
    departments: depts
      .map((d) => ({ id: d.id, name: d.name, budget: d.monthlyBudget, spent: deptRows.find((r) => r.departmentId === d.id)?._sum.amount ?? 0 }))
      .concat(deptRows.some((r) => !r.departmentId) ? [{ id: 'none', name: 'No department', budget: null, spent: deptRows.find((r) => !r.departmentId)?._sum.amount ?? 0 }] : [])
      .sort((a, b) => b.spent - a.spent),
  });
});

import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { approvalDecisionSchema, monthKey, monthRange, OPEN_CLAIM_STATUSES } from '@reimbursify/shared';
import { prisma } from '../lib/prisma.js';
import { badRequest, dateOnly, forbidden, isoDate, notFound, paging, parseBody, str, todayISO } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { orgCtx, requirePermission } from '../middleware/auth.js';
import { assertFeature } from '../lib/features.js';
import { activeDelegatorsFor, approveClaim, claimInclude, getOrgSettings, rejectClaim, requestInfo, serializeClaim } from '../services/claims.js';

export const approvalsRouter = Router();
approvalsRouter.use(requirePermission('approvals:act', 'team:view'));

/** All member ids in the actor's reporting line (direct and indirect reports). */
export async function reportingLine(orgId: string, memberId: string): Promise<string[]> {
  const all = await prisma.organizationMember.findMany({ where: { orgId }, select: { id: true, managerId: true } });
  const out: string[] = [];
  const queue = [memberId];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const m of all) if (m.managerId === cur && !out.includes(m.id) && m.id !== memberId) {
      out.push(m.id);
      queue.push(m.id);
    }
  }
  return out;
}

async function pendingWhere(ctx: ReturnType<typeof orgCtx>): Promise<Prisma.ClaimWhereInput> {
  const delegators = await activeDelegatorsFor(ctx.memberId, ctx.orgId);
  return {
    orgId: ctx.orgId,
    deletedAt: null,
    status: 'PENDING_APPROVAL',
    ownerId: { not: ctx.userId },
    OR: [{ currentApproverId: { in: [ctx.memberId, ...delegators] } }, ...(ctx.roles.length ? [{ currentApproverRole: { in: ctx.roles } }] : [])],
  };
}

approvalsRouter.get('/pending', async (req, res) => {
  const ctx = orgCtx(req);
  const { skip, take, page, pageSize } = paging(req.query);
  const q = str(req.query.q);
  const where: Prisma.ClaimWhereInput = {
    ...(await pendingWhere(ctx)),
    ...(q ? { AND: [{ OR: [{ title: { contains: q, mode: 'insensitive' } }, { merchant: { contains: q, mode: 'insensitive' } }, { owner: { name: { contains: q, mode: 'insensitive' } } }, { number: { contains: q, mode: 'insensitive' } }] }] } : {}),
    ...(req.query.flagged === '1' ? { eligibilityStatus: { in: ['LIKELY_NOT_ELIGIBLE', 'ELIGIBLE_WITH_LIMITATIONS', 'NEEDS_INFO', 'REQUIRES_MANAGER_APPROVAL'] } } : {}),
  };
  const sort = str(req.query.sort);
  const dir = req.query.dir === 'desc' ? 'desc' : 'asc';
  const orderBy: Prisma.ClaimOrderByWithRelationInput = sort === 'amount' ? { amount: dir } : sort === 'expenseDate' ? { expenseDate: dir } : { statusChangedAt: dir };
  const [rows, total] = await Promise.all([prisma.claim.findMany({ where, include: claimInclude, orderBy, skip, take }), prisma.claim.count({ where })]);
  const delegators = await activeDelegatorsFor(ctx.memberId, ctx.orgId);
  res.json({
    items: await Promise.all(rows.map(async (r) => ({ ...(await serializeClaim(r, ctx)), viaDelegation: !!r.currentApproverId && delegators.includes(r.currentApproverId) }))),
    total,
    page,
    pageSize,
  });
});

approvalsRouter.get('/history', async (req, res) => {
  const ctx = orgCtx(req);
  const { skip, take, page, pageSize } = paging(req.query);
  const where: Prisma.ClaimApprovalWhereInput = { approverId: ctx.userId, claim: { orgId: ctx.orgId } };
  const [rows, total] = await Promise.all([
    prisma.claimApproval.findMany({ where, include: { claim: { select: { id: true, number: true, title: true, amount: true, status: true, owner: { select: { name: true } } } } }, orderBy: { createdAt: 'desc' }, skip, take }),
    prisma.claimApproval.count({ where }),
  ]);
  res.json({
    items: rows.map((r) => ({ id: r.id, decision: r.decision, amount: r.amount, comment: r.comment, delegated: !!r.onBehalfOfId, stepName: r.stepName, createdAt: r.createdAt.toISOString(), claim: r.claim })),
    total,
    page,
    pageSize,
  });
});

approvalsRouter.post('/:id/decision', async (req, res) => {
  const ctx = orgCtx(req);
  const body = parseBody(approvalDecisionSchema, req.body);
  if (body.decision === 'APPROVE') await approveClaim(req.params.id, ctx, { approvedAmount: body.approvedAmount, comment: body.comment });
  if (body.decision === 'REJECT') await rejectClaim(req.params.id, ctx, body.reason);
  if (body.decision === 'REQUEST_INFO') await requestInfo(req.params.id, ctx, body.reason);
  await audit(req, { action: `approval.${body.decision.toLowerCase()}`, entityType: 'Claim', entityId: req.params.id, data: body as Prisma.InputJsonValue });
  const full = await prisma.claim.findUniqueOrThrow({ where: { id: req.params.id }, include: claimInclude });
  res.json(await serializeClaim(full, ctx, { detail: true }));
});

approvalsRouter.post('/bulk-approve', async (req, res) => {
  const ctx = orgCtx(req);
  await assertFeature('bulkApprovals');
  const { claimIds } = parseBody(z.object({ claimIds: z.array(z.string()).min(1).max(50) }), req.body);
  const results: { id: string; ok: boolean; error?: string }[] = [];
  for (const id of claimIds) {
    try {
      const c = await prisma.claim.findFirst({ where: { id, orgId: ctx.orgId } });
      if (c?.eligibilityStatus === 'LIKELY_NOT_ELIGIBLE') throw new Error('Flagged as likely not eligible — review individually');
      await approveClaim(id, ctx, {});
      results.push({ id, ok: true });
    } catch (e) {
      results.push({ id, ok: false, error: (e as Error).message });
    }
  }
  await audit(req, { action: 'approval.bulk_approve', entityType: 'Claim', data: { results } });
  res.json({ results });
});

/* ------------------------------ team ------------------------------ */

approvalsRouter.get('/team', async (req, res) => {
  const ctx = orgCtx(req);
  const ids = await reportingLine(ctx.orgId, ctx.memberId);
  const members = await prisma.organizationMember.findMany({
    where: { id: { in: ids } },
    include: { user: { select: { id: true, name: true, email: true } }, department: { select: { name: true } }, manager: { include: { user: { select: { name: true } } } } },
    orderBy: { user: { name: 'asc' } },
  });
  const m = monthRange(todayISO());
  const stats = await prisma.claim.groupBy({
    by: ['memberId'],
    where: { orgId: ctx.orgId, memberId: { in: ids }, deletedAt: null, status: { notIn: ['DRAFT', 'CANCELLED'] }, expenseDate: { gte: dateOnly(m.start), lte: dateOnly(m.end) } },
    _sum: { amount: true },
    _count: true,
  });
  const open = await prisma.claim.groupBy({ by: ['memberId'], where: { orgId: ctx.orgId, memberId: { in: ids }, deletedAt: null, status: { in: OPEN_CLAIM_STATUSES } }, _count: true });
  res.json(
    members.map((x) => ({
      memberId: x.id,
      user: x.user,
      title: x.title,
      department: x.department?.name ?? null,
      managerName: x.manager?.user.name ?? null,
      direct: x.managerId === ctx.memberId,
      monthTotal: stats.find((s) => s.memberId === x.id)?._sum.amount ?? 0,
      monthClaims: stats.find((s) => s.memberId === x.id)?._count ?? 0,
      openClaims: open.find((s) => s.memberId === x.id)?._count ?? 0,
    })),
  );
});

approvalsRouter.get('/team/claims', async (req, res) => {
  const ctx = orgCtx(req);
  const ids = await reportingLine(ctx.orgId, ctx.memberId);
  const { skip, take, page, pageSize } = paging(req.query);
  const memberFilter = str(req.query.memberId);
  if (memberFilter && !ids.includes(memberFilter)) throw notFound('Team member');
  const status = str(req.query.status)?.split(',');
  const where: Prisma.ClaimWhereInput = { orgId: ctx.orgId, deletedAt: null, memberId: memberFilter ? memberFilter : { in: ids }, status: status ? { in: status as Prisma.EnumClaimStatusFilter['in'] } : { not: 'DRAFT' } };
  const [rows, total] = await Promise.all([prisma.claim.findMany({ where, include: claimInclude, orderBy: { createdAt: 'desc' }, skip, take }), prisma.claim.count({ where })]);
  res.json({ items: await Promise.all(rows.map((r) => serializeClaim(r, ctx))), total, page, pageSize });
});

approvalsRouter.get('/dashboard', async (req, res) => {
  const ctx = orgCtx(req);
  const { approvalSlaDays } = await getOrgSettings(ctx.orgId);
  const ids = await reportingLine(ctx.orgId, ctx.memberId);
  const pendingW = await pendingWhere(ctx);
  const now = todayISO();
  const m = monthRange(now);
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5, 1);
  const [pending, teamMonth, teamClaims, myDecisions, attention] = await Promise.all([
    prisma.claim.findMany({ where: pendingW, select: { amount: true, statusChangedAt: true, eligibilityStatus: true } }),
    prisma.claim.aggregate({ where: { orgId: ctx.orgId, memberId: { in: ids }, deletedAt: null, status: { notIn: ['DRAFT', 'CANCELLED'] }, expenseDate: { gte: dateOnly(m.start), lte: dateOnly(m.end) } }, _sum: { amount: true, approvedAmount: true }, _count: true }),
    prisma.claim.findMany({ where: { orgId: ctx.orgId, memberId: { in: ids }, deletedAt: null, status: { notIn: ['DRAFT', 'CANCELLED'] }, expenseDate: { gte: sixMonthsAgo } }, select: { amount: true, expenseDate: true, category: { select: { name: true } }, status: true } }),
    prisma.claimApproval.findMany({ where: { approverId: ctx.userId, claim: { orgId: ctx.orgId }, decision: { in: ['APPROVED', 'PARTIALLY_APPROVED', 'REJECTED'] }, createdAt: { gte: new Date(Date.now() - 90 * 86_400_000) } }, include: { claim: { select: { submittedAt: true } } } }),
    prisma.claim.findMany({ where: pendingW, include: claimInclude, orderBy: { statusChangedAt: 'asc' }, take: 6 }),
  ]);
  const byMonth = new Map<string, number>();
  const byCategory = new Map<string, number>();
  for (const c of teamClaims) {
    const k = monthKey(isoDate(c.expenseDate)!);
    byMonth.set(k, (byMonth.get(k) ?? 0) + c.amount);
    byCategory.set(c.category.name, (byCategory.get(c.category.name) ?? 0) + c.amount);
  }
  const turnaround = myDecisions.filter((d) => d.claim.submittedAt).map((d) => (d.createdAt.getTime() - d.claim.submittedAt!.getTime()) / 3600_000);
  res.json({
    pendingCount: pending.length,
    pendingAmount: pending.reduce((s, p) => s + p.amount, 0),
    overdueCount: pending.filter((p) => Date.now() - p.statusChangedAt.getTime() > approvalSlaDays * 86_400_000).length,
    policyFlags: pending.filter((p) => p.eligibilityStatus && p.eligibilityStatus !== 'ELIGIBLE').length,
    teamMonthTotal: teamMonth._sum.amount ?? 0,
    teamMonthClaims: teamMonth._count,
    teamSize: ids.length,
    avgApprovalHours: turnaround.length ? Math.round(turnaround.reduce((a, b) => a + b, 0) / turnaround.length) : null,
    slaDays: approvalSlaDays,
    trend: [...byMonth.entries()].sort().map(([month, amount]) => ({ month, amount })),
    byCategory: [...byCategory.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount),
    attention: await Promise.all(attention.map((a) => serializeClaim(a, ctx))),
  });
});

/* ------------------------------ delegation & limits ------------------------------ */

approvalsRouter.get('/delegations', async (req, res) => {
  const ctx = orgCtx(req);
  const rows = await prisma.delegation.findMany({
    where: { orgId: ctx.orgId, OR: [{ fromMemberId: ctx.memberId }, { toMemberId: ctx.memberId }] },
    include: { from: { include: { user: { select: { name: true } } } }, to: { include: { user: { select: { name: true } } } } },
    orderBy: { createdAt: 'desc' },
  });
  const today = todayISO();
  res.json(
    rows.map((d) => ({
      id: d.id,
      direction: d.fromMemberId === ctx.memberId ? 'OUTGOING' : 'INCOMING',
      fromName: d.from.user.name,
      toName: d.to.user.name,
      startsOn: isoDate(d.startsOn),
      endsOn: isoDate(d.endsOn),
      reason: d.reason,
      active: !d.revokedAt && isoDate(d.startsOn)! <= today && isoDate(d.endsOn)! >= today,
      revoked: !!d.revokedAt,
    })),
  );
});

approvalsRouter.get('/delegates', async (req, res) => {
  const ctx = orgCtx(req);
  const ms = await prisma.organizationMember.findMany({ where: { orgId: ctx.orgId, status: 'ACTIVE', id: { not: ctx.memberId }, roles: { hasSome: ['MANAGER', 'ORG_ADMIN'] } }, include: { user: { select: { name: true, email: true } } } });
  res.json(ms.map((m) => ({ memberId: m.id, name: m.user.name, email: m.user.email, title: m.title })));
});

approvalsRouter.post('/delegations', async (req, res) => {
  const ctx = orgCtx(req);
  const body = parseBody(z.object({ toMemberId: z.string(), startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().trim().max(200).optional() }), req.body);
  if (body.endsOn < body.startsOn) throw badRequest('The end date must be after the start date.');
  if (body.toMemberId === ctx.memberId) throw badRequest('Choose someone other than yourself.');
  const to = await prisma.organizationMember.findFirst({ where: { id: body.toMemberId, orgId: ctx.orgId, status: 'ACTIVE' } });
  if (!to) throw notFound('Delegate');
  const d = await prisma.delegation.create({ data: { orgId: ctx.orgId, fromMemberId: ctx.memberId, toMemberId: to.id, startsOn: dateOnly(body.startsOn), endsOn: dateOnly(body.endsOn), reason: body.reason } });
  await audit(req, { action: 'delegation.created', entityType: 'Delegation', entityId: d.id, data: body });
  const { notify } = await import('../lib/notify.js');
  await notify(to.userId, { type: 'APPROVAL_NEEDED', orgId: ctx.orgId, title: 'You are covering approvals', body: `${ctx.name} delegated their approvals to you from ${body.startsOn} to ${body.endsOn}.`, link: '/app/approvals' });
  res.status(201).json({ id: d.id });
});

approvalsRouter.delete('/delegations/:id', async (req, res) => {
  const ctx = orgCtx(req);
  const d = await prisma.delegation.findFirst({ where: { id: req.params.id, orgId: ctx.orgId, fromMemberId: ctx.memberId } });
  if (!d) throw notFound('Delegation');
  await prisma.delegation.update({ where: { id: d.id }, data: { revokedAt: new Date() } });
  await audit(req, { action: 'delegation.revoked', entityType: 'Delegation', entityId: d.id });
  res.status(204).end();
});

approvalsRouter.put('/settings', async (req, res) => {
  const ctx = orgCtx(req);
  if (!ctx.roles.includes('MANAGER') && !ctx.roles.includes('ORG_ADMIN')) throw forbidden();
  const { approvalLimit } = parseBody(z.object({ approvalLimit: z.number().int().positive().nullable() }), req.body);
  await prisma.organizationMember.update({ where: { id: ctx.memberId }, data: { approvalLimit } });
  await audit(req, { action: 'approver.limit_updated', entityType: 'OrganizationMember', entityId: ctx.memberId, data: { approvalLimit } });
  res.json({ ok: true });
});

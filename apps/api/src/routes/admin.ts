import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { inviteSchema, isValidGstin, monthKey, ORG_ROLES, policyRuleSchema, toISODate, VEHICLE_TYPES } from '@reimbursify/shared';
import { env, isProd } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { badRequest, conflict, dateOnly, isoDate, notFound, paging, parseBody, str, todayISO } from '../lib/http.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { email } from '../lib/notify.js';
import { audit } from '../lib/audit.js';
import { orgCtx, requirePermission } from '../middleware/auth.js';

export const adminRouter = Router();
adminRouter.use(requirePermission('org:manage'));

/* ------------------------------ overview & analytics ------------------------------ */

adminRouter.get('/overview', async (req, res) => {
  const ctx = orgCtx(req);
  const today = todayISO();
  const start = new Date();
  start.setMonth(start.getMonth() - 5, 1);
  const [members, invites, departments, claims, approvals] = await Promise.all([
    prisma.organizationMember.groupBy({ by: ['status'], where: { orgId: ctx.orgId }, _count: true }),
    prisma.invitation.count({ where: { orgId: ctx.orgId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } } }),
    prisma.department.findMany({ where: { orgId: ctx.orgId, deletedAt: null }, select: { id: true, name: true, monthlyBudget: true } }),
    prisma.claim.findMany({
      where: { orgId: ctx.orgId, deletedAt: null, status: { notIn: ['DRAFT', 'CANCELLED'] }, expenseDate: { gte: start } },
      select: { amount: true, approvedAmount: true, status: true, departmentId: true, expenseDate: true, eligibilityStatus: true, submittedAt: true, paidAt: true, ownerId: true, owner: { select: { name: true } }, category: { select: { name: true } } },
    }),
    prisma.claimApproval.findMany({ where: { claim: { orgId: ctx.orgId }, createdAt: { gte: start }, decision: { in: ['APPROVED', 'PARTIALLY_APPROVED', 'REJECTED'] } }, select: { createdAt: true, claim: { select: { submittedAt: true } } } }),
  ]);
  const thisMonth = today.slice(0, 7);
  const monthly = new Map<string, { spend: number; claims: number; violations: number }>();
  for (let i = 0; i < 6; i++) monthly.set(toISODate(new Date(start.getFullYear(), start.getMonth() + i, 1)).slice(0, 7), { spend: 0, claims: 0, violations: 0 });
  const dept = new Map<string, number>();
  const employees = new Map<string, { name: string; amount: number; count: number }>();
  const cats = new Map<string, number>();
  for (const c of claims) {
    const k = monthKey(isoDate(c.expenseDate)!);
    const m = monthly.get(k);
    if (m) {
      m.spend += c.amount;
      m.claims++;
      if (c.eligibilityStatus && !['ELIGIBLE', 'REQUIRES_MANAGER_APPROVAL'].includes(c.eligibilityStatus)) m.violations++;
    }
    if (k === thisMonth) {
      dept.set(c.departmentId ?? 'none', (dept.get(c.departmentId ?? 'none') ?? 0) + c.amount);
      const e = employees.get(c.ownerId) ?? { name: c.owner.name, amount: 0, count: 0 };
      e.amount += c.amount;
      e.count++;
      employees.set(c.ownerId, e);
      cats.set(c.category.name, (cats.get(c.category.name) ?? 0) + c.amount);
    }
  }
  const approvalHours = approvals.filter((a) => a.claim.submittedAt).map((a) => (a.createdAt.getTime() - a.claim.submittedAt!.getTime()) / 3600_000);
  const processing = claims.filter((c) => c.paidAt && c.submittedAt).map((c) => (c.paidAt!.getTime() - c.submittedAt!.getTime()) / 86_400_000);
  const liability = claims.filter((c) => ['PENDING_APPROVAL', 'INFO_REQUESTED', 'PENDING_FINANCE', 'APPROVED', 'PAYMENT_PROCESSING', 'PAYMENT_FAILED'].includes(c.status)).reduce((s, c) => s + (c.approvedAmount ?? c.amount), 0);
  res.json({
    members: { active: members.find((m) => m.status === 'ACTIVE')?._count ?? 0, suspended: members.find((m) => m.status === 'SUSPENDED')?._count ?? 0, pendingInvites: invites },
    departmentsCount: departments.length,
    monthSpend: monthly.get(thisMonth)?.spend ?? 0,
    monthClaims: monthly.get(thisMonth)?.claims ?? 0,
    liability,
    avgApprovalHours: approvalHours.length ? Math.round(approvalHours.reduce((a, b) => a + b, 0) / approvalHours.length) : null,
    avgProcessingDays: processing.length ? Number((processing.reduce((a, b) => a + b, 0) / processing.length).toFixed(1)) : null,
    trend: [...monthly.entries()].map(([month, v]) => ({ month, ...v })),
    budgets: departments.map((d) => ({ id: d.id, name: d.name, budget: d.monthlyBudget, spent: dept.get(d.id) ?? 0 })).sort((a, b) => b.spent - a.spent),
    topEmployees: [...employees.values()].sort((a, b) => b.amount - a.amount).slice(0, 8),
    categories: [...cats.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount),
  });
});

/* ------------------------------ organization settings ------------------------------ */

const settingsSchema = z.object({
  name: z.string().trim().min(2).max(120),
  legalName: z.string().trim().max(160).optional().nullable(),
  gstin: z.string().trim().toUpperCase().optional().nullable(),
  pan: z.string().trim().toUpperCase().regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'Enter a valid PAN').optional().nullable().or(z.literal('')),
  address: z.string().trim().max(400).optional().nullable(),
  baseCurrency: z.literal('INR'),
  fyStartMonth: z.number().int().min(1).max(12),
  settings: z.object({
    paymentCycle: z.object({ frequency: z.enum(['WEEKLY', 'BIWEEKLY', 'MONTHLY']), dayOfWeek: z.number().int().min(0).max(6).optional(), dayOfMonth: z.number().int().min(1).max(28).optional(), processingDays: z.number().int().min(0).max(30).optional() }),
    approvalSlaDays: z.number().int().min(1).max(30),
    claimDeadlineDay: z.number().int().min(1).max(28),
    mileageRates: z.record(z.enum(VEHICLE_TYPES), z.number().int().positive()).optional(),
    retentionYears: z.number().int().min(1).max(15).optional(),
    gstInputCreditTracking: z.boolean().optional(),
  }),
});

adminRouter.get('/organization', async (req, res) => {
  const ctx = orgCtx(req);
  res.json(await prisma.organization.findUniqueOrThrow({ where: { id: ctx.orgId } }));
});

adminRouter.put('/organization', async (req, res) => {
  const ctx = orgCtx(req);
  const body = parseBody(settingsSchema, req.body);
  if (body.gstin && !isValidGstin(body.gstin)) throw badRequest('That GSTIN is not valid (checksum failed).');
  const org = await prisma.organization.update({
    where: { id: ctx.orgId },
    data: { name: body.name, legalName: body.legalName, gstin: body.gstin || null, pan: body.pan || null, address: body.address, baseCurrency: body.baseCurrency, fyStartMonth: body.fyStartMonth, settings: body.settings },
  });
  await audit(req, { action: 'org.settings_updated', entityType: 'Organization', entityId: org.id, data: body as Prisma.InputJsonValue });
  res.json(org);
});

/* ------------------------------ members & invitations ------------------------------ */

adminRouter.get('/members', async (req, res) => {
  const ctx = orgCtx(req);
  const { skip, take, page, pageSize } = paging(req.query, 100);
  const q = str(req.query.q);
  const where: Prisma.OrganizationMemberWhereInput = {
    orgId: ctx.orgId,
    ...(str(req.query.departmentId) ? { departmentId: str(req.query.departmentId) } : {}),
    ...(str(req.query.role) ? { roles: { has: str(req.query.role) as (typeof ORG_ROLES)[number] } } : {}),
    ...(str(req.query.status) ? { status: str(req.query.status) as Prisma.EnumMemberStatusFilter['equals'] } : {}),
    ...(q ? { OR: [{ user: { name: { contains: q, mode: 'insensitive' } } }, { user: { email: { contains: q, mode: 'insensitive' } } }, { employeeCode: { contains: q, mode: 'insensitive' } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.organizationMember.findMany({
      where,
      include: { user: { select: { id: true, name: true, email: true, lastLoginAt: true, emailVerifiedAt: true } }, department: { select: { id: true, name: true } }, team: { select: { id: true, name: true } }, manager: { include: { user: { select: { name: true } } } } },
      orderBy: { user: { name: 'asc' } },
      skip,
      take,
    }),
    prisma.organizationMember.count({ where }),
  ]);
  res.json({
    items: rows.map((m) => ({
      id: m.id,
      user: m.user,
      roles: m.roles,
      status: m.status,
      title: m.title,
      employeeCode: m.employeeCode,
      costCenter: m.costCenter,
      approvalLimit: m.approvalLimit,
      department: m.department,
      team: m.team,
      managerId: m.managerId,
      managerName: m.manager?.user.name ?? null,
      joinedAt: m.joinedAt,
    })),
    total,
    page,
    pageSize,
  });
});

adminRouter.patch('/members/:id', async (req, res) => {
  const ctx = orgCtx(req);
  const m = await prisma.organizationMember.findFirst({ where: { id: req.params.id, orgId: ctx.orgId } });
  if (!m) throw notFound('Member');
  const body = parseBody(
    z.object({
      roles: z.array(z.enum(ORG_ROLES)).min(1).optional(),
      status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
      title: z.string().trim().max(80).nullable().optional(),
      employeeCode: z.string().trim().max(30).nullable().optional(),
      costCenter: z.string().trim().max(40).nullable().optional(),
      departmentId: z.string().nullable().optional(),
      teamId: z.string().nullable().optional(),
      managerId: z.string().nullable().optional(),
      approvalLimit: z.number().int().positive().nullable().optional(),
    }),
    req.body,
  );
  if (m.id === ctx.memberId && (body.status === 'SUSPENDED' || (body.roles && !body.roles.includes('ORG_ADMIN')))) throw badRequest('You cannot remove your own admin access or suspend yourself.');
  if (body.roles && !body.roles.includes('EMPLOYEE')) body.roles = ['EMPLOYEE', ...body.roles];
  if (body.managerId) {
    if (body.managerId === m.id) throw badRequest('Someone cannot report to themselves.');
    const all = await prisma.organizationMember.findMany({ where: { orgId: ctx.orgId }, select: { id: true, managerId: true } });
    if (!all.some((x) => x.id === body.managerId)) throw notFound('Manager');
    // prevent reporting cycles
    let cursor: string | null | undefined = body.managerId;
    for (let i = 0; cursor && i < 50; i++) {
      if (cursor === m.id) throw badRequest('That would create a reporting loop.');
      cursor = all.find((x) => x.id === cursor)?.managerId;
    }
  }
  for (const [field, model] of [['departmentId', 'department'], ['teamId', 'team']] as const) {
    const v = body[field];
    if (v) {
      const exists = model === 'department' ? await prisma.department.findFirst({ where: { id: v, orgId: ctx.orgId } }) : await prisma.team.findFirst({ where: { id: v, orgId: ctx.orgId } });
      if (!exists) throw notFound(model === 'department' ? 'Department' : 'Team');
    }
  }
  const updated = await prisma.organizationMember.update({ where: { id: m.id }, data: body });
  await audit(req, { action: 'member.updated', entityType: 'OrganizationMember', entityId: m.id, data: body as Prisma.InputJsonValue });
  res.json(updated);
});

adminRouter.get('/invitations', async (req, res) => {
  const ctx = orgCtx(req);
  const rows = await prisma.invitation.findMany({ where: { orgId: ctx.orgId, acceptedAt: null, revokedAt: null }, orderBy: { createdAt: 'desc' } });
  res.json(rows.map((i) => ({ id: i.id, email: i.email, name: i.name, roles: i.roles, expiresAt: i.expiresAt, expired: i.expiresAt < new Date(), createdAt: i.createdAt })));
});

adminRouter.post('/invitations', async (req, res) => {
  const ctx = orgCtx(req);
  const body = parseBody(inviteSchema, req.body);
  const existing = await prisma.organizationMember.findFirst({ where: { orgId: ctx.orgId, user: { email: body.email } } });
  if (existing) throw conflict('This person is already a member.');
  const token = randomToken(32);
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
  const inv = await prisma.invitation.create({
    data: { orgId: ctx.orgId, email: body.email, name: body.name, roles: body.roles, departmentId: body.departmentId ?? null, managerId: body.managerId ?? null, tokenHash: sha256(token), invitedById: ctx.userId, expiresAt: new Date(Date.now() + 7 * 86_400_000) },
  });
  const link = `${env.APP_URL}/invite/${token}`;
  await email.send(body.email, `${ctx.name} invited you to ${org.name} on Reimbursify`, `Join ${org.name} to submit and track reimbursements:\n${link}\n\nThis invitation expires in 7 days.`);
  await audit(req, { action: 'member.invited', entityType: 'Invitation', entityId: inv.id, data: { email: body.email, roles: body.roles } });
  res.status(201).json({ id: inv.id, ...(isProd ? {} : { devInviteLink: link }) });
});

adminRouter.delete('/invitations/:id', async (req, res) => {
  const ctx = orgCtx(req);
  const inv = await prisma.invitation.findFirst({ where: { id: req.params.id, orgId: ctx.orgId } });
  if (!inv) throw notFound('Invitation');
  await prisma.invitation.update({ where: { id: inv.id }, data: { revokedAt: new Date() } });
  await audit(req, { action: 'member.invite_revoked', entityType: 'Invitation', entityId: inv.id });
  res.status(204).end();
});

/* ------------------------------ departments & teams ------------------------------ */

adminRouter.get('/departments', async (req, res) => {
  const ctx = orgCtx(req);
  const today = todayISO();
  const [rows, spend] = await Promise.all([
    prisma.department.findMany({ where: { orgId: ctx.orgId, deletedAt: null }, include: { head: { include: { user: { select: { name: true } } } }, _count: { select: { members: true, teams: true } } }, orderBy: { name: 'asc' } }),
    prisma.claim.groupBy({ by: ['departmentId'], where: { orgId: ctx.orgId, deletedAt: null, status: { notIn: ['DRAFT', 'CANCELLED', 'REJECTED'] }, expenseDate: { gte: dateOnly(`${today.slice(0, 7)}-01`) } }, _sum: { amount: true } }),
  ]);
  res.json(rows.map((d) => ({ id: d.id, name: d.name, code: d.code, costCenter: d.costCenter, monthlyBudget: d.monthlyBudget, headMemberId: d.headMemberId, headName: d.head?.user.name ?? null, memberCount: d._count.members, teamCount: d._count.teams, spentThisMonth: spend.find((s) => s.departmentId === d.id)?._sum.amount ?? 0 })));
});

const deptSchema = z.object({ name: z.string().trim().min(2).max(80), code: z.string().trim().toUpperCase().min(2).max(12), costCenter: z.string().trim().max(40).nullable().optional(), monthlyBudget: z.number().int().nonnegative().nullable().optional(), headMemberId: z.string().nullable().optional() });

adminRouter.post('/departments', async (req, res) => {
  const ctx = orgCtx(req);
  const body = parseBody(deptSchema, req.body);
  const d = await prisma.department.create({ data: { ...body, orgId: ctx.orgId } });
  await audit(req, { action: 'department.created', entityType: 'Department', entityId: d.id, data: body });
  res.status(201).json(d);
});

adminRouter.patch('/departments/:id', async (req, res) => {
  const ctx = orgCtx(req);
  const d = await prisma.department.findFirst({ where: { id: req.params.id, orgId: ctx.orgId, deletedAt: null } });
  if (!d) throw notFound('Department');
  const body = parseBody(deptSchema.partial(), req.body);
  if (body.headMemberId && !(await prisma.organizationMember.findFirst({ where: { id: body.headMemberId, orgId: ctx.orgId } }))) throw notFound('Member');
  const u = await prisma.department.update({ where: { id: d.id }, data: body });
  await audit(req, { action: 'department.updated', entityType: 'Department', entityId: d.id, data: body });
  res.json(u);
});

adminRouter.delete('/departments/:id', async (req, res) => {
  const ctx = orgCtx(req);
  const d = await prisma.department.findFirst({ where: { id: req.params.id, orgId: ctx.orgId, deletedAt: null }, include: { _count: { select: { members: true } } } });
  if (!d) throw notFound('Department');
  if (d._count.members) throw conflict('Move the members to another department first.');
  await prisma.department.update({ where: { id: d.id }, data: { deletedAt: new Date() } });
  await audit(req, { action: 'department.deleted', entityType: 'Department', entityId: d.id });
  res.status(204).end();
});

adminRouter.get('/teams', async (req, res) => {
  const ctx = orgCtx(req);
  const rows = await prisma.team.findMany({ where: { orgId: ctx.orgId, deletedAt: null }, include: { department: { select: { id: true, name: true } }, _count: { select: { members: true } } }, orderBy: { name: 'asc' } });
  res.json(rows.map((t) => ({ id: t.id, name: t.name, department: t.department, memberCount: t._count.members })));
});

adminRouter.post('/teams', async (req, res) => {
  const ctx = orgCtx(req);
  const body = parseBody(z.object({ name: z.string().trim().min(2).max(80), departmentId: z.string().nullable().optional() }), req.body);
  const t = await prisma.team.create({ data: { ...body, orgId: ctx.orgId } });
  await audit(req, { action: 'team.created', entityType: 'Team', entityId: t.id });
  res.status(201).json(t);
});

adminRouter.patch('/teams/:id', async (req, res) => {
  const ctx = orgCtx(req);
  const t = await prisma.team.findFirst({ where: { id: req.params.id, orgId: ctx.orgId, deletedAt: null } });
  if (!t) throw notFound('Team');
  const body = parseBody(z.object({ name: z.string().trim().min(2).max(80).optional(), departmentId: z.string().nullable().optional() }), req.body);
  res.json(await prisma.team.update({ where: { id: t.id }, data: body }));
});

adminRouter.delete('/teams/:id', async (req, res) => {
  const ctx = orgCtx(req);
  const t = await prisma.team.findFirst({ where: { id: req.params.id, orgId: ctx.orgId, deletedAt: null } });
  if (!t) throw notFound('Team');
  await prisma.$transaction([prisma.organizationMember.updateMany({ where: { teamId: t.id }, data: { teamId: null } }), prisma.team.update({ where: { id: t.id }, data: { deletedAt: new Date() } })]);
  res.status(204).end();
});

/* ------------------------------ categories ------------------------------ */

adminRouter.get('/categories', async (req, res) => {
  const ctx = orgCtx(req);
  const rows = await prisma.expenseCategory.findMany({ where: { orgId: ctx.orgId }, include: { _count: { select: { claims: true } } }, orderBy: { sortOrder: 'asc' } });
  res.json(rows.map((c) => ({ ...c, claimCount: c._count.claims })));
});

adminRouter.post('/categories', async (req, res) => {
  const ctx = orgCtx(req);
  const body = parseBody(z.object({ name: z.string().trim().min(2).max(60), code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_]{2,30}$/, 'Use letters, numbers and underscores'), description: z.string().trim().max(200).optional() }), req.body);
  const max = await prisma.expenseCategory.aggregate({ where: { orgId: ctx.orgId }, _max: { sortOrder: true } });
  const c = await prisma.expenseCategory.create({ data: { ...body, orgId: ctx.orgId, isCustom: true, sortOrder: (max._max.sortOrder ?? 0) + 1 } });
  await audit(req, { action: 'category.created', entityType: 'ExpenseCategory', entityId: c.id });
  res.status(201).json(c);
});

adminRouter.patch('/categories/:id', async (req, res) => {
  const ctx = orgCtx(req);
  const c = await prisma.expenseCategory.findFirst({ where: { id: req.params.id, orgId: ctx.orgId } });
  if (!c) throw notFound('Category');
  const body = parseBody(z.object({ name: z.string().trim().min(2).max(60).optional(), description: z.string().trim().max(200).nullable().optional(), isActive: z.boolean().optional(), sortOrder: z.number().int().optional() }), req.body);
  const u = await prisma.expenseCategory.update({ where: { id: c.id }, data: body });
  await audit(req, { action: 'category.updated', entityType: 'ExpenseCategory', entityId: c.id, data: body as Prisma.InputJsonValue });
  res.json(u);
});

/* ------------------------------ policies ------------------------------ */

adminRouter.get('/policies', async (req, res) => {
  const ctx = orgCtx(req);
  res.json(await prisma.reimbursementPolicy.findMany({ where: { orgId: ctx.orgId }, include: { rules: { include: { category: { select: { id: true, name: true, code: true } } }, orderBy: { createdAt: 'asc' } } }, orderBy: { createdAt: 'asc' } }));
});

adminRouter.post('/policies', async (req, res) => {
  const ctx = orgCtx(req);
  const body = parseBody(z.object({ name: z.string().trim().min(3).max(100), description: z.string().trim().max(500).optional() }), req.body);
  const p = await prisma.reimbursementPolicy.create({ data: { ...body, orgId: ctx.orgId } });
  await audit(req, { action: 'policy.created', entityType: 'ReimbursementPolicy', entityId: p.id });
  res.status(201).json(p);
});

adminRouter.patch('/policies/:id', async (req, res) => {
  const ctx = orgCtx(req);
  const p = await prisma.reimbursementPolicy.findFirst({ where: { id: req.params.id, orgId: ctx.orgId } });
  if (!p) throw notFound('Policy');
  const body = parseBody(z.object({ name: z.string().trim().min(3).max(100).optional(), description: z.string().trim().max(500).nullable().optional(), isActive: z.boolean().optional() }), req.body);
  const u = await prisma.reimbursementPolicy.update({ where: { id: p.id }, data: { ...body, version: { increment: 1 } } });
  await audit(req, { action: 'policy.updated', entityType: 'ReimbursementPolicy', entityId: p.id, data: body as Prisma.InputJsonValue });
  res.json(u);
});

async function ownPolicy(orgId: string, id: string) {
  const p = await prisma.reimbursementPolicy.findFirst({ where: { id, orgId } });
  if (!p) throw notFound('Policy');
  return p;
}

function validateRule(rule: z.infer<typeof policyRuleSchema>) {
  const needsValue = !['PURPOSE_REQUIRED', 'NOT_REIMBURSABLE'].includes(rule.type);
  if (needsValue && (rule.value === null || rule.value === undefined)) throw badRequest('This rule needs a value.');
  if (rule.type === 'NOT_REIMBURSABLE' && !rule.categoryId) throw badRequest('Choose the category that is not reimbursable.');
}

adminRouter.post('/policies/:id/rules', async (req, res) => {
  const ctx = orgCtx(req);
  const p = await ownPolicy(ctx.orgId, req.params.id);
  const body = parseBody(policyRuleSchema, req.body);
  validateRule(body);
  if (body.categoryId && !(await prisma.expenseCategory.findFirst({ where: { id: body.categoryId, orgId: ctx.orgId } }))) throw notFound('Category');
  const r = await prisma.policyRule.create({ data: { policyId: p.id, type: body.type, categoryId: body.categoryId, value: ['PURPOSE_REQUIRED', 'NOT_REIMBURSABLE'].includes(body.type) ? null : body.value, message: body.message } });
  await prisma.reimbursementPolicy.update({ where: { id: p.id }, data: { version: { increment: 1 } } });
  await audit(req, { action: 'policy.rule_added', entityType: 'PolicyRule', entityId: r.id, data: body as Prisma.InputJsonValue });
  res.status(201).json(r);
});

adminRouter.put('/policies/:id/rules/:ruleId', async (req, res) => {
  const ctx = orgCtx(req);
  const p = await ownPolicy(ctx.orgId, req.params.id);
  const rule = await prisma.policyRule.findFirst({ where: { id: req.params.ruleId, policyId: p.id } });
  if (!rule) throw notFound('Rule');
  const body = parseBody(policyRuleSchema, req.body);
  validateRule(body);
  const r = await prisma.policyRule.update({ where: { id: rule.id }, data: { type: body.type, categoryId: body.categoryId, value: body.value, message: body.message } });
  await prisma.reimbursementPolicy.update({ where: { id: p.id }, data: { version: { increment: 1 } } });
  await audit(req, { action: 'policy.rule_updated', entityType: 'PolicyRule', entityId: r.id, data: { before: { type: rule.type, value: rule.value, categoryId: rule.categoryId }, after: body } as Prisma.InputJsonValue });
  res.json(r);
});

adminRouter.delete('/policies/:id/rules/:ruleId', async (req, res) => {
  const ctx = orgCtx(req);
  const p = await ownPolicy(ctx.orgId, req.params.id);
  const rule = await prisma.policyRule.findFirst({ where: { id: req.params.ruleId, policyId: p.id } });
  if (!rule) throw notFound('Rule');
  await prisma.policyRule.delete({ where: { id: rule.id } });
  await prisma.reimbursementPolicy.update({ where: { id: p.id }, data: { version: { increment: 1 } } });
  await audit(req, { action: 'policy.rule_deleted', entityType: 'PolicyRule', entityId: rule.id, data: { type: rule.type, value: rule.value } });
  res.status(204).end();
});

/* ------------------------------ approval workflow ------------------------------ */

adminRouter.get('/workflow', async (req, res) => {
  const ctx = orgCtx(req);
  const wf = await prisma.approvalWorkflow.findFirst({ where: { orgId: ctx.orgId, isDefault: true }, include: { steps: { orderBy: { order: 'asc' } } } });
  res.json(wf);
});

adminRouter.put('/workflow', async (req, res) => {
  const ctx = orgCtx(req);
  const body = parseBody(
    z.object({
      name: z.string().trim().min(3).max(80),
      slaDays: z.number().int().min(1).max(30),
      steps: z
        .array(
          z.object({
            name: z.string().trim().min(2).max(60),
            approverType: z.enum(['REPORTING_MANAGER', 'DEPARTMENT_HEAD', 'SPECIFIC_USER', 'ROLE']),
            approverMemberId: z.string().nullable().optional(),
            approverRole: z.enum(ORG_ROLES).nullable().optional(),
            minAmount: z.number().int().nonnegative().nullable().optional(),
            categoryCodes: z.array(z.string()).default([]),
          }),
        )
        .max(6),
    }),
    req.body,
  );
  for (const s of body.steps) {
    if (s.approverType === 'SPECIFIC_USER' && !s.approverMemberId) throw badRequest(`Choose the approver for “${s.name}”.`);
    if (s.approverType === 'ROLE' && !s.approverRole) throw badRequest(`Choose the role for “${s.name}”.`);
  }
  const existing = await prisma.approvalWorkflow.findFirst({ where: { orgId: ctx.orgId, isDefault: true } });
  const wf = await prisma.$transaction(async (tx) => {
    const w = existing
      ? await tx.approvalWorkflow.update({ where: { id: existing.id }, data: { name: body.name, slaDays: body.slaDays } })
      : await tx.approvalWorkflow.create({ data: { orgId: ctx.orgId, name: body.name, slaDays: body.slaDays, isDefault: true } });
    await tx.approvalStep.deleteMany({ where: { workflowId: w.id } });
    await tx.approvalStep.createMany({ data: body.steps.map((s, i) => ({ workflowId: w.id, order: i + 1, name: s.name, approverType: s.approverType, approverMemberId: s.approverMemberId ?? null, approverRole: s.approverRole ?? null, minAmount: s.minAmount ?? null, categoryCodes: s.categoryCodes })) });
    const org = await tx.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
    await tx.organization.update({ where: { id: ctx.orgId }, data: { settings: { ...((org.settings ?? {}) as object), approvalSlaDays: body.slaDays } } });
    return w;
  });
  await audit(req, { action: 'workflow.updated', entityType: 'ApprovalWorkflow', entityId: wf.id, data: body as Prisma.InputJsonValue });
  res.json({ ok: true });
});

/* ------------------------------ integrations ------------------------------ */

const INTEGRATION_INFO: Record<string, { name: string; category: string; description: string; available: boolean }> = {
  GMAIL: { name: 'Gmail', category: 'Receipt capture', description: 'Forward receipts from a dedicated inbox.', available: false },
  OUTLOOK: { name: 'Microsoft Outlook', category: 'Receipt capture', description: 'Import invoice attachments from Outlook.', available: false },
  SLACK: { name: 'Slack', category: 'Notifications', description: 'Approval requests and payment updates in Slack.', available: false },
  MS_TEAMS: { name: 'Microsoft Teams', category: 'Notifications', description: 'Approval cards in Teams channels.', available: false },
  GOOGLE_DRIVE: { name: 'Google Drive', category: 'Storage', description: 'Archive approved receipts to a shared drive.', available: false },
  ONEDRIVE: { name: 'OneDrive', category: 'Storage', description: 'Archive approved receipts to OneDrive.', available: false },
  ZOHO_BOOKS: { name: 'Zoho Books', category: 'Accounting', description: 'Push approved claims as expenses.', available: false },
  TALLY: { name: 'Tally', category: 'Accounting', description: 'Import/export vouchers via Tally-compatible files.', available: false },
  ACCOUNTING_EXPORT: { name: 'Accounting export (CSV / Excel)', category: 'Accounting', description: 'Download claims and payments for any accounting system.', available: true },
};

adminRouter.get('/integrations', async (req, res) => {
  const ctx = orgCtx(req);
  const rows = await prisma.integration.findMany({ where: { orgId: ctx.orgId } });
  res.json(
    Object.entries(INTEGRATION_INFO).map(([provider, info]) => {
      const r = rows.find((x) => x.provider === provider);
      return { provider, ...info, status: r?.status ?? 'NOT_CONNECTED', connectedAt: r?.connectedAt ?? null, lastError: r?.lastError ?? null };
    }),
  );
});

/**
 * Third-party connections require OAuth apps and credentials that are not configured in this build.
 * Requesting a connection records the admin's intent (PENDING_AUTHORIZATION) — it never pretends to connect.
 */
adminRouter.post('/integrations/:provider', async (req, res) => {
  const ctx = orgCtx(req);
  const info = INTEGRATION_INFO[req.params.provider];
  if (!info) throw notFound('Integration');
  const { action } = parseBody(z.object({ action: z.enum(['request', 'disconnect']) }), req.body);
  if (req.params.provider === 'ACCOUNTING_EXPORT') throw badRequest('Accounting export is built in and always available.');
  const status = action === 'request' ? 'PENDING_AUTHORIZATION' : 'NOT_CONNECTED';
  await prisma.integration.upsert({
    where: { orgId_provider: { orgId: ctx.orgId, provider: req.params.provider } },
    create: { orgId: ctx.orgId, provider: req.params.provider, status, connectedById: ctx.userId },
    update: { status, connectedById: ctx.userId, connectedAt: null },
  });
  await audit(req, { action: `integration.${action}`, entityType: 'Integration', entityId: req.params.provider });
  res.json({ status });
});

/* ------------------------------ audit log ------------------------------ */

adminRouter.get('/audit', requirePermission('audit:view'), async (req, res) => {
  const ctx = orgCtx(req);
  const { skip, take, page, pageSize } = paging(req.query, 100);
  const q = str(req.query.q);
  const where: Prisma.AuditLogWhereInput = {
    orgId: ctx.orgId,
    ...(str(req.query.entityType) ? { entityType: str(req.query.entityType) } : {}),
    ...(q ? { OR: [{ action: { contains: q, mode: 'insensitive' } }, { actorEmail: { contains: q, mode: 'insensitive' } }, { entityId: { contains: q } }] } : {}),
    ...(str(req.query.from) ? { createdAt: { gte: new Date(str(req.query.from)!) } } : {}),
  };
  const [items, total] = await Promise.all([prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }), prisma.auditLog.count({ where })]);
  res.json({ items, total, page, pageSize });
});

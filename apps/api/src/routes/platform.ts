import { Router } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { toISODate } from '@reimbursify/shared';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { notFound, paging, parseBody, str } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { requirePlatformAdmin } from '../middleware/auth.js';
import { geminiEnabled } from '../services/ai/gemini.js';
import { DEFAULT_FEATURES, invalidateFeatures } from '../lib/features.js';

export const platformRouter = Router();
platformRouter.use(requirePlatformAdmin);

const startedAt = Date.now();


platformRouter.get('/overview', async (_req, res) => {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [orgs, users, claims, paid, receipts, ai, tickets] = await Promise.all([
    prisma.organization.count({ where: { deletedAt: null } }),
    prisma.user.count({ where: { deletedAt: null } }),
    prisma.claim.count({ where: { deletedAt: null, status: { not: 'DRAFT' } } }),
    prisma.payment.aggregate({ where: { status: 'SUCCEEDED' }, _sum: { amount: true } }),
    prisma.receipt.groupBy({ by: ['status'], where: { createdAt: { gte: since } }, _count: true }),
    prisma.aiUsage.aggregate({ where: { createdAt: { gte: since } }, _count: true, _avg: { durationMs: true } }),
    prisma.supportTicket.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
  ]);
  const signups = await prisma.user.findMany({ where: { createdAt: { gte: new Date(Date.now() - 180 * 86_400_000) } }, select: { createdAt: true } });
  const byMonth = new Map<string, number>();
  for (const s of signups) byMonth.set(toISODate(s.createdAt).slice(0, 7), (byMonth.get(toISODate(s.createdAt).slice(0, 7)) ?? 0) + 1);
  res.json({
    organizations: orgs,
    users,
    claims,
    totalPaid: paid._sum.amount ?? 0,
    receipts30d: receipts.reduce((s, r) => s + r._count, 0),
    receiptsByStatus: receipts.map((r) => ({ status: r.status, count: r._count })),
    aiCalls30d: ai._count,
    aiAvgMs: Math.round(ai._avg.durationMs ?? 0),
    openTickets: tickets,
    signups: [...byMonth.entries()].sort().map(([month, count]) => ({ month, count })),
  });
});

platformRouter.get('/organizations', async (req, res) => {
  const { skip, take, page, pageSize } = paging(req.query);
  const q = str(req.query.q);
  const where: Prisma.OrganizationWhereInput = { deletedAt: null, ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}) };
  const [rows, total] = await Promise.all([
    prisma.organization.findMany({ where, include: { subscription: true, _count: { select: { members: true, claims: true } } }, orderBy: { createdAt: 'desc' }, skip, take }),
    prisma.organization.count({ where }),
  ]);
  res.json({ items: rows.map((o) => ({ id: o.id, name: o.name, slug: o.slug, isDemo: o.isDemo, isActive: o.isActive, createdAt: o.createdAt, members: o._count.members, claims: o._count.claims, plan: o.subscription?.plan ?? 'FREE', subscriptionStatus: o.subscription?.status ?? null })), total, page, pageSize });
});

platformRouter.patch('/organizations/:id', async (req, res) => {
  const body = parseBody(z.object({ isActive: z.boolean() }), req.body);
  const o = await prisma.organization.findUnique({ where: { id: req.params.id } });
  if (!o) throw notFound('Organization');
  await prisma.organization.update({ where: { id: o.id }, data: body });
  await audit(req, { orgId: null, action: body.isActive ? 'platform.org_activated' : 'platform.org_suspended', entityType: 'Organization', entityId: o.id });
  res.json({ ok: true });
});

platformRouter.get('/users', async (req, res) => {
  const { skip, take, page, pageSize } = paging(req.query);
  const q = str(req.query.q);
  const where: Prisma.UserWhereInput = { ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }] } : {}) };
  const [rows, total] = await Promise.all([
    prisma.user.findMany({ where, include: { memberships: { include: { org: { select: { name: true } } } } }, orderBy: { createdAt: 'desc' }, skip, take }),
    prisma.user.count({ where }),
  ]);
  res.json({
    items: rows.map((u) => ({ id: u.id, name: u.name, email: u.email, isActive: u.isActive, isPlatformAdmin: u.isPlatformAdmin, emailVerified: !!u.emailVerifiedAt, lastLoginAt: u.lastLoginAt, createdAt: u.createdAt, deleted: !!u.deletedAt, organizations: u.memberships.map((m) => ({ name: m.org.name, roles: m.roles })) })),
    total,
    page,
    pageSize,
  });
});

platformRouter.patch('/users/:id', async (req, res) => {
  const body = parseBody(z.object({ isActive: z.boolean().optional(), isPlatformAdmin: z.boolean().optional() }), req.body);
  if (req.params.id === req.auth!.userId) return void res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'You cannot change your own platform access.' } });
  const u = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!u) throw notFound('User');
  await prisma.user.update({ where: { id: u.id }, data: body });
  if (body.isActive === false) await prisma.refreshToken.updateMany({ where: { userId: u.id, revokedAt: null }, data: { revokedAt: new Date() } });
  await audit(req, { orgId: null, action: 'platform.user_updated', entityType: 'User', entityId: u.id, data: body });
  res.json({ ok: true });
});

platformRouter.get('/subscriptions', async (_req, res) => {
  const rows = await prisma.subscription.findMany({ include: { org: { select: { id: true, name: true, _count: { select: { members: true } } } } }, orderBy: { createdAt: 'desc' } });
  res.json(rows.map((s) => ({ ...s, orgName: s.org.name, usedSeats: s.org._count.members })));
});

platformRouter.patch('/subscriptions/:id', async (req, res) => {
  const body = parseBody(z.object({ plan: z.enum(['FREE', 'TEAM', 'BUSINESS', 'ENTERPRISE']).optional(), status: z.enum(['TRIALING', 'ACTIVE', 'PAST_DUE', 'CANCELLED']).optional(), seats: z.number().int().min(1).max(100000).optional(), pricePerSeat: z.number().int().nonnegative().optional() }), req.body);
  const s = await prisma.subscription.findUnique({ where: { id: req.params.id } });
  if (!s) throw notFound('Subscription');
  await prisma.subscription.update({ where: { id: s.id }, data: body });
  await audit(req, { orgId: null, action: 'platform.subscription_updated', entityType: 'Subscription', entityId: s.id, data: body });
  res.json({ ok: true });
});

platformRouter.get('/ai-usage', async (req, res) => {
  const days = Math.min(90, Math.max(7, Number(req.query.days) || 30));
  const since = new Date(Date.now() - days * 86_400_000);
  const rows = await prisma.aiUsage.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true, kind: true, provider: true, success: true, durationMs: true, inputTokens: true, outputTokens: true, error: true } });
  const daily = new Map<string, { date: string; success: number; failed: number }>();
  for (let i = days - 1; i >= 0; i--) {
    const d = toISODate(new Date(Date.now() - i * 86_400_000));
    daily.set(d, { date: d, success: 0, failed: 0 });
  }
  const groups = new Map<string, { kind: string; provider: string; calls: number; failures: number; totalMs: number; inputTokens: number; outputTokens: number }>();
  for (const r of rows) {
    const d = daily.get(toISODate(r.createdAt));
    if (d) r.success ? d.success++ : d.failed++;
    const k = `${r.kind}:${r.provider}`;
    const g = groups.get(k) ?? { kind: r.kind, provider: r.provider, calls: 0, failures: 0, totalMs: 0, inputTokens: 0, outputTokens: 0 };
    g.calls++;
    if (!r.success) g.failures++;
    g.totalMs += r.durationMs;
    g.inputTokens += r.inputTokens ?? 0;
    g.outputTokens += r.outputTokens ?? 0;
    groups.set(k, g);
  }
  const receipts = await prisma.receipt.groupBy({ by: ['status'], where: { createdAt: { gte: since } }, _count: true, _avg: { overallConfidence: true } });
  res.json({
    config: { ocrProvider: env.OCR_PROVIDER, aiProvider: env.AI_PROVIDER, aiConfigured: geminiEnabled(), model: env.AI_PROVIDER === 'gemini' ? env.GEMINI_MODEL : null },
    daily: [...daily.values()],
    providers: [...groups.values()].map((g) => ({ ...g, avgMs: Math.round(g.totalMs / g.calls), successRate: Number(((g.calls - g.failures) / g.calls).toFixed(3)) })),
    receipts: receipts.map((r) => ({ status: r.status, count: r._count, avgConfidence: r._avg.overallConfidence })),
    recentErrors: rows.filter((r) => r.error).slice(-10).map((r) => ({ at: r.createdAt, kind: r.kind, provider: r.provider, error: r.error })),
  });
});

platformRouter.get('/health', async (_req, res) => {
  const t0 = Date.now();
  let db: { ok: boolean; latencyMs: number; error?: string };
  try {
    await prisma.$queryRaw`SELECT 1`;
    db = { ok: true, latencyMs: Date.now() - t0 };
  } catch (e) {
    db = { ok: false, latencyMs: Date.now() - t0, error: (e as Error).message };
  }
  let storageOk = true;
  try {
    const p = path.resolve(env.STORAGE_DIR, '.health');
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, String(Date.now()));
  } catch {
    storageOk = false;
  }
  const [stuck, failed24h, outbox] = await Promise.all([
    prisma.receipt.count({ where: { status: { in: ['UPLOADED', 'RECOGNISING', 'OCR', 'ANALYSING', 'EXTRACTING', 'CHECKING'] }, updatedAt: { lt: new Date(Date.now() - 10 * 60_000) } } }),
    prisma.receipt.count({ where: { status: 'FAILED', updatedAt: { gte: new Date(Date.now() - 86_400_000) } } }),
    prisma.emailOutbox.count({ where: { createdAt: { gte: new Date(Date.now() - 86_400_000) } } }),
  ]);
  const mem = process.memoryUsage();
  res.json({
    status: db.ok && storageOk && stuck === 0 ? 'healthy' : 'degraded',
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    node: process.version,
    environment: env.NODE_ENV,
    database: db,
    storage: { ok: storageOk, driver: 'local-disk' },
    queue: { stuckReceipts: stuck, failedLast24h: failed24h },
    providers: { ocr: env.OCR_PROVIDER, ai: env.AI_PROVIDER, aiConfigured: geminiEnabled(), email: env.EMAIL_PROVIDER, malwareScanner: 'not configured' },
    email: { loggedLast24h: outbox },
    memory: { rssMb: Math.round(mem.rss / 1048576), heapUsedMb: Math.round(mem.heapUsed / 1048576) },
  });
});

platformRouter.get('/support', async (req, res) => {
  const status = str(req.query.status);
  const rows = await prisma.supportTicket.findMany({ where: status ? { status: status as Prisma.EnumTicketStatusFilter['equals'] } : {}, include: { requester: { select: { name: true, email: true } }, org: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 200 });
  res.json(rows);
});

platformRouter.patch('/support/:id', async (req, res) => {
  const body = parseBody(z.object({ status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']).optional(), priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(), reply: z.string().trim().min(2).max(4000).optional() }), req.body);
  const t = await prisma.supportTicket.findUnique({ where: { id: req.params.id } });
  if (!t) throw notFound('Ticket');
  const replies = (t.replies as unknown[]) ?? [];
  if (body.reply) replies.push({ author: req.auth!.name, body: body.reply, at: new Date().toISOString() });
  await prisma.supportTicket.update({ where: { id: t.id }, data: { status: body.status, priority: body.priority, replies: replies as Prisma.InputJsonValue } });
  if (body.reply) {
    const { notify } = await import('../lib/notify.js');
    await notify(t.requesterId, { type: 'SYSTEM', title: `Support replied: ${t.subject}`, body: body.reply.slice(0, 300), link: '/app/help' });
  }
  res.json({ ok: true });
});

platformRouter.get('/settings', async (_req, res) => {
  const row = await prisma.systemSetting.findUnique({ where: { key: 'features' } });
  res.json({ features: { ...DEFAULT_FEATURES, ...((row?.value as object) ?? {}) } });
});

platformRouter.put('/settings', async (req, res) => {
  const body = parseBody(z.object({ features: z.record(z.boolean()) }), req.body);
  const features = Object.fromEntries(Object.entries(body.features).filter(([k]) => k in DEFAULT_FEATURES));
  await prisma.systemSetting.upsert({ where: { key: 'features' }, create: { key: 'features', value: features }, update: { value: features } });
  invalidateFeatures();
  await audit(req, { orgId: null, action: 'platform.features_updated', entityType: 'SystemSetting', entityId: 'features', data: features });
  res.json({ ok: true });
});

platformRouter.get('/email-outbox', async (_req, res) => {
  res.json(await prisma.emailOutbox.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }));
});

platformRouter.get('/logs', async (req, res) => {
  const { skip, take, page, pageSize } = paging(req.query, 100);
  const q = str(req.query.q);
  const where: Prisma.AuditLogWhereInput = q ? { OR: [{ action: { contains: q, mode: 'insensitive' } }, { actorEmail: { contains: q, mode: 'insensitive' } }] } : {};
  const [items, total] = await Promise.all([prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }), prisma.auditLog.count({ where })]);
  res.json({ items, total, page, pageSize });
});

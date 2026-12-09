import { Router } from 'express';
import { z } from 'zod';
import { bankDetailsSchema, indianMobileSchema, permissionsFor, type OrgRole } from '@reimbursify/shared';
import { prisma } from '../lib/prisma.js';
import { parseBody } from '../lib/http.js';
import { decrypt, encrypt } from '../lib/crypto.js';
import { audit } from '../lib/audit.js';
import { NOTIFICATION_TYPES } from '../lib/notify.js';
import { getFeatures } from '../lib/features.js';

export const meRouter = Router();

meRouter.get('/', async (req, res) => {
  const a = req.auth!;
  const user = await prisma.user.findUniqueOrThrow({ where: { id: a.userId } });
  const memberships = await prisma.organizationMember.findMany({
    where: { userId: a.userId, status: 'ACTIVE', org: { deletedAt: null } },
    include: { org: { select: { id: true, name: true, isDemo: true, baseCurrency: true, fyStartMonth: true } }, department: { select: { id: true, name: true } }, manager: { include: { user: { select: { name: true } } } } },
  });
  const active = memberships.find((m) => m.orgId === a.orgId) ?? null;
  const features = await getFeatures();
  res.json({
    features,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      phone: user.phone,
      emailVerified: !!user.emailVerifiedAt,
      isPlatformAdmin: user.isPlatformAdmin,
      bank: user.bankAccountLast4 ? { accountHolder: user.bankAccountHolder, accountLast4: user.bankAccountLast4, ifsc: user.bankIfsc, upiId: user.upiId } : user.upiId ? { upiId: user.upiId } : null,
      createdAt: user.createdAt,
    },
    organizations: memberships.map((m) => ({ id: m.org.id, name: m.org.name, isDemo: m.org.isDemo, roles: m.roles })),
    activeOrg: active
      ? {
          id: active.org.id,
          name: active.org.name,
          isDemo: active.org.isDemo,
          baseCurrency: active.org.baseCurrency,
          fyStartMonth: active.org.fyStartMonth,
          memberId: active.id,
          roles: active.roles,
          permissions: permissionsFor(active.roles as OrgRole[]),
          title: active.title,
          employeeCode: active.employeeCode,
          department: active.department,
          managerName: active.manager?.user.name ?? null,
          costCenter: active.costCenter,
          approvalLimit: active.approvalLimit,
        }
      : null,
  });
});

meRouter.patch('/', async (req, res) => {
  const body = parseBody(z.object({ name: z.string().trim().min(2).max(80).optional(), phone: indianMobileSchema.optional().or(z.literal('')) }), req.body);
  await prisma.user.update({ where: { id: req.auth!.userId }, data: { name: body.name, phone: body.phone === '' ? null : body.phone } });
  res.json({ ok: true });
});

meRouter.put('/bank', async (req, res) => {
  const body = parseBody(bankDetailsSchema, req.body);
  await prisma.user.update({
    where: { id: req.auth!.userId },
    data: { bankAccountHolder: body.accountHolder, bankAccountEnc: encrypt(body.accountNumber), bankAccountLast4: body.accountNumber.slice(-4), bankIfsc: body.ifsc, upiId: body.upiId || null },
  });
  await audit(req, { action: 'user.bank_details_updated', entityType: 'User', entityId: req.auth!.userId });
  res.json({ ok: true });
});

meRouter.get('/notification-preferences', async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { notificationPrefs: true } });
  const prefs = (user.notificationPrefs ?? {}) as Record<string, { inApp?: boolean; email?: boolean }>;
  res.json(
    Object.entries(NOTIFICATION_TYPES).map(([type, def]) => ({ type, label: def.label, inApp: prefs[type]?.inApp ?? true, email: prefs[type]?.email ?? def.defaultEmail })),
  );
});

meRouter.put('/notification-preferences', async (req, res) => {
  const body = parseBody(z.array(z.object({ type: z.string(), inApp: z.boolean(), email: z.boolean() })), req.body);
  const prefs = Object.fromEntries(body.filter((p) => p.type in NOTIFICATION_TYPES).map((p) => [p.type, { inApp: p.inApp, email: p.email }]));
  await prisma.user.update({ where: { id: req.auth!.userId }, data: { notificationPrefs: prefs } });
  res.json({ ok: true });
});

/** Personal data export (DPDP / GDPR style). Bank account number is decrypted only for its owner. */
meRouter.get('/export', async (req, res) => {
  const userId = req.auth!.userId;
  const [user, claims, receipts, notifications] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId } }),
    prisma.claim.findMany({ where: { ownerId: userId, deletedAt: null }, include: { events: true, category: { select: { name: true } } } }),
    prisma.receipt.findMany({ where: { uploaderId: userId, deletedAt: null }, select: { id: true, originalName: true, merchant: true, receiptDate: true, totalAmount: true, createdAt: true } }),
    prisma.notification.findMany({ where: { userId } }),
  ]);
  await audit(req, { action: 'user.data_exported', entityType: 'User', entityId: userId });
  res.setHeader('content-disposition', `attachment; filename="reimbursify-my-data-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json({
    exportedAt: new Date().toISOString(),
    profile: { name: user.name, email: user.email, phone: user.phone, createdAt: user.createdAt, bankAccountHolder: user.bankAccountHolder, bankAccountNumber: user.bankAccountEnc ? decrypt(user.bankAccountEnc) : null, ifsc: user.bankIfsc, upiId: user.upiId },
    claims,
    receipts,
    notifications,
  });
});

/** Account deletion request: deactivates the account and removes personal bank data. Claims are retained per org retention policy. */
meRouter.post('/delete-account', async (req, res) => {
  const { confirm } = parseBody(z.object({ confirm: z.literal('DELETE') }), req.body);
  void confirm;
  await prisma.$transaction([
    prisma.user.update({ where: { id: req.auth!.userId }, data: { isActive: false, deletedAt: new Date(), bankAccountEnc: null, bankAccountLast4: null, bankIfsc: null, upiId: null, phone: null } }),
    prisma.refreshToken.updateMany({ where: { userId: req.auth!.userId }, data: { revokedAt: new Date() } }),
  ]);
  await audit(req, { action: 'user.account_deleted', entityType: 'User', entityId: req.auth!.userId });
  res.json({ ok: true });
});

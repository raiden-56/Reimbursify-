import { Router, type Request, type Response } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema, passwordSchema } from '@reimbursify/shared';
import { z } from 'zod';
import { env, isProd } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { badRequest, conflict, notFound, parseBody, unauthorized } from '../lib/http.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { email } from '../lib/notify.js';
import { audit } from '../lib/audit.js';
import { requireAuth, signAccessToken } from '../middleware/auth.js';
import { seedOrganizationDefaults } from '../services/orgDefaults.js';
import { assertFeature } from '../lib/features.js';

export const authRouter = Router();

const REFRESH_COOKIE = 'rf_rt';
const REFRESH_TTL_DAYS = 14;

const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message: 'Too many attempts. Please wait a few minutes and try again.' } } });

function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'strict',
    path: '/api/auth',
    maxAge: REFRESH_TTL_DAYS * 86_400_000,
  });
}

async function issueSession(req: Request, res: Response, userId: string, orgId: string | null, familyId: string = crypto.randomUUID()) {
  const refresh = randomToken(48);
  await prisma.refreshToken.create({
    data: {
      userId,
      orgId,
      familyId,
      tokenHash: sha256(refresh),
      expiresAt: new Date(Date.now() + REFRESH_TTL_DAYS * 86_400_000),
      userAgent: req.get('user-agent')?.slice(0, 250),
      ip: req.ip,
    },
  });
  setRefreshCookie(res, refresh);
  return { accessToken: signAccessToken(userId, orgId) };
}

async function pickOrg(userId: string, preferred?: string | null): Promise<string | null> {
  const memberships = await prisma.organizationMember.findMany({ where: { userId, status: 'ACTIVE', org: { deletedAt: null, isActive: true } }, select: { orgId: true }, orderBy: { joinedAt: 'asc' } });
  if (preferred && memberships.some((m) => m.orgId === preferred)) return preferred;
  return memberships[0]?.orgId ?? null;
}

async function sendVerification(userId: string, to: string) {
  const token = randomToken(32);
  await prisma.authToken.create({ data: { userId, type: 'VERIFY_EMAIL', tokenHash: sha256(token), expiresAt: new Date(Date.now() + 48 * 3600_000) } });
  const link = `${env.APP_URL}/verify-email?token=${token}`;
  await email.send(to, 'Verify your Reimbursify email', `Confirm your email address to finish setting up your account:\n${link}\n\nThis link expires in 48 hours.`);
  return link;
}

function slugify(name: string) {
  return `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'org'}-${crypto.randomBytes(3).toString('hex')}`;
}

authRouter.post('/register', authLimiter, async (req, res) => {
  const body = parseBody(registerSchema, req.body);
  if (!body.inviteToken) await assertFeature('selfServeSignup');
  const existing = await prisma.user.findUnique({ where: { email: body.email } });
  if (existing) throw conflict('An account with this email already exists. Sign in instead.');

  let invite = null as Awaited<ReturnType<typeof prisma.invitation.findUnique>>;
  if (body.inviteToken) {
    invite = await prisma.invitation.findUnique({ where: { tokenHash: sha256(body.inviteToken) } });
    if (!invite || invite.acceptedAt || invite.revokedAt || invite.expiresAt < new Date()) throw badRequest('This invitation is invalid or has expired.');
    if (invite.email !== body.email) throw badRequest('Use the email address the invitation was sent to.');
  }

  const user = await prisma.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: {
        email: body.email,
        name: body.name,
        passwordHash: await bcrypt.hash(body.password, 12),
        // Accepting an emailed invitation proves control of the address.
        emailVerifiedAt: invite ? new Date() : null,
      },
    });
    if (invite) {
      await tx.organizationMember.create({ data: { orgId: invite.orgId, userId: u.id, roles: invite.roles.includes('EMPLOYEE') ? invite.roles : ['EMPLOYEE', ...invite.roles], departmentId: invite.departmentId, managerId: invite.managerId } });
      await tx.invitation.update({ where: { id: invite.id }, data: { acceptedAt: new Date() } });
    } else if (body.organizationName) {
      const org = await tx.organization.create({
        data: {
          name: body.organizationName,
          slug: slugify(body.organizationName),
          settings: { paymentCycle: { frequency: 'MONTHLY', dayOfMonth: 25, processingDays: 2 }, approvalSlaDays: 3, claimDeadlineDay: 25 },
          subscription: { create: { plan: 'FREE', status: 'TRIALING', seats: 10, currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000) } },
        },
      });
      const m = await tx.organizationMember.create({ data: { orgId: org.id, userId: u.id, roles: ['EMPLOYEE', 'MANAGER', 'FINANCE', 'ORG_ADMIN'] } });
      await seedOrganizationDefaults(tx, org.id, m.id);
    }
    return u;
  });

  const devLink = invite ? null : await sendVerification(user.id, user.email);
  await audit(req, { orgId: invite?.orgId ?? null, action: 'user.registered', entityType: 'User', entityId: user.id });
  const orgId = await pickOrg(user.id);
  const session = await issueSession(req, res, user.id, orgId);
  res.status(201).json({ ...session, ...(isProd || !devLink ? {} : { devVerificationLink: devLink }) });
});

authRouter.post('/login', authLimiter, async (req, res) => {
  const body = parseBody(loginSchema, req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  // Constant-ish time: always run bcrypt so response time does not reveal whether the email exists.
  const ok = await bcrypt.compare(body.password, user?.passwordHash ?? '$2a$12$0000000000000000000000000000000000000000000000000000');
  if (!user || !ok || !user.isActive || user.deletedAt) {
    await audit(req, { action: 'auth.login_failed', entityType: 'User', entityId: user?.id ?? null, data: { email: body.email } });
    throw unauthorized('That email and password combination is not correct.');
  }
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  const orgId = await pickOrg(user.id, user.defaultOrgId);
  const session = await issueSession(req, res, user.id, orgId);
  await audit(req, { orgId, action: 'auth.login', entityType: 'User', entityId: user.id });
  res.json(session);
});

authRouter.post('/refresh', async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
  if (!token) throw unauthorized('No active session.');
  const row = await prisma.refreshToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!row) throw unauthorized('No active session.');
  if (row.revokedAt) {
    // Reuse of a rotated token signals theft: revoke the whole family.
    await prisma.refreshToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(req, { action: 'auth.refresh_reuse_detected', entityType: 'User', entityId: row.userId });
    res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
    throw unauthorized('Your session was ended for security reasons. Please sign in again.');
  }
  if (row.expiresAt < new Date()) throw unauthorized('Your session has expired. Please sign in again.');
  const user = await prisma.user.findFirst({ where: { id: row.userId, isActive: true, deletedAt: null } });
  if (!user) throw unauthorized();
  await prisma.refreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
  const orgId = await pickOrg(user.id, (req.body as { orgId?: string })?.orgId ?? row.orgId);
  res.json(await issueSession(req, res, user.id, orgId, row.familyId));
});

authRouter.post('/logout', async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
  if (token) await prisma.refreshToken.updateMany({ where: { tokenHash: sha256(token) }, data: { revokedAt: new Date() } });
  res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
  res.status(204).end();
});

authRouter.post('/switch-org', requireAuth, async (req, res) => {
  const { orgId } = parseBody(z.object({ orgId: z.string() }), req.body);
  const m = await prisma.organizationMember.findFirst({ where: { orgId, userId: req.auth!.userId, status: 'ACTIVE' } });
  if (!m) throw notFound('Organization');
  await prisma.user.update({ where: { id: req.auth!.userId }, data: { defaultOrgId: orgId } });
  const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
  if (token) await prisma.refreshToken.updateMany({ where: { tokenHash: sha256(token) }, data: { revokedAt: new Date() } });
  res.json(await issueSession(req, res, req.auth!.userId, orgId));
});

authRouter.post('/verify-email', async (req, res) => {
  const { token } = parseBody(z.object({ token: z.string().min(10) }), req.body);
  const row = await prisma.authToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!row || row.type !== 'VERIFY_EMAIL' || row.usedAt || row.expiresAt < new Date()) throw badRequest('This verification link is invalid or has expired.');
  await prisma.$transaction([
    prisma.authToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
    prisma.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: new Date() } }),
  ]);
  res.json({ ok: true });
});

authRouter.post('/resend-verification', requireAuth, authLimiter, async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId } });
  if (user.emailVerifiedAt) return void res.json({ ok: true, alreadyVerified: true });
  const link = await sendVerification(user.id, user.email);
  res.json({ ok: true, ...(isProd ? {} : { devVerificationLink: link }) });
});

authRouter.post('/forgot-password', authLimiter, async (req, res) => {
  const { email: addr } = parseBody(forgotPasswordSchema, req.body);
  const user = await prisma.user.findUnique({ where: { email: addr } });
  let devLink: string | undefined;
  if (user && user.isActive) {
    const token = randomToken(32);
    await prisma.authToken.create({ data: { userId: user.id, type: 'RESET_PASSWORD', tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3600_000) } });
    devLink = `${env.APP_URL}/reset-password?token=${token}`;
    await email.send(user.email, 'Reset your Reimbursify password', `Use this link to choose a new password. It expires in 1 hour.\n${devLink}\n\nIf you didn't ask for this, you can ignore this email.`);
  }
  // Same response either way so the endpoint can't be used to discover accounts.
  res.json({ ok: true, ...(isProd || !devLink ? {} : { devResetLink: devLink }) });
});

authRouter.post('/reset-password', authLimiter, async (req, res) => {
  const body = parseBody(resetPasswordSchema, req.body);
  const row = await prisma.authToken.findUnique({ where: { tokenHash: sha256(body.token) } });
  if (!row || row.type !== 'RESET_PASSWORD' || row.usedAt || row.expiresAt < new Date()) throw badRequest('This reset link is invalid or has expired. Request a new one.');
  await prisma.$transaction([
    prisma.authToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
    prisma.user.update({ where: { id: row.userId }, data: { passwordHash: await bcrypt.hash(body.password, 12) } }),
    prisma.refreshToken.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  await audit(req, { action: 'auth.password_reset', entityType: 'User', entityId: row.userId });
  res.json({ ok: true });
});

authRouter.post('/change-password', requireAuth, async (req, res) => {
  const body = parseBody(z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema }), req.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId } });
  if (!(await bcrypt.compare(body.currentPassword, user.passwordHash))) throw badRequest('Your current password is not correct.');
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(body.newPassword, 12) } });
  await audit(req, { action: 'auth.password_changed', entityType: 'User', entityId: user.id });
  res.json({ ok: true });
});

/* ------------------------------ invitations ------------------------------ */

authRouter.get('/invitations/:token', async (req, res) => {
  const inv = await prisma.invitation.findUnique({ where: { tokenHash: sha256(req.params.token) }, include: { org: { select: { name: true } } } });
  if (!inv || inv.revokedAt || inv.acceptedAt || inv.expiresAt < new Date()) throw notFound('Invitation');
  const existing = await prisma.user.findUnique({ where: { email: inv.email }, select: { id: true } });
  res.json({ email: inv.email, name: inv.name, organizationName: inv.org.name, roles: inv.roles, hasAccount: !!existing });
});

authRouter.post('/invitations/:token/accept', requireAuth, async (req, res) => {
  const inv = await prisma.invitation.findUnique({ where: { tokenHash: sha256(String(req.params.token)) } });
  if (!inv || inv.revokedAt || inv.acceptedAt || inv.expiresAt < new Date()) throw notFound('Invitation');
  if (inv.email !== req.auth!.email) throw badRequest('This invitation was sent to a different email address.');
  await prisma.$transaction([
    prisma.organizationMember.upsert({
      where: { orgId_userId: { orgId: inv.orgId, userId: req.auth!.userId } },
      create: { orgId: inv.orgId, userId: req.auth!.userId, roles: inv.roles.includes('EMPLOYEE') ? inv.roles : ['EMPLOYEE', ...inv.roles], departmentId: inv.departmentId, managerId: inv.managerId },
      update: { status: 'ACTIVE' },
    }),
    prisma.invitation.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } }),
  ]);
  await audit(req, { orgId: inv.orgId, action: 'member.joined', entityType: 'Invitation', entityId: inv.id });
  res.json(await issueSession(req, res, req.auth!.userId, inv.orgId));
});

/** Users without an organization (individuals) can create one later. */
authRouter.post('/organizations', requireAuth, async (req, res) => {
  const { name } = parseBody(z.object({ name: z.string().trim().min(2).max(120) }), req.body);
  const org = await prisma.$transaction(async (tx) => {
    const o = await tx.organization.create({
      data: {
        name,
        slug: slugify(name),
        settings: { paymentCycle: { frequency: 'MONTHLY', dayOfMonth: 25, processingDays: 2 }, approvalSlaDays: 3, claimDeadlineDay: 25 },
        subscription: { create: { plan: 'FREE', status: 'TRIALING', seats: 10, currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000) } },
      },
    });
    const m = await tx.organizationMember.create({ data: { orgId: o.id, userId: req.auth!.userId, roles: ['EMPLOYEE', 'MANAGER', 'FINANCE', 'ORG_ADMIN'] } });
    await seedOrganizationDefaults(tx, o.id, m.id);
    return o;
  });
  await audit(req, { orgId: org.id, action: 'org.created', entityType: 'Organization', entityId: org.id });
  res.status(201).json(await issueSession(req, res, req.auth!.userId, org.id));
});


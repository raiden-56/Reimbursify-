import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { hasPermission, type OrgRole, type Permission } from '@reimbursify/shared';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { forbidden, unauthorized } from '../lib/http.js';

export interface AuthContext {
  userId: string;
  email: string;
  name: string;
  isPlatformAdmin: boolean;
  orgId: string | null;
  memberId: string | null;
  roles: OrgRole[];
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

interface AccessClaims {
  sub: string;
  org?: string | null;
}

export function signAccessToken(userId: string, orgId: string | null): string {
  return jwt.sign({ org: orgId } satisfies Omit<AccessClaims, 'sub'>, env.JWT_ACCESS_SECRET, {
    subject: userId,
    expiresIn: '15m',
    issuer: 'reimbursify',
  });
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.get('authorization');
  if (!header?.startsWith('Bearer ')) return next(unauthorized());
  let claims: AccessClaims;
  try {
    claims = jwt.verify(header.slice(7), env.JWT_ACCESS_SECRET, { issuer: 'reimbursify' }) as AccessClaims;
  } catch {
    return next(unauthorized('Your session has expired. Please sign in again.'));
  }
  const user = await prisma.user.findFirst({ where: { id: claims.sub, isActive: true, deletedAt: null } });
  if (!user) return next(unauthorized());

  let memberId: string | null = null;
  let roles: OrgRole[] = [];
  let orgId: string | null = null;
  if (claims.org) {
    // Membership is re-read on every request so role changes and suspensions apply immediately.
    const m = await prisma.organizationMember.findFirst({
      where: { orgId: claims.org, userId: user.id, status: 'ACTIVE', org: { deletedAt: null, isActive: true } },
    });
    if (m) {
      memberId = m.id;
      roles = m.roles as OrgRole[];
      orgId = m.orgId;
    }
  }
  req.auth = { userId: user.id, email: user.email, name: user.name, isPlatformAdmin: user.isPlatformAdmin, orgId, memberId, roles };
  next();
}

/** Requires an active organization membership; narrows req.auth for handlers. */
export function requireOrg(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth?.orgId || !req.auth.memberId) return next(forbidden('Join or create an organization to use this feature.'));
  next();
}

export function requirePermission(...perms: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth?.orgId) return next(forbidden());
    if (!perms.some((p) => hasPermission(req.auth!.roles, p))) return next(forbidden());
    next();
  };
}

export function requirePlatformAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth?.isPlatformAdmin) return next(forbidden());
  next();
}

export type OrgRequest = Request & { auth: AuthContext & { orgId: string; memberId: string } };

/** Narrow helper for handlers mounted behind requireOrg. */
export function orgCtx(req: Request) {
  const a = req.auth!;
  return { orgId: a.orgId!, memberId: a.memberId!, userId: a.userId, roles: a.roles, name: a.name };
}

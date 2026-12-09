import type { Request } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from './prisma.js';

export async function audit(
  req: Request | null,
  entry: { orgId?: string | null; action: string; entityType: string; entityId?: string | null; data?: Prisma.InputJsonValue },
  tx: Prisma.TransactionClient = prisma,
): Promise<void> {
  await tx.auditLog.create({
    data: {
      orgId: entry.orgId ?? req?.auth?.orgId ?? null,
      actorId: req?.auth?.userId ?? null,
      actorEmail: req?.auth?.email ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      data: entry.data,
      ip: req?.ip ?? null,
      userAgent: req?.get('user-agent')?.slice(0, 250) ?? null,
    },
  });
}

import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { InvalidTransitionError } from '@reimbursify/shared';
import { ZodError, type ZodTypeAny, type z } from 'zod';
import { isProd } from '../config/env.js';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code = 'ERROR',
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (msg: string, details?: unknown) => new HttpError(400, msg, 'BAD_REQUEST', details);
export const unauthorized = (msg = 'Please sign in to continue.') => new HttpError(401, msg, 'UNAUTHORIZED');
export const forbidden = (msg = 'You do not have permission to do that.') => new HttpError(403, msg, 'FORBIDDEN');
/** Use 404 (not 403) for cross-tenant lookups so IDs from other organizations are not confirmed to exist. */
export const notFound = (what = 'Resource') => new HttpError(404, `${what} not found.`, 'NOT_FOUND');
export const conflict = (msg: string, details?: unknown) => new HttpError(409, msg, 'CONFLICT', details);

export function parseBody<S extends ZodTypeAny>(schema: S, body: unknown): z.infer<S> {
  const r = schema.safeParse(body);
  if (!r.success) throw badRequest('Some fields need attention.', r.error.flatten());
  return r.data;
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Some fields need attention.', details: err.flatten() } });
    return;
  }
  if (err instanceof InvalidTransitionError) {
    res.status(409).json({ error: { code: 'INVALID_TRANSITION', message: err.message } });
    return;
  }
  // Database unreachable (container stopped, wrong DATABASE_URL, cold-starting host).
  if (err instanceof Prisma.PrismaClientInitializationError || (err instanceof Prisma.PrismaClientKnownRequestError && ['P1001', 'P1002', 'P1017'].includes(err.code))) {
    console.error('[db unavailable]', (err as Error).message.split('\n').filter(Boolean).pop());
    res.status(503).json({ error: { code: 'DB_UNAVAILABLE', message: 'The service can’t reach its database right now. Please try again in a minute.' } });
    return;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json({ error: { code: 'CONFLICT', message: 'A record with these details already exists.' } });
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Record not found.' } });
      return;
    }
  }
  const e = err as { type?: string; code?: string; message?: string };
  if (e?.type === 'entity.too.large' || e?.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ error: { code: 'TOO_LARGE', message: 'That file is too large.' } });
    return;
  }
  console.error('[unhandled]', err);
  res.status(500).json({
    error: { code: 'INTERNAL', message: 'Something went wrong on our side. Please try again.', ...(isProd ? {} : { debug: e?.message }) },
  });
}

/** Pagination helper: ?page=1&pageSize=20 */
export function paging(q: Request['query'], maxSize = 100) {
  const page = Math.max(1, Number.parseInt(String(q.page ?? '1'), 10) || 1);
  const pageSize = Math.min(maxSize, Math.max(1, Number.parseInt(String(q.pageSize ?? '20'), 10) || 20));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined);

export function isoDate(d: Date | null | undefined): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

/** Parse "YYYY-MM-DD" as a UTC date for @db.Date columns. */
export function dateOnly(iso: string): Date {
  return new Date(`${iso.slice(0, 10)}T00:00:00.000Z`);
}

export function todayISO(): string {
  // Organizations run in IST by default; compute the IST calendar date.
  const ist = new Date(Date.now() + 5.5 * 3600_000);
  return ist.toISOString().slice(0, 10);
}

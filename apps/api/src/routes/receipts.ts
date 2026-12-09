import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { badRequest, conflict, isoDate, notFound, paging, parseBody, str } from '../lib/http.js';
import { assertAllowedFile, safeFilename, scanForMalware, upload } from '../lib/files.js';
import { newFileKey, storage } from '../lib/storage.js';
import { sha256 } from '../lib/crypto.js';
import { audit } from '../lib/audit.js';
import { orgCtx } from '../middleware/auth.js';
import { imageDHash } from '../services/ai/ocr.js';
import { enqueueReceipt } from '../services/receiptPipeline.js';

export const receiptsRouter = Router();

function serialize(r: Prisma.ReceiptGetPayload<{ include: { claim: { select: { id: true; number: true; status: true; title: true } } } }>) {
  return {
    id: r.id,
    originalName: r.originalName,
    mimeType: r.mimeType,
    sizeBytes: r.sizeBytes,
    source: r.source,
    status: r.status,
    statusDetail: r.statusDetail,
    scanStatus: r.scanStatus,
    ocrEngine: r.ocrEngine,
    overallConfidence: r.overallConfidence,
    merchant: r.merchant,
    receiptDate: isoDate(r.receiptDate),
    totalAmount: r.totalAmount,
    currency: r.currency,
    invoiceNumber: r.invoiceNumber,
    categoryCode: r.categoryCode,
    extraction: r.extraction,
    duplicateMatches: r.duplicateMatches ?? [],
    claim: r.claim,
    error: r.error,
    createdAt: r.createdAt.toISOString(),
    processedAt: r.processedAt?.toISOString() ?? null,
  };
}

const include = { claim: { select: { id: true, number: true, status: true, title: true } } } as const;

receiptsRouter.post('/', upload.array('files', 10), async (req, res) => {
  const ctx = orgCtx(req);
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  if (!files.length) throw badRequest('Choose at least one receipt to upload.');
  const source = ['CAMERA', 'UPLOAD', 'EMAIL', 'IMPORT'].includes(String(req.body?.source)) ? String(req.body.source) : 'UPLOAD';
  // Validate everything before storing anything.
  const typed = files.map((f) => ({ f, t: assertAllowedFile(f) }));
  const created = [];
  for (const { f, t } of typed) {
    const scan = await scanForMalware(f.buffer);
    if (scan === 'INFECTED') throw badRequest(`“${f.originalname}” was blocked by the malware scanner.`);
    const key = newFileKey(ctx.orgId, 'receipts', t.ext);
    await storage.put(key, f.buffer);
    const r = await prisma.receipt.create({
      data: {
        orgId: ctx.orgId,
        uploaderId: ctx.userId,
        fileKey: key,
        originalName: safeFilename(f.originalname),
        mimeType: t.mime,
        sizeBytes: f.size,
        sha256: sha256(f.buffer),
        phash: t.kind === 'image' && t.mime !== 'image/heic' ? await imageDHash(f.buffer) : null,
        scanStatus: scan,
        source,
      },
      include,
    });
    enqueueReceipt(r.id);
    created.push(serialize(r));
  }
  await audit(req, { action: 'receipt.uploaded', entityType: 'Receipt', data: { count: created.length, ids: created.map((c) => c.id) } });
  res.status(201).json(created);
});

receiptsRouter.get('/', async (req, res) => {
  const ctx = orgCtx(req);
  const { skip, take, page, pageSize } = paging(req.query, 60);
  const q = str(req.query.q);
  const status = str(req.query.status); // unsubmitted | claimed | processing | needs_manual
  const category = str(req.query.category);
  const from = str(req.query.from);
  const to = str(req.query.to);
  const minAmount = str(req.query.minAmount);
  const maxAmount = str(req.query.maxAmount);
  const duplicatesOnly = req.query.duplicates === '1';
  const where: Prisma.ReceiptWhereInput = {
    orgId: ctx.orgId,
    uploaderId: ctx.userId,
    deletedAt: null,
    ...(q
      ? { OR: [{ merchant: { contains: q, mode: 'insensitive' } }, { originalName: { contains: q, mode: 'insensitive' } }, { invoiceNumber: { contains: q, mode: 'insensitive' } }] }
      : {}),
    ...(category ? { categoryCode: category } : {}),
    ...(from || to ? { receiptDate: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } } : {}),
    ...(minAmount || maxAmount ? { totalAmount: { ...(minAmount ? { gte: Math.round(Number(minAmount) * 100) } : {}), ...(maxAmount ? { lte: Math.round(Number(maxAmount) * 100) } : {}) } } : {}),
    ...(status === 'unsubmitted' ? { OR: [{ claim: null }, { claim: { status: 'DRAFT' } }], status: { in: ['READY', 'NEEDS_MANUAL'] } } : {}),
    ...(status === 'claimed' ? { claim: { isNot: null, status: { not: 'DRAFT' } } } : {}),
    ...(status === 'processing' ? { status: { in: ['UPLOADED', 'RECOGNISING', 'OCR', 'ANALYSING', 'EXTRACTING', 'CHECKING'] } } : {}),
    ...(status === 'needs_manual' ? { status: { in: ['NEEDS_MANUAL', 'FAILED'] } } : {}),
    ...(duplicatesOnly ? { AND: [{ NOT: { duplicateMatches: { equals: Prisma.DbNull } } }, { NOT: { duplicateMatches: { equals: [] } } }] } : {}),
  } as Prisma.ReceiptWhereInput;
  const sort = str(req.query.sort) ?? 'createdAt';
  const dir = req.query.dir === 'asc' ? 'asc' : 'desc';
  const orderBy: Prisma.ReceiptOrderByWithRelationInput =
    sort === 'amount' ? { totalAmount: dir } : sort === 'date' ? { receiptDate: dir } : sort === 'merchant' ? { merchant: dir } : { createdAt: dir };
  const [items, total, unsubmitted] = await Promise.all([
    prisma.receipt.findMany({ where, include, skip, take, orderBy }),
    prisma.receipt.count({ where }),
    prisma.receipt.count({ where: { orgId: ctx.orgId, uploaderId: ctx.userId, deletedAt: null, status: { in: ['READY', 'NEEDS_MANUAL'] }, OR: [{ claim: null }, { claim: { status: 'DRAFT' } }] } }),
  ]);
  res.json({ items: items.map(serialize), total, page, pageSize, unsubmitted });
});

async function findOwn(req: Parameters<typeof orgCtx>[0], id: string) {
  const ctx = orgCtx(req);
  const r = await prisma.receipt.findFirst({ where: { id, orgId: ctx.orgId, deletedAt: null }, include });
  if (!r) throw notFound('Receipt');
  if (r.uploaderId !== ctx.userId) {
    // Approvers / finance / admins of the same org may view receipts attached to claims they can see.
    const canSee = ctx.roles.some((x) => x === 'FINANCE' || x === 'ORG_ADMIN' || x === 'MANAGER') && r.claim;
    if (!canSee) throw notFound('Receipt');
  }
  return r;
}

receiptsRouter.get('/:id', async (req, res) => {
  res.json(serialize(await findOwn(req, req.params.id)));
});

/** Streams the original file after authorisation. Never exposed through a public URL. */
receiptsRouter.get('/:id/file', async (req, res) => {
  const r = await findOwn(req, req.params.id);
  if (r.uploaderId !== req.auth!.userId && r.claim) {
    const { assertCanView } = await import('../services/claims.js');
    const claim = await prisma.claim.findUniqueOrThrow({ where: { id: r.claim.id } });
    await assertCanView(claim, { ...orgCtx(req) });
  }
  const buf = await storage.get(r.fileKey);
  res.setHeader('content-type', r.mimeType);
  res.setHeader('cache-control', 'private, no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('content-disposition', `${req.query.download === '1' ? 'attachment' : 'inline'}; filename="${r.originalName}"`);
  res.send(buf);
});

receiptsRouter.post('/:id/retry', async (req, res) => {
  const r = await findOwn(req, req.params.id);
  if (r.uploaderId !== req.auth!.userId) throw notFound('Receipt');
  if (!['FAILED', 'NEEDS_MANUAL'].includes(r.status)) throw badRequest('This receipt is not waiting for a retry.');
  await prisma.receipt.update({ where: { id: r.id }, data: { status: 'UPLOADED', attempts: 0, error: null, statusDetail: null } });
  enqueueReceipt(r.id);
  res.json({ ok: true });
});

receiptsRouter.patch('/:id', async (req, res) => {
  const r = await findOwn(req, req.params.id);
  if (r.uploaderId !== req.auth!.userId) throw notFound('Receipt');
  const body = parseBody(z.object({ merchant: z.string().trim().max(120).optional(), totalAmount: z.number().int().nonnegative().optional(), receiptDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), categoryCode: z.string().optional() }), req.body);
  await prisma.receipt.update({
    where: { id: r.id },
    data: { merchant: body.merchant, totalAmount: body.totalAmount, receiptDate: body.receiptDate ? new Date(`${body.receiptDate}T00:00:00Z`) : undefined, categoryCode: body.categoryCode },
  });
  res.json({ ok: true });
});

receiptsRouter.delete('/:id', async (req, res) => {
  const r = await findOwn(req, req.params.id);
  if (r.uploaderId !== req.auth!.userId) throw notFound('Receipt');
  if (r.claim && r.claim.status !== 'DRAFT' && r.claim.status !== 'CANCELLED') throw conflict('This receipt is attached to a submitted claim and must be kept for audit.');
  await prisma.$transaction(async (tx) => {
    if (r.claim) await tx.claim.update({ where: { id: r.claim.id }, data: { receiptId: null } });
    await tx.receipt.update({ where: { id: r.id }, data: { deletedAt: new Date() } });
  });
  await audit(req, { action: 'receipt.deleted', entityType: 'Receipt', entityId: r.id });
  res.status(204).end();
});

import { Router, type Request } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import {
  assertTransition,
  claimInputSchema,
  computeMileage,
  convertToBase,
  DEFAULT_MILEAGE_RATES,
  eligibilityCheckSchema,
  findDuplicates,
  type ClaimInput,
  type ReceiptExtraction,
} from '@reimbursify/shared';
import { prisma } from '../lib/prisma.js';
import { badRequest, conflict, dateOnly, isoDate, notFound, paging, parseBody, str } from '../lib/http.js';
import { assertAllowedFile, safeFilename, upload } from '../lib/files.js';
import { newFileKey, storage } from '../lib/storage.js';
import { audit } from '../lib/audit.js';
import { orgCtx } from '../middleware/auth.js';
import { evaluateForUser } from '../services/policy.js';
import {
  addEvent,
  assertCanView,
  claimInclude,
  getOrgSettings,
  nextClaimNumber,
  respondToInfoRequest,
  serializeClaim,
  submitClaim,
} from '../services/claims.js';
import { claimSummaryPdf } from '../services/documents.js';
import { assertFeature } from '../lib/features.js';

export const claimsRouter = Router();

interface DupMatch {
  id: string;
  claimId?: string | null;
  claimNumber?: string | null;
  claimTitle?: string | null;
  claimStatus?: string | null;
  score: number;
  level: string;
  reasons: string[];
}

async function computeDuplicates(orgId: string, input: { id?: string; receiptId?: string | null; invoiceNumber?: string | null; merchant?: string | null; expenseDate: string; amount: number }): Promise<DupMatch[]> {
  const out: DupMatch[] = [];
  if (input.receiptId) {
    const r = await prisma.receipt.findUnique({ where: { id: input.receiptId }, select: { duplicateMatches: true } });
    for (const m of ((r?.duplicateMatches as DupMatch[] | null) ?? [])) if (!input.id || m.claimId !== input.id) out.push(m);
  }
  // Claim-level check also catches manual entries without receipts.
  const others = await prisma.claim.findMany({
    where: { orgId, deletedAt: null, status: { notIn: ['CANCELLED', 'REJECTED'] }, ...(input.id ? { id: { not: input.id } } : {}), OR: [{ amount: input.amount }, ...(input.invoiceNumber ? [{ invoiceNumber: input.invoiceNumber }] : [])] },
    select: { id: true, number: true, title: true, status: true, invoiceNumber: true, merchant: true, expenseDate: true, amount: true, receiptId: true },
    take: 200,
  });
  const matches = findDuplicates(
    { id: input.id ?? 'new', invoiceNumber: input.invoiceNumber, merchant: input.merchant, date: input.expenseDate, total: input.amount },
    others.map((o) => ({ id: o.id, invoiceNumber: o.invoiceNumber, merchant: o.merchant, date: isoDate(o.expenseDate), total: o.amount, claimId: o.id })),
  );
  for (const m of matches) {
    if (out.some((o) => o.claimId === m.claimId)) continue;
    const o = others.find((x) => x.id === m.id)!;
    out.push({ ...m, claimNumber: o.number, claimTitle: o.title, claimStatus: o.status });
  }
  return out;
}

async function normalizeInput(req: Request, body: ClaimInput, existingId?: string) {
  const ctx = orgCtx(req);
  const category = await prisma.expenseCategory.findFirst({ where: { id: body.categoryId, orgId: ctx.orgId, isActive: true } });
  if (!category) throw badRequest('Choose a valid category.');
  let amount = body.amount;
  let mileage: Prisma.InputJsonValue | undefined;
  if (body.type === 'MILEAGE') {
    await assertFeature('mileageClaims');
    if (!body.mileage) throw badRequest('Enter the trip details for a mileage claim.');
    const { mileageRates } = await getOrgSettings(ctx.orgId);
    const rate = mileageRates?.[body.mileage.vehicleType] ?? DEFAULT_MILEAGE_RATES[body.mileage.vehicleType];
    amount = computeMileage(body.mileage.distanceKm, rate, body.mileage.roundTrip);
    mileage = { ...body.mileage, ratePerKm: rate };
  }
  let originalAmount: number | null = null;
  if (body.currency !== 'INR') {
    if (!body.originalAmount || !body.exchangeRate) throw badRequest('Enter the amount paid and the exchange rate to INR.');
    originalAmount = body.originalAmount;
    amount = convertToBase(body.originalAmount, body.currency, body.exchangeRate);
  }
  let receipt = null as Awaited<ReturnType<typeof prisma.receipt.findFirst>>;
  if (body.receiptId) {
    receipt = await prisma.receipt.findFirst({ where: { id: body.receiptId, orgId: ctx.orgId, uploaderId: ctx.userId, deletedAt: null }, include: { claim: { select: { id: true, status: true } } } });
    if (!receipt) throw badRequest('That receipt could not be found.');
    const linked = (receipt as unknown as { claim: { id: string; status: string } | null }).claim;
    if (linked && linked.id !== existingId && linked.status !== 'CANCELLED') throw conflict('This receipt is already attached to another claim.');
  }
  if (body.reportId) {
    const rep = await prisma.expenseReport.findFirst({ where: { id: body.reportId, orgId: ctx.orgId, ownerId: ctx.userId, deletedAt: null } });
    if (!rep) throw badRequest('That expense report could not be found.');
  }
  const extraction = receipt?.extraction as ReceiptExtraction | null | undefined;
  const duplicates = await computeDuplicates(ctx.orgId, { id: existingId, receiptId: body.receiptId, invoiceNumber: body.invoiceNumber, merchant: body.merchant, expenseDate: body.expenseDate, amount });
  const eligibility = await evaluateForUser({
    orgId: ctx.orgId,
    ownerId: ctx.userId,
    categoryId: category.id,
    amount,
    currency: body.currency,
    expenseDate: body.expenseDate,
    hasReceipt: !!body.receiptId || body.type === 'MILEAGE' || (existingId ? (await prisma.attachment.count({ where: { claimId: existingId, deletedAt: null } })) > 0 : false),
    hasGstin: !!body.gstin,
    businessPurpose: body.businessPurpose,
    // Once the user has reviewed and saved the fields, extraction confidence no longer blocks.
    extractionConfidence: null,
    duplicateSuspected: duplicates.length > 0 && !body.duplicateResolution,
    excludeClaimId: existingId,
  });
  const member = await prisma.organizationMember.findUniqueOrThrow({ where: { id: ctx.memberId } });
  return {
    category,
    receipt,
    extraction,
    data: {
      type: body.type,
      title: body.title,
      categoryId: category.id,
      merchant: body.merchant ?? null,
      expenseDate: dateOnly(body.expenseDate),
      amount,
      currency: body.currency,
      originalAmount,
      exchangeRate: body.currency !== 'INR' ? body.exchangeRate ?? null : null,
      businessPurpose: body.businessPurpose ?? null,
      notes: body.notes ?? null,
      projectCode: body.projectCode ?? null,
      costCenter: body.costCenter ?? member.costCenter ?? null,
      departmentId: member.departmentId,
      invoiceNumber: body.invoiceNumber ?? null,
      gstin: body.gstin ? body.gstin.toUpperCase() : null,
      taxAmount: body.taxAmount ?? null,
      receiptId: body.receiptId ?? null,
      reportId: body.reportId ?? null,
      mileage,
      eligibility: eligibility as unknown as Prisma.InputJsonValue,
      eligibilityStatus: eligibility.status,
      eligibleAmount: eligibility.eligibleAmount,
      duplicateMatches: duplicates as unknown as Prisma.InputJsonValue,
      duplicateResolution: body.duplicateResolution ?? null,
    },
  };
}

claimsRouter.post('/', async (req, res) => {
  const ctx = orgCtx(req);
  const body = parseBody(claimInputSchema.extend({ submit: z.boolean().optional() }), req.body);
  const n = await normalizeInput(req, body);
  const claim = await prisma.$transaction(async (tx) => {
    const c = await tx.claim.create({ data: { ...n.data, orgId: ctx.orgId, ownerId: ctx.userId, memberId: ctx.memberId, number: await nextClaimNumber(tx, ctx.orgId) } });
    if (n.receipt) {
      await tx.claimEvent.create({ data: { claimId: c.id, type: 'RECEIPT_UPLOADED', message: `Receipt uploaded: ${n.receipt.originalName}`, actorId: ctx.userId, actorName: ctx.name, createdAt: n.receipt.createdAt } });
      if (n.receipt.processedAt)
        await tx.claimEvent.create({ data: { claimId: c.id, type: 'EXTRACTED', message: `Details extracted (${n.receipt.ocrEngine ?? 'manual'}) and reviewed by ${ctx.name}`, actorName: 'Reimbursify', createdAt: n.receipt.processedAt } });
    }
    await addEvent(tx, c.id, 'CREATED', body.type === 'MILEAGE' ? 'Mileage claim created' : 'Draft created', ctx);
    return c;
  });
  await audit(req, { action: 'claim.created', entityType: 'Claim', entityId: claim.id });
  if (body.submit) await submitClaim(claim.id, ctx);
  const full = await prisma.claim.findUniqueOrThrow({ where: { id: claim.id }, include: claimInclude });
  res.status(201).json(await serializeClaim(full, ctx, { detail: true }));
});

claimsRouter.get('/', async (req, res) => {
  const ctx = orgCtx(req);
  const { skip, take, page, pageSize } = paging(req.query);
  const q = str(req.query.q);
  const statuses = str(req.query.status)?.split(',').filter(Boolean);
  const where: Prisma.ClaimWhereInput = {
    orgId: ctx.orgId,
    ownerId: ctx.userId,
    deletedAt: null,
    ...(statuses?.length ? { status: { in: statuses as Prisma.EnumClaimStatusFilter['in'] } } : {}),
    ...(str(req.query.category) ? { categoryId: str(req.query.category) } : {}),
    ...(str(req.query.reportId) ? { reportId: str(req.query.reportId) } : {}),
    ...(str(req.query.from) || str(req.query.to) ? { expenseDate: { ...(str(req.query.from) ? { gte: dateOnly(str(req.query.from)!) } : {}), ...(str(req.query.to) ? { lte: dateOnly(str(req.query.to)!) } : {}) } } : {}),
    ...(q ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { merchant: { contains: q, mode: 'insensitive' } }, { number: { contains: q, mode: 'insensitive' } }] } : {}),
  };
  const sortKey = str(req.query.sort) ?? 'createdAt';
  const dir = req.query.dir === 'asc' ? 'asc' : 'desc';
  const orderBy: Prisma.ClaimOrderByWithRelationInput =
    sortKey === 'amount' ? { amount: dir } : sortKey === 'expenseDate' ? { expenseDate: dir } : sortKey === 'status' ? { status: dir } : sortKey === 'title' ? { title: dir } : { createdAt: dir };
  const [rows, total] = await Promise.all([prisma.claim.findMany({ where, include: claimInclude, orderBy, skip, take }), prisma.claim.count({ where })]);
  res.json({ items: await Promise.all(rows.map((r) => serializeClaim(r, ctx))), total, page, pageSize });
});

async function loadOwnEditable(req: Request, id: string) {
  const ctx = orgCtx(req);
  const claim = await prisma.claim.findFirst({ where: { id, orgId: ctx.orgId, ownerId: ctx.userId, deletedAt: null } });
  if (!claim) throw notFound('Claim');
  return claim;
}

claimsRouter.get('/:id', async (req, res) => {
  const ctx = orgCtx(req);
  const claim = await prisma.claim.findFirst({ where: { id: req.params.id, orgId: ctx.orgId, deletedAt: null }, include: claimInclude });
  if (!claim) throw notFound('Claim');
  await assertCanView(claim, ctx);
  res.json(await serializeClaim(claim, ctx, { detail: true }));
});

claimsRouter.patch('/:id', async (req, res) => {
  const ctx = orgCtx(req);
  const claim = await loadOwnEditable(req, req.params.id);
  if (!['DRAFT', 'INFO_REQUESTED'].includes(claim.status)) throw conflict('Only drafts and claims waiting for your information can be edited.');
  const body = parseBody(claimInputSchema, req.body);
  const n = await normalizeInput(req, body, claim.id);
  await prisma.$transaction(async (tx) => {
    await tx.claim.update({ where: { id: claim.id }, data: n.data });
    await addEvent(tx, claim.id, 'EDITED', 'Claim details updated', ctx);
  });
  const full = await prisma.claim.findUniqueOrThrow({ where: { id: claim.id }, include: claimInclude });
  res.json(await serializeClaim(full, ctx, { detail: true }));
});

claimsRouter.delete('/:id', async (req, res) => {
  const claim = await loadOwnEditable(req, req.params.id);
  if (claim.status !== 'DRAFT') throw conflict('Only drafts can be deleted. Cancel a submitted claim instead.');
  await prisma.claim.update({ where: { id: claim.id }, data: { deletedAt: new Date(), receiptId: null } });
  await audit(req, { action: 'claim.draft_deleted', entityType: 'Claim', entityId: claim.id });
  res.status(204).end();
});

claimsRouter.post('/:id/submit', async (req, res) => {
  const ctx = orgCtx(req);
  await submitClaim(req.params.id, ctx);
  await audit(req, { action: 'claim.submitted', entityType: 'Claim', entityId: req.params.id });
  const full = await prisma.claim.findUniqueOrThrow({ where: { id: req.params.id }, include: claimInclude });
  res.json(await serializeClaim(full, ctx, { detail: true }));
});

claimsRouter.post('/:id/cancel', async (req, res) => {
  const ctx = orgCtx(req);
  const claim = await loadOwnEditable(req, req.params.id);
  assertTransition(claim.status, 'CANCEL');
  const { reason } = parseBody(z.object({ reason: z.string().trim().max(500).optional() }), req.body ?? {});
  await prisma.$transaction(async (tx) => {
    await tx.claim.update({ where: { id: claim.id }, data: { status: 'CANCELLED', statusChangedAt: new Date(), currentApproverId: null, currentApproverRole: null } });
    await addEvent(tx, claim.id, 'CANCELLED', reason ? `Cancelled: ${reason}` : 'Cancelled by the employee', ctx);
  });
  await audit(req, { action: 'claim.cancelled', entityType: 'Claim', entityId: claim.id });
  res.json({ ok: true });
});

claimsRouter.post('/:id/respond', async (req, res) => {
  const ctx = orgCtx(req);
  const { message } = parseBody(z.object({ message: z.string().trim().min(3, 'Add a short note for the reviewer').max(2000) }), req.body);
  await respondToInfoRequest(req.params.id, ctx, message);
  res.json({ ok: true });
});

claimsRouter.post('/:id/duplicate-resolution', async (req, res) => {
  const ctx = orgCtx(req);
  const claim = await loadOwnEditable(req, req.params.id);
  if (claim.status !== 'DRAFT') throw conflict('Duplicate reviews are only needed before submission.');
  const { resolution } = parseBody(z.object({ resolution: z.string().trim().min(10, 'Explain in at least 10 characters').max(500) }), req.body);
  await prisma.$transaction(async (tx) => {
    await tx.claim.update({ where: { id: claim.id }, data: { duplicateResolution: resolution } });
    await addEvent(tx, claim.id, 'DUPLICATE_REVIEWED', `Marked as not a duplicate: ${resolution}`, ctx);
  });
  res.json({ ok: true });
});

claimsRouter.post('/:id/comments', async (req, res) => {
  const ctx = orgCtx(req);
  const claim = await prisma.claim.findFirst({ where: { id: req.params.id, orgId: ctx.orgId, deletedAt: null } });
  if (!claim) throw notFound('Claim');
  await assertCanView(claim, ctx);
  const body = parseBody(z.object({ body: z.string().trim().min(1).max(2000), isInternal: z.boolean().default(false) }), req.body);
  const internal = body.isInternal && claim.ownerId !== ctx.userId;
  const c = await prisma.comment.create({ data: { claimId: claim.id, authorId: ctx.userId, body: body.body, isInternal: internal } });
  if (!internal && claim.ownerId !== ctx.userId) {
    const { notify } = await import('../lib/notify.js');
    await notify(claim.ownerId, { type: 'SYSTEM', orgId: ctx.orgId, title: `New comment on ${claim.title}`, body: `${ctx.name}: ${body.body.slice(0, 200)}`, link: `/app/claims/${claim.id}` });
  }
  res.status(201).json({ id: c.id });
});

claimsRouter.post('/:id/attachments', upload.array('files', 10), async (req, res) => {
  const ctx = orgCtx(req);
  const claim = await loadOwnEditable(req, String(req.params.id));
  if (['REIMBURSED', 'CANCELLED', 'REJECTED'].includes(claim.status)) throw conflict('This claim is closed.');
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  if (!files.length) throw badRequest('Choose a document to attach.');
  const typed = files.map((f) => ({ f, t: assertAllowedFile(f) }));
  for (const { f, t } of typed) {
    const key = newFileKey(ctx.orgId, 'attachments', t.ext);
    await storage.put(key, f.buffer);
    await prisma.attachment.create({ data: { orgId: ctx.orgId, claimId: claim.id, uploaderId: ctx.userId, fileKey: key, originalName: safeFilename(f.originalname), mimeType: t.mime, sizeBytes: f.size } });
  }
  await prisma.$transaction(async (tx) => addEvent(tx, claim.id, 'ATTACHMENT_ADDED', `${files.length} supporting document${files.length > 1 ? 's' : ''} added`, ctx));
  res.status(201).json({ ok: true });
});

claimsRouter.get('/:id/attachments/:attachmentId', async (req, res) => {
  const ctx = orgCtx(req);
  const claim = await prisma.claim.findFirst({ where: { id: req.params.id, orgId: ctx.orgId, deletedAt: null } });
  if (!claim) throw notFound('Claim');
  await assertCanView(claim, ctx);
  const a = await prisma.attachment.findFirst({ where: { id: req.params.attachmentId, claimId: claim.id, deletedAt: null } });
  if (!a) throw notFound('Attachment');
  res.setHeader('content-type', a.mimeType);
  res.setHeader('cache-control', 'private, no-store');
  res.setHeader('content-disposition', `${req.query.download === '1' ? 'attachment' : 'inline'}; filename="${a.originalName}"`);
  res.send(await storage.get(a.fileKey));
});

claimsRouter.get('/:id/summary.pdf', async (req, res) => {
  const ctx = orgCtx(req);
  const claim = await prisma.claim.findFirst({ where: { id: req.params.id, orgId: ctx.orgId, deletedAt: null }, include: claimInclude });
  if (!claim) throw notFound('Claim');
  await assertCanView(claim, ctx);
  const detail = await serializeClaim(claim, ctx, { detail: true });
  const { org } = await getOrgSettings(ctx.orgId);
  const pdf = await claimSummaryPdf(org, detail as Parameters<typeof claimSummaryPdf>[1]);
  res.setHeader('content-type', 'application/pdf');
  res.setHeader('content-disposition', `attachment; filename="${claim.number}.pdf"`);
  res.send(pdf);
});

/* ------------------------------ eligibility before spending ------------------------------ */

export const eligibilityRouter = Router();

eligibilityRouter.post('/check', async (req, res) => {
  const ctx = orgCtx(req);
  const body = parseBody(eligibilityCheckSchema, req.body);
  const category = await prisma.expenseCategory.findFirst({ where: { id: body.categoryId, orgId: ctx.orgId } });
  if (!category) throw badRequest('Choose a valid category.');
  const result = await evaluateForUser({
    orgId: ctx.orgId,
    ownerId: ctx.userId,
    categoryId: category.id,
    amount: body.amount,
    currency: body.currency,
    expenseDate: body.expenseDate,
    hasReceipt: body.hasReceipt,
    hasGstin: body.hasGstin,
    businessPurpose: body.businessPurpose,
    excludeClaimId: body.claimId,
  });
  res.json(result);
});

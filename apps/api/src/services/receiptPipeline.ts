import type { Prisma, ReceiptStatus } from '@prisma/client';
import { findDuplicates, formatMoney, type ReceiptExtraction } from '@reimbursify/shared';
import { prisma } from '../lib/prisma.js';
import { storage } from '../lib/storage.js';
import { dateOnly, isoDate } from '../lib/http.js';
import { notify } from '../lib/notify.js';
import { ocrProviderFor } from './ai/ocr.js';
import { extractFields } from './ai/extractor.js';
import { geminiEnabled } from './ai/gemini.js';

/**
 * Background receipt processing. Each stage is persisted so the client can show the real progress.
 * The queue is in-process (adequate for a single API node); receipts left mid-way by a crash are
 * re-queued on boot. Swap for BullMQ / a managed queue when running multiple API instances.
 */

const MAX_ATTEMPTS = 3;
const CONCURRENCY = 2;
const queue: string[] = [];
let active = 0;

export function enqueueReceipt(id: string) {
  if (!queue.includes(id)) queue.push(id);
  pump();
}

function pump() {
  while (active < CONCURRENCY && queue.length) {
    const id = queue.shift()!;
    active++;
    processReceipt(id)
      .catch((e) => console.error('[receipt] unexpected failure', id, e))
      .finally(() => {
        active--;
        pump();
      });
  }
}

export async function recoverPendingReceipts() {
  const stuck = await prisma.receipt.findMany({
    where: { status: { in: ['UPLOADED', 'RECOGNISING', 'OCR', 'ANALYSING', 'EXTRACTING', 'CHECKING'] }, attempts: { lt: MAX_ATTEMPTS }, deletedAt: null },
    select: { id: true },
  });
  stuck.forEach((r) => enqueueReceipt(r.id));
  if (stuck.length) console.info(`[receipt] re-queued ${stuck.length} receipt(s)`);
}

async function stage(id: string, status: ReceiptStatus, detail?: string) {
  await prisma.receipt.update({ where: { id }, data: { status, statusDetail: detail ?? null } });
}

async function logUsage(data: Prisma.AiUsageCreateInput) {
  await prisma.aiUsage.create({ data }).catch(() => undefined);
}

export async function processReceipt(id: string): Promise<void> {
  const receipt = await prisma.receipt.update({
    where: { id },
    data: { attempts: { increment: 1 }, processingStartedAt: new Date(), error: null, status: 'RECOGNISING', statusDetail: null },
  });
  try {
    const buf = await storage.get(receipt.fileKey);
    const isPdf = receipt.mimeType === 'application/pdf';
    await stage(id, 'RECOGNISING', isPdf ? 'PDF document' : 'Image document');

    // 1. OCR / text layer
    let ocrText: string | null = null;
    let ocrConfidence: number | null = null;
    let ocrEngine: string | null = null;
    const ocr = ocrProviderFor(receipt.mimeType);
    if (ocr) {
      await stage(id, 'OCR', `Reading text with ${ocr.name}`);
      const t0 = Date.now();
      try {
        const r = await ocr.recognize(buf, receipt.mimeType);
        ocrText = r.text.trim() || null;
        ocrConfidence = r.confidence;
        ocrEngine = r.engine;
        await logUsage({ orgId: receipt.orgId, userId: receipt.uploaderId, kind: 'OCR', provider: r.engine, success: !!ocrText, durationMs: Date.now() - t0 });
      } catch (e) {
        await logUsage({ orgId: receipt.orgId, userId: receipt.uploaderId, kind: 'OCR', provider: ocr.name, success: false, durationMs: Date.now() - t0, error: (e as Error).message.slice(0, 300) });
        console.warn('[receipt] OCR failed', id, (e as Error).message);
      }
    }

    // 2. Structured extraction (AI if configured, rules otherwise)
    const canUseImage = geminiEnabled() && ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'].includes(receipt.mimeType);
    if (!ocrText && !canUseImage) {
      await prisma.receipt.update({
        where: { id },
        data: {
          status: 'NEEDS_MANUAL',
          statusDetail:
            receipt.mimeType === 'image/heic'
              ? 'HEIC photos can be stored but not read without an AI provider. Enter the details manually or upload a JPG.'
              : isPdf
                ? 'This PDF has no readable text layer (it is probably scanned). Enter the details manually.'
                : 'No text could be read from this image. Enter the details manually or retake the photo.',
          ocrEngine,
          ocrConfidence,
          processedAt: new Date(),
        },
      });
      return;
    }
    await stage(id, 'ANALYSING', 'Understanding the expense');
    const t1 = Date.now();
    const outcome = await extractFields({ ocrText, ocrConfidence, image: canUseImage ? { data: buf, mime: receipt.mimeType } : null });
    await logUsage({ orgId: receipt.orgId, userId: receipt.uploaderId, kind: 'EXTRACTION', provider: outcome.provider, success: !outcome.error, durationMs: Date.now() - t1, inputTokens: outcome.inputTokens, outputTokens: outcome.outputTokens, error: outcome.error?.slice(0, 300) });
    await stage(id, 'EXTRACTING', `Extracted with ${outcome.provider === 'gemini' ? 'AI' : 'rules-based parser'}`);
    const x: ReceiptExtraction = outcome.extraction;
    if (outcome.error) x.warnings.push('AI extraction was unavailable, so a rules-based parser was used. Check the fields carefully.');

    // 3. Duplicate check across the organization
    await stage(id, 'CHECKING', 'Checking for duplicates');
    const others = await prisma.receipt.findMany({
      where: { orgId: receipt.orgId, id: { not: id }, deletedAt: null, OR: [{ sha256: receipt.sha256 }, { phash: { not: null } }, { invoiceNumber: { not: null } }, { totalAmount: x.totalAmount.value ?? -1 }] },
      select: { id: true, sha256: true, phash: true, invoiceNumber: true, merchant: true, receiptDate: true, totalAmount: true, claim: { select: { id: true, number: true, status: true, title: true } } },
      take: 500,
      orderBy: { createdAt: 'desc' },
    });
    const matches = findDuplicates(
      { id, sha256: receipt.sha256, phash: receipt.phash, invoiceNumber: x.invoiceNumber.value, merchant: x.merchantName.value, date: x.receiptDate.value, total: x.totalAmount.value },
      others.map((o) => ({ id: o.id, sha256: o.sha256, phash: o.phash, invoiceNumber: o.invoiceNumber, merchant: o.merchant, date: isoDate(o.receiptDate), total: o.totalAmount, claimId: o.claim?.id ?? null })),
    ).map((m) => {
      const o = others.find((r) => r.id === m.id)!;
      return { ...m, receiptId: o.id, claimNumber: o.claim?.number ?? null, claimTitle: o.claim?.title ?? null, claimStatus: o.claim?.status ?? null, merchant: o.merchant, date: isoDate(o.receiptDate), total: o.totalAmount };
    });

    const needsManual = x.overallConfidence < 0.25 || x.totalAmount.value === null;
    await prisma.receipt.update({
      where: { id },
      data: {
        status: needsManual ? 'NEEDS_MANUAL' : 'READY',
        statusDetail: needsManual ? 'Some key details could not be read. Fill them in from your receipt.' : null,
        ocrEngine: ocrEngine ?? outcome.provider,
        ocrText: ocrText?.slice(0, 20_000) ?? null,
        ocrConfidence,
        extraction: x as unknown as Prisma.InputJsonValue,
        overallConfidence: x.overallConfidence,
        merchant: x.merchantName.value,
        receiptDate: x.receiptDate.value ? dateOnly(x.receiptDate.value) : null,
        totalAmount: x.totalAmount.value,
        currency: x.currency.value,
        invoiceNumber: x.invoiceNumber.value,
        categoryCode: x.category.value,
        duplicateMatches: matches as unknown as Prisma.InputJsonValue,
        processedAt: new Date(),
      },
    });
    await notify(receipt.uploaderId, {
      type: 'RECEIPT_SCANNED',
      orgId: receipt.orgId,
      title: needsManual ? 'Receipt needs a quick check' : 'Receipt scanned',
      body: needsManual
        ? `We couldn’t read every detail from ${receipt.originalName}. Add the missing fields to continue.`
        : `${x.merchantName.value ?? 'Your receipt'} · ${formatMoney(x.totalAmount.value)} is ready to review.`,
      link: `/app/capture/${id}`,
    });
  } catch (e) {
    const err = (e as Error).message ?? 'Unknown error';
    const fresh = await prisma.receipt.findUnique({ where: { id }, select: { attempts: true } });
    const retry = (fresh?.attempts ?? MAX_ATTEMPTS) < MAX_ATTEMPTS;
    await prisma.receipt.update({ where: { id }, data: { status: retry ? 'UPLOADED' : 'FAILED', error: err.slice(0, 500), statusDetail: retry ? 'Retrying…' : 'Processing failed. You can retry or enter details manually.' } });
    if (retry) setTimeout(() => enqueueReceipt(id), 2000 * (fresh?.attempts ?? 1));
  }
}

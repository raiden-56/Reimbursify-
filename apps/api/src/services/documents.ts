import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import type { Organization } from '@prisma/client';
import { CLAIM_STATUS_LABELS, ELIGIBILITY_LABELS, formatDateIN, type ClaimStatus, type EligibilityStatus } from '@reimbursify/shared';

/** pdfkit's built-in fonts lack the ₹ glyph, so PDFs use "INR" formatting. */
const inr = (minor: number | null | undefined) =>
  minor === null || minor === undefined ? '-' : `INR ${(minor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

interface ClaimDetailForPdf {
  number: string;
  title: string;
  status: ClaimStatus;
  category: { name: string };
  merchant: string | null;
  expenseDate: string | null;
  amount: number;
  approvedAmount: number | null;
  paidAmount: number | null;
  eligibilityStatus: string | null;
  owner: { name: string; email: string };
  department: { name: string } | null;
  businessPurpose: string | null;
  projectCode: string | null;
  costCenter: string | null;
  invoiceNumber: string | null;
  gstin: string | null;
  taxAmount: number | null;
  submittedAt: string | null;
  rejectionReason: string | null;
  events: { message: string; actorName: string | null; createdAt: string }[];
  payments: { number: string; method: string; reference: string; paidOn: string | null; status: string }[];
}

export function claimSummaryPdf(org: Organization, c: ClaimDetailForPdf): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `${c.number} — ${c.title}`, Author: 'Reimbursify' } });
    const chunks: Buffer[] = [];
    doc.on('data', (b: Buffer) => chunks.push(b));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const green = '#244A3C';
    const muted = '#777D76';
    doc.fillColor(green).font('Helvetica-Bold').fontSize(18).text('Reimbursement claim summary');
    doc.moveDown(0.2).fillColor(muted).font('Helvetica').fontSize(10).text(`${org.name}${org.isDemo ? ' (demo data)' : ''} · generated ${formatDateIN(new Date())}`);
    doc.moveDown(1);

    const row = (label: string, value: string | null | undefined) => {
      const y = doc.y;
      doc.fillColor(muted).font('Helvetica').fontSize(9.5).text(label, 48, y, { width: 150 });
      doc.fillColor('#252A26').font('Helvetica').fontSize(10.5).text(value || '-', 200, y, { width: 347 });
      doc.moveDown(0.45);
    };
    const section = (title: string) => {
      doc.moveDown(0.6).fillColor(green).font('Helvetica-Bold').fontSize(12).text(title, 48);
      doc.moveTo(48, doc.y + 2).lineTo(547, doc.y + 2).strokeColor('#E6E8E1').stroke();
      doc.moveDown(0.6);
    };

    section('Claim');
    row('Claim number', c.number);
    row('Title', c.title);
    row('Status', CLAIM_STATUS_LABELS[c.status]);
    row('Employee', `${c.owner.name} (${c.owner.email})`);
    row('Department', c.department?.name);
    row('Category', c.category.name);
    row('Merchant', c.merchant);
    row('Expense date', formatDateIN(c.expenseDate));
    row('Submitted', c.submittedAt ? formatDateIN(c.submittedAt) : 'Not submitted');
    row('Business purpose', c.businessPurpose);
    row('Project / cost centre', [c.projectCode, c.costCenter].filter(Boolean).join(' / '));

    section('Amounts');
    row('Claimed', inr(c.amount));
    row('Approved', inr(c.approvedAmount));
    row('Paid', inr(c.paidAmount));
    row('Policy check (advisory)', c.eligibilityStatus ? ELIGIBILITY_LABELS[c.eligibilityStatus as EligibilityStatus] : '-');
    if (c.rejectionReason) row('Rejection reason', c.rejectionReason);

    section('Tax details (informational, not used for eligibility)');
    row('Invoice number', c.invoiceNumber);
    row('Supplier GSTIN', c.gstin);
    row('Tax amount', inr(c.taxAmount));

    if (c.payments.length) {
      section('Payments');
      for (const p of c.payments) row(p.number, `${p.method} · UTR/ref ${p.reference} · ${formatDateIN(p.paidOn)} · ${p.status}`);
    }

    section('Activity');
    for (const e of c.events) {
      doc.fillColor(muted).font('Helvetica').fontSize(8.5).text(`${formatDateIN(e.createdAt)} ${new Date(e.createdAt).toISOString().slice(11, 16)} UTC${e.actorName ? ` · ${e.actorName}` : ''}`);
      doc.fillColor('#252A26').fontSize(10).text(e.message);
      doc.moveDown(0.35);
    }
    doc.end();
  });
}

export interface TableExport {
  sheet: string;
  columns: { header: string; key: string; width?: number; money?: boolean }[];
  rows: Record<string, unknown>[];
}

export async function toXlsx(tables: TableExport[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Reimbursify';
  wb.created = new Date();
  for (const t of tables) {
    const ws = wb.addWorksheet(t.sheet.slice(0, 31));
    ws.columns = t.columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? 18, style: c.money ? { numFmt: '[$₹-4009] #,##,##0.00' } : {} }));
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    for (const r of t.rows) {
      const out: Record<string, unknown> = { ...r };
      for (const c of t.columns) if (c.money && typeof r[c.key] === 'number') out[c.key] = (r[c.key] as number) / 100;
      ws.addRow(out);
    }
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function toCsv(t: TableExport): string {
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return '';
    let s = String(v);
    // Neutralise spreadsheet formula injection.
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [t.columns.map((c) => esc(c.header)).join(',')];
  for (const r of t.rows) lines.push(t.columns.map((c) => esc(c.money && typeof r[c.key] === 'number' ? ((r[c.key] as number) / 100).toFixed(2) : r[c.key])).join(','));
  return '﻿' + lines.join('\r\n');
}

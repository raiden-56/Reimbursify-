import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { CLAIM_STATUS_LABELS, ELIGIBILITY_LABELS, hasPermission, type EligibilityStatus } from '@reimbursify/shared';
import { prisma } from '../lib/prisma.js';
import { badRequest, dateOnly, forbidden, isoDate, str } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { orgCtx } from '../middleware/auth.js';
import { toCsv, toXlsx, type TableExport } from '../services/documents.js';
import { reportingLine } from './approvals.js';

/**
 * Every export is scoped by the caller's permissions:
 *  mine → own claims · team → reporting line (managers) · org → finance / admins.
 */
export const exportsRouter = Router();

const claimColumns: TableExport['columns'] = [
  { header: 'Claim no.', key: 'number', width: 16 },
  { header: 'Employee', key: 'employee', width: 22 },
  { header: 'Employee code', key: 'employeeCode', width: 14 },
  { header: 'Department', key: 'department', width: 18 },
  { header: 'Title', key: 'title', width: 30 },
  { header: 'Category', key: 'category', width: 20 },
  { header: 'Merchant', key: 'merchant', width: 22 },
  { header: 'Expense date', key: 'expenseDate', width: 13 },
  { header: 'Claimed (INR)', key: 'amount', money: true, width: 14 },
  { header: 'Approved (INR)', key: 'approvedAmount', money: true, width: 14 },
  { header: 'Paid (INR)', key: 'paidAmount', money: true, width: 14 },
  { header: 'Status', key: 'status', width: 24 },
  { header: 'Policy check', key: 'eligibility', width: 22 },
  { header: 'Submitted', key: 'submittedAt', width: 13 },
  { header: 'Paid on', key: 'paidAt', width: 13 },
  { header: 'Invoice no.', key: 'invoiceNumber', width: 16 },
  { header: 'Supplier GSTIN', key: 'gstin', width: 18 },
  { header: 'Tax (INR)', key: 'taxAmount', money: true, width: 12 },
  { header: 'Project', key: 'projectCode', width: 12 },
  { header: 'Cost centre', key: 'costCenter', width: 12 },
  { header: 'Rejection reason', key: 'rejectionReason', width: 30 },
];

async function claimRows(where: Prisma.ClaimWhereInput) {
  const rows = await prisma.claim.findMany({
    where,
    include: { owner: { select: { name: true } }, member: { select: { employeeCode: true, department: { select: { name: true } } } }, category: { select: { name: true } } },
    orderBy: [{ expenseDate: 'asc' }, { number: 'asc' }],
    take: 20_000,
  });
  return rows.map((c) => ({
    number: c.number,
    employee: c.owner.name,
    employeeCode: c.member.employeeCode,
    department: c.member.department?.name ?? '',
    title: c.title,
    category: c.category.name,
    merchant: c.merchant,
    expenseDate: isoDate(c.expenseDate),
    amount: c.amount,
    approvedAmount: c.approvedAmount,
    paidAmount: c.paidAmount,
    status: CLAIM_STATUS_LABELS[c.status],
    eligibility: c.eligibilityStatus ? ELIGIBILITY_LABELS[c.eligibilityStatus as EligibilityStatus] : '',
    submittedAt: c.submittedAt ? isoDate(c.submittedAt) : '',
    paidAt: c.paidAt ? isoDate(c.paidAt) : '',
    invoiceNumber: c.invoiceNumber,
    gstin: c.gstin,
    taxAmount: c.taxAmount,
    projectCode: c.projectCode,
    costCenter: c.costCenter,
    rejectionReason: c.rejectionReason,
  }));
}

async function send(res: import('express').Response, format: string, name: string, tables: TableExport[]) {
  if (format === 'xlsx') {
    res.setHeader('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('content-disposition', `attachment; filename="${name}.xlsx"`);
    res.send(await toXlsx(tables));
  } else {
    res.setHeader('content-type', 'text/csv; charset=utf-8');
    res.setHeader('content-disposition', `attachment; filename="${name}.csv"`);
    res.send(toCsv(tables[0]));
  }
}

exportsRouter.get('/:report', async (req, res) => {
  const ctx = orgCtx(req);
  const format = req.query.format === 'xlsx' ? 'xlsx' : 'csv';
  const from = str(req.query.from);
  const to = str(req.query.to);
  const dateFilter: Prisma.ClaimWhereInput = from || to ? { expenseDate: { ...(from ? { gte: dateOnly(from) } : {}), ...(to ? { lte: dateOnly(to) } : {}) } } : {};
  const base: Prisma.ClaimWhereInput = { orgId: ctx.orgId, deletedAt: null, ...dateFilter };
  const canOrg = hasPermission(ctx.roles, 'finance:reports');
  const canTeam = hasPermission(ctx.roles, 'team:view');
  const stamp = new Date().toISOString().slice(0, 10);
  const report = req.params.report;

  if (report === 'my-claims') {
    const rows = await claimRows({ ...base, ownerId: ctx.userId, status: { not: 'DRAFT' } });
    await send(res, format, `my-claims-${stamp}`, [{ sheet: 'My claims', columns: claimColumns, rows }]);
  } else if (report === 'team-claims') {
    if (!canTeam) throw forbidden();
    const ids = await reportingLine(ctx.orgId, ctx.memberId);
    const rows = await claimRows({ ...base, memberId: { in: ids }, status: { not: 'DRAFT' } });
    await send(res, format, `team-claims-${stamp}`, [{ sheet: 'Team claims', columns: claimColumns, rows }]);
  } else if (['all-claims', 'pending', 'rejected', 'department'].includes(report)) {
    if (!canOrg) throw forbidden();
    if (report === 'department') {
      const rows = await claimRows({ ...base, status: { notIn: ['DRAFT', 'CANCELLED'] } });
      const byDept = new Map<string, { department: string; claims: number; amount: number; approved: number; paid: number }>();
      for (const r of rows) {
        const k = r.department || 'No department';
        const d = byDept.get(k) ?? { department: k, claims: 0, amount: 0, approved: 0, paid: 0 };
        d.claims++;
        d.amount += r.amount;
        d.approved += r.approvedAmount ?? 0;
        d.paid += r.paidAmount ?? 0;
        byDept.set(k, d);
      }
      const summary: TableExport = {
        sheet: 'By department',
        columns: [{ header: 'Department', key: 'department', width: 24 }, { header: 'Claims', key: 'claims', width: 10 }, { header: 'Claimed (INR)', key: 'amount', money: true }, { header: 'Approved (INR)', key: 'approved', money: true }, { header: 'Paid (INR)', key: 'paid', money: true }],
        rows: [...byDept.values()],
      };
      await send(res, format, `department-expenses-${stamp}`, [summary, { sheet: 'Claims', columns: claimColumns, rows }]);
    } else {
      const status: Prisma.ClaimWhereInput['status'] =
        report === 'pending' ? { in: ['PENDING_APPROVAL', 'INFO_REQUESTED', 'PENDING_FINANCE', 'APPROVED', 'PAYMENT_PROCESSING', 'PAYMENT_FAILED'] } : report === 'rejected' ? 'REJECTED' : { not: 'DRAFT' };
      const rows = await claimRows({ ...base, status });
      await send(res, format, `${report}-${stamp}`, [{ sheet: report === 'pending' ? 'Pending reimbursements' : report === 'rejected' ? 'Rejected claims' : 'All claims', columns: claimColumns, rows }]);
    }
  } else if (report === 'reconciliation') {
    if (!canOrg) throw forbidden();
    const payments = await prisma.payment.findMany({
      where: { orgId: ctx.orgId, ...(from || to ? { paidOn: { ...(from ? { gte: dateOnly(from) } : {}), ...(to ? { lte: dateOnly(to) } : {}) } } : {}) },
      include: { items: { include: { claim: { select: { number: true, owner: { select: { name: true } } } } } }, recordedBy: { select: { name: true } } },
      orderBy: { paidOn: 'asc' },
    });
    const rows = payments.flatMap((p) =>
      p.items.map((i) => ({ payment: p.number, paidOn: isoDate(p.paidOn), method: p.method, reference: p.reference, status: p.status, claim: i.claim.number, employee: i.claim.owner.name, amount: i.amount, reconciled: p.reconciled ? 'Yes' : 'No', reconciledAt: p.reconciledAt ? isoDate(p.reconciledAt) : '', recordedBy: p.recordedBy.name, failureReason: p.failureReason })),
    );
    await send(res, format, `reconciliation-${stamp}`, [
      {
        sheet: 'Reconciliation',
        columns: [
          { header: 'Payment no.', key: 'payment' }, { header: 'Paid on', key: 'paidOn' }, { header: 'Method', key: 'method' }, { header: 'UTR / reference', key: 'reference', width: 22 }, { header: 'Status', key: 'status' },
          { header: 'Claim no.', key: 'claim' }, { header: 'Employee', key: 'employee', width: 22 }, { header: 'Amount (INR)', key: 'amount', money: true }, { header: 'Reconciled', key: 'reconciled' }, { header: 'Reconciled on', key: 'reconciledAt' }, { header: 'Recorded by', key: 'recordedBy' }, { header: 'Failure reason', key: 'failureReason', width: 30 },
        ],
        rows,
      },
    ]);
  } else if (report === 'audit') {
    if (!hasPermission(ctx.roles, 'audit:view')) throw forbidden();
    const logs = await prisma.auditLog.findMany({ where: { orgId: ctx.orgId, ...(from ? { createdAt: { gte: new Date(from) } } : {}) }, orderBy: { createdAt: 'desc' }, take: 20_000 });
    await send(res, format, `audit-${stamp}`, [
      {
        sheet: 'Audit log',
        columns: [{ header: 'Time (UTC)', key: 'at', width: 22 }, { header: 'Actor', key: 'actor', width: 26 }, { header: 'Action', key: 'action', width: 28 }, { header: 'Entity', key: 'entityType' }, { header: 'Entity ID', key: 'entityId', width: 28 }, { header: 'IP', key: 'ip' }],
        rows: logs.map((l) => ({ at: l.createdAt.toISOString().replace('T', ' ').slice(0, 19), actor: l.actorEmail ?? 'system', action: l.action, entityType: l.entityType, entityId: l.entityId, ip: l.ip })),
      },
    ]);
  } else {
    throw badRequest('Unknown report.');
  }
  await audit(req, { action: 'export.downloaded', entityType: 'Export', entityId: report, data: { format, from: from ?? null, to: to ?? null } });
});

import { daysBetween, formatMoney } from '@reimbursify/shared';
import { prisma } from '../lib/prisma.js';
import { dateOnly, isoDate, todayISO } from '../lib/http.js';
import { notify, type NotificationType } from '../lib/notify.js';

/**
 * Hourly housekeeping: reminders for drafts, deadlines, slow approvals and unpaid claims,
 * plus recurring-expense prompts. Each reminder is sent at most once per 24h per user.
 * Nothing is ever auto-submitted.
 */

async function sendOnce(userId: string, orgId: string, key: string, n: { type: NotificationType; title: string; body: string; link: string }) {
  const recent = await prisma.notification.findFirst({ where: { userId, title: n.title, createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } } });
  if (recent) return;
  void key;
  await notify(userId, { ...n, orgId });
}

export async function runScheduledJobs() {
  const today = todayISO();
  const orgs = await prisma.organization.findMany({ where: { deletedAt: null, isActive: true }, select: { id: true, settings: true } });
  for (const org of orgs) {
    const s = (org.settings ?? {}) as { approvalSlaDays?: number; claimDeadlineDay?: number };
    const sla = s.approvalSlaDays ?? 3;
    const deadlineDay = s.claimDeadlineDay ?? 25;

    // Stale drafts (> 3 days)
    const drafts = await prisma.claim.groupBy({ by: ['ownerId'], where: { orgId: org.id, status: 'DRAFT', deletedAt: null, createdAt: { lt: new Date(Date.now() - 3 * 86_400_000) } }, _count: true });
    for (const d of drafts)
      await sendOnce(d.ownerId, org.id, 'drafts', { type: 'REMINDER', title: `You have ${d._count} draft claim${d._count > 1 ? 's' : ''} to submit`, body: 'Drafts are not sent for approval until you submit them.', link: '/app/claims?status=DRAFT' });

    // Monthly deadline approaching
    const deadline = `${today.slice(0, 8)}${String(deadlineDay).padStart(2, '0')}`;
    const left = daysBetween(today, deadline);
    if (left >= 0 && left <= 3) {
      const owners = await prisma.claim.findMany({ where: { orgId: org.id, status: 'DRAFT', deletedAt: null }, distinct: ['ownerId'], select: { ownerId: true } });
      for (const o of owners)
        await sendOnce(o.ownerId, org.id, 'deadline', { type: 'REMINDER', title: `Monthly claim deadline in ${left} day${left === 1 ? '' : 's'}`, body: `Submit before the ${deadlineDay}th to be included in this month’s payment run.`, link: '/app/claims?status=DRAFT' });
    }

    // Approvals waiting longer than SLA
    const slow = await prisma.claim.findMany({ where: { orgId: org.id, status: 'PENDING_APPROVAL', deletedAt: null, statusChangedAt: { lt: new Date(Date.now() - sla * 86_400_000) }, currentApproverId: { not: null } }, select: { currentApproverId: true } });
    const byApprover = new Map<string, number>();
    for (const c of slow) byApprover.set(c.currentApproverId!, (byApprover.get(c.currentApproverId!) ?? 0) + 1);
    for (const [memberId, count] of byApprover) {
      const m = await prisma.organizationMember.findUnique({ where: { id: memberId }, select: { userId: true } });
      if (m) await sendOnce(m.userId, org.id, 'approvals', { type: 'REMINDER', title: `${count} claim${count > 1 ? 's have' : ' has'} waited more than ${sla} days for your approval`, body: 'Employees can see who their claim is waiting on.', link: '/app/approvals' });
    }

    // Approved claims past expected payment date → finance + employee
    const late = await prisma.claim.findMany({ where: { orgId: org.id, status: 'APPROVED', deletedAt: null, expectedPaymentDate: { lt: dateOnly(today) } }, select: { id: true, ownerId: true, title: true, approvedAmount: true, amount: true, expectedPaymentDate: true } });
    if (late.length) {
      const fin = await prisma.organizationMember.findMany({ where: { orgId: org.id, status: 'ACTIVE', roles: { has: 'FINANCE' } }, select: { userId: true } });
      for (const f of fin)
        await sendOnce(f.userId, org.id, 'late', { type: 'REMINDER', title: `${late.length} approved claim${late.length > 1 ? 's are' : ' is'} past the payment date`, body: 'Record the payments or update the expected date.', link: '/app/finance/queue?stage=payable' });
      for (const c of late)
        await sendOnce(c.ownerId, org.id, `late-${c.id}`, { type: 'REMINDER', title: `Your reimbursement for ${c.title} is delayed`, body: `${formatMoney(c.approvedAmount ?? c.amount)} was expected on ${isoDate(c.expectedPaymentDate)}. Finance has been reminded.`, link: `/app/claims/${c.id}` });
    }

    // Recurring expenses that became due
    const due = await prisma.recurringExpense.findMany({ where: { orgId: org.id, isActive: true, nextDueDate: { lte: dateOnly(today) }, OR: [{ lastNotifiedOn: null }, { lastNotifiedOn: { lt: dateOnly(today) } }] } });
    for (const r of due) {
      if (r.lastNotifiedOn && isoDate(r.lastNotifiedOn)! >= isoDate(r.nextDueDate)!) continue;
      await notify(r.userId, { type: 'RECURRING_DUE', orgId: org.id, title: `New claim period: ${r.title}`, body: `Your ${r.frequency.toLowerCase()} ${r.title} (about ${formatMoney(r.expectedAmount)}) is due. Upload the bill and submit when ready — nothing is submitted automatically.`, link: `/app/recurring?prepare=${r.id}` });
      await prisma.recurringExpense.update({ where: { id: r.id }, data: { lastNotifiedOn: dateOnly(today) } });
    }
  }
}

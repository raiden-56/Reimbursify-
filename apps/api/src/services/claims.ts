import type { Claim, OrgRole, Prisma } from '@prisma/client';
import {
  assertTransition,
  buildClaimTimeline,
  canTransition,
  formatMoney,
  isPartiallyApproved,
  nextPaymentDate,
  resolveApprovalSteps,
  waitingSince,
  type ApprovalStepConfig,
  type ClaimAction,
  type PaymentCycleConfig,
} from '@reimbursify/shared';
import { prisma } from '../lib/prisma.js';
import { badRequest, dateOnly, forbidden, isoDate, notFound, todayISO } from '../lib/http.js';
import { notify, notifyMany } from '../lib/notify.js';

type Tx = Prisma.TransactionClient;

export interface StepSnapshot {
  name: string;
  approverType: string;
  approverMemberId: string | null;
  approverRole: OrgRole | null;
  approverName: string | null;
  status: 'PENDING' | 'APPROVED' | 'SKIPPED';
  actedAt?: string | null;
  actedByName?: string | null;
  note?: string | null;
}

export interface Actor {
  userId: string;
  memberId: string;
  name: string;
  roles: OrgRole[];
  orgId: string;
}

export async function addEvent(tx: Tx, claimId: string, type: string, message: string, actor?: { userId: string; name: string } | null, data?: Prisma.InputJsonValue) {
  await tx.claimEvent.create({ data: { claimId, type, message, actorId: actor?.userId ?? null, actorName: actor?.name ?? null, data } });
}

export async function nextClaimNumber(tx: Tx, orgId: string): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `RMB-${year}-`;
  const last = await tx.claim.findFirst({ where: { orgId, number: { startsWith: prefix } }, orderBy: { number: 'desc' }, select: { number: true } });
  const seq = last ? Number.parseInt(last.number.slice(prefix.length), 10) + 1 : 1;
  return `${prefix}${String(seq).padStart(5, '0')}`;
}

export async function nextPaymentNumber(tx: Tx, orgId: string): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `PAY-${year}-`;
  const last = await tx.payment.findFirst({ where: { orgId, number: { startsWith: prefix } }, orderBy: { number: 'desc' }, select: { number: true } });
  const seq = last ? Number.parseInt(last.number.slice(prefix.length), 10) + 1 : 1;
  return `${prefix}${String(seq).padStart(5, '0')}`;
}

export async function getOrgSettings(orgId: string) {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
  const s = (org.settings ?? {}) as Record<string, unknown>;
  return {
    org,
    paymentCycle: (s.paymentCycle as PaymentCycleConfig | undefined) ?? { frequency: 'MONTHLY', dayOfMonth: 25, processingDays: 2 },
    approvalSlaDays: (s.approvalSlaDays as number | undefined) ?? 3,
    claimDeadlineDay: (s.claimDeadlineDay as number | undefined) ?? 25,
    mileageRates: (s.mileageRates as Record<string, number> | undefined) ?? null,
  };
}

/* ------------------------------ approver resolution ------------------------------ */

async function resolveStepApprover(tx: Tx, claim: Claim, step: ApprovalStepConfig): Promise<{ memberId: string | null; role: OrgRole | null; name: string | null }> {
  const owner = await tx.organizationMember.findUniqueOrThrow({ where: { id: claim.memberId }, include: { department: true, manager: { include: { user: true } } } });
  let memberId: string | null = null;
  if (step.approverType === 'ROLE') return { memberId: null, role: (step.approverRole as OrgRole) ?? 'MANAGER', name: null };
  if (step.approverType === 'REPORTING_MANAGER') memberId = owner.managerId;
  if (step.approverType === 'DEPARTMENT_HEAD') memberId = owner.department?.headMemberId ?? null;
  if (step.approverType === 'SPECIFIC_USER') memberId = step.approverUserId ?? null;
  // Never route a claim to its own submitter: escalate to their manager instead.
  if (memberId === owner.id) memberId = owner.managerId && owner.managerId !== owner.id ? owner.managerId : null;
  if (!memberId) return { memberId: null, role: null, name: null };
  const m = await tx.organizationMember.findFirst({ where: { id: memberId, status: 'ACTIVE' }, include: { user: true } });
  return m ? { memberId: m.id, role: null, name: m.user.name } : { memberId: null, role: null, name: null };
}

async function buildSteps(tx: Tx, claim: Claim, categoryCode: string): Promise<StepSnapshot[]> {
  const workflow = await tx.approvalWorkflow.findFirst({ where: { orgId: claim.orgId, isDefault: true }, include: { steps: true } });
  const configs: ApprovalStepConfig[] = (workflow?.steps ?? []).map((s) => ({
    order: s.order,
    name: s.name,
    approverType: s.approverType,
    approverUserId: s.approverMemberId,
    approverRole: s.approverRole,
    minAmount: s.minAmount,
    categoryCodes: s.categoryCodes,
  }));
  const applicable = resolveApprovalSteps(configs.length ? configs : [{ order: 1, name: 'Manager approval', approverType: 'REPORTING_MANAGER' }], claim.amount, categoryCode);
  const out: StepSnapshot[] = [];
  for (const step of applicable) {
    const r = await resolveStepApprover(tx, claim, step);
    if (r.memberId && out.some((o) => o.approverMemberId === r.memberId)) continue; // same person twice → once is enough
    out.push({
      name: step.name,
      approverType: step.approverType,
      approverMemberId: r.memberId,
      approverRole: r.role,
      approverName: r.name ?? (r.role ? `Any ${r.role.toLowerCase().replace('_', ' ')}` : null),
      status: r.memberId || r.role ? 'PENDING' : 'SKIPPED',
      note: r.memberId || r.role ? null : 'No approver configured for this step',
    });
  }
  return out;
}

function firstPending(steps: StepSnapshot[], from = 0): number {
  for (let i = from; i < steps.length; i++) if (steps[i].status === 'PENDING') return i;
  return -1;
}

async function financeUserIds(tx: Tx, orgId: string): Promise<string[]> {
  const fin = await tx.organizationMember.findMany({ where: { orgId, status: 'ACTIVE', roles: { has: 'FINANCE' } }, select: { userId: true } });
  return fin.map((f) => f.userId);
}

async function approverUserIds(tx: Tx, claim: { orgId: string; currentApproverId: string | null; currentApproverRole: OrgRole | null }): Promise<string[]> {
  if (claim.currentApproverId) {
    const m = await tx.organizationMember.findUnique({ where: { id: claim.currentApproverId }, select: { userId: true } });
    const delegates = await tx.delegation.findMany({
      where: { orgId: claim.orgId, fromMemberId: claim.currentApproverId, revokedAt: null, startsOn: { lte: dateOnly(todayISO()) }, endsOn: { gte: dateOnly(todayISO()) } },
      include: { to: { select: { userId: true } } },
    });
    return [m?.userId, ...delegates.map((d) => d.to.userId)].filter(Boolean) as string[];
  }
  if (claim.currentApproverRole) {
    const ms = await tx.organizationMember.findMany({ where: { orgId: claim.orgId, status: 'ACTIVE', roles: { has: claim.currentApproverRole } }, select: { userId: true } });
    return ms.map((m) => m.userId);
  }
  return [];
}

/* ------------------------------ authorisation ------------------------------ */

export async function activeDelegatorsFor(memberId: string, orgId: string): Promise<string[]> {
  const today = dateOnly(todayISO());
  const ds = await prisma.delegation.findMany({
    where: { orgId, toMemberId: memberId, revokedAt: null, startsOn: { lte: today }, endsOn: { gte: today } },
    select: { fromMemberId: true },
  });
  return ds.map((d) => d.fromMemberId);
}

export async function canApprove(claim: Claim, actor: Actor): Promise<{ ok: boolean; onBehalfOf?: string }> {
  if (claim.ownerId === actor.userId) return { ok: false };
  if (claim.status === 'PENDING_FINANCE') return { ok: actor.roles.includes('FINANCE') };
  if (claim.status !== 'PENDING_APPROVAL') return { ok: false };
  if (claim.currentApproverId === actor.memberId) return { ok: true };
  if (claim.currentApproverRole && actor.roles.includes(claim.currentApproverRole)) return { ok: true };
  if (claim.currentApproverId) {
    const delegators = await activeDelegatorsFor(actor.memberId, actor.orgId);
    if (delegators.includes(claim.currentApproverId)) return { ok: true, onBehalfOf: claim.currentApproverId };
  }
  return { ok: false };
}

/** Where can this claim be seen from? Owner, anyone in its approval chain, managers above, finance, admins. */
export async function assertCanView(claim: Claim, actor: Actor): Promise<void> {
  if (claim.orgId !== actor.orgId) throw notFound('Claim');
  if (claim.ownerId === actor.userId) return;
  if (actor.roles.includes('FINANCE') || actor.roles.includes('ORG_ADMIN')) return;
  const steps = (claim.steps as StepSnapshot[] | null) ?? [];
  if (steps.some((s) => s.approverMemberId === actor.memberId)) return;
  if ((await canApprove(claim, actor)).ok) return;
  if (actor.roles.includes('MANAGER')) {
    // managers can see claims of anyone in their reporting line
    let cursor = await prisma.organizationMember.findUnique({ where: { id: claim.memberId }, select: { managerId: true } });
    for (let depth = 0; cursor?.managerId && depth < 8; depth++) {
      if (cursor.managerId === actor.memberId) return;
      cursor = await prisma.organizationMember.findUnique({ where: { id: cursor.managerId }, select: { managerId: true } });
    }
  }
  throw notFound('Claim');
}

export async function availableActions(claim: Claim, actor: Actor): Promise<ClaimAction[]> {
  const out: ClaimAction[] = [];
  const isOwner = claim.ownerId === actor.userId;
  if (isOwner) {
    for (const a of ['SUBMIT', 'CANCEL', 'RESPOND_INFO'] as ClaimAction[]) if (canTransition(claim.status, a)) out.push(a);
  }
  if (!isOwner) {
    const appr = await canApprove(claim, actor);
    if (appr.ok) {
      if (claim.status === 'PENDING_APPROVAL') out.push('APPROVE', 'REJECT', 'REQUEST_INFO');
      if (claim.status === 'PENDING_FINANCE') out.push('FINANCE_VERIFY', 'REJECT', 'REQUEST_INFO');
    }
  }
  if (actor.roles.includes('FINANCE') && !isOwner) {
    for (const a of ['INITIATE_PAYMENT', 'PAYMENT_SUCCEEDED', 'PAYMENT_FAILED'] as ClaimAction[]) if (canTransition(claim.status, a)) out.push(a);
  }
  return out;
}

/* ------------------------------ transitions ------------------------------ */

export async function submitClaim(claimId: string, actor: Actor) {
  return prisma.$transaction(async (tx) => {
    const claim = await tx.claim.findFirst({ where: { id: claimId, orgId: actor.orgId, ownerId: actor.userId, deletedAt: null }, include: { category: true } });
    if (!claim) throw notFound('Claim');
    assertTransition(claim.status, 'SUBMIT');
    if (claim.amount <= 0) throw badRequest('Enter an amount before submitting.');
    const dup = (claim.duplicateMatches as unknown[] | null) ?? [];
    if (dup.length && !claim.duplicateResolution) throw badRequest('This claim matches an earlier receipt. Explain why it is not a duplicate before submitting.');

    const steps = await buildSteps(tx, claim, claim.category.code);
    const idx = firstPending(steps);
    const now = new Date();
    const status = idx >= 0 ? 'PENDING_APPROVAL' : 'PENDING_FINANCE';
    const updated = await tx.claim.update({
      where: { id: claim.id },
      data: {
        status,
        submittedAt: now,
        statusChangedAt: now,
        steps: steps as unknown as Prisma.InputJsonValue,
        currentStepIndex: idx >= 0 ? idx : null,
        currentApproverId: idx >= 0 ? steps[idx].approverMemberId : null,
        currentApproverRole: idx >= 0 ? steps[idx].approverRole : null,
      },
    });
    await addEvent(tx, claim.id, 'SUBMITTED', `Submitted for ${formatMoney(claim.amount)}`, actor);
    if (idx < 0) await addEvent(tx, claim.id, 'ROUTED', 'No approver applies to this claim; sent to finance verification');
    const recipients = idx >= 0 ? await approverUserIds(tx, updated) : await financeUserIds(tx, claim.orgId);
    return { updated, recipients };
  }).then(async ({ updated, recipients }) => {
    await notify(actor.userId, { type: 'CLAIM_SUBMITTED', orgId: actor.orgId, title: 'Claim submitted', body: `${updated.number} · ${updated.title} was submitted for ${formatMoney(updated.amount)}.`, link: `/app/claims/${updated.id}` });
    await notifyMany(recipients, { type: 'APPROVAL_NEEDED', orgId: actor.orgId, title: 'A claim needs your review', body: `${actor.name} submitted ${updated.title} for ${formatMoney(updated.amount)}.`, link: updated.status === 'PENDING_FINANCE' ? `/app/finance/claims/${updated.id}` : `/app/approvals/${updated.id}` });
    return updated;
  });
}

export async function approveClaim(claimId: string, actor: Actor, opts: { approvedAmount?: number; comment?: string }) {
  const result = await prisma.$transaction(async (tx) => {
    const claim = await tx.claim.findFirst({ where: { id: claimId, orgId: actor.orgId, deletedAt: null } });
    if (!claim) throw notFound('Claim');
    assertTransition(claim.status, 'APPROVE');
    const perm = await canApprove(claim, actor);
    if (!perm.ok) throw forbidden('This claim is not waiting for your approval.');
    const prevApproved = claim.approvedAmount ?? claim.amount;
    const amount = opts.approvedAmount ?? prevApproved;
    if (amount <= 0 || amount > prevApproved) throw badRequest(`Approved amount must be between ₹1 and ${formatMoney(prevApproved)}.`);
    const partial = amount < claim.amount;
    if (partial && (!opts.comment || opts.comment.trim().length < 10)) throw badRequest('Explain the partial approval so the employee understands the difference (at least 10 characters).');

    const steps = ((claim.steps as StepSnapshot[] | null) ?? []).map((s) => ({ ...s }));
    const idx = claim.currentStepIndex ?? 0;
    if (steps[idx]) Object.assign(steps[idx], { status: 'APPROVED', actedAt: new Date().toISOString(), actedByName: actor.name, note: opts.comment ?? null });

    // Approval limits: escalate to the approver's own manager when the amount exceeds their authority.
    const me = await tx.organizationMember.findUnique({ where: { id: actor.memberId }, include: { manager: { include: { user: true } } } });
    if (me?.approvalLimit !== null && me?.approvalLimit !== undefined && amount > me.approvalLimit && me.manager && me.manager.id !== claim.memberId) {
      steps.splice(idx + 1, 0, {
        name: 'Escalated approval',
        approverType: 'REPORTING_MANAGER',
        approverMemberId: me.manager.id,
        approverRole: null,
        approverName: me.manager.user.name,
        status: 'PENDING',
        note: `Above ${actor.name}'s approval limit of ${formatMoney(me.approvalLimit)}`,
      });
    }
    const next = firstPending(steps, idx + 1);
    const now = new Date();
    const updated = await tx.claim.update({
      where: { id: claim.id },
      data: {
        steps: steps as unknown as Prisma.InputJsonValue,
        approvedAmount: amount,
        status: next >= 0 ? 'PENDING_APPROVAL' : 'PENDING_FINANCE',
        currentStepIndex: next >= 0 ? next : null,
        currentApproverId: next >= 0 ? steps[next].approverMemberId : null,
        currentApproverRole: next >= 0 ? steps[next].approverRole : null,
        statusChangedAt: now,
      },
    });
    await tx.claimApproval.create({
      data: { claimId: claim.id, stepIndex: idx, stepName: steps[idx]?.name ?? 'Approval', approverId: actor.userId, onBehalfOfId: perm.onBehalfOf ?? null, decision: partial ? 'PARTIALLY_APPROVED' : 'APPROVED', amount, comment: opts.comment ?? null },
    });
    const msg = partial ? `Partially approved ${formatMoney(amount)} of ${formatMoney(claim.amount)}` : `Approved ${formatMoney(amount)}`;
    await addEvent(tx, claim.id, next >= 0 ? 'STEP_APPROVED' : 'MANAGER_APPROVED', `${msg}${perm.onBehalfOf ? ' (as delegate)' : ''}${opts.comment ? ` — “${opts.comment}”` : ''}`, actor);
    const recipients = next >= 0 ? await approverUserIds(tx, updated) : await financeUserIds(tx, claim.orgId);
    return { updated, recipients, partial };
  });
  const { updated, recipients, partial } = result;
  await notify(updated.ownerId, {
    type: 'CLAIM_APPROVED',
    orgId: actor.orgId,
    title: partial ? 'Claim partially approved' : 'Your manager approved your claim',
    body: `${actor.name} approved ${formatMoney(updated.approvedAmount)} for ${updated.title}.${updated.status === 'PENDING_FINANCE' ? ' It is now with finance.' : ' It needs one more approval.'}`,
    link: `/app/claims/${updated.id}`,
  });
  await notifyMany(recipients.filter((r) => r !== updated.ownerId), {
    type: 'APPROVAL_NEEDED',
    orgId: actor.orgId,
    title: updated.status === 'PENDING_FINANCE' ? 'Claim ready for finance verification' : 'A claim needs your approval',
    body: `${updated.number} · ${updated.title} for ${formatMoney(updated.approvedAmount ?? updated.amount)}.`,
    link: updated.status === 'PENDING_FINANCE' ? `/app/finance/claims/${updated.id}` : `/app/approvals/${updated.id}`,
  });
  return updated;
}

export async function rejectClaim(claimId: string, actor: Actor, reason: string) {
  const updated = await prisma.$transaction(async (tx) => {
    const claim = await tx.claim.findFirst({ where: { id: claimId, orgId: actor.orgId, deletedAt: null } });
    if (!claim) throw notFound('Claim');
    assertTransition(claim.status, 'REJECT');
    const perm = await canApprove(claim, actor);
    if (!perm.ok) throw forbidden('This claim is not waiting for your review.');
    const stage = claim.status === 'PENDING_FINANCE' ? 'FINANCE' : 'MANAGER';
    const u = await tx.claim.update({ where: { id: claim.id }, data: { status: 'REJECTED', rejectionReason: reason, rejectedStage: stage, statusChangedAt: new Date(), currentApproverId: null, currentApproverRole: null } });
    await tx.claimApproval.create({ data: { claimId: claim.id, stepIndex: claim.currentStepIndex ?? -1, stepName: stage === 'FINANCE' ? 'Finance verification' : 'Approval', approverId: actor.userId, onBehalfOfId: perm.onBehalfOf ?? null, decision: 'REJECTED', comment: reason } });
    await addEvent(tx, claim.id, 'REJECTED', `Rejected: ${reason}`, actor);
    return u;
  });
  await notify(updated.ownerId, { type: 'CLAIM_REJECTED', orgId: actor.orgId, title: 'Claim rejected', body: `${updated.title} was rejected by ${actor.name}: ${reason}`, link: `/app/claims/${updated.id}` });
  return updated;
}

export async function requestInfo(claimId: string, actor: Actor, reason: string) {
  const updated = await prisma.$transaction(async (tx) => {
    const claim = await tx.claim.findFirst({ where: { id: claimId, orgId: actor.orgId, deletedAt: null } });
    if (!claim) throw notFound('Claim');
    assertTransition(claim.status, 'REQUEST_INFO');
    const perm = await canApprove(claim, actor);
    if (!perm.ok) throw forbidden('This claim is not waiting for your review.');
    const stage = claim.status === 'PENDING_FINANCE' ? 'FINANCE' : 'APPROVAL';
    const u = await tx.claim.update({ where: { id: claim.id }, data: { status: 'INFO_REQUESTED', infoRequest: reason, infoRequestedStage: stage, statusChangedAt: new Date() } });
    await tx.claimApproval.create({ data: { claimId: claim.id, stepIndex: claim.currentStepIndex ?? -1, stepName: stage === 'FINANCE' ? 'Finance verification' : 'Approval', approverId: actor.userId, onBehalfOfId: perm.onBehalfOf ?? null, decision: 'INFO_REQUESTED', comment: reason } });
    await addEvent(tx, claim.id, 'INFO_REQUESTED', `More information requested: ${reason}`, actor);
    return u;
  });
  await notify(updated.ownerId, { type: 'INFO_REQUESTED', orgId: actor.orgId, title: 'Additional information required', body: `${actor.name} needs more information on ${updated.title}: ${reason}`, link: `/app/claims/${updated.id}` });
  return updated;
}

export async function respondToInfoRequest(claimId: string, actor: Actor, message: string) {
  const { updated, recipients } = await prisma.$transaction(async (tx) => {
    const claim = await tx.claim.findFirst({ where: { id: claimId, orgId: actor.orgId, ownerId: actor.userId, deletedAt: null } });
    if (!claim) throw notFound('Claim');
    assertTransition(claim.status, 'RESPOND_INFO');
    const back = claim.infoRequestedStage === 'FINANCE' ? 'PENDING_FINANCE' : 'PENDING_APPROVAL';
    const u = await tx.claim.update({ where: { id: claim.id }, data: { status: back, statusChangedAt: new Date() } });
    await tx.comment.create({ data: { claimId: claim.id, authorId: actor.userId, body: message } });
    await addEvent(tx, claim.id, 'INFO_PROVIDED', `Information provided: ${message}`, actor);
    const recipients = back === 'PENDING_FINANCE' ? await financeUserIds(tx, claim.orgId) : await approverUserIds(tx, u);
    return { updated: u, recipients };
  });
  await notifyMany(recipients, { type: 'APPROVAL_NEEDED', orgId: actor.orgId, title: 'Claim updated with requested information', body: `${actor.name} responded on ${updated.title}.`, link: updated.status === 'PENDING_FINANCE' ? `/app/finance/claims/${updated.id}` : `/app/approvals/${updated.id}` });
  return updated;
}

export async function financeVerify(claimId: string, actor: Actor, opts: { approvedAmount?: number; comment?: string }) {
  const { paymentCycle } = await getOrgSettings(actor.orgId);
  const updated = await prisma.$transaction(async (tx) => {
    const claim = await tx.claim.findFirst({ where: { id: claimId, orgId: actor.orgId, deletedAt: null } });
    if (!claim) throw notFound('Claim');
    assertTransition(claim.status, 'FINANCE_VERIFY');
    if (!actor.roles.includes('FINANCE') || claim.ownerId === actor.userId) throw forbidden('Only finance (other than the claimant) can verify claims.');
    const prev = claim.approvedAmount ?? claim.amount;
    const amount = opts.approvedAmount ?? prev;
    if (amount <= 0 || amount > prev) throw badRequest(`Verified amount must be between ₹1 and ${formatMoney(prev)}.`);
    if (amount < prev && (!opts.comment || opts.comment.trim().length < 10)) throw badRequest('Explain why finance is reducing the amount (at least 10 characters).');
    const today = todayISO();
    const expected = nextPaymentDate(today, paymentCycle);
    const u = await tx.claim.update({ where: { id: claim.id }, data: { status: 'APPROVED', approvedAmount: amount, approvedAt: new Date(), statusChangedAt: new Date(), expectedPaymentDate: dateOnly(expected) } });
    await tx.claimApproval.create({ data: { claimId: claim.id, stepIndex: -1, stepName: 'Finance verification', approverId: actor.userId, decision: 'FINANCE_VERIFIED', amount, comment: opts.comment ?? null } });
    await addEvent(tx, claim.id, 'FINANCE_VERIFIED', `Verified by finance for ${formatMoney(amount)}. Scheduled for the payment run on ${expected}.${opts.comment ? ` — “${opts.comment}”` : ''}`, actor);
    return u;
  });
  await notify(updated.ownerId, {
    type: 'FINANCE_VERIFIED',
    orgId: actor.orgId,
    title: 'Your reimbursement was approved',
    body: `${formatMoney(updated.approvedAmount)} for ${updated.title} is approved and scheduled for payment around ${isoDate(updated.expectedPaymentDate)}.`,
    link: `/app/claims/${updated.id}`,
  });
  return updated;
}

/** Record a manual payment (bank transfer / UPI / payroll). We never simulate bank transactions. */
export async function recordPayment(actor: Actor, input: {
  claimIds: string[];
  method: Prisma.PaymentCreateInput['method'];
  reference: string;
  paidOn: string;
  status: 'SUCCEEDED' | 'FAILED' | 'INITIATED';
  failureReason?: string | null;
  notes?: string | null;
}) {
  if (!actor.roles.includes('FINANCE')) throw forbidden();
  const res = await prisma.$transaction(async (tx) => {
    const claims = await tx.claim.findMany({ where: { id: { in: input.claimIds }, orgId: actor.orgId, deletedAt: null } });
    if (claims.length !== input.claimIds.length) throw notFound('One or more claims');
    if (claims.some((c) => c.ownerId === actor.userId)) throw forbidden('You cannot record a payment for your own claim.');
    const action: ClaimAction = input.status === 'SUCCEEDED' ? 'PAYMENT_SUCCEEDED' : input.status === 'FAILED' ? 'PAYMENT_FAILED' : 'INITIATE_PAYMENT';
    for (const c of claims) assertTransition(c.status, action);
    if (input.status === 'FAILED' && !input.failureReason) throw badRequest('Add the failure reason reported by the bank.');
    const amount = claims.reduce((s, c) => s + (c.approvedAmount ?? c.amount), 0);
    const payment = await tx.payment.create({
      data: {
        orgId: actor.orgId,
        number: await nextPaymentNumber(tx, actor.orgId),
        method: input.method,
        reference: input.reference.toUpperCase(),
        paidOn: dateOnly(input.paidOn),
        amount,
        status: input.status,
        failureReason: input.failureReason ?? null,
        notes: input.notes ?? null,
        recordedById: actor.userId,
        items: { create: claims.map((c) => ({ claimId: c.id, amount: c.approvedAmount ?? c.amount })) },
        transactions: { create: { status: input.status, reference: input.reference.toUpperCase(), message: input.failureReason ?? input.notes ?? null, actorId: actor.userId } },
      },
    });
    for (const c of claims) {
      const amt = c.approvedAmount ?? c.amount;
      if (input.status === 'SUCCEEDED') {
        await tx.claim.update({ where: { id: c.id }, data: { status: 'REIMBURSED', paidAmount: amt, paidAt: dateOnly(input.paidOn), statusChangedAt: new Date() } });
        await addEvent(tx, c.id, 'PAYMENT_SUCCEEDED', `Paid ${formatMoney(amt)} via ${input.method} · ref ${input.reference.toUpperCase()}`, actor, { paymentId: payment.id });
      } else if (input.status === 'FAILED') {
        await tx.claim.update({ where: { id: c.id }, data: { status: 'PAYMENT_FAILED', statusChangedAt: new Date() } });
        await addEvent(tx, c.id, 'PAYMENT_FAILED', `Payment failed: ${input.failureReason}`, actor, { paymentId: payment.id });
      } else {
        await tx.claim.update({ where: { id: c.id }, data: { status: 'PAYMENT_PROCESSING', statusChangedAt: new Date() } });
        await addEvent(tx, c.id, 'PAYMENT_INITIATED', `Payment initiated via ${input.method} · ref ${input.reference.toUpperCase()}`, actor, { paymentId: payment.id });
      }
    }
    return { payment, claims };
  });
  for (const c of res.claims) {
    const amt = c.approvedAmount ?? c.amount;
    if (input.status === 'SUCCEEDED')
      await notify(c.ownerId, { type: 'PAYMENT_PROCESSED', orgId: actor.orgId, title: 'Your reimbursement has been paid', body: `${formatMoney(amt)} for ${c.title} was paid via ${input.method} (ref ${input.reference.toUpperCase()}).`, link: `/app/claims/${c.id}` });
    if (input.status === 'FAILED')
      await notify(c.ownerId, { type: 'PAYMENT_FAILED', orgId: actor.orgId, title: 'Your reimbursement payment failed', body: `The payment for ${c.title} failed (${input.failureReason}). Finance will retry — check that your bank details are correct.`, link: `/app/claims/${c.id}` });
  }
  return res.payment;
}

/** Resolve an INITIATED payment once the bank confirms success or failure. */
export async function settlePayment(actor: Actor, paymentId: string, outcome: { status: 'SUCCEEDED' | 'FAILED'; reference?: string; failureReason?: string }) {
  if (!actor.roles.includes('FINANCE')) throw forbidden();
  const res = await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findFirst({ where: { id: paymentId, orgId: actor.orgId }, include: { items: { include: { claim: true } } } });
    if (!payment) throw notFound('Payment');
    if (payment.status !== 'INITIATED') throw badRequest('Only payments that are still processing can be settled.');
    if (outcome.status === 'FAILED' && !outcome.failureReason) throw badRequest('Add the failure reason reported by the bank.');
    await tx.payment.update({ where: { id: payment.id }, data: { status: outcome.status, failureReason: outcome.failureReason ?? null, reference: outcome.reference?.toUpperCase() ?? payment.reference } });
    await tx.paymentTransaction.create({ data: { paymentId: payment.id, status: outcome.status, reference: outcome.reference ?? payment.reference, message: outcome.failureReason ?? null, actorId: actor.userId } });
    for (const item of payment.items) {
      if (outcome.status === 'SUCCEEDED') {
        await tx.claim.update({ where: { id: item.claimId }, data: { status: 'REIMBURSED', paidAmount: item.amount, paidAt: new Date(), statusChangedAt: new Date() } });
        await addEvent(tx, item.claimId, 'PAYMENT_SUCCEEDED', `Payment confirmed: ${formatMoney(item.amount)} · ref ${outcome.reference ?? payment.reference}`, actor);
      } else {
        await tx.claim.update({ where: { id: item.claimId }, data: { status: 'PAYMENT_FAILED', statusChangedAt: new Date() } });
        await addEvent(tx, item.claimId, 'PAYMENT_FAILED', `Payment failed: ${outcome.failureReason}`, actor);
      }
    }
    return payment;
  });
  for (const item of res.items) {
    await notify(item.claim.ownerId, outcome.status === 'SUCCEEDED'
      ? { type: 'PAYMENT_PROCESSED', orgId: actor.orgId, title: 'Your reimbursement has been paid', body: `${formatMoney(item.amount)} for ${item.claim.title} was paid.`, link: `/app/claims/${item.claimId}` }
      : { type: 'PAYMENT_FAILED', orgId: actor.orgId, title: 'Your reimbursement payment failed', body: `The payment for ${item.claim.title} failed (${outcome.failureReason}). Finance will retry.`, link: `/app/claims/${item.claimId}` });
  }
}

/* ------------------------------ serialisation ------------------------------ */

export const claimInclude = {
  category: { select: { id: true, code: true, name: true } },
  owner: { select: { id: true, name: true, email: true } },
  member: { select: { id: true, title: true, employeeCode: true, department: { select: { id: true, name: true } } } },
  receipt: { select: { id: true, originalName: true, mimeType: true, status: true, overallConfidence: true, extraction: true, merchant: true, totalAmount: true, receiptDate: true } },
  report: { select: { id: true, title: true } },
} satisfies Prisma.ClaimInclude;

type ClaimWithInclude = Prisma.ClaimGetPayload<{ include: typeof claimInclude }>;

export async function serializeClaim(claim: ClaimWithInclude, actor: Actor, opts: { detail?: boolean } = {}) {
  const { approvalSlaDays } = await getOrgSettings(actor.orgId);
  const steps = (claim.steps as StepSnapshot[] | null) ?? [];
  const current = claim.currentStepIndex !== null ? steps[claim.currentStepIndex] : null;
  const waiting = ['PENDING_APPROVAL', 'PENDING_FINANCE', 'INFO_REQUESTED', 'APPROVED', 'PAYMENT_FAILED', 'PAYMENT_PROCESSING'].includes(claim.status)
    ? waitingSince(claim.statusChangedAt.toISOString(), new Date().toISOString(), approvalSlaDays)
    : null;
  const waitingOn =
    claim.status === 'PENDING_APPROVAL'
      ? current?.approverName ?? 'Approver'
      : claim.status === 'PENDING_FINANCE' || claim.status === 'APPROVED' || claim.status === 'PAYMENT_PROCESSING' || claim.status === 'PAYMENT_FAILED'
        ? 'Finance team'
        : claim.status === 'INFO_REQUESTED'
          ? claim.owner.name
          : claim.status === 'DRAFT'
            ? claim.owner.name
            : null;

  const base = {
    id: claim.id,
    number: claim.number,
    type: claim.type,
    title: claim.title,
    status: claim.status,
    isPartial: isPartiallyApproved(claim.amount, claim.approvedAmount) && ['PENDING_FINANCE', 'APPROVED', 'PAYMENT_PROCESSING', 'PAYMENT_FAILED', 'REIMBURSED', 'PENDING_APPROVAL'].includes(claim.status),
    category: claim.category,
    merchant: claim.merchant,
    expenseDate: isoDate(claim.expenseDate),
    amount: claim.amount,
    currency: claim.currency,
    originalAmount: claim.originalAmount,
    exchangeRate: claim.exchangeRate,
    approvedAmount: claim.approvedAmount,
    paidAmount: claim.paidAmount,
    eligibleAmount: claim.eligibleAmount,
    eligibilityStatus: claim.eligibilityStatus,
    owner: claim.owner,
    department: claim.member.department,
    hasReceipt: !!claim.receiptId,
    receiptId: claim.receiptId,
    reportId: claim.reportId,
    report: claim.report,
    submittedAt: claim.submittedAt?.toISOString() ?? null,
    statusChangedAt: claim.statusChangedAt.toISOString(),
    expectedPaymentDate: isoDate(claim.expectedPaymentDate),
    paidAt: claim.paidAt?.toISOString() ?? null,
    createdAt: claim.createdAt.toISOString(),
    currentApproverName: claim.status === 'PENDING_APPROVAL' ? current?.approverName ?? null : null,
    waitingOn,
    waitingDays: waiting?.days ?? null,
    waitingLevel: waiting?.level ?? null,
    rejectionReason: claim.rejectionReason,
    infoRequest: claim.status === 'INFO_REQUESTED' ? claim.infoRequest : null,
    hasDuplicateWarning: Array.isArray(claim.duplicateMatches) && (claim.duplicateMatches as unknown[]).length > 0,
  };
  if (!opts.detail) return base;

  const [events, approvals, comments, attachments, actions, payments] = await Promise.all([
    prisma.claimEvent.findMany({ where: { claimId: claim.id }, orderBy: { createdAt: 'asc' } }),
    prisma.claimApproval.findMany({ where: { claimId: claim.id }, orderBy: { createdAt: 'asc' }, include: { approver: { select: { name: true } } } }),
    prisma.comment.findMany({
      where: { claimId: claim.id, ...(claim.ownerId === actor.userId ? { isInternal: false } : {}) },
      orderBy: { createdAt: 'asc' },
      include: { author: { select: { id: true, name: true } } },
    }),
    prisma.attachment.findMany({ where: { claimId: claim.id, deletedAt: null }, select: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true } }),
    availableActions(claim, actor),
    prisma.paymentItem.findMany({ where: { claimId: claim.id }, include: { payment: { select: { id: true, number: true, method: true, reference: true, paidOn: true, status: true, failureReason: true } } } }),
  ]);
  return {
    ...base,
    businessPurpose: claim.businessPurpose,
    notes: claim.notes,
    projectCode: claim.projectCode,
    costCenter: claim.costCenter,
    invoiceNumber: claim.invoiceNumber,
    gstin: claim.gstin,
    taxAmount: claim.taxAmount,
    mileage: claim.mileage,
    eligibility: claim.eligibility,
    duplicateMatches: claim.duplicateMatches,
    duplicateResolution: claim.duplicateResolution,
    receipt: claim.receipt,
    steps,
    timeline: buildClaimTimeline({
      status: claim.status,
      hasReceipt: !!claim.receiptId,
      events: events.map((e) => ({ type: e.type, at: e.createdAt.toISOString() })),
      rejectedAtStage: (claim.rejectedStage as 'MANAGER' | 'FINANCE' | null) ?? null,
    }),
    events: events.map((e) => ({ id: e.id, type: e.type, message: e.message, actorName: e.actorName, createdAt: e.createdAt.toISOString() })),
    approvals: approvals.map((a) => ({ id: a.id, stepName: a.stepName, decision: a.decision, amount: a.amount, comment: a.comment, approverName: a.approver.name, delegated: !!a.onBehalfOfId, createdAt: a.createdAt.toISOString() })),
    comments: comments.map((c) => ({ id: c.id, body: c.body, isInternal: c.isInternal, author: c.author, createdAt: c.createdAt.toISOString() })),
    attachments,
    payments: payments.map((p) => ({ ...p.payment, paidOn: isoDate(p.payment.paidOn), amount: p.amount })),
    actions,
    isOwner: claim.ownerId === actor.userId,
  };
}

/**
 * Demo data seed. Everything created here belongs to organizations flagged `isDemo = true`
 * and the UI labels them as demo data. No real people, companies or bank accounts.
 *
 *   npm run db:seed          (from repo root)
 *
 * All demo users share the password printed at the end.
 */
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { PrismaClient, type ClaimStatus, type OrgRole, type Prisma } from '@prisma/client';
import { addDays, formatMoney, gstinChecksumChar, parseReceiptText, toMinor } from '@reimbursify/shared';
import { encrypt } from '../src/lib/crypto.js';
import { storage, newFileKey } from '../src/lib/storage.js';
import { seedOrganizationDefaults } from '../src/services/orgDefaults.js';
import { evaluateForUser } from '../src/services/policy.js';
import { receiptPdf, receiptText, sampleGstin, type SampleReceipt } from '../src/dev/sampleReceipts.js';

const prisma = new PrismaClient();
const PASSWORD = 'Demo@12345';
const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const daysAgo = (n: number) => addDays(today, -n);
const at = (iso: string, hour = 10) => new Date(`${iso}T${String(hour).padStart(2, '0')}:15:00+05:30`);
const D = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

async function wipe() {
  const demoOrgs = await prisma.organization.findMany({ where: { isDemo: true }, select: { id: true } });
  const ids = demoOrgs.map((o) => o.id);
  // Payments reference claims, so they go first.
  await prisma.payment.deleteMany({ where: { orgId: { in: ids } } });
  await prisma.claim.deleteMany({ where: { orgId: { in: ids } } });
  await prisma.supportTicket.deleteMany({ where: { requester: { email: { endsWith: '@demo.reimbursify.test' } } } });
  await prisma.organization.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: '@demo.reimbursify.test' } } });
  await prisma.user.deleteMany({ where: { email: 'admin@reimbursify.test' } });
}

async function main() {
  await wipe();
  const hash = await bcrypt.hash(PASSWORD, 12);

  /* ------------------------------ users ------------------------------ */
  const people = [
    { key: 'ananya', name: 'Ananya Das', phone: '+91 98450 11223' },
    { key: 'sanjay', name: 'Sanjay Nair', phone: '+91 98861 44120' },
    { key: 'arjun', name: 'Arjun Mehta', phone: '+91 99001 56781' },
    { key: 'priya', name: 'Priya Sharma', phone: '+91 98200 34567' },
    { key: 'rohan', name: 'Rohan Verma', phone: '+91 97390 22118' },
    { key: 'neha', name: 'Neha Kapoor', phone: '+91 98110 77654' },
    { key: 'kavya', name: 'Kavya Iyer', phone: '+91 99620 45210' },
    { key: 'vikram', name: 'Vikram Rao', phone: '+91 98490 31002' },
    { key: 'meera', name: 'Meera Joshi', phone: '+91 97690 88231' },
    { key: 'farhan', name: 'Farhan Ali', phone: '+91 98330 12099' },
  ] as const;
  const users: Record<string, { id: string; name: string }> = {};
  for (const [i, p] of people.entries()) {
    const acct = `50100${String(4412870 + i * 7919).padStart(9, '0')}`;
    const u = await prisma.user.create({
      data: {
        email: `${p.key}@demo.reimbursify.test`,
        name: p.name,
        phone: p.phone,
        passwordHash: hash,
        emailVerifiedAt: new Date(),
        lastLoginAt: at(daysAgo(i % 4)),
        bankAccountHolder: p.name,
        bankAccountEnc: encrypt(acct),
        bankAccountLast4: acct.slice(-4),
        bankIfsc: ['HDFC0001234', 'ICIC0000456', 'SBIN0004321', 'UTIB0000789'][i % 4],
        upiId: `${p.key}@okhdfcbank`,
      },
    });
    users[p.key] = { id: u.id, name: u.name };
  }
  await prisma.user.create({ data: { email: 'admin@reimbursify.test', name: 'Platform Admin', passwordHash: hash, emailVerifiedAt: new Date(), isPlatformAdmin: true } });

  /* ------------------------------ organization ------------------------------ */
  const orgGstinBody = '29AAGCN4821P1Z';
  const org = await prisma.organization.create({
    data: {
      name: 'Northwind Labs (Demo)',
      slug: 'northwind-labs-demo',
      legalName: 'Northwind Labs Private Limited — demo organization',
      gstin: orgGstinBody + gstinChecksumChar(orgGstinBody),
      pan: 'AAGCN4821P',
      address: '4th Floor, Prestige Tech Park, Outer Ring Road, Bengaluru 560103',
      isDemo: true,
      fyStartMonth: 4,
      settings: {
        paymentCycle: { frequency: 'MONTHLY', dayOfMonth: 25, processingDays: 2 },
        approvalSlaDays: 3,
        claimDeadlineDay: 25,
        mileageRates: { CAR: 1200, TWO_WHEELER: 500, EV_CAR: 900, EV_TWO_WHEELER: 350 },
        retentionYears: 8,
      },
      subscription: { create: { plan: 'BUSINESS', status: 'ACTIVE', seats: 50, pricePerSeat: toMinor(149), currentPeriodEnd: at(addDays(today, 23)) } },
    },
  });

  const dept = async (name: string, code: string, budget: number, cc: string) =>
    prisma.department.create({ data: { orgId: org.id, name, code, monthlyBudget: toMinor(budget), costCenter: cc } });
  const eng = await dept('Engineering', 'ENG', 200000, 'CC-110');
  const sales = await dept('Sales', 'SAL', 300000, 'CC-210');
  const fin = await dept('Finance', 'FIN', 50000, 'CC-310');
  const ops = await dept('Operations', 'OPS', 100000, 'CC-410');
  const platform = await prisma.team.create({ data: { orgId: org.id, name: 'Platform', departmentId: eng.id } });
  const mobile = await prisma.team.create({ data: { orgId: org.id, name: 'Mobile', departmentId: eng.id } });
  const ent = await prisma.team.create({ data: { orgId: org.id, name: 'Enterprise Sales', departmentId: sales.id } });

  const member = async (key: string, roles: OrgRole[], data: Partial<Prisma.OrganizationMemberUncheckedCreateInput>) =>
    prisma.organizationMember.create({ data: { orgId: org.id, userId: users[key].id, roles: ['EMPLOYEE', ...roles.filter((r) => r !== 'EMPLOYEE')], joinedAt: at(daysAgo(400)), ...data } });

  const mAnanya = await member('ananya', ['ORG_ADMIN'], { title: 'Head of People Operations', employeeCode: 'NW-0004', departmentId: ops.id, costCenter: 'CC-410' });
  const mSanjay = await member('sanjay', ['MANAGER'], { title: 'VP Engineering', employeeCode: 'NW-0007', departmentId: eng.id, costCenter: 'CC-110' });
  const mArjun = await member('arjun', ['MANAGER'], { title: 'Engineering Manager', employeeCode: 'NW-0031', departmentId: eng.id, teamId: platform.id, managerId: mSanjay.id, costCenter: 'CC-110', approvalLimit: toMinor(50000) });
  const mPriya = await member('priya', [], { title: 'Senior Software Engineer', employeeCode: 'NW-0112', departmentId: eng.id, teamId: platform.id, managerId: mArjun.id, costCenter: 'CC-110' });
  const mRohan = await member('rohan', [], { title: 'Software Engineer', employeeCode: 'NW-0148', departmentId: eng.id, teamId: mobile.id, managerId: mArjun.id, costCenter: 'CC-110' });
  const mNeha = await member('neha', ['MANAGER'], { title: 'Regional Sales Director', employeeCode: 'NW-0019', departmentId: sales.id, teamId: ent.id, costCenter: 'CC-210' });
  const mKavya = await member('kavya', [], { title: 'Account Executive', employeeCode: 'NW-0133', departmentId: sales.id, teamId: ent.id, managerId: mNeha.id, costCenter: 'CC-210' });
  const mVikram = await member('vikram', ['FINANCE', 'MANAGER'], { title: 'Finance Manager', employeeCode: 'NW-0011', departmentId: fin.id, costCenter: 'CC-310', managerId: mAnanya.id });
  const mMeera = await member('meera', ['FINANCE'], { title: 'Accounts Executive', employeeCode: 'NW-0090', departmentId: fin.id, managerId: mVikram.id, costCenter: 'CC-310' });
  const mFarhan = await member('farhan', [], { title: 'Field Sales Executive', employeeCode: 'NW-0161', departmentId: sales.id, teamId: ent.id, managerId: mNeha.id, costCenter: 'CC-210' });
  await prisma.organizationMember.update({ where: { id: mNeha.id }, data: { managerId: mAnanya.id } });
  await prisma.organizationMember.update({ where: { id: mSanjay.id }, data: { managerId: mAnanya.id } });
  await prisma.department.update({ where: { id: eng.id }, data: { headMemberId: mSanjay.id } });
  await prisma.department.update({ where: { id: sales.id }, data: { headMemberId: mNeha.id } });
  await prisma.department.update({ where: { id: fin.id }, data: { headMemberId: mVikram.id } });
  await prisma.department.update({ where: { id: ops.id }, data: { headMemberId: mAnanya.id } });

  await prisma.$transaction(async (tx) => seedOrganizationDefaults(tx, org.id, mAnanya.id));
  // Demo-specific: client entertainment needs purpose; alcohol-type "MISC" stays open.
  await prisma.integration.update({ where: { orgId_provider: { orgId: org.id, provider: 'SLACK' } }, data: { status: 'PENDING_AUTHORIZATION', connectedById: users.ananya.id } });

  const cats = await prisma.expenseCategory.findMany({ where: { orgId: org.id } });
  const cat = (code: string) => cats.find((c) => c.code === code)!;
  const members: Record<string, { id: string; departmentId: string | null; costCenter: string | null; managerName: string | null; managerId: string | null }> = {
    priya: { id: mPriya.id, departmentId: eng.id, costCenter: 'CC-110', managerName: 'Arjun Mehta', managerId: mArjun.id },
    rohan: { id: mRohan.id, departmentId: eng.id, costCenter: 'CC-110', managerName: 'Arjun Mehta', managerId: mArjun.id },
    kavya: { id: mKavya.id, departmentId: sales.id, costCenter: 'CC-210', managerName: 'Neha Kapoor', managerId: mNeha.id },
    farhan: { id: mFarhan.id, departmentId: sales.id, costCenter: 'CC-210', managerName: 'Neha Kapoor', managerId: mNeha.id },
    arjun: { id: mArjun.id, departmentId: eng.id, costCenter: 'CC-110', managerName: 'Sanjay Nair', managerId: mSanjay.id },
    meera: { id: mMeera.id, departmentId: fin.id, costCenter: 'CC-310', managerName: 'Vikram Rao', managerId: mVikram.id },
  };
  const approverUser: Record<string, string> = { 'Arjun Mehta': users.arjun.id, 'Neha Kapoor': users.neha.id, 'Sanjay Nair': users.sanjay.id, 'Vikram Rao': users.vikram.id };

  /* ------------------------------ receipts ------------------------------ */
  let seq = 0;
  let paySeq = 0;
  async function storeReceipt(owner: string, r: SampleReceipt, createdAt: Date) {
    const pdf = await receiptPdf(r);
    const key = newFileKey(org.id, 'receipts', '.pdf');
    await storage.put(key, pdf);
    const x = parseReceiptText(receiptText(r).join('\n'), { ocrConfidence: 0.95, engine: 'pdf-text' });
    return prisma.receipt.create({
      data: {
        orgId: org.id,
        uploaderId: users[owner].id,
        fileKey: key,
        originalName: `${r.merchant.replace(/\s+/g, '-').toLowerCase()}-${r.invoiceNo.replace(/\W+/g, '')}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: pdf.length,
        sha256: crypto.createHash('sha256').update(pdf).digest('hex'),
        status: 'READY',
        ocrEngine: 'pdf-text',
        ocrText: receiptText(r).join('\n'),
        ocrConfidence: 0.95,
        extraction: x as unknown as Prisma.InputJsonValue,
        overallConfidence: x.overallConfidence,
        merchant: x.merchantName.value,
        receiptDate: x.receiptDate.value ? D(x.receiptDate.value) : null,
        totalAmount: x.totalAmount.value,
        currency: 'INR',
        invoiceNumber: x.invoiceNumber.value,
        categoryCode: x.category.value,
        duplicateMatches: [],
        processedAt: new Date(createdAt.getTime() + 9000),
        createdAt,
      },
    });
  }

  /* ------------------------------ claims ------------------------------ */
  type Path = 'DRAFT' | 'PENDING_APPROVAL' | 'INFO_REQUESTED' | 'PENDING_FINANCE' | 'APPROVED' | 'PAYMENT_FAILED' | 'REIMBURSED' | 'REJECTED' | 'CANCELLED';
  interface Spec {
    owner: keyof typeof members;
    code: string;
    title: string;
    merchant?: string;
    amount: number;
    ago: number;
    path: Path;
    purpose?: string;
    approved?: number;
    note?: string;
    reason?: string;
    receipt?: Omit<SampleReceipt, 'date'>;
    invoiceNumber?: string;
    gst?: boolean;
    mileage?: { from: string; to: string; distanceKm: number; vehicleType: 'CAR' | 'TWO_WHEELER'; roundTrip: boolean };
    project?: string;
  }
  const paymentsToCreate: { claimId: string; ownerId: string; amount: number; paidOn: string; failed?: string }[] = [];

  async function claim(s: Spec) {
    const m = members[s.owner];
    const expenseDate = daysAgo(s.ago);
    const c = cat(s.code);
    let receiptId: string | null = null;
    let receiptRow: Awaited<ReturnType<typeof storeReceipt>> | null = null;
    if (s.receipt) {
      receiptRow = await storeReceipt(s.owner, { ...s.receipt, date: expenseDate }, at(expenseDate, 20));
      receiptId = receiptRow.id;
    }
    const amount = toMinor(s.amount);
    const elig = await evaluateForUser({ orgId: org.id, ownerId: users[s.owner].id, categoryId: c.id, amount, expenseDate, hasReceipt: !!receiptId || !!s.mileage, hasGstin: !!s.gst || !!s.receipt, businessPurpose: s.purpose });
    const submittedAt = at(addDays(expenseDate, 1), 11);
    const mgrAt = at(addDays(expenseDate, 2), 15);
    const finAt = at(addDays(expenseDate, 4), 12);
    const paidOn = addDays(expenseDate, 9);
    const approved = s.approved !== undefined ? toMinor(s.approved) : amount;
    const statusMap: Record<Path, ClaimStatus> = { DRAFT: 'DRAFT', PENDING_APPROVAL: 'PENDING_APPROVAL', INFO_REQUESTED: 'INFO_REQUESTED', PENDING_FINANCE: 'PENDING_FINANCE', APPROVED: 'APPROVED', PAYMENT_FAILED: 'PAYMENT_FAILED', REIMBURSED: 'REIMBURSED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED' };
    const submitted = s.path !== 'DRAFT';
    const managerDone = ['PENDING_FINANCE', 'APPROVED', 'PAYMENT_FAILED', 'REIMBURSED'].includes(s.path);
    const financeDone = ['APPROVED', 'PAYMENT_FAILED', 'REIMBURSED'].includes(s.path);
    const steps = submitted
      ? [{ name: 'Reporting manager', approverType: 'REPORTING_MANAGER', approverMemberId: m.managerId, approverRole: null, approverName: m.managerName, status: managerDone ? 'APPROVED' : 'PENDING', actedAt: managerDone ? mgrAt.toISOString() : null, actedByName: managerDone ? m.managerName : null }]
      : null;
    const lastChange =
      s.path === 'REIMBURSED' ? at(paidOn, 16) : s.path === 'PAYMENT_FAILED' ? at(addDays(expenseDate, 8), 17) : financeDone ? finAt : managerDone ? mgrAt : s.path === 'INFO_REQUESTED' || s.path === 'REJECTED' ? mgrAt : s.path === 'CANCELLED' ? at(addDays(expenseDate, 2)) : submitted ? submittedAt : at(expenseDate, 21);
    const row = await prisma.claim.create({
      data: {
        orgId: org.id,
        number: `RMB-${expenseDate.slice(0, 4)}-${String(++seq).padStart(5, '0')}`,
        type: s.mileage ? 'MILEAGE' : 'EXPENSE',
        ownerId: users[s.owner].id,
        memberId: m.id,
        title: s.title,
        categoryId: c.id,
        merchant: s.merchant ?? s.receipt?.merchant ?? null,
        expenseDate: D(expenseDate),
        amount,
        businessPurpose: s.purpose ?? null,
        notes: s.note ?? null,
        projectCode: s.project ?? null,
        costCenter: m.costCenter,
        departmentId: m.departmentId,
        invoiceNumber: s.invoiceNumber ?? receiptRow?.invoiceNumber ?? null,
        gstin: s.receipt ? sampleGstin({ ...s.receipt, date: expenseDate }) : null,
        taxAmount: receiptRow ? ((receiptRow.extraction as { taxAmount?: { value?: number } })?.taxAmount?.value ?? null) : null,
        receiptId,
        mileage: s.mileage ? { ...s.mileage, ratePerKm: s.mileage.vehicleType === 'CAR' ? 1200 : 500 } : undefined,
        status: statusMap[s.path],
        eligibility: elig as unknown as Prisma.InputJsonValue,
        eligibilityStatus: elig.status,
        eligibleAmount: elig.eligibleAmount,
        duplicateMatches: [],
        steps: steps as unknown as Prisma.InputJsonValue,
        currentStepIndex: ['PENDING_APPROVAL', 'INFO_REQUESTED'].includes(s.path) ? 0 : null,
        currentApproverId: ['PENDING_APPROVAL', 'INFO_REQUESTED'].includes(s.path) ? m.managerId : null,
        approvedAmount: managerDone ? approved : null,
        paidAmount: s.path === 'REIMBURSED' ? approved : null,
        rejectionReason: s.path === 'REJECTED' ? s.reason ?? null : null,
        rejectedStage: s.path === 'REJECTED' ? 'MANAGER' : null,
        infoRequest: s.path === 'INFO_REQUESTED' ? s.reason ?? null : null,
        infoRequestedStage: s.path === 'INFO_REQUESTED' ? 'APPROVAL' : null,
        submittedAt: submitted && s.path !== 'CANCELLED' ? submittedAt : s.path === 'CANCELLED' ? submittedAt : null,
        statusChangedAt: lastChange,
        approvedAt: financeDone ? finAt : null,
        paidAt: s.path === 'REIMBURSED' ? D(paidOn) : null,
        expectedPaymentDate: financeDone ? D(addDays(expenseDate, 9)) : null,
        createdAt: at(expenseDate, 21),
        updatedAt: lastChange,
      },
    });
    const ev = (type: string, message: string, when: Date, actor?: string) => ({ claimId: row.id, type, message, actorName: actor ?? null, actorId: actor ? approverUser[actor] ?? users[s.owner].id : null, createdAt: when });
    const events: Prisma.ClaimEventCreateManyInput[] = [];
    if (receiptRow) {
      events.push(ev('RECEIPT_UPLOADED', `Receipt uploaded: ${receiptRow.originalName}`, receiptRow.createdAt, users[s.owner].name));
      events.push(ev('EXTRACTED', `Details extracted (pdf-text) and reviewed by ${users[s.owner].name}`, new Date(receiptRow.createdAt.getTime() + 9000), 'Reimbursify'));
    }
    events.push(ev('CREATED', s.mileage ? 'Mileage claim created' : 'Draft created', at(expenseDate, 21), users[s.owner].name));
    if (submitted) events.push(ev('SUBMITTED', `Submitted for ${formatMoney(amount)}`, submittedAt, users[s.owner].name));
    if (s.path === 'CANCELLED') events.push(ev('CANCELLED', 'Cancelled by the employee: booked by mistake', at(addDays(expenseDate, 2)), users[s.owner].name));
    if (managerDone) {
      const partial = approved < amount;
      events.push(ev('MANAGER_APPROVED', partial ? `Partially approved ${formatMoney(approved)} of ${formatMoney(amount)} — “${s.reason}”` : `Approved ${formatMoney(approved)}`, mgrAt, m.managerName!));
      await prisma.claimApproval.create({ data: { claimId: row.id, stepIndex: 0, stepName: 'Reporting manager', approverId: approverUser[m.managerName!], decision: partial ? 'PARTIALLY_APPROVED' : 'APPROVED', amount: approved, comment: partial ? s.reason : null, createdAt: mgrAt } });
    }
    if (s.path === 'REJECTED') {
      events.push(ev('REJECTED', `Rejected: ${s.reason}`, mgrAt, m.managerName!));
      await prisma.claimApproval.create({ data: { claimId: row.id, stepIndex: 0, stepName: 'Approval', approverId: approverUser[m.managerName!], decision: 'REJECTED', comment: s.reason, createdAt: mgrAt } });
    }
    if (s.path === 'INFO_REQUESTED') {
      events.push(ev('INFO_REQUESTED', `More information requested: ${s.reason}`, mgrAt, m.managerName!));
      await prisma.claimApproval.create({ data: { claimId: row.id, stepIndex: 0, stepName: 'Approval', approverId: approverUser[m.managerName!], decision: 'INFO_REQUESTED', comment: s.reason, createdAt: mgrAt } });
    }
    if (financeDone) {
      events.push(ev('FINANCE_VERIFIED', `Verified by finance for ${formatMoney(approved)}. Scheduled for the payment run on ${addDays(expenseDate, 9)}.`, finAt, 'Vikram Rao'));
      await prisma.claimApproval.create({ data: { claimId: row.id, stepIndex: -1, stepName: 'Finance verification', approverId: users.vikram.id, decision: 'FINANCE_VERIFIED', amount: approved, createdAt: finAt } });
    }
    if (s.path === 'REIMBURSED') paymentsToCreate.push({ claimId: row.id, ownerId: users[s.owner].id, amount: approved, paidOn });
    if (s.path === 'PAYMENT_FAILED') paymentsToCreate.push({ claimId: row.id, ownerId: users[s.owner].id, amount: approved, paidOn: addDays(expenseDate, 8), failed: 'Beneficiary account number mismatch — returned by bank' });
    await prisma.claimEvent.createMany({ data: events });
    return row;
  }

  const R = (merchant: string, address: string[], stateCode: string, gstinBody: string, invoiceNo: string, items: SampleReceipt['items'], taxRate: number, payment = 'UPI', time = '13:30'): Omit<SampleReceipt, 'date'> => ({ merchant, address, stateCode, gstinBody, invoiceNo, items, taxRate, payment, time });

  // Priya — primary demo employee
  await claim({ owner: 'priya', code: 'TRAVEL', title: 'Flight BLR → DEL for platform summit', merchant: 'IndiGo', amount: 7420, ago: 158, path: 'REIMBURSED', purpose: 'Platform architecture summit, Delhi office', invoiceNumber: 'IGO-6E-2210931', gst: true, project: 'PLAT-24' });
  await claim({ owner: 'priya', code: 'ACCOMMODATION', title: 'Hotel stay — Delhi summit (2 nights)', amount: 8960, ago: 156, path: 'REIMBURSED', purpose: 'Stay during platform summit', approved: 7000, reason: 'Policy caps hotel stays at ₹7,000 per claim; the balance is not reimbursable.', receipt: R('Hotel Aravali Residency', ['Plot 9, Aerocity', 'New Delhi 110037'], '07', 'AAKCA5521M1', 'HAR-77120', [{ name: 'Executive Room 2 nights', qty: 1, amount: 8000 }], 12, 'Card XXXX 4421', '11:05') });
  await claim({ owner: 'priya', code: 'INTERNET', title: 'Home broadband — July', amount: 999, ago: 130, path: 'REIMBURSED', purpose: 'Work-from-home internet', receipt: R('Airfiber Broadband Services', ['3rd Floor, Cyber Towers', 'Hyderabad 500081'], '36', 'AAGCA7712L1', 'INV-BB-771044', [{ name: 'Broadband 150 Mbps Monthly', qty: 1, amount: 846.61 }], 18, 'Net Banking', '09:00') });
  await claim({ owner: 'priya', code: 'EDUCATION', title: 'Kubernetes deep-dive course', merchant: 'LearnLoop Academy', amount: 3499, ago: 104, path: 'REIMBURSED', purpose: 'Upskilling for platform migration', invoiceNumber: 'LL-90231', gst: true });
  await claim({ owner: 'priya', code: 'FOOD', title: 'Team lunch after release', amount: 2350, ago: 75, path: 'REIMBURSED', purpose: 'Release retro lunch with 4 engineers', approved: 1500, reason: 'Meals are capped at ₹1,500 per claim under the policy.', receipt: R('Spice Route Kitchen', ['12 Indiranagar 100 Ft Road', 'Bengaluru 560038'], '29', 'AAFCS8812J1', 'SRK/26/4471', [{ name: 'Veg Thali', qty: 3, amount: 1050 }, { name: 'Paneer Tikka', qty: 2, amount: 640 }, { name: 'Fresh Lime Soda', qty: 4, amount: 520 }], 5) });
  await claim({ owner: 'priya', code: 'INTERNET', title: 'Home broadband — October', amount: 999, ago: 38, path: 'REIMBURSED', purpose: 'Work-from-home internet', receipt: R('Airfiber Broadband Services', ['3rd Floor, Cyber Towers', 'Hyderabad 500081'], '36', 'AAGCA7712L1', 'INV-BB-775512', [{ name: 'Broadband 150 Mbps Monthly', qty: 1, amount: 846.61 }], 18, 'Net Banking', '09:00') });
  await claim({ owner: 'priya', code: 'TRANSPORT', title: 'Cab to client workshop', merchant: 'Uber India', amount: 642, ago: 24, path: 'APPROVED', purpose: 'Client workshop at Whitefield', invoiceNumber: 'UBR-8KX21' });
  await claim({ owner: 'priya', code: 'OFFICE_EQUIPMENT', title: 'Ergonomic keyboard and mouse', amount: 6890, ago: 12, path: 'PENDING_FINANCE', purpose: 'Replacement for failed peripherals', receipt: R('Digital Bazaar Electronics', ['Forum Mall, Koramangala', 'Bengaluru 560095'], '29', 'AADCD4410R1', 'DBE-2026-11873', [{ name: 'Logitech MX Keys', qty: 1, amount: 4199 }, { name: 'Logitech MX Anywhere 3S', qty: 1, amount: 1640 }], 18, 'Card XXXX 4421', '17:45') });
  await claim({ owner: 'priya', code: 'FOOD', title: 'Working dinner — incident response', amount: 1180, ago: 6, path: 'PENDING_APPROVAL', purpose: 'Late-night P1 incident with on-call team', receipt: R('Truffles Cafe', ['22 St Marks Road', 'Bengaluru 560001'], '29', 'AACFT4521K1', 'TC/2026/0817', [{ name: 'Classic Burger', qty: 2, amount: 760 }, { name: 'Cold Coffee', qty: 2, amount: 364 }], 5, 'UPI', '22:10') });
  await claim({ owner: 'priya', code: 'MILEAGE', title: 'Client visit — Electronic City', amount: 1008, ago: 4, path: 'INFO_REQUESTED', purpose: 'On-site deployment support', reason: 'Please add the client name and the meeting invite so I can verify the trip.', mileage: { from: 'Indiranagar, Bengaluru', to: 'Electronic City Phase 1, Bengaluru', distanceKm: 42, vehicleType: 'CAR', roundTrip: false } });
  await claim({ owner: 'priya', code: 'SOFTWARE', title: 'Diagramming tool — annual plan', merchant: 'Sketchboard Inc.', amount: 4800, ago: 2, path: 'DRAFT', purpose: 'Architecture diagrams for platform docs' });
  await claim({ owner: 'priya', code: 'CLIENT_ENTERTAINMENT', title: 'Coffee with prospective client', merchant: 'Third Wave Coffee', amount: 860, ago: 52, path: 'REJECTED', reason: 'Client entertainment needs pre-approval and the client name. Please raise it through your account manager next time.' });

  // Rohan
  await claim({ owner: 'rohan', code: 'MOBILE', title: 'Postpaid bill — November', merchant: 'Airtel', amount: 649, ago: 9, path: 'PENDING_APPROVAL', purpose: 'Official mobile usage', invoiceNumber: 'AIR-PP-55123' });
  await claim({ owner: 'rohan', code: 'CERTIFICATION', title: 'Cloud architect certification exam', merchant: 'Pearson VUE', amount: 13250, ago: 20, path: 'PENDING_APPROVAL', purpose: 'Certification aligned to FY goals', invoiceNumber: 'PV-88120931', gst: true });
  await claim({ owner: 'rohan', code: 'FUEL', title: 'Fuel — on-site visit', amount: 2950, ago: 33, path: 'PAYMENT_FAILED', purpose: 'Drive to data centre audit', receipt: R('Bharat Fuel Station', ['NH 48, Sector 32', 'Gurugram 122001'], '06', 'AADFB3312Q1', 'BF0099144', [{ name: 'Petrol 28.5 L', qty: 1, amount: 2950 }], 0, 'UPI', '18:20') });
  await claim({ owner: 'rohan', code: 'FOOD', title: 'Team lunch — sprint planning', merchant: 'Meghana Foods', amount: 1340, ago: 63, path: 'REIMBURSED', purpose: 'Sprint planning lunch', invoiceNumber: 'MF-7781' });
  await claim({ owner: 'rohan', code: 'FOOD', title: 'Team lunch — sprint planning (copy)', merchant: 'Meghana Foods', amount: 1340, ago: 63, path: 'DRAFT', purpose: 'Sprint planning lunch', invoiceNumber: 'MF-7781' });

  // Kavya & Farhan (sales)
  await claim({ owner: 'kavya', code: 'TRAVEL', title: 'Train BLR → Chennai — client QBR', merchant: 'IRCTC', amount: 1865, ago: 15, path: 'APPROVED', purpose: 'Quarterly business review with key account', invoiceNumber: 'PNR-4521908812' });
  await claim({ owner: 'kavya', code: 'ACCOMMODATION', title: 'Hotel — Chennai QBR', amount: 11200, ago: 14, path: 'PENDING_APPROVAL', purpose: 'Stay for QBR', receipt: R('Hotel Sagar Residency', ['14 Anna Salai', 'Chennai 600002'], '33', 'AAKCS9081M1', 'HSR-55120', [{ name: 'Deluxe Room 2 nights', qty: 1, amount: 9200 }, { name: 'Breakfast', qty: 2, amount: 800 }], 12, 'Card XXXX 9012', '11:05') });
  await claim({ owner: 'kavya', code: 'CLIENT_ENTERTAINMENT', title: 'Client dinner — renewal signing', merchant: 'The Fatty Bao', amount: 7420, ago: 26, path: 'REIMBURSED', purpose: 'Dinner with procurement head after renewal', invoiceNumber: 'TFB-22109' });
  await claim({ owner: 'farhan', code: 'MILEAGE', title: 'Dealer visits — Hosur belt', amount: 1500, ago: 7, path: 'PENDING_APPROVAL', purpose: 'Weekly dealer visits', mileage: { from: 'HSR Layout, Bengaluru', to: 'Hosur Industrial Area', distanceKm: 62.5, vehicleType: 'CAR', roundTrip: true } });
  await claim({ owner: 'farhan', code: 'TRANSPORT', title: 'Parking and tolls — November', merchant: 'FASTag', amount: 1240, ago: 18, path: 'PENDING_FINANCE', purpose: 'Field travel' });
  await claim({ owner: 'farhan', code: 'FOOD', title: 'Lunch with dealer', merchant: 'Hotel Annapoorna', amount: 980, ago: 46, path: 'REIMBURSED', purpose: 'Dealer meeting' });

  // Arjun (manager also claims; routes to Sanjay)
  await claim({ owner: 'arjun', code: 'CONFERENCE', title: 'Engineering leadership conference pass', merchant: 'LeadDev India', amount: 18500, ago: 11, path: 'PENDING_APPROVAL', purpose: 'Leadership development', invoiceNumber: 'LDI-2026-301', gst: true });
  await claim({ owner: 'meera', code: 'INTERNET', title: 'Home broadband — November', merchant: 'ACT Fibernet', amount: 1179, ago: 8, path: 'PENDING_APPROVAL', purpose: 'Work-from-home internet', invoiceNumber: 'ACT-11-99812' });

  // Priya's unclaimed receipts in the vault
  await storeReceipt('priya', { ...R('Bharat Fuel Station', ['NH 48, Sector 32', 'Gurugram 122001'], '06', 'AADFB3312Q1', 'BF0099812', [{ name: 'Petrol 21.0 L', qty: 1, amount: 2190 }], 0, 'UPI', '18:20'), date: daysAgo(3) }, at(daysAgo(3), 19));
  await storeReceipt('priya', { ...R('Airfiber Broadband Services', ['3rd Floor, Cyber Towers', 'Hyderabad 500081'], '36', 'AAGCA7712L1', 'INV-BB-778201', [{ name: 'Broadband 150 Mbps Monthly', qty: 1, amount: 846.61 }], 18, 'Net Banking', '09:00'), date: daysAgo(7) }, at(daysAgo(7), 9));

  // Mark Rohan's copied lunch as a duplicate of the original
  const orig = await prisma.claim.findFirst({ where: { orgId: org.id, title: 'Team lunch — sprint planning' } });
  const copy = await prisma.claim.findFirst({ where: { orgId: org.id, title: 'Team lunch — sprint planning (copy)' } });
  if (orig && copy)
    await prisma.claim.update({ where: { id: copy.id }, data: { eligibilityStatus: 'NEEDS_INFO', duplicateMatches: [{ id: orig.id, claimId: orig.id, claimNumber: orig.number, claimTitle: orig.title, claimStatus: orig.status, score: 1, level: 'LIKELY', reasons: ['Same invoice number (MF-7781)', 'Same merchant', 'Same date', 'Same amount'] }] } });

  /* ------------------------------ payments ------------------------------ */
  const byDate = new Map<string, typeof paymentsToCreate>();
  for (const p of paymentsToCreate) {
    const k = `${p.paidOn}|${p.failed ? 'F' : 'S'}`;
    byDate.set(k, [...(byDate.get(k) ?? []), p]);
  }
  for (const [k, items] of byDate) {
    const [paidOn, kind] = k.split('|');
    const failed = kind === 'F';
    const ref = `HDFCN${paidOn.replace(/-/g, '')}${String(48211 + paySeq * 37).padStart(6, '0')}`;
    const pay = await prisma.payment.create({
      data: {
        orgId: org.id,
        number: `PAY-${paidOn.slice(0, 4)}-${String(++paySeq).padStart(5, '0')}`,
        method: 'NEFT',
        reference: ref,
        paidOn: D(paidOn),
        amount: items.reduce((s, i) => s + i.amount, 0),
        status: failed ? 'FAILED' : 'SUCCEEDED',
        failureReason: failed ? items[0].failed : null,
        recordedById: users.vikram.id,
        reconciled: !failed && paidOn < daysAgo(30),
        reconciledAt: !failed && paidOn < daysAgo(30) ? at(addDays(paidOn, 3)) : null,
        reconciledById: !failed && paidOn < daysAgo(30) ? users.meera.id : null,
        createdAt: at(paidOn, 16),
        items: { create: items.map((i) => ({ claimId: i.claimId, amount: i.amount })) },
        transactions: { create: [{ status: failed ? 'FAILED' : 'SUCCEEDED', reference: ref, message: failed ? items[0].failed : 'Recorded from bank statement', actorId: users.vikram.id, createdAt: at(paidOn, 16) }] },
      },
    });
    for (const i of items) {
      await prisma.claimEvent.create({
        data: failed
          ? { claimId: i.claimId, type: 'PAYMENT_FAILED', message: `Payment failed: ${i.failed}`, actorName: 'Vikram Rao', actorId: users.vikram.id, createdAt: at(paidOn, 16), data: { paymentId: pay.id } }
          : { claimId: i.claimId, type: 'PAYMENT_SUCCEEDED', message: `Paid ${formatMoney(i.amount)} via NEFT · ref ${ref}`, actorName: 'Vikram Rao', actorId: users.vikram.id, createdAt: at(paidOn, 16), data: { paymentId: pay.id } },
      });
    }
  }

  /* ------------------------------ misc ------------------------------ */
  const priyaClaims = await prisma.claim.findMany({ where: { ownerId: users.priya.id }, orderBy: { statusChangedAt: 'desc' }, take: 4 });
  const notes = [
    { type: 'INFO_REQUESTED', title: 'Additional information required', body: 'Arjun Mehta needs more information on Client visit — Electronic City: Please add the client name and the meeting invite so I can verify the trip.', c: priyaClaims.find((c) => c.status === 'INFO_REQUESTED') },
    { type: 'APPROVAL_NEEDED', title: 'Claim submitted', body: 'Working dinner — incident response was submitted for ₹1,180 and is with Arjun Mehta.', c: priyaClaims.find((c) => c.status === 'PENDING_APPROVAL') },
    { type: 'CLAIM_APPROVED', title: 'Your manager approved your claim', body: 'Arjun Mehta approved ₹6,890 for Ergonomic keyboard and mouse. It is now with finance.', c: priyaClaims.find((c) => c.status === 'PENDING_FINANCE') },
    { type: 'RECEIPT_SCANNED', title: 'Receipt scanned', body: 'Bharat Fuel Station · ₹2,190 is ready to review.', c: null },
  ];
  for (const [i, n] of notes.entries())
    await prisma.notification.create({ data: { userId: users.priya.id, orgId: org.id, type: n.type, title: n.title, body: n.body, link: n.c ? `/app/claims/${n.c.id}` : '/app/vault?status=unsubmitted', createdAt: new Date(Date.now() - (i + 1) * 3 * 3600_000), readAt: i > 2 ? new Date() : null } });

  const broadband = cat('INTERNET');
  const mobileCat = cat('MOBILE');
  await prisma.recurringExpense.createMany({
    data: [
      { orgId: org.id, userId: users.priya.id, title: 'Home broadband', categoryId: broadband.id, merchant: 'Airfiber Broadband Services', expectedAmount: toMinor(999), frequency: 'MONTHLY', dayOfMonth: 1, nextDueDate: D(`${today.slice(0, 8)}01`) },
      { orgId: org.id, userId: users.priya.id, title: 'Mobile postpaid', categoryId: mobileCat.id, merchant: 'Airtel', expectedAmount: toMinor(649), frequency: 'MONTHLY', dayOfMonth: 15, nextDueDate: D(addDays(today, 7)) },
    ],
  });

  await prisma.supportTicket.create({ data: { orgId: org.id, requesterId: users.kavya.id, subject: 'Hotel receipt in Tamil not reading correctly', body: 'The scanner read the total as 1,120 instead of 11,200 on a bilingual hotel invoice. I corrected it manually — flagging in case it helps.', priority: 'LOW', status: 'OPEN' } });
  await prisma.delegation.create({ data: { orgId: org.id, fromMemberId: mNeha.id, toMemberId: mArjun.id, startsOn: D(daysAgo(30)), endsOn: D(daysAgo(25)), reason: 'Annual leave', revokedAt: null } });
  await prisma.auditLog.create({ data: { orgId: org.id, action: 'seed.demo_data_created', entityType: 'Organization', entityId: org.id, actorEmail: 'system', data: { note: 'Demo organization created by the seed script' } } });

  /* ------------------------------ second org (multi-tenancy demo) ------------------------------ */
  const lotus = await prisma.organization.create({
    data: { name: 'Lotus Design Studio (Demo)', slug: 'lotus-design-demo', isDemo: true, settings: { paymentCycle: { frequency: 'WEEKLY', dayOfWeek: 5, processingDays: 1 }, approvalSlaDays: 2, claimDeadlineDay: 28 }, subscription: { create: { plan: 'TEAM', status: 'TRIALING', seats: 10, currentPeriodEnd: at(addDays(today, 12)) } } },
  });
  const lotusOwner = await prisma.user.create({ data: { email: 'isha@demo.reimbursify.test', name: 'Isha Menon', passwordHash: hash, emailVerifiedAt: new Date() } });
  const mIsha = await prisma.organizationMember.create({ data: { orgId: lotus.id, userId: lotusOwner.id, roles: ['EMPLOYEE', 'MANAGER', 'FINANCE', 'ORG_ADMIN'], title: 'Founder' } });
  await prisma.organizationMember.create({ data: { orgId: lotus.id, userId: users.priya.id, roles: ['EMPLOYEE'], title: 'Freelance consultant', managerId: mIsha.id } });
  await prisma.$transaction(async (tx) => seedOrganizationDefaults(tx, lotus.id, mIsha.id));

  console.info('\n✔ Demo data ready (organizations are flagged as demo).');
  console.info(`  Password for every demo account: ${PASSWORD}\n`);
  console.table([
    { role: 'Employee', email: 'priya@demo.reimbursify.test' },
    { role: 'Manager', email: 'arjun@demo.reimbursify.test' },
    { role: 'Finance', email: 'vikram@demo.reimbursify.test' },
    { role: 'Org admin', email: 'ananya@demo.reimbursify.test' },
    { role: 'Platform admin', email: 'admin@reimbursify.test' },
  ]);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

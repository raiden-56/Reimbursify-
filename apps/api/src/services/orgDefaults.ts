import type { Prisma } from '@prisma/client';
import { DEFAULT_CATEGORIES, toMinor } from '@reimbursify/shared';

/** Sensible starting configuration for a new organization. Admins can change all of it. */
export async function seedOrganizationDefaults(tx: Prisma.TransactionClient, orgId: string, _adminMemberId: string) {
  await tx.expenseCategory.createMany({
    data: DEFAULT_CATEGORIES.map((c, i) => ({ orgId, code: c.code, name: c.name, description: c.description, sortOrder: i })),
  });
  const cats = await tx.expenseCategory.findMany({ where: { orgId } });
  const id = (code: string) => cats.find((c) => c.code === code)?.id ?? null;

  await tx.reimbursementPolicy.create({
    data: {
      orgId,
      name: 'Standard reimbursement policy',
      description: 'Default limits. Review and adjust them to match your company policy.',
      rules: {
        create: ([
          { type: 'SUBMISSION_WINDOW_DAYS', categoryId: null, value: 60 },
          { type: 'RECEIPT_REQUIRED_ABOVE', categoryId: null, value: toMinor(500) },
          { type: 'GST_INVOICE_REQUIRED_ABOVE', categoryId: null, value: toMinor(5000) },
          { type: 'APPROVAL_REQUIRED_ABOVE', categoryId: null, value: toMinor(25000) },
          { type: 'PURPOSE_REQUIRED', categoryId: id('CLIENT_ENTERTAINMENT'), value: null },
          { type: 'MAX_PER_CLAIM', categoryId: id('FOOD'), value: toMinor(1500) },
          { type: 'MONTHLY_LIMIT', categoryId: id('FOOD'), value: toMinor(6000) },
          { type: 'MONTHLY_LIMIT', categoryId: id('INTERNET'), value: toMinor(1000) },
          { type: 'MONTHLY_LIMIT', categoryId: id('MOBILE'), value: toMinor(800) },
          { type: 'ANNUAL_LIMIT', categoryId: id('EDUCATION'), value: toMinor(30000) },
          { type: 'ANNUAL_LIMIT', categoryId: id('OFFICE_EQUIPMENT'), value: toMinor(15000) },
          { type: 'MAX_PER_CLAIM', categoryId: id('ACCOMMODATION'), value: toMinor(7000) },
        ] as Prisma.PolicyRuleUncheckedCreateWithoutPolicyInput[]).filter((r) => r.type !== 'PURPOSE_REQUIRED' || r.categoryId),
      },
    },
  });

  await tx.approvalWorkflow.create({
    data: {
      orgId,
      name: 'Default approval',
      isDefault: true,
      slaDays: 3,
      steps: {
        create: [
          { order: 1, name: 'Reporting manager', approverType: 'REPORTING_MANAGER' },
          { order: 2, name: 'Department head', approverType: 'DEPARTMENT_HEAD', minAmount: toMinor(25000) },
        ],
      },
    },
  });

  const providers = ['GMAIL', 'OUTLOOK', 'SLACK', 'MS_TEAMS', 'GOOGLE_DRIVE', 'ONEDRIVE', 'ZOHO_BOOKS', 'TALLY', 'ACCOUNTING_EXPORT'];
  await tx.integration.createMany({ data: providers.map((provider) => ({ orgId, provider, status: provider === 'ACCOUNTING_EXPORT' ? 'CONNECTED' : 'NOT_CONNECTED' })) });
}

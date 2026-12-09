import { z } from 'zod';
import { CLAIM_TYPES, CURRENCIES, ORG_ROLES, PAYMENT_METHODS, POLICY_RULE_TYPES, VEHICLE_TYPES } from './enums.js';

/** Request schemas shared by API validation and client forms. Money fields are minor units (integers). */

export const passwordSchema = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Include a letter')
  .regex(/\d/, 'Include a number');

export const indianMobileSchema = z
  .string()
  .trim()
  .regex(/^(\+91[\s-]?)?[6-9]\d{9}$/, 'Enter a valid Indian mobile number');

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: passwordSchema,
  organizationName: z.string().trim().max(120).optional().or(z.literal('')),
  inviteToken: z.string().optional(),
});

export const forgotPasswordSchema = z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email') });
export const resetPasswordSchema = z.object({ token: z.string().min(10), password: passwordSchema });

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const claimInputSchema = z.object({
  type: z.enum(CLAIM_TYPES).default('EXPENSE'),
  title: z.string().trim().min(3, 'Give the claim a short title').max(120),
  categoryId: z.string().min(1, 'Choose a category'),
  merchant: z.string().trim().max(120).optional().nullable(),
  amount: z.number().int().nonnegative(),
  currency: z.enum(CURRENCIES).default('INR'),
  originalAmount: z.number().int().nonnegative().optional().nullable(),
  exchangeRate: z.number().positive().optional().nullable(),
  expenseDate: isoDate,
  businessPurpose: z.string().trim().max(500).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  projectCode: z.string().trim().max(40).optional().nullable(),
  costCenter: z.string().trim().max(40).optional().nullable(),
  receiptId: z.string().optional().nullable(),
  reportId: z.string().optional().nullable(),
  invoiceNumber: z.string().trim().max(60).optional().nullable(),
  gstin: z.string().trim().max(15).optional().nullable(),
  taxAmount: z.number().int().nonnegative().optional().nullable(),
  duplicateResolution: z.string().trim().max(500).optional().nullable(),
  mileage: z
    .object({
      from: z.string().trim().min(2),
      to: z.string().trim().min(2),
      distanceKm: z.number().positive().max(5000),
      vehicleType: z.enum(VEHICLE_TYPES),
      roundTrip: z.boolean().default(false),
    })
    .optional()
    .nullable(),
});
export type ClaimInput = z.infer<typeof claimInputSchema>;

export const eligibilityCheckSchema = z.object({
  categoryId: z.string().min(1),
  amount: z.number().int().nonnegative(),
  expenseDate: isoDate,
  hasReceipt: z.boolean().default(true),
  hasGstin: z.boolean().default(false),
  businessPurpose: z.string().optional().nullable(),
  currency: z.enum(CURRENCIES).default('INR'),
  claimId: z.string().optional(),
});

export const approvalDecisionSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('APPROVE'), approvedAmount: z.number().int().positive().optional(), comment: z.string().trim().max(1000).optional() }),
  z.object({ decision: z.literal('REJECT'), reason: z.string().trim().min(10, 'Explain why (at least 10 characters)').max(1000) }),
  z.object({ decision: z.literal('REQUEST_INFO'), reason: z.string().trim().min(10, 'Say what is needed (at least 10 characters)').max(1000) }),
]);

export const recordPaymentSchema = z.object({
  claimIds: z.array(z.string()).min(1),
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().min(4, 'Enter the UTR / transaction reference').max(40),
  paidOn: isoDate,
  status: z.enum(['SUCCEEDED', 'FAILED', 'INITIATED']).default('SUCCEEDED'),
  failureReason: z.string().trim().max(500).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const policyRuleSchema = z.object({
  type: z.enum(POLICY_RULE_TYPES),
  categoryId: z.string().nullable(),
  value: z.number().int().nonnegative().nullable(),
  message: z.string().trim().max(300).optional().nullable(),
});

export const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().min(2).max(80).optional(),
  roles: z.array(z.enum(ORG_ROLES)).min(1),
  departmentId: z.string().optional().nullable(),
  managerId: z.string().optional().nullable(),
});

export const bankDetailsSchema = z.object({
  accountHolder: z.string().trim().min(2).max(80),
  accountNumber: z.string().trim().regex(/^\d{9,18}$/, 'Account numbers are 9–18 digits'),
  ifsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter a valid IFSC (e.g. HDFC0001234)'),
  upiId: z.string().trim().regex(/^[\w.-]{2,}@[a-zA-Z]{2,}$/, 'Enter a valid UPI ID').optional().or(z.literal('')),
});

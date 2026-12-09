/**
 * Canonical enumerations shared by the API, the database seed and the web client.
 * Keep these in sync with prisma/schema.prisma enums.
 */

export const ORG_ROLES = ['EMPLOYEE', 'MANAGER', 'FINANCE', 'ORG_ADMIN'] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export const ROLE_LABELS: Record<OrgRole | 'SUPER_ADMIN', string> = {
  EMPLOYEE: 'Employee',
  MANAGER: 'Manager',
  FINANCE: 'Finance',
  ORG_ADMIN: 'Organization admin',
  SUPER_ADMIN: 'Platform admin',
};

export const CLAIM_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'INFO_REQUESTED',
  'PENDING_FINANCE',
  'APPROVED',
  'PAYMENT_PROCESSING',
  'PAYMENT_FAILED',
  'REIMBURSED',
  'REJECTED',
  'CANCELLED',
] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export const CLAIM_STATUS_LABELS: Record<ClaimStatus, string> = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Manager review',
  INFO_REQUESTED: 'More information required',
  PENDING_FINANCE: 'Finance verification',
  APPROVED: 'Approved · awaiting payment',
  PAYMENT_PROCESSING: 'Payment processing',
  PAYMENT_FAILED: 'Payment failed',
  REIMBURSED: 'Reimbursed',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};

/** Statuses where money is still owed to (or may be owed to) the employee. */
export const OPEN_CLAIM_STATUSES: ClaimStatus[] = [
  'PENDING_APPROVAL',
  'INFO_REQUESTED',
  'PENDING_FINANCE',
  'APPROVED',
  'PAYMENT_PROCESSING',
  'PAYMENT_FAILED',
];

export const CLAIM_TYPES = ['EXPENSE', 'MILEAGE', 'RECURRING'] as const;
export type ClaimType = (typeof CLAIM_TYPES)[number];

export const RECEIPT_STATUSES = [
  'UPLOADED',
  'RECOGNISING',
  'OCR',
  'ANALYSING',
  'EXTRACTING',
  'CHECKING',
  'READY',
  'NEEDS_MANUAL',
  'FAILED',
] as const;
export type ReceiptStatus = (typeof RECEIPT_STATUSES)[number];

export const RECEIPT_STAGE_LABELS: Record<ReceiptStatus, string> = {
  UPLOADED: 'Uploaded securely',
  RECOGNISING: 'Recognising document',
  OCR: 'Reading text (OCR)',
  ANALYSING: 'Analysing expense',
  EXTRACTING: 'Extracting fields',
  CHECKING: 'Checking duplicates & policy',
  READY: 'Ready for review',
  NEEDS_MANUAL: 'Needs manual entry',
  FAILED: 'Processing failed',
};

export const ELIGIBILITY_STATUSES = [
  'ELIGIBLE',
  'ELIGIBLE_WITH_LIMITATIONS',
  'NEEDS_INFO',
  'REQUIRES_MANAGER_APPROVAL',
  'LIKELY_NOT_ELIGIBLE',
] as const;
export type EligibilityStatus = (typeof ELIGIBILITY_STATUSES)[number];

export const ELIGIBILITY_LABELS: Record<EligibilityStatus, string> = {
  ELIGIBLE: 'Eligible',
  ELIGIBLE_WITH_LIMITATIONS: 'Eligible with limitations',
  NEEDS_INFO: 'Needs additional information',
  REQUIRES_MANAGER_APPROVAL: 'Requires manager approval',
  LIKELY_NOT_ELIGIBLE: 'Likely not eligible',
};

export const POLICY_RULE_TYPES = [
  'MAX_PER_CLAIM',
  'MONTHLY_LIMIT',
  'ANNUAL_LIMIT',
  'RECEIPT_REQUIRED_ABOVE',
  'GST_INVOICE_REQUIRED_ABOVE',
  'SUBMISSION_WINDOW_DAYS',
  'APPROVAL_REQUIRED_ABOVE',
  'PURPOSE_REQUIRED',
  'NOT_REIMBURSABLE',
] as const;
export type PolicyRuleType = (typeof POLICY_RULE_TYPES)[number];

export const POLICY_RULE_LABELS: Record<PolicyRuleType, { label: string; unit: 'money' | 'days' | 'none' }> = {
  MAX_PER_CLAIM: { label: 'Maximum per claim', unit: 'money' },
  MONTHLY_LIMIT: { label: 'Monthly limit', unit: 'money' },
  ANNUAL_LIMIT: { label: 'Annual (financial year) limit', unit: 'money' },
  RECEIPT_REQUIRED_ABOVE: { label: 'Receipt required above', unit: 'money' },
  GST_INVOICE_REQUIRED_ABOVE: { label: 'GST invoice required above', unit: 'money' },
  SUBMISSION_WINDOW_DAYS: { label: 'Submit within (days of expense)', unit: 'days' },
  APPROVAL_REQUIRED_ABOVE: { label: 'Senior approval required above', unit: 'money' },
  PURPOSE_REQUIRED: { label: 'Business purpose required', unit: 'none' },
  NOT_REIMBURSABLE: { label: 'Not reimbursable', unit: 'none' },
};

export const PAYMENT_METHODS = ['NEFT', 'IMPS', 'RTGS', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CASH', 'PAYROLL'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = ['INITIATED', 'SUCCEEDED', 'FAILED'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const VEHICLE_TYPES = ['CAR', 'TWO_WHEELER', 'EV_CAR', 'EV_TWO_WHEELER'] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];
export const VEHICLE_LABELS: Record<VehicleType, string> = {
  CAR: 'Car (petrol/diesel)',
  TWO_WHEELER: 'Two-wheeler',
  EV_CAR: 'Electric car',
  EV_TWO_WHEELER: 'Electric two-wheeler',
};

export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'JPY', 'AUD'] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];

export interface DefaultCategory {
  code: string;
  name: string;
  description: string;
  suggestedPurpose: string;
}

export const DEFAULT_CATEGORIES: DefaultCategory[] = [
  { code: 'TRAVEL', name: 'Travel', description: 'Flights, trains and intercity travel', suggestedPurpose: 'Business travel' },
  { code: 'ACCOMMODATION', name: 'Accommodation', description: 'Hotels and stays during business travel', suggestedPurpose: 'Stay during business travel' },
  { code: 'FOOD', name: 'Food and meals', description: 'Meals during work, travel or with colleagues', suggestedPurpose: 'Business meal' },
  { code: 'FUEL', name: 'Fuel', description: 'Fuel for official use of vehicles', suggestedPurpose: 'Fuel for official travel' },
  { code: 'TRANSPORT', name: 'Local transport', description: 'Cabs, autos, metro and parking', suggestedPurpose: 'Local travel for work' },
  { code: 'MEDICAL', name: 'Medical', description: 'Medical expenses covered by policy', suggestedPurpose: 'Medical expense' },
  { code: 'INTERNET', name: 'Internet', description: 'Home broadband used for work', suggestedPurpose: 'Work-from-home internet' },
  { code: 'MOBILE', name: 'Mobile', description: 'Mobile phone bills', suggestedPurpose: 'Official mobile usage' },
  { code: 'ELECTRICITY', name: 'Electricity', description: 'Work-from-home electricity allowance', suggestedPurpose: 'Work-from-home electricity' },
  { code: 'OFFICE_EQUIPMENT', name: 'Office equipment', description: 'Peripherals, furniture and equipment', suggestedPurpose: 'Equipment for work' },
  { code: 'SOFTWARE', name: 'Software subscriptions', description: 'Tools and SaaS used for work', suggestedPurpose: 'Software used for work' },
  { code: 'EDUCATION', name: 'Education', description: 'Courses and learning', suggestedPurpose: 'Professional learning' },
  { code: 'CERTIFICATION', name: 'Professional certifications', description: 'Exam and certification fees', suggestedPurpose: 'Professional certification' },
  { code: 'RELOCATION', name: 'Relocation', description: 'Movers, packers and relocation costs', suggestedPurpose: 'Job relocation' },
  { code: 'CLIENT_ENTERTAINMENT', name: 'Client entertainment', description: 'Hosting clients and partners', suggestedPurpose: 'Client meeting' },
  { code: 'CONFERENCE', name: 'Conference', description: 'Conference tickets and related costs', suggestedPurpose: 'Conference attendance' },
  { code: 'MILEAGE', name: 'Mileage', description: 'Use of personal vehicle for work, per km', suggestedPurpose: 'Official travel in personal vehicle' },
  { code: 'MISC', name: 'Miscellaneous', description: 'Anything not covered above', suggestedPurpose: 'Work-related expense' },
];

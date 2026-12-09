import type {
  ClaimAction,
  ClaimStatus,
  ClaimType,
  EligibilityResult,
  EligibilityStatus,
  OrgRole,
  Permission,
  ReceiptExtraction,
  ReceiptStatus,
  TimelineStep,
} from '@reimbursify/shared';

/** Response shapes returned by the Reimbursify API. Money is always integer minor units (paise). */

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Me {
  /** Platform feature flags; a missing key means enabled. */
  features?: Record<string, boolean>;
  user: {
    id: string;
    email: string;
    name: string;
    phone: string | null;
    emailVerified: boolean;
    isPlatformAdmin: boolean;
    bank: { accountHolder?: string | null; accountLast4?: string; ifsc?: string | null; upiId?: string | null } | null;
    createdAt: string;
  };
  organizations: { id: string; name: string; isDemo: boolean; roles: OrgRole[] }[];
  activeOrg: {
    id: string;
    name: string;
    isDemo: boolean;
    baseCurrency: string;
    fyStartMonth: number;
    memberId: string;
    roles: OrgRole[];
    permissions: Permission[];
    title: string | null;
    employeeCode: string | null;
    department: { id: string; name: string } | null;
    managerName: string | null;
    costCenter: string | null;
    approvalLimit: number | null;
  } | null;
}

export interface Category {
  id: string;
  code: string;
  name: string;
  description?: string | null;
}

export interface DuplicateMatchView {
  id: string;
  receiptId?: string;
  claimId?: string | null;
  claimNumber?: string | null;
  claimTitle?: string | null;
  claimStatus?: ClaimStatus | null;
  merchant?: string | null;
  date?: string | null;
  total?: number | null;
  score: number;
  level: 'EXACT' | 'LIKELY' | 'POSSIBLE';
  reasons: string[];
}

export interface Receipt {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  source: string;
  status: ReceiptStatus;
  statusDetail: string | null;
  scanStatus: string;
  ocrEngine: string | null;
  overallConfidence: number | null;
  merchant: string | null;
  receiptDate: string | null;
  totalAmount: number | null;
  currency: string | null;
  invoiceNumber: string | null;
  categoryCode: string | null;
  extraction: ReceiptExtraction | null;
  duplicateMatches: DuplicateMatchView[];
  claim: { id: string; number: string; status: ClaimStatus; title: string } | null;
  error: string | null;
  createdAt: string;
  processedAt: string | null;
}

export interface ClaimSummary {
  id: string;
  number: string;
  type: ClaimType;
  title: string;
  status: ClaimStatus;
  isPartial: boolean;
  category: { id: string; code: string; name: string };
  merchant: string | null;
  expenseDate: string;
  amount: number;
  currency: string;
  originalAmount: number | null;
  exchangeRate: number | null;
  approvedAmount: number | null;
  paidAmount: number | null;
  eligibleAmount: number | null;
  eligibilityStatus: EligibilityStatus | null;
  owner: { id: string; name: string; email: string };
  department: { id: string; name: string } | null;
  hasReceipt: boolean;
  receiptId: string | null;
  reportId: string | null;
  report: { id: string; title: string } | null;
  submittedAt: string | null;
  statusChangedAt: string;
  expectedPaymentDate: string | null;
  paidAt: string | null;
  createdAt: string;
  currentApproverName: string | null;
  waitingOn: string | null;
  waitingDays: number | null;
  waitingLevel: 'ok' | 'attention' | 'overdue' | null;
  rejectionReason: string | null;
  infoRequest: string | null;
  hasDuplicateWarning: boolean;
  /** present on approval/finance queue items */
  viaDelegation?: boolean;
  payee?: { accountLast4: string | null; ifsc: string | null; upiId: string | null } | null;
}

export interface ApprovalStepView {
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

export interface ClaimDetail extends ClaimSummary {
  businessPurpose: string | null;
  notes: string | null;
  projectCode: string | null;
  costCenter: string | null;
  invoiceNumber: string | null;
  gstin: string | null;
  taxAmount: number | null;
  mileage: { from: string; to: string; distanceKm: number; vehicleType: string; roundTrip: boolean; ratePerKm: number } | null;
  eligibility: EligibilityResult | null;
  duplicateMatches: DuplicateMatchView[] | null;
  duplicateResolution: string | null;
  receipt: { id: string; originalName: string; mimeType: string; status: ReceiptStatus; overallConfidence: number | null; extraction: ReceiptExtraction | null } | null;
  steps: ApprovalStepView[];
  timeline: TimelineStep[];
  events: { id: string; type: string; message: string; actorName: string | null; createdAt: string }[];
  approvals: { id: string; stepName: string; decision: string; amount: number | null; comment: string | null; approverName: string; delegated: boolean; createdAt: string }[];
  comments: { id: string; body: string; isInternal: boolean; author: { id: string; name: string }; createdAt: string }[];
  attachments: { id: string; originalName: string; mimeType: string; sizeBytes: number; createdAt: string }[];
  payments: { id: string; number: string; method: string; reference: string; paidOn: string | null; status: string; failureReason: string | null; amount: number }[];
  actions: ClaimAction[];
  isOwner: boolean;
}

export interface Reminder {
  id: string;
  kind: string;
  title: string;
  detail: string;
  link: string;
  severity: 'info' | 'warning' | 'critical';
  dueDate?: string | null;
}

export interface Allowance {
  categoryId: string;
  categoryCode: string;
  categoryName: string;
  monthlyLimit: number | null;
  annualLimit: number | null;
  perClaimLimit: number | null;
  usedThisMonth: number;
  usedThisYear: number;
  remainingThisMonth: number | null;
  remainingThisYear: number | null;
  notReimbursable: boolean;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface EmployeeDashboard {
  month: string;
  summary: {
    totalExpenses: number;
    submittedAmount: number;
    submittedCount: number;
    approvedAmount: number;
    reimbursedAmount: number;
    rejectedCount: number;
    draftCount: number;
    pendingAmount: number;
    pendingCount: number;
  };
  trend: { month: string; claimed: number; reimbursed: number }[];
  statusDistribution: { status: ClaimStatus; label: string; count: number }[];
  categories: { name: string; amount: number }[];
  recentClaims: ClaimSummary[];
  upcomingPayments: { id: string; title: string; amount: number; expectedPaymentDate: string | null; status: ClaimStatus }[];
  unsubmittedReceipts: number;
  notifications: NotificationItem[];
  allowances: Allowance[];
  reminders: Reminder[];
}

export type { EligibilityResult };

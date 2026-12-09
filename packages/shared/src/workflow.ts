import type { ClaimStatus, OrgRole } from './enums.js';

/**
 * Claim lifecycle state machine. The API is the only place transitions are executed;
 * the client uses the same table to decide which actions to offer.
 */

export const CLAIM_ACTIONS = [
  'SUBMIT',
  'CANCEL',
  'RESPOND_INFO',
  'APPROVE',
  'REJECT',
  'REQUEST_INFO',
  'FINANCE_VERIFY',
  'INITIATE_PAYMENT',
  'PAYMENT_SUCCEEDED',
  'PAYMENT_FAILED',
] as const;
export type ClaimAction = (typeof CLAIM_ACTIONS)[number];

export type ActorKind = 'OWNER' | 'APPROVER' | 'FINANCE';

interface TransitionDef {
  from: ClaimStatus[];
  actor: ActorKind;
}

export const TRANSITIONS: Record<ClaimAction, TransitionDef> = {
  SUBMIT: { from: ['DRAFT'], actor: 'OWNER' },
  CANCEL: { from: ['DRAFT', 'PENDING_APPROVAL', 'INFO_REQUESTED'], actor: 'OWNER' },
  RESPOND_INFO: { from: ['INFO_REQUESTED'], actor: 'OWNER' },
  APPROVE: { from: ['PENDING_APPROVAL'], actor: 'APPROVER' },
  REJECT: { from: ['PENDING_APPROVAL', 'PENDING_FINANCE'], actor: 'APPROVER' },
  REQUEST_INFO: { from: ['PENDING_APPROVAL', 'PENDING_FINANCE'], actor: 'APPROVER' },
  FINANCE_VERIFY: { from: ['PENDING_FINANCE'], actor: 'FINANCE' },
  INITIATE_PAYMENT: { from: ['APPROVED', 'PAYMENT_FAILED'], actor: 'FINANCE' },
  PAYMENT_SUCCEEDED: { from: ['APPROVED', 'PAYMENT_PROCESSING', 'PAYMENT_FAILED'], actor: 'FINANCE' },
  PAYMENT_FAILED: { from: ['APPROVED', 'PAYMENT_PROCESSING'], actor: 'FINANCE' },
};

export function canTransition(status: ClaimStatus, action: ClaimAction): boolean {
  return TRANSITIONS[action].from.includes(status);
}

export class InvalidTransitionError extends Error {
  constructor(
    public readonly status: ClaimStatus,
    public readonly action: ClaimAction,
  ) {
    super(`A claim in status ${status} cannot be ${action.toLowerCase().replace(/_/g, ' ')}.`);
  }
}

export function assertTransition(status: ClaimStatus, action: ClaimAction): void {
  if (!canTransition(status, action)) throw new InvalidTransitionError(status, action);
}

/* ------------------------------ approval routing ------------------------------ */

export type ApproverType = 'REPORTING_MANAGER' | 'DEPARTMENT_HEAD' | 'SPECIFIC_USER' | 'ROLE';

export interface ApprovalStepConfig {
  order: number;
  name: string;
  approverType: ApproverType;
  approverUserId?: string | null;
  approverRole?: OrgRole | null;
  /** Step only applies when claim amount (minor units) is at or above this threshold. */
  minAmount?: number | null;
  /** Optional category filter: step applies only to these categories. */
  categoryCodes?: string[] | null;
}

/** Returns the ordered steps that apply to a claim of this amount and category. */
export function resolveApprovalSteps(
  steps: ApprovalStepConfig[],
  amount: number,
  categoryCode: string,
): ApprovalStepConfig[] {
  return [...steps]
    .sort((a, b) => a.order - b.order)
    .filter((s) => (s.minAmount ?? 0) <= amount)
    .filter((s) => !s.categoryCodes || s.categoryCodes.length === 0 || s.categoryCodes.includes(categoryCode));
}

/* ------------------------------ timeline ------------------------------ */

export type TimelineState = 'done' | 'current' | 'upcoming' | 'failed' | 'skipped';

export interface TimelineStep {
  key: string;
  label: string;
  state: TimelineState;
  at?: string | null;
  detail?: string | null;
}

export interface TimelineEventInput {
  type: string;
  at: string;
}

const STEP_ORDER: { key: string; label: string }[] = [
  { key: 'UPLOADED', label: 'Receipt uploaded' },
  { key: 'EXTRACTED', label: 'Information extracted' },
  { key: 'SUBMITTED', label: 'Claim submitted' },
  { key: 'MANAGER_REVIEW', label: 'Manager review' },
  { key: 'FINANCE_REVIEW', label: 'Finance verification' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'PAYMENT', label: 'Payment processing' },
  { key: 'REIMBURSED', label: 'Reimbursed' },
];

const STATUS_POSITION: Record<ClaimStatus, number> = {
  DRAFT: 2,
  PENDING_APPROVAL: 3,
  INFO_REQUESTED: 3,
  PENDING_FINANCE: 4,
  APPROVED: 6,
  PAYMENT_PROCESSING: 6,
  PAYMENT_FAILED: 6,
  REIMBURSED: 8,
  REJECTED: 3,
  CANCELLED: 2,
};

/**
 * Builds the 8-step visual timeline from status + the claim's audit events.
 * Event types consumed: RECEIPT_UPLOADED, EXTRACTED, SUBMITTED, APPROVED_STEP, FINANCE_VERIFIED,
 * PAYMENT_INITIATED, PAYMENT_SUCCEEDED, PAYMENT_FAILED, REJECTED, INFO_REQUESTED, CANCELLED.
 */
export function buildClaimTimeline(input: {
  status: ClaimStatus;
  hasReceipt: boolean;
  events: TimelineEventInput[];
  rejectedAtStage?: 'MANAGER' | 'FINANCE' | null;
}): TimelineStep[] {
  const last = (t: string) => [...input.events].reverse().find((e) => e.type === t)?.at ?? null;
  const at: Record<string, string | null> = {
    UPLOADED: last('RECEIPT_UPLOADED'),
    EXTRACTED: last('EXTRACTED'),
    SUBMITTED: last('SUBMITTED'),
    MANAGER_REVIEW: last('MANAGER_APPROVED'),
    FINANCE_REVIEW: last('FINANCE_VERIFIED'),
    APPROVED: last('FINANCE_VERIFIED'),
    PAYMENT: last('PAYMENT_INITIATED') ?? last('PAYMENT_SUCCEEDED'),
    REIMBURSED: last('PAYMENT_SUCCEEDED'),
  };

  let position = STATUS_POSITION[input.status];
  if (input.status === 'REJECTED' && input.rejectedAtStage === 'FINANCE') position = 4;

  return STEP_ORDER.map((s, i) => {
    let state: TimelineState;
    if (!input.hasReceipt && (s.key === 'UPLOADED' || s.key === 'EXTRACTED')) {
      state = 'skipped';
    } else if (i < position) state = 'done';
    else if (i === position) state = 'current';
    else state = 'upcoming';

    let detail: string | null = null;
    if (i === position) {
      if (input.status === 'INFO_REQUESTED') detail = 'Waiting for you to add information';
      if (input.status === 'REJECTED') {
        state = 'failed';
        detail = 'Rejected';
      }
      if (input.status === 'PAYMENT_FAILED') {
        state = 'failed';
        detail = 'Payment failed — finance will retry';
      }
      if (input.status === 'CANCELLED') {
        state = 'failed';
        detail = 'Cancelled';
      }
    }
    if (input.status === 'REIMBURSED' && i === STEP_ORDER.length - 1) state = 'done';
    return { key: s.key, label: s.label, state, at: state === 'done' ? at[s.key] : null, detail };
  });
}

/* ------------------------------ derived display ------------------------------ */

export function isPartiallyApproved(claimed: number, approved: number | null | undefined): boolean {
  return approved !== null && approved !== undefined && approved > 0 && approved < claimed;
}

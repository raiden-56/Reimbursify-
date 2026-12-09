import type { PaymentMethod } from '@reimbursify/shared';
import { api } from '@/services/api';
import type { ClaimDetail, ClaimSummary, Paginated } from '@/types/api';
import type { DecisionBody } from '@/features/approvals/api';

const clean = <T extends object>(p: T) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== '' && v !== null));

export type FinanceStage = 'verify' | 'payable' | 'processing' | 'failed' | 'paid';

export interface QueueParams {
  stage: FinanceStage;
  page?: number;
  pageSize?: number;
  q?: string;
  departmentId?: string;
  duplicates?: '1';
  sort?: string;
  dir?: 'asc' | 'desc';
}

export interface Payment {
  id: string;
  number: string;
  method: PaymentMethod;
  reference: string;
  paidOn: string | null;
  amount: number;
  status: 'INITIATED' | 'SUCCEEDED' | 'FAILED';
  failureReason: string | null;
  notes: string | null;
  hasProof: boolean;
  reconciled: boolean;
  reconciledAt: string | null;
  recordedBy: string;
  createdAt: string;
  claims: { id: string; number: string; title: string; owner: string; amount: number }[];
  transactions: { status: string; reference: string | null; message: string | null; createdAt: string }[];
}

export interface FinanceDashboard {
  pendingVerification: { count: number; amount: number };
  approvedUnpaid: { count: number; amount: number };
  processing: { count: number; amount: number };
  failed: { count: number; amount: number };
  liability: number;
  paidThisMonth: number;
  unreconciled: { count: number; amount: number };
  duplicatesFlagged: number;
  monthlyPaid: { month: string; amount: number }[];
  departments: { id: string; name: string; budget: number | null; spent: number }[];
}

export interface RecordPaymentBody {
  claimIds: string[];
  method: PaymentMethod;
  reference: string;
  paidOn: string;
  status: 'SUCCEEDED' | 'FAILED' | 'INITIATED';
  failureReason?: string | null;
  notes?: string | null;
}

export const financeApi = api.injectEndpoints({
  endpoints: (b) => ({
    financeQueue: b.query<Paginated<ClaimSummary> & { totalAmount: number }, QueueParams>({ query: (p) => ({ url: '/finance/queue', params: clean(p) }), providesTags: ['Finance', 'Claims'] }),
    financeDecision: b.mutation<ClaimDetail, { id: string; body: DecisionBody }>({
      query: ({ id, body }) => ({ url: `/finance/claims/${id}/decision`, method: 'POST', body }),
      invalidatesTags: (_r, _e, a) => ['Finance', 'Claims', 'Dashboard', { type: 'Claim', id: a.id }],
    }),
    recordPayment: b.mutation<{ id: string; number: string }, RecordPaymentBody>({
      query: (body) => ({ url: '/finance/payments', method: 'POST', body }),
      invalidatesTags: ['Finance', 'Payments', 'Claims', 'Claim', 'Dashboard'],
    }),
    payments: b.query<Paginated<Payment>, { page?: number; pageSize?: number; status?: string; reconciled?: '0' | '1'; q?: string }>({
      query: (p) => ({ url: '/finance/payments', params: clean(p) }),
      providesTags: ['Payments'],
    }),
    settlePayment: b.mutation<void, { id: string; status: 'SUCCEEDED' | 'FAILED'; reference?: string; failureReason?: string }>({
      query: ({ id, ...body }) => ({ url: `/finance/payments/${id}/settle`, method: 'POST', body }),
      invalidatesTags: ['Finance', 'Payments', 'Claims', 'Claim', 'Dashboard'],
    }),
    uploadPaymentProof: b.mutation<void, { id: string; file: File }>({
      query: ({ id, file }) => {
        const fd = new FormData();
        fd.append('file', file);
        return { url: `/finance/payments/${id}/proof`, method: 'POST', body: fd };
      },
      invalidatesTags: ['Payments'],
    }),
    reconcilePayment: b.mutation<void, { id: string; reconciled: boolean }>({
      query: ({ id, reconciled }) => ({ url: `/finance/payments/${id}/reconcile`, method: 'POST', body: { reconciled } }),
      invalidatesTags: ['Payments', 'Finance'],
    }),
    financeDashboard: b.query<FinanceDashboard, void>({ query: () => '/finance/dashboard', providesTags: ['Finance', 'Payments'] }),
  }),
});

export const {
  useFinanceQueueQuery,
  useFinanceDecisionMutation,
  useRecordPaymentMutation,
  usePaymentsQuery,
  useSettlePaymentMutation,
  useUploadPaymentProofMutation,
  useReconcilePaymentMutation,
  useFinanceDashboardQuery,
} = financeApi;

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  NEFT: 'NEFT',
  IMPS: 'IMPS',
  RTGS: 'RTGS',
  UPI: 'UPI',
  BANK_TRANSFER: 'Bank transfer',
  CHEQUE: 'Cheque',
  CASH: 'Cash',
  PAYROLL: 'With payroll',
};

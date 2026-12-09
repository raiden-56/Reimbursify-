import type { ClaimInput, EligibilityResult } from '@reimbursify/shared';
import { api } from '@/services/api';
import type { ClaimDetail, ClaimSummary, Paginated, Receipt } from '@/types/api';

export interface ClaimListParams {
  page?: number;
  pageSize?: number;
  q?: string;
  status?: string;
  category?: string;
  from?: string;
  to?: string;
  sort?: string;
  dir?: 'asc' | 'desc';
  reportId?: string;
}

export interface ReceiptListParams {
  page?: number;
  pageSize?: number;
  q?: string;
  status?: string;
  category?: string;
  from?: string;
  to?: string;
  minAmount?: string;
  maxAmount?: string;
  duplicates?: '1';
  sort?: string;
  dir?: 'asc' | 'desc';
}

const clean = <T extends object>(p: T) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== '' && v !== null));

export const claimsApi = api.injectEndpoints({
  endpoints: (b) => ({
    claims: b.query<Paginated<ClaimSummary>, ClaimListParams>({ query: (p) => ({ url: '/claims', params: clean(p) }), providesTags: ['Claims'] }),
    claim: b.query<ClaimDetail, string>({ query: (id) => `/claims/${id}`, providesTags: (_r, _e, id) => [{ type: 'Claim', id }] }),
    createClaim: b.mutation<ClaimDetail, ClaimInput & { submit?: boolean }>({
      query: (body) => ({ url: '/claims', method: 'POST', body }),
      invalidatesTags: ['Claims', 'Dashboard', 'Receipts', 'Notifications', 'Reports'],
    }),
    updateClaim: b.mutation<ClaimDetail, { id: string; body: ClaimInput }>({
      query: ({ id, body }) => ({ url: `/claims/${id}`, method: 'PATCH', body }),
      invalidatesTags: (_r, _e, a) => ['Claims', 'Dashboard', { type: 'Claim', id: a.id }],
    }),
    deleteClaim: b.mutation<void, string>({ query: (id) => ({ url: `/claims/${id}`, method: 'DELETE' }), invalidatesTags: ['Claims', 'Dashboard', 'Receipts'] }),
    submitClaim: b.mutation<ClaimDetail, string>({
      query: (id) => ({ url: `/claims/${id}/submit`, method: 'POST' }),
      invalidatesTags: (_r, _e, id) => ['Claims', 'Dashboard', 'Notifications', { type: 'Claim', id }],
    }),
    cancelClaim: b.mutation<void, { id: string; reason?: string }>({
      query: ({ id, reason }) => ({ url: `/claims/${id}/cancel`, method: 'POST', body: { reason } }),
      invalidatesTags: (_r, _e, a) => ['Claims', 'Dashboard', { type: 'Claim', id: a.id }],
    }),
    respondToClaim: b.mutation<void, { id: string; message: string }>({
      query: ({ id, message }) => ({ url: `/claims/${id}/respond`, method: 'POST', body: { message } }),
      invalidatesTags: (_r, _e, a) => ['Claims', 'Dashboard', { type: 'Claim', id: a.id }],
    }),
    resolveDuplicate: b.mutation<void, { id: string; resolution: string }>({
      query: ({ id, resolution }) => ({ url: `/claims/${id}/duplicate-resolution`, method: 'POST', body: { resolution } }),
      invalidatesTags: (_r, _e, a) => [{ type: 'Claim', id: a.id }],
    }),
    addComment: b.mutation<void, { id: string; body: string; isInternal?: boolean }>({
      query: ({ id, ...body }) => ({ url: `/claims/${id}/comments`, method: 'POST', body }),
      invalidatesTags: (_r, _e, a) => [{ type: 'Claim', id: a.id }],
    }),
    addAttachments: b.mutation<void, { id: string; files: File[] }>({
      query: ({ id, files }) => {
        const fd = new FormData();
        files.forEach((f) => fd.append('files', f));
        return { url: `/claims/${id}/attachments`, method: 'POST', body: fd };
      },
      invalidatesTags: (_r, _e, a) => [{ type: 'Claim', id: a.id }],
    }),
    checkEligibility: b.mutation<EligibilityResult, { categoryId: string; amount: number; expenseDate: string; hasReceipt: boolean; hasGstin?: boolean; businessPurpose?: string | null; currency?: string; claimId?: string }>({
      query: (body) => ({ url: '/eligibility/check', method: 'POST', body }),
    }),

    receipts: b.query<Paginated<Receipt> & { unsubmitted: number }, ReceiptListParams>({ query: (p) => ({ url: '/receipts', params: clean(p) }), providesTags: ['Receipts'] }),
    receipt: b.query<Receipt, string>({ query: (id) => `/receipts/${id}`, providesTags: (_r, _e, id) => [{ type: 'Receipt', id }] }),
    uploadReceipts: b.mutation<Receipt[], { files: File[]; source?: 'UPLOAD' | 'CAMERA' }>({
      query: ({ files, source }) => {
        const fd = new FormData();
        files.forEach((f) => fd.append('files', f));
        fd.append('source', source ?? 'UPLOAD');
        return { url: '/receipts', method: 'POST', body: fd };
      },
      invalidatesTags: ['Receipts', 'Dashboard'],
    }),
    retryReceipt: b.mutation<void, string>({ query: (id) => ({ url: `/receipts/${id}/retry`, method: 'POST' }), invalidatesTags: (_r, _e, id) => ['Receipts', { type: 'Receipt', id }] }),
    deleteReceipt: b.mutation<void, string>({ query: (id) => ({ url: `/receipts/${id}`, method: 'DELETE' }), invalidatesTags: ['Receipts', 'Dashboard'] }),
  }),
});

export const {
  useClaimsQuery,
  useClaimQuery,
  useCreateClaimMutation,
  useUpdateClaimMutation,
  useDeleteClaimMutation,
  useSubmitClaimMutation,
  useCancelClaimMutation,
  useRespondToClaimMutation,
  useResolveDuplicateMutation,
  useAddCommentMutation,
  useAddAttachmentsMutation,
  useCheckEligibilityMutation,
  useReceiptsQuery,
  useReceiptQuery,
  useUploadReceiptsMutation,
  useRetryReceiptMutation,
  useDeleteReceiptMutation,
} = claimsApi;

import { api } from '@/services/api';
import type { ClaimDetail, ClaimSummary, Paginated } from '@/types/api';

const clean = <T extends object>(p: T) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== '' && v !== null));

export interface PendingParams {
  page?: number;
  pageSize?: number;
  q?: string;
  flagged?: '1';
  sort?: string;
  dir?: 'asc' | 'desc';
}

export interface ApprovalHistoryItem {
  id: string;
  decision: 'APPROVED' | 'PARTIALLY_APPROVED' | 'REJECTED' | 'INFO_REQUESTED' | 'FINANCE_VERIFIED';
  amount: number | null;
  comment: string | null;
  delegated: boolean;
  stepName: string;
  createdAt: string;
  claim: { id: string; number: string; title: string; amount: number; status: ClaimSummary['status']; owner: { name: string } };
}

export interface TeamMember {
  memberId: string;
  user: { id: string; name: string; email: string };
  title: string | null;
  department: string | null;
  managerName: string | null;
  direct: boolean;
  monthTotal: number;
  monthClaims: number;
  openClaims: number;
}

export interface ManagerDashboard {
  pendingCount: number;
  pendingAmount: number;
  overdueCount: number;
  policyFlags: number;
  teamMonthTotal: number;
  teamMonthClaims: number;
  teamSize: number;
  avgApprovalHours: number | null;
  slaDays: number;
  trend: { month: string; amount: number }[];
  byCategory: { name: string; amount: number }[];
  attention: ClaimSummary[];
}

export interface Delegation {
  id: string;
  direction: 'OUTGOING' | 'INCOMING';
  fromName: string;
  toName: string;
  startsOn: string;
  endsOn: string;
  reason: string | null;
  active: boolean;
  revoked: boolean;
}

export interface Delegate {
  memberId: string;
  name: string;
  email: string;
  title: string | null;
}

export type DecisionBody =
  | { decision: 'APPROVE'; approvedAmount?: number; comment?: string }
  | { decision: 'REJECT'; reason: string }
  | { decision: 'REQUEST_INFO'; reason: string };

export const approvalsApi = api.injectEndpoints({
  endpoints: (b) => ({
    pendingApprovals: b.query<Paginated<ClaimSummary>, PendingParams>({ query: (p) => ({ url: '/approvals/pending', params: clean(p) }), providesTags: ['Approvals'] }),
    approvalHistory: b.query<Paginated<ApprovalHistoryItem>, { page?: number; pageSize?: number }>({ query: (p) => ({ url: '/approvals/history', params: clean(p) }), providesTags: ['Approvals'] }),
    approvalDecision: b.mutation<ClaimDetail, { id: string; body: DecisionBody }>({
      query: ({ id, body }) => ({ url: `/approvals/${id}/decision`, method: 'POST', body }),
      invalidatesTags: (_r, _e, a) => ['Approvals', 'Team', 'Claims', 'Dashboard', { type: 'Claim', id: a.id }],
    }),
    bulkApprove: b.mutation<{ results: { id: string; ok: boolean; error?: string }[] }, string[]>({
      query: (claimIds) => ({ url: '/approvals/bulk-approve', method: 'POST', body: { claimIds } }),
      invalidatesTags: ['Approvals', 'Team', 'Claims', 'Claim', 'Dashboard'],
    }),
    team: b.query<TeamMember[], void>({ query: () => '/approvals/team', providesTags: ['Team'] }),
    teamClaims: b.query<Paginated<ClaimSummary>, { page?: number; pageSize?: number; memberId?: string; status?: string }>({
      query: (p) => ({ url: '/approvals/team/claims', params: clean(p) }),
      providesTags: ['Team', 'Claims'],
    }),
    managerDashboard: b.query<ManagerDashboard, void>({ query: () => '/approvals/dashboard', providesTags: ['Approvals', 'Team'] }),
    delegations: b.query<Delegation[], void>({ query: () => '/approvals/delegations', providesTags: ['Delegations'] }),
    delegates: b.query<Delegate[], void>({ query: () => '/approvals/delegates' }),
    createDelegation: b.mutation<{ id: string }, { toMemberId: string; startsOn: string; endsOn: string; reason?: string }>({
      query: (body) => ({ url: '/approvals/delegations', method: 'POST', body }),
      invalidatesTags: ['Delegations', 'Approvals'],
    }),
    revokeDelegation: b.mutation<void, string>({ query: (id) => ({ url: `/approvals/delegations/${id}`, method: 'DELETE' }), invalidatesTags: ['Delegations', 'Approvals'] }),
    saveApprovalLimit: b.mutation<void, { approvalLimit: number | null }>({ query: (body) => ({ url: '/approvals/settings', method: 'PUT', body }), invalidatesTags: ['Me'] }),
  }),
});

export const {
  usePendingApprovalsQuery,
  useApprovalHistoryQuery,
  useApprovalDecisionMutation,
  useBulkApproveMutation,
  useTeamQuery,
  useTeamClaimsQuery,
  useManagerDashboardQuery,
  useDelegationsQuery,
  useDelegatesQuery,
  useCreateDelegationMutation,
  useRevokeDelegationMutation,
  useSaveApprovalLimitMutation,
} = approvalsApi;

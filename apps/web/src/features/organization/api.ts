import type { OrgRole, PaymentCycleConfig, PolicyRuleType, VehicleType } from '@reimbursify/shared';
import { api } from '@/services/api';
import type { Paginated } from '@/types/api';

export interface OrgOverview {
  members: { active: number; suspended: number; pendingInvites: number };
  departmentsCount: number;
  monthSpend: number;
  monthClaims: number;
  liability: number;
  avgApprovalHours: number | null;
  avgProcessingDays: number | null;
  trend: { month: string; spend: number; claims: number; violations: number }[];
  budgets: { id: string; name: string; budget: number | null; spent: number }[];
  topEmployees: { name: string; amount: number; count: number }[];
  categories: { name: string; amount: number }[];
}

export interface OrgSettingsJson {
  paymentCycle?: PaymentCycleConfig;
  approvalSlaDays?: number;
  claimDeadlineDay?: number;
  mileageRates?: Partial<Record<VehicleType, number>>;
  retentionYears?: number;
  gstInputCreditTracking?: boolean;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  legalName: string | null;
  gstin: string | null;
  pan: string | null;
  address: string | null;
  baseCurrency: string;
  fyStartMonth: number;
  settings: OrgSettingsJson;
  isDemo: boolean;
}

export interface OrgUpdateBody {
  name: string;
  legalName?: string | null;
  gstin?: string | null;
  pan?: string | null;
  address?: string | null;
  baseCurrency: 'INR';
  fyStartMonth: number;
  settings: Required<Pick<OrgSettingsJson, 'paymentCycle' | 'approvalSlaDays' | 'claimDeadlineDay'>> & Omit<OrgSettingsJson, 'paymentCycle' | 'approvalSlaDays' | 'claimDeadlineDay'>;
}

/** Builds a complete PUT body from the stored organization, applying overrides. */
export function orgBody(org: Organization, patch: Partial<Omit<OrgUpdateBody, 'settings'>> & { settings?: Partial<OrgSettingsJson> } = {}): OrgUpdateBody {
  const s = org.settings ?? {};
  const merged = { ...s, ...(patch.settings ?? {}) };
  return {
    name: patch.name ?? org.name,
    legalName: patch.legalName !== undefined ? patch.legalName : org.legalName,
    gstin: patch.gstin !== undefined ? patch.gstin : org.gstin,
    pan: patch.pan !== undefined ? patch.pan : org.pan ?? '',
    address: patch.address !== undefined ? patch.address : org.address,
    baseCurrency: 'INR',
    fyStartMonth: patch.fyStartMonth ?? org.fyStartMonth,
    settings: {
      ...merged,
      paymentCycle: merged.paymentCycle ?? { frequency: 'MONTHLY', dayOfMonth: 25, processingDays: 2 },
      approvalSlaDays: merged.approvalSlaDays ?? 3,
      claimDeadlineDay: merged.claimDeadlineDay ?? 25,
    },
  };
}

export interface Member {
  id: string;
  user: { id: string; name: string; email: string; lastLoginAt: string | null; emailVerifiedAt: string | null };
  roles: OrgRole[];
  status: 'ACTIVE' | 'SUSPENDED' | 'INVITED';
  title: string | null;
  employeeCode: string | null;
  costCenter: string | null;
  approvalLimit: number | null;
  department: { id: string; name: string } | null;
  team: { id: string; name: string } | null;
  managerId: string | null;
  managerName: string | null;
  joinedAt: string;
}

export interface MemberPatch {
  roles?: OrgRole[];
  status?: 'ACTIVE' | 'SUSPENDED';
  title?: string | null;
  employeeCode?: string | null;
  costCenter?: string | null;
  departmentId?: string | null;
  teamId?: string | null;
  managerId?: string | null;
  approvalLimit?: number | null;
}

export interface Invitation {
  id: string;
  email: string;
  name: string | null;
  roles: OrgRole[];
  expiresAt: string;
  expired: boolean;
  createdAt: string;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  costCenter: string | null;
  monthlyBudget: number | null;
  headMemberId: string | null;
  headName: string | null;
  memberCount: number;
  teamCount: number;
  spentThisMonth: number;
}

export interface DepartmentBody {
  name: string;
  code: string;
  costCenter?: string | null;
  monthlyBudget?: number | null;
  headMemberId?: string | null;
}

export interface Team {
  id: string;
  name: string;
  department: { id: string; name: string } | null;
  memberCount: number;
}

export interface AdminCategory {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  isCustom: boolean;
  sortOrder: number;
  claimCount: number;
}

export interface PolicyRule {
  id: string;
  policyId: string;
  type: PolicyRuleType;
  categoryId: string | null;
  value: number | null;
  message: string | null;
  category: { id: string; name: string; code: string } | null;
}

export interface Policy {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  version: number;
  effectiveFrom: string;
  updatedAt: string;
  rules: PolicyRule[];
}

export interface RuleBody {
  type: PolicyRuleType;
  categoryId: string | null;
  value: number | null;
  message?: string | null;
}

export type ApproverType = 'REPORTING_MANAGER' | 'DEPARTMENT_HEAD' | 'SPECIFIC_USER' | 'ROLE';

export interface WorkflowStep {
  id?: string;
  order?: number;
  name: string;
  approverType: ApproverType;
  approverMemberId: string | null;
  approverRole: OrgRole | null;
  minAmount: number | null;
  categoryCodes: string[];
}

export interface Workflow {
  id: string;
  name: string;
  slaDays: number;
  steps: WorkflowStep[];
}

export interface Integration {
  provider: string;
  name: string;
  category: string;
  description: string;
  available: boolean;
  status: 'NOT_CONNECTED' | 'PENDING_AUTHORIZATION' | 'CONNECTED' | 'ERROR';
  connectedAt: string | null;
  lastError: string | null;
}

export interface AuditEntry {
  id: string;
  orgId: string | null;
  actorId: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  data: unknown;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
}

const clean = <T extends object>(p: T) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== '' && v !== null));

export const orgApi = api.injectEndpoints({
  endpoints: (b) => ({
    orgOverview: b.query<OrgOverview, void>({ query: () => '/admin/overview', providesTags: ['Admin'] }),
    organization: b.query<Organization, void>({ query: () => '/admin/organization', providesTags: ['Admin'] }),
    updateOrganization: b.mutation<Organization, OrgUpdateBody>({ query: (body) => ({ url: '/admin/organization', method: 'PUT', body }), invalidatesTags: ['Admin', 'Me', 'Policies'] }),

    members: b.query<Paginated<Member>, { page?: number; pageSize?: number; q?: string; departmentId?: string; role?: string; status?: string }>({
      query: (p) => ({ url: '/admin/members', params: clean(p) }),
      providesTags: ['Members'],
    }),
    updateMember: b.mutation<unknown, { id: string; body: MemberPatch }>({
      query: ({ id, body }) => ({ url: `/admin/members/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Members', 'Admin', 'Me'],
    }),
    invitations: b.query<Invitation[], void>({ query: () => '/admin/invitations', providesTags: ['Members'] }),
    invite: b.mutation<{ id: string; devInviteLink?: string }, { email: string; name?: string; roles: OrgRole[]; departmentId?: string | null; managerId?: string | null }>({
      query: (body) => ({ url: '/admin/invitations', method: 'POST', body }),
      invalidatesTags: ['Members', 'Admin'],
    }),
    revokeInvitation: b.mutation<void, string>({ query: (id) => ({ url: `/admin/invitations/${id}`, method: 'DELETE' }), invalidatesTags: ['Members', 'Admin'] }),

    departments: b.query<Department[], void>({ query: () => '/admin/departments', providesTags: ['Admin'] }),
    createDepartment: b.mutation<unknown, DepartmentBody>({ query: (body) => ({ url: '/admin/departments', method: 'POST', body }), invalidatesTags: ['Admin', 'Members'] }),
    updateDepartment: b.mutation<unknown, { id: string; body: Partial<DepartmentBody> }>({
      query: ({ id, body }) => ({ url: `/admin/departments/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Admin', 'Members'],
    }),
    deleteDepartment: b.mutation<void, string>({ query: (id) => ({ url: `/admin/departments/${id}`, method: 'DELETE' }), invalidatesTags: ['Admin', 'Members'] }),

    teams: b.query<Team[], void>({ query: () => '/admin/teams', providesTags: ['Admin'] }),
    createTeam: b.mutation<unknown, { name: string; departmentId?: string | null }>({ query: (body) => ({ url: '/admin/teams', method: 'POST', body }), invalidatesTags: ['Admin'] }),
    updateTeam: b.mutation<unknown, { id: string; body: { name?: string; departmentId?: string | null } }>({
      query: ({ id, body }) => ({ url: `/admin/teams/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Admin', 'Members'],
    }),
    deleteTeam: b.mutation<void, string>({ query: (id) => ({ url: `/admin/teams/${id}`, method: 'DELETE' }), invalidatesTags: ['Admin', 'Members'] }),

    adminCategories: b.query<AdminCategory[], void>({ query: () => '/admin/categories', providesTags: ['Policies'] }),
    createCategory: b.mutation<unknown, { name: string; code: string; description?: string }>({ query: (body) => ({ url: '/admin/categories', method: 'POST', body }), invalidatesTags: ['Policies', 'Admin'] }),
    updateCategory: b.mutation<unknown, { id: string; body: { name?: string; description?: string | null; isActive?: boolean; sortOrder?: number } }>({
      query: ({ id, body }) => ({ url: `/admin/categories/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Policies', 'Admin'],
    }),

    policies: b.query<Policy[], void>({ query: () => '/admin/policies', providesTags: ['Policies'] }),
    createPolicy: b.mutation<unknown, { name: string; description?: string }>({ query: (body) => ({ url: '/admin/policies', method: 'POST', body }), invalidatesTags: ['Policies'] }),
    updatePolicy: b.mutation<unknown, { id: string; body: { name?: string; description?: string | null; isActive?: boolean } }>({
      query: ({ id, body }) => ({ url: `/admin/policies/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Policies'],
    }),
    createRule: b.mutation<unknown, { policyId: string; body: RuleBody }>({
      query: ({ policyId, body }) => ({ url: `/admin/policies/${policyId}/rules`, method: 'POST', body }),
      invalidatesTags: ['Policies', 'Dashboard'],
    }),
    updateRule: b.mutation<unknown, { policyId: string; ruleId: string; body: RuleBody }>({
      query: ({ policyId, ruleId, body }) => ({ url: `/admin/policies/${policyId}/rules/${ruleId}`, method: 'PUT', body }),
      invalidatesTags: ['Policies', 'Dashboard'],
    }),
    deleteRule: b.mutation<void, { policyId: string; ruleId: string }>({
      query: ({ policyId, ruleId }) => ({ url: `/admin/policies/${policyId}/rules/${ruleId}`, method: 'DELETE' }),
      invalidatesTags: ['Policies', 'Dashboard'],
    }),

    workflow: b.query<Workflow | null, void>({ query: () => '/admin/workflow', providesTags: ['Admin'] }),
    saveWorkflow: b.mutation<unknown, { name: string; slaDays: number; steps: Omit<WorkflowStep, 'id' | 'order'>[] }>({
      query: (body) => ({ url: '/admin/workflow', method: 'PUT', body }),
      invalidatesTags: ['Admin'],
    }),

    integrations: b.query<Integration[], void>({ query: () => '/admin/integrations', providesTags: ['Admin'] }),
    integrationAction: b.mutation<{ status: Integration['status'] }, { provider: string; action: 'request' | 'disconnect' }>({
      query: ({ provider, action }) => ({ url: `/admin/integrations/${provider}`, method: 'POST', body: { action } }),
      invalidatesTags: ['Admin'],
    }),

    auditLog: b.query<Paginated<AuditEntry>, { page?: number; pageSize?: number; q?: string; entityType?: string; from?: string }>({
      query: (p) => ({ url: '/admin/audit', params: clean(p) }),
      providesTags: ['Admin'],
    }),
  }),
});

export const {
  useOrgOverviewQuery,
  useOrganizationQuery,
  useUpdateOrganizationMutation,
  useMembersQuery,
  useUpdateMemberMutation,
  useInvitationsQuery,
  useInviteMutation,
  useRevokeInvitationMutation,
  useDepartmentsQuery,
  useCreateDepartmentMutation,
  useUpdateDepartmentMutation,
  useDeleteDepartmentMutation,
  useTeamsQuery,
  useCreateTeamMutation,
  useUpdateTeamMutation,
  useDeleteTeamMutation,
  useAdminCategoriesQuery,
  useCreateCategoryMutation,
  useUpdateCategoryMutation,
  usePoliciesQuery,
  useCreatePolicyMutation,
  useUpdatePolicyMutation,
  useCreateRuleMutation,
  useUpdateRuleMutation,
  useDeleteRuleMutation,
  useWorkflowQuery,
  useSaveWorkflowMutation,
  useIntegrationsQuery,
  useIntegrationActionMutation,
  useAuditLogQuery,
} = orgApi;

/** All members (up to 100) for select inputs. */
export function useAllMembers() {
  return useMembersQuery({ pageSize: 100, status: 'ACTIVE' });
}

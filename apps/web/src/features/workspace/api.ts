import type { PaymentCycleConfig, PolicyRuleType } from '@reimbursify/shared';
import { api } from '@/services/api';
import type { Category, ClaimSummary, EmployeeDashboard, NotificationItem, Paginated, Reminder } from '@/types/api';

export interface PolicyRuleView {
  id: string;
  type: PolicyRuleType;
  categoryCode: string | null;
  value: number | null;
  message?: string | null;
  label: string;
  unit: 'money' | 'days' | 'none';
}

export interface PolicyView {
  general: PolicyRuleView[];
  categories: { id: string; code: string; name: string; description: string | null; rules: PolicyRuleView[] }[];
  paymentCycle: PaymentCycleConfig;
  claimDeadlineDay: number;
  mileageRates: Record<string, number> | null;
}

export interface PersonalAnalytics {
  totals: { claimed: number; reimbursed: number; outstanding: number; rejected: number; notApproved: number; count: number };
  trend: { month: string; claimed: number; approved: number; reimbursed: number }[];
  categories: { name: string; amount: number }[];
  merchants: { name: string; count: number; amount: number }[];
  rejections: { id: string; title: string; amount: number; category: string; reason: string | null }[];
  partials: { id: string; title: string; amount: number; approvedAmount: number | null }[];
}

export interface ExpenseReportSummary {
  id: string;
  title: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  claimCount: number;
  total: number;
  reimbursed: number;
  draftCount: number;
  statuses: string[];
}

export interface RecurringExpense {
  id: string;
  title: string;
  categoryId: string;
  category: { id: string; name: string };
  merchant: string | null;
  expectedAmount: number;
  frequency: 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
  dayOfMonth: number;
  nextDueDate: string;
  isActive: boolean;
  lastClaimId: string | null;
  isDue: boolean;
}

export interface AssistantAnswer {
  answer: string;
  sources: { label: string; link: string }[];
  grounded: boolean;
  engine: 'rules' | 'gemini';
  suggestions: string[];
}

export interface NotificationPref {
  type: string;
  label: string;
  inApp: boolean;
  email: boolean;
}

export interface SupportTicket {
  id: string;
  subject: string;
  body: string;
  status: string;
  priority: string;
  replies: { author: string; body: string; at: string }[];
  createdAt: string;
}

export const workspaceApi = api.injectEndpoints({
  endpoints: (b) => ({
    dashboard: b.query<EmployeeDashboard, { month?: string }>({ query: (p) => ({ url: '/dashboard', params: p.month ? { month: p.month } : {} }), providesTags: ['Dashboard'] }),
    reminders: b.query<Reminder[], void>({ query: () => '/reminders', providesTags: ['Dashboard'] }),
    categories: b.query<Category[], void>({ query: () => '/categories', keepUnusedDataFor: 600 }),
    policy: b.query<PolicyView, void>({ query: () => '/policy', providesTags: ['Policies'] }),
    analytics: b.query<PersonalAnalytics, { months?: number }>({ query: (p) => ({ url: '/analytics', params: p }), providesTags: ['Claims'] }),

    notifications: b.query<Paginated<NotificationItem> & { unread: number }, { page?: number; pageSize?: number; unread?: boolean }>({
      query: ({ unread, ...p }) => ({ url: '/notifications', params: { ...p, ...(unread ? { unread: '1' } : {}) } }),
      providesTags: ['Notifications'],
    }),
    markNotificationsRead: b.mutation<void, { ids?: string[] }>({ query: (body) => ({ url: '/notifications/read', method: 'POST', body }), invalidatesTags: ['Notifications', 'Dashboard'] }),
    notificationPrefs: b.query<NotificationPref[], void>({ query: () => '/me/notification-preferences' }),
    saveNotificationPrefs: b.mutation<void, NotificationPref[]>({ query: (body) => ({ url: '/me/notification-preferences', method: 'PUT', body }) }),

    reports: b.query<ExpenseReportSummary[], void>({ query: () => '/reports', providesTags: ['Reports'] }),
    report: b.query<ExpenseReportSummary & { claims: ClaimSummary[] }, string>({ query: (id) => `/reports/${id}`, providesTags: ['Reports', 'Claims'] }),
    createReport: b.mutation<{ id: string }, { title: string; description?: string; claimIds?: string[] }>({ query: (body) => ({ url: '/reports', method: 'POST', body }), invalidatesTags: ['Reports', 'Claims'] }),
    updateReport: b.mutation<void, { id: string; title?: string; description?: string; addClaimIds?: string[]; removeClaimIds?: string[] }>({
      query: ({ id, ...body }) => ({ url: `/reports/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Reports', 'Claims'],
    }),
    submitReport: b.mutation<{ results: { id: string; title: string; ok: boolean; error?: string }[] }, string>({
      query: (id) => ({ url: `/reports/${id}/submit`, method: 'POST' }),
      invalidatesTags: ['Reports', 'Claims', 'Dashboard'],
    }),
    deleteReport: b.mutation<void, string>({ query: (id) => ({ url: `/reports/${id}`, method: 'DELETE' }), invalidatesTags: ['Reports', 'Claims'] }),

    recurring: b.query<RecurringExpense[], void>({ query: () => '/recurring', providesTags: ['Recurring'] }),
    saveRecurring: b.mutation<{ id: string } | { ok: true }, { id?: string; body: { title: string; categoryId: string; merchant?: string | null; expectedAmount: number; frequency: RecurringExpense['frequency']; dayOfMonth: number; isActive: boolean } }>({
      query: ({ id, body }) => ({ url: id ? `/recurring/${id}` : '/recurring', method: id ? 'PUT' : 'POST', body }),
      invalidatesTags: ['Recurring', 'Dashboard'],
    }),
    deleteRecurring: b.mutation<void, string>({ query: (id) => ({ url: `/recurring/${id}`, method: 'DELETE' }), invalidatesTags: ['Recurring', 'Dashboard'] }),
    markRecurringClaimed: b.mutation<void, { id: string; claimId: string }>({ query: ({ id, claimId }) => ({ url: `/recurring/${id}/claimed`, method: 'POST', body: { claimId } }), invalidatesTags: ['Recurring', 'Dashboard'] }),

    ask: b.mutation<AssistantAnswer, { question: string }>({ query: (body) => ({ url: '/assistant', method: 'POST', body }) }),

    updateProfile: b.mutation<void, { name?: string; phone?: string }>({ query: (body) => ({ url: '/me', method: 'PATCH', body }), invalidatesTags: ['Me'] }),
    updateBank: b.mutation<void, { accountHolder: string; accountNumber: string; ifsc: string; upiId?: string }>({ query: (body) => ({ url: '/me/bank', method: 'PUT', body }), invalidatesTags: ['Me'] }),
    deleteAccount: b.mutation<void, void>({ query: () => ({ url: '/me/delete-account', method: 'POST', body: { confirm: 'DELETE' } }) }),

    supportTickets: b.query<SupportTicket[], void>({ query: () => '/support', providesTags: ['Support'] }),
    createTicket: b.mutation<{ id: string }, { subject: string; body: string; priority: string }>({ query: (body) => ({ url: '/support', method: 'POST', body }), invalidatesTags: ['Support'] }),
  }),
});

export const {
  useDashboardQuery,
  useRemindersQuery,
  useCategoriesQuery,
  usePolicyQuery,
  useAnalyticsQuery,
  useNotificationsQuery,
  useMarkNotificationsReadMutation,
  useNotificationPrefsQuery,
  useSaveNotificationPrefsMutation,
  useReportsQuery,
  useReportQuery,
  useCreateReportMutation,
  useUpdateReportMutation,
  useSubmitReportMutation,
  useDeleteReportMutation,
  useRecurringQuery,
  useSaveRecurringMutation,
  useDeleteRecurringMutation,
  useMarkRecurringClaimedMutation,
  useAskMutation,
  useUpdateProfileMutation,
  useUpdateBankMutation,
  useDeleteAccountMutation,
  useSupportTicketsQuery,
  useCreateTicketMutation,
} = workspaceApi;

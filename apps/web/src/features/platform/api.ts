import type { OrgRole } from '@reimbursify/shared';
import { api } from '@/services/api';
import type { Paginated } from '@/types/api';

export interface PlatformOverview {
  organizations: number;
  users: number;
  claims: number;
  totalPaid: number;
  receipts30d: number;
  receiptsByStatus: { status: string; count: number }[];
  aiCalls30d: number;
  aiAvgMs: number;
  openTickets: number;
  signups: { month: string; count: number }[];
}

export interface PlatformOrg {
  id: string;
  name: string;
  slug: string;
  isDemo: boolean;
  isActive: boolean;
  createdAt: string;
  members: number;
  claims: number;
  plan: string;
  subscriptionStatus: string | null;
}

export interface PlatformUser {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  isPlatformAdmin: boolean;
  emailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  deleted: boolean;
  organizations: { name: string; roles: OrgRole[] }[];
}

export type Plan = 'FREE' | 'TEAM' | 'BUSINESS' | 'ENTERPRISE';
export type SubStatus = 'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'CANCELLED';

export interface Subscription {
  id: string;
  orgId: string;
  orgName: string;
  plan: Plan;
  status: SubStatus;
  seats: number;
  usedSeats: number;
  pricePerSeat: number;
  currentPeriodEnd: string | null;
  createdAt: string;
}

export interface AiUsage {
  config: { ocrProvider: string; aiProvider: string; aiConfigured: boolean; model: string | null };
  daily: { date: string; success: number; failed: number }[];
  providers: { kind: string; provider: string; calls: number; failures: number; avgMs: number; successRate: number; inputTokens: number; outputTokens: number }[];
  receipts: { status: string; count: number; avgConfidence: number | null }[];
  recentErrors: { at: string; kind: string; provider: string; error: string | null }[];
}

export interface SystemHealth {
  status: 'healthy' | 'degraded';
  uptimeSeconds: number;
  node: string;
  environment: string;
  database: { ok: boolean; latencyMs: number; error?: string };
  storage: { ok: boolean; driver: string };
  queue: { stuckReceipts: number; failedLast24h: number };
  providers: { ocr: string; ai: string; aiConfigured: boolean; email: string; malwareScanner: string };
  email: { loggedLast24h: number };
  memory: { rssMb: number; heapUsedMb: number };
}

export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
export type TicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export interface PlatformTicket {
  id: string;
  subject: string;
  body: string;
  status: TicketStatus;
  priority: TicketPriority;
  replies: { author: string; body: string; at: string }[];
  createdAt: string;
  updatedAt: string;
  requester: { name: string; email: string };
  org: { name: string } | null;
}

export interface OutboxEmail {
  id: string;
  to: string;
  subject: string;
  body: string;
  provider: string;
  status: string;
  createdAt: string;
}

const clean = <T extends object>(p: T) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== '' && v !== null));

export const platformApi = api.injectEndpoints({
  endpoints: (b) => ({
    platformOverview: b.query<PlatformOverview, void>({ query: () => '/platform/overview', providesTags: ['Platform'] }),
    platformOrgs: b.query<Paginated<PlatformOrg>, { page?: number; pageSize?: number; q?: string }>({ query: (p) => ({ url: '/platform/organizations', params: clean(p) }), providesTags: ['Platform'] }),
    setOrgActive: b.mutation<void, { id: string; isActive: boolean }>({
      query: ({ id, isActive }) => ({ url: `/platform/organizations/${id}`, method: 'PATCH', body: { isActive } }),
      invalidatesTags: ['Platform'],
    }),
    platformUsers: b.query<Paginated<PlatformUser>, { page?: number; pageSize?: number; q?: string }>({ query: (p) => ({ url: '/platform/users', params: clean(p) }), providesTags: ['Platform'] }),
    updatePlatformUser: b.mutation<void, { id: string; body: { isActive?: boolean; isPlatformAdmin?: boolean } }>({
      query: ({ id, body }) => ({ url: `/platform/users/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Platform'],
    }),
    subscriptions: b.query<Subscription[], void>({ query: () => '/platform/subscriptions', providesTags: ['Platform'] }),
    updateSubscription: b.mutation<void, { id: string; body: { plan?: Plan; status?: SubStatus; seats?: number; pricePerSeat?: number } }>({
      query: ({ id, body }) => ({ url: `/platform/subscriptions/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Platform'],
    }),
    aiUsage: b.query<AiUsage, { days?: number }>({ query: (p) => ({ url: '/platform/ai-usage', params: clean(p) }), providesTags: ['Platform'] }),
    systemHealth: b.query<SystemHealth, void>({ query: () => '/platform/health', providesTags: ['Platform'] }),
    platformTickets: b.query<PlatformTicket[], { status?: string }>({ query: (p) => ({ url: '/platform/support', params: clean(p) }), providesTags: ['Support'] }),
    updateTicket: b.mutation<void, { id: string; body: { status?: TicketStatus; priority?: TicketPriority; reply?: string } }>({
      query: ({ id, body }) => ({ url: `/platform/support/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Support', 'Platform'],
    }),
    platformSettings: b.query<{ features: Record<string, boolean> }, void>({ query: () => '/platform/settings', providesTags: ['Platform'] }),
    savePlatformSettings: b.mutation<void, { features: Record<string, boolean> }>({ query: (body) => ({ url: '/platform/settings', method: 'PUT', body }), invalidatesTags: ['Platform'] }),
    emailOutbox: b.query<OutboxEmail[], void>({ query: () => '/platform/email-outbox', providesTags: ['Platform'] }),
  }),
});

export const {
  usePlatformOverviewQuery,
  usePlatformOrgsQuery,
  useSetOrgActiveMutation,
  usePlatformUsersQuery,
  useUpdatePlatformUserMutation,
  useSubscriptionsQuery,
  useUpdateSubscriptionMutation,
  useAiUsageQuery,
  useSystemHealthQuery,
  usePlatformTicketsQuery,
  useUpdateTicketMutation,
  usePlatformSettingsQuery,
  useSavePlatformSettingsMutation,
  useEmailOutboxQuery,
} = platformApi;

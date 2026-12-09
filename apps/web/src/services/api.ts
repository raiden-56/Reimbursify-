import { createApi, fetchBaseQuery, type BaseQueryFn, type FetchArgs, type FetchBaseQueryError } from '@reduxjs/toolkit/query/react';
import { loggedOut, tokenReceived } from '@/store/authSlice';
import { API_BASE } from '@/config';

/**
 * Single RTK Query API. Features add endpoints with `api.injectEndpoints` in their own
 * `features/<name>/api.ts` file so this file stays small.
 */

interface RootLike {
  auth: { accessToken: string | null };
}

const rawBaseQuery = fetchBaseQuery({
  baseUrl: API_BASE,
  credentials: 'include',
  prepareHeaders: (headers, { getState }) => {
    const token = (getState() as RootLike).auth.accessToken;
    if (token) headers.set('authorization', `Bearer ${token}`);
    return headers;
  },
});

let refreshing: Promise<boolean> | null = null;

export async function refreshAccessToken(dispatch: (a: unknown) => unknown, orgId?: string): Promise<boolean> {
  if (!refreshing) {
    refreshing = fetch(`${API_BASE}/auth/refresh`, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(orgId ? { orgId } : {}) })
      .then(async (r) => {
        if (!r.ok) return false;
        const { accessToken } = (await r.json()) as { accessToken: string };
        dispatch(tokenReceived(accessToken));
        return true;
      })
      .catch(() => false)
      .finally(() => {
        setTimeout(() => (refreshing = null), 0);
      });
  }
  return refreshing;
}

const baseQueryWithReauth: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (args, apiCtx, extra) => {
  let result = await rawBaseQuery(args, apiCtx, extra);
  const url = typeof args === 'string' ? args : args.url;
  if (result.error?.status === 401 && !url.startsWith('/auth/')) {
    const ok = await refreshAccessToken(apiCtx.dispatch);
    if (ok) result = await rawBaseQuery(args, apiCtx, extra);
    else apiCtx.dispatch(loggedOut());
  }
  return result;
};

export const TAGS = ['Me', 'Claims', 'Claim', 'Receipts', 'Receipt', 'Dashboard', 'Notifications', 'Reports', 'Recurring', 'Approvals', 'Team', 'Delegations', 'Finance', 'Payments', 'Admin', 'Policies', 'Members', 'Platform', 'Support'] as const;

export const api = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,
  tagTypes: TAGS,
  refetchOnFocus: true,
  refetchOnReconnect: true,
  endpoints: () => ({}),
});

/** Extracts a human-readable message from an RTK Query error. */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const e = err as { status?: number | string; data?: { error?: { message?: string; details?: { fieldErrors?: Record<string, string[]> } } } };
  if (!e) return fallback;
  if (e.status === 'FETCH_ERROR') return 'We couldn’t reach the server. Check your connection and try again.';
  const fieldErrors = e.data?.error?.details?.fieldErrors;
  if (fieldErrors) {
    const first = Object.entries(fieldErrors).find(([, v]) => v?.length);
    if (first) return `${e.data?.error?.message ?? 'Check the form'} — ${first[0]}: ${first[1][0]}`;
  }
  return e.data?.error?.message ?? fallback;
}

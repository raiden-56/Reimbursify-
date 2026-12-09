import { api } from '@/services/api';
import type { Me } from '@/types/api';

interface TokenResponse {
  accessToken: string;
  devVerificationLink?: string;
}

export const authApi = api.injectEndpoints({
  endpoints: (b) => ({
    me: b.query<Me, void>({ query: () => '/me', providesTags: ['Me'] }),
    login: b.mutation<TokenResponse, { email: string; password: string }>({ query: (body) => ({ url: '/auth/login', method: 'POST', body }) }),
    register: b.mutation<TokenResponse, { name: string; email: string; password: string; organizationName?: string; inviteToken?: string }>({
      query: (body) => ({ url: '/auth/register', method: 'POST', body }),
    }),
    logout: b.mutation<void, void>({ query: () => ({ url: '/auth/logout', method: 'POST' }) }),
    switchOrg: b.mutation<TokenResponse, { orgId: string }>({ query: (body) => ({ url: '/auth/switch-org', method: 'POST', body }) }),
    createOrganization: b.mutation<TokenResponse, { name: string }>({ query: (body) => ({ url: '/auth/organizations', method: 'POST', body }) }),
    forgotPassword: b.mutation<{ ok: true; devResetLink?: string }, { email: string }>({ query: (body) => ({ url: '/auth/forgot-password', method: 'POST', body }) }),
    resetPassword: b.mutation<{ ok: true }, { token: string; password: string }>({ query: (body) => ({ url: '/auth/reset-password', method: 'POST', body }) }),
    verifyEmail: b.mutation<{ ok: true }, { token: string }>({ query: (body) => ({ url: '/auth/verify-email', method: 'POST', body }), invalidatesTags: ['Me'] }),
    resendVerification: b.mutation<{ ok: true; alreadyVerified?: boolean; devVerificationLink?: string }, void>({ query: () => ({ url: '/auth/resend-verification', method: 'POST' }) }),
    changePassword: b.mutation<{ ok: true }, { currentPassword: string; newPassword: string }>({ query: (body) => ({ url: '/auth/change-password', method: 'POST', body }) }),
    invitation: b.query<{ email: string; name: string | null; organizationName: string; roles: string[]; hasAccount: boolean }, string>({ query: (token) => `/auth/invitations/${token}` }),
    acceptInvitation: b.mutation<TokenResponse, string>({ query: (token) => ({ url: `/auth/invitations/${token}/accept`, method: 'POST' }) }),
  }),
});

export const {
  useMeQuery,
  useLoginMutation,
  useRegisterMutation,
  useLogoutMutation,
  useSwitchOrgMutation,
  useCreateOrganizationMutation,
  useForgotPasswordMutation,
  useResetPasswordMutation,
  useVerifyEmailMutation,
  useResendVerificationMutation,
  useChangePasswordMutation,
  useInvitationQuery,
  useAcceptInvitationMutation,
} = authApi;

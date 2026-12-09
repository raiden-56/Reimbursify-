import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { PageLoader, EmptyState } from '@/components/common';
import { RedirectIfAuthed, RequireAuth, RequireRole } from './guards';

/* Public */
const PublicLayout = lazy(() => import('@/components/layout/PublicLayout'));
const AuthLayout = lazy(() => import('@/components/layout/AuthLayout'));
const LandingPage = lazy(() => import('@/features/marketing/LandingPage'));
const FeaturesPage = lazy(() => import('@/features/marketing/FeaturesPage'));
const HowItWorksPage = lazy(() => import('@/features/marketing/HowItWorksPage'));
const PricingPage = lazy(() => import('@/features/marketing/PricingPage'));
const ContactPage = lazy(() => import('@/features/marketing/ContactPage'));
const LoginPage = lazy(() => import('@/features/auth/LoginPage'));
const RegisterPage = lazy(() => import('@/features/auth/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('@/features/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('@/features/auth/ResetPasswordPage'));
const VerifyEmailPage = lazy(() => import('@/features/auth/VerifyEmailPage'));
const InvitePage = lazy(() => import('@/features/auth/InvitePage'));

/* Employee */
const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'));
const CapturePage = lazy(() => import('@/features/receipts/CapturePage'));
const ScanReviewPage = lazy(() => import('@/features/receipts/ScanReviewPage'));
const VaultPage = lazy(() => import('@/features/receipts/VaultPage'));
const ClaimsPage = lazy(() => import('@/features/claims/ClaimsPage'));
const ClaimFormPage = lazy(() => import('@/features/claims/ClaimFormPage'));
const ClaimDetailPage = lazy(() => import('@/features/claims/ClaimDetailPage'));
const EligibilityCheckerPage = lazy(() => import('@/features/claims/EligibilityCheckerPage'));
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage'));
const ReportDetailPage = lazy(() => import('@/features/reports/ReportDetailPage'));
const AnalyticsPage = lazy(() => import('@/features/analytics/AnalyticsPage'));
const NotificationsPage = lazy(() => import('@/features/notifications/NotificationsPage'));
const AssistantPage = lazy(() => import('@/features/assistant/AssistantPage'));
const RecurringPage = lazy(() => import('@/features/recurring/RecurringPage'));
const PolicyPage = lazy(() => import('@/features/policies/PolicyPage'));
const ProfilePage = lazy(() => import('@/features/profile/ProfilePage'));
const SettingsPage = lazy(() => import('@/features/profile/SettingsPage'));
const HelpPage = lazy(() => import('@/features/help/HelpPage'));
const WelcomePage = lazy(() => import('@/features/profile/WelcomePage'));

/* Manager */
const ManagerDashboardPage = lazy(() => import('@/features/approvals/ManagerDashboardPage'));
const PendingApprovalsPage = lazy(() => import('@/features/approvals/PendingApprovalsPage'));
const ApprovalReviewPage = lazy(() => import('@/features/approvals/ApprovalReviewPage'));
const ApprovalHistoryPage = lazy(() => import('@/features/approvals/ApprovalHistoryPage'));
const TeamPage = lazy(() => import('@/features/approvals/TeamPage'));
const DelegationsPage = lazy(() => import('@/features/approvals/DelegationsPage'));

/* Finance */
const FinanceDashboardPage = lazy(() => import('@/features/finance/FinanceDashboardPage'));
const FinanceQueuePage = lazy(() => import('@/features/finance/FinanceQueuePage'));
const FinanceClaimPage = lazy(() => import('@/features/finance/FinanceClaimPage'));
const PaymentsPage = lazy(() => import('@/features/finance/PaymentsPage'));
const FailedPaymentsPage = lazy(() => import('@/features/finance/FailedPaymentsPage'));
const ReconciliationPage = lazy(() => import('@/features/finance/ReconciliationPage'));
const ExportCenterPage = lazy(() => import('@/features/finance/ExportCenterPage'));

/* Organization admin */
const OrgDashboardPage = lazy(() => import('@/features/organization/OrgDashboardPage'));
const MembersPage = lazy(() => import('@/features/organization/MembersPage'));
const DepartmentsPage = lazy(() => import('@/features/organization/DepartmentsPage'));
const TeamsPage = lazy(() => import('@/features/organization/TeamsPage'));
const RolesPage = lazy(() => import('@/features/organization/RolesPage'));
const PoliciesPage = lazy(() => import('@/features/organization/PoliciesPage'));
const CategoriesPage = lazy(() => import('@/features/organization/CategoriesPage'));
const WorkflowPage = lazy(() => import('@/features/organization/WorkflowPage'));
const BudgetsPage = lazy(() => import('@/features/organization/BudgetsPage'));
const PaymentSettingsPage = lazy(() => import('@/features/organization/PaymentSettingsPage'));
const IntegrationsPage = lazy(() => import('@/features/organization/IntegrationsPage'));
const AuditLogPage = lazy(() => import('@/features/organization/AuditLogPage'));
const OrgSettingsPage = lazy(() => import('@/features/organization/OrgSettingsPage'));

/* Platform (super admin) */
const PlatformDashboardPage = lazy(() => import('@/features/platform/PlatformDashboardPage'));
const PlatformOrganizationsPage = lazy(() => import('@/features/platform/OrganizationsPage'));
const PlatformUsersPage = lazy(() => import('@/features/platform/UsersPage'));
const SubscriptionsPage = lazy(() => import('@/features/platform/SubscriptionsPage'));
const PlatformAnalyticsPage = lazy(() => import('@/features/platform/PlatformAnalyticsPage'));
const AiUsagePage = lazy(() => import('@/features/platform/AiUsagePage'));
const SystemHealthPage = lazy(() => import('@/features/platform/SystemHealthPage'));
const SupportPage = lazy(() => import('@/features/platform/SupportPage'));
const GlobalConfigPage = lazy(() => import('@/features/platform/GlobalConfigPage'));

export function AppRoutes() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<LandingPage />} />
          <Route path="features" element={<FeaturesPage />} />
          <Route path="how-it-works" element={<HowItWorksPage />} />
          <Route path="pricing" element={<PricingPage />} />
          <Route path="contact" element={<ContactPage />} />
        </Route>
        <Route element={<AuthLayout />}>
          <Route path="login" element={<RedirectIfAuthed><LoginPage /></RedirectIfAuthed>} />
          <Route path="register" element={<RedirectIfAuthed><RegisterPage /></RedirectIfAuthed>} />
          <Route path="forgot-password" element={<ForgotPasswordPage />} />
          <Route path="reset-password" element={<ResetPasswordPage />} />
          <Route path="verify-email" element={<VerifyEmailPage />} />
          <Route path="invite/:token" element={<InvitePage />} />
        </Route>

        <Route path="app" element={<RequireAuth><AppShell /></RequireAuth>}>
          <Route path="welcome" element={<Suspense fallback={<PageLoader />}><WelcomePage /></Suspense>} />
          <Route path="help" element={<Suspense fallback={<PageLoader />}><HelpPage /></Suspense>} />

          <Route element={<RequireRole />}>
            <Route index element={<DashboardPage />} />
            <Route path="capture" element={<CapturePage />} />
            <Route path="capture/:receiptId" element={<ScanReviewPage />} />
            <Route path="vault" element={<VaultPage />} />
            <Route path="claims" element={<ClaimsPage />} />
            <Route path="claims/new" element={<ClaimFormPage />} />
            <Route path="claims/:id" element={<ClaimDetailPage />} />
            <Route path="claims/:id/edit" element={<ClaimFormPage />} />
            <Route path="eligibility" element={<EligibilityCheckerPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="reports/:id" element={<ReportDetailPage />} />
            <Route path="analytics" element={<AnalyticsPage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="assistant" element={<AssistantPage />} />
            <Route path="recurring" element={<RecurringPage />} />
            <Route path="policy" element={<PolicyPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>

          <Route element={<RequireRole roles={['MANAGER', 'ORG_ADMIN']} />}>
            <Route path="manager" element={<ManagerDashboardPage />} />
            <Route path="approvals" element={<PendingApprovalsPage />} />
            <Route path="approvals/history" element={<ApprovalHistoryPage />} />
            <Route path="approvals/:id" element={<ApprovalReviewPage />} />
            <Route path="team" element={<TeamPage />} />
            <Route path="delegations" element={<DelegationsPage />} />
          </Route>

          <Route element={<RequireRole roles={['FINANCE']} />}>
            <Route path="finance" element={<FinanceDashboardPage />} />
            <Route path="finance/queue" element={<FinanceQueuePage />} />
            <Route path="finance/claims/:id" element={<FinanceClaimPage />} />
            <Route path="finance/payments" element={<PaymentsPage />} />
            <Route path="finance/failed" element={<FailedPaymentsPage />} />
            <Route path="finance/reconciliation" element={<ReconciliationPage />} />
            <Route path="finance/reports" element={<ExportCenterPage />} />
          </Route>

          <Route element={<RequireRole roles={['ORG_ADMIN']} />}>
            <Route path="org" element={<OrgDashboardPage />} />
            <Route path="org/members" element={<MembersPage />} />
            <Route path="org/departments" element={<DepartmentsPage />} />
            <Route path="org/teams" element={<TeamsPage />} />
            <Route path="org/roles" element={<RolesPage />} />
            <Route path="org/policies" element={<PoliciesPage />} />
            <Route path="org/categories" element={<CategoriesPage />} />
            <Route path="org/workflow" element={<WorkflowPage />} />
            <Route path="org/budgets" element={<BudgetsPage />} />
            <Route path="org/payments" element={<PaymentSettingsPage />} />
            <Route path="org/integrations" element={<IntegrationsPage />} />
            <Route path="org/audit" element={<AuditLogPage />} />
            <Route path="org/settings" element={<OrgSettingsPage />} />
          </Route>

          <Route element={<RequireRole platform org={false} />}>
            <Route path="platform" element={<PlatformDashboardPage />} />
            <Route path="platform/organizations" element={<PlatformOrganizationsPage />} />
            <Route path="platform/users" element={<PlatformUsersPage />} />
            <Route path="platform/subscriptions" element={<SubscriptionsPage />} />
            <Route path="platform/analytics" element={<PlatformAnalyticsPage />} />
            <Route path="platform/ai" element={<AiUsagePage />} />
            <Route path="platform/health" element={<SystemHealthPage />} />
            <Route path="platform/support" element={<SupportPage />} />
            <Route path="platform/settings" element={<GlobalConfigPage />} />
          </Route>

          <Route path="*" element={<EmptyState title="Page not found" body="The page you’re looking for doesn’t exist or has moved." />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

import type { ReactElement } from 'react';
import type { OrgRole } from '@reimbursify/shared';
import SpaceDashboardOutlined from '@mui/icons-material/SpaceDashboardOutlined';
import DocumentScannerOutlined from '@mui/icons-material/DocumentScannerOutlined';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import FolderOpenOutlined from '@mui/icons-material/FolderOpenOutlined';
import Inventory2Outlined from '@mui/icons-material/Inventory2Outlined';
import InsightsOutlined from '@mui/icons-material/InsightsOutlined';
import ForumOutlined from '@mui/icons-material/ForumOutlined';
import FactCheckOutlined from '@mui/icons-material/FactCheckOutlined';
import EventRepeatOutlined from '@mui/icons-material/EventRepeatOutlined';
import PolicyOutlined from '@mui/icons-material/PolicyOutlined';
import TaskAltOutlined from '@mui/icons-material/TaskAltOutlined';
import GroupsOutlined from '@mui/icons-material/GroupsOutlined';
import SwapHorizOutlined from '@mui/icons-material/SwapHorizOutlined';
import HistoryOutlined from '@mui/icons-material/HistoryOutlined';
import AccountBalanceOutlined from '@mui/icons-material/AccountBalanceOutlined';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import ErrorOutlineOutlined from '@mui/icons-material/ErrorOutlineOutlined';
import RuleOutlined from '@mui/icons-material/RuleOutlined';
import FileDownloadOutlined from '@mui/icons-material/FileDownloadOutlined';
import CorporateFareOutlined from '@mui/icons-material/CorporateFareOutlined';
import BadgeOutlined from '@mui/icons-material/BadgeOutlined';
import AccountTreeOutlined from '@mui/icons-material/AccountTreeOutlined';
import WorkspacesOutlined from '@mui/icons-material/WorkspacesOutlined';
import AdminPanelSettingsOutlined from '@mui/icons-material/AdminPanelSettingsOutlined';
import GavelOutlined from '@mui/icons-material/GavelOutlined';
import CategoryOutlined from '@mui/icons-material/CategoryOutlined';
import AltRouteOutlined from '@mui/icons-material/AltRouteOutlined';
import SavingsOutlined from '@mui/icons-material/SavingsOutlined';
import CreditCardOutlined from '@mui/icons-material/CreditCardOutlined';
import ExtensionOutlined from '@mui/icons-material/ExtensionOutlined';
import ManageSearchOutlined from '@mui/icons-material/ManageSearchOutlined';
import TuneOutlined from '@mui/icons-material/TuneOutlined';
import PublicOutlined from '@mui/icons-material/PublicOutlined';
import ApartmentOutlined from '@mui/icons-material/ApartmentOutlined';
import PeopleAltOutlined from '@mui/icons-material/PeopleAltOutlined';
import WorkspacePremiumOutlined from '@mui/icons-material/WorkspacePremiumOutlined';
import QueryStatsOutlined from '@mui/icons-material/QueryStatsOutlined';
import PsychologyOutlined from '@mui/icons-material/PsychologyOutlined';
import MonitorHeartOutlined from '@mui/icons-material/MonitorHeartOutlined';
import SupportAgentOutlined from '@mui/icons-material/SupportAgentOutlined';
import SettingsSuggestOutlined from '@mui/icons-material/SettingsSuggestOutlined';

export interface NavItem {
  label: string;
  to: string;
  icon: ReactElement;
  end?: boolean;
  /** Hidden when this platform feature flag is off. */
  feature?: string;
}

export interface NavSection {
  id: string;
  label: string;
  /** Show when the member has any of these org roles. */
  roles?: OrgRole[];
  platformOnly?: boolean;
  requiresOrg?: boolean;
  items: NavItem[];
}

const I = (C: typeof SpaceDashboardOutlined) => <C sx={{ fontSize: 20 }} />;

export const NAV: NavSection[] = [
  {
    id: 'me',
    label: 'My reimbursements',
    requiresOrg: true,
    items: [
      { label: 'Dashboard', to: '/app', icon: I(SpaceDashboardOutlined), end: true },
      { label: 'Capture receipt', to: '/app/capture', icon: I(DocumentScannerOutlined) },
      { label: 'Claims', to: '/app/claims', icon: I(ReceiptLongOutlined) },
      { label: 'Expense reports', to: '/app/reports', icon: I(FolderOpenOutlined) },
      { label: 'Receipt vault', to: '/app/vault', icon: I(Inventory2Outlined) },
      { label: 'Analytics', to: '/app/analytics', icon: I(InsightsOutlined) },
      { label: 'Policy assistant', to: '/app/assistant', icon: I(ForumOutlined), feature: 'assistant' },
      { label: 'Check eligibility', to: '/app/eligibility', icon: I(FactCheckOutlined) },
      { label: 'Recurring expenses', to: '/app/recurring', icon: I(EventRepeatOutlined), feature: 'recurringExpenses' },
      { label: 'Policy', to: '/app/policy', icon: I(PolicyOutlined) },
    ],
  },
  {
    id: 'manager',
    label: 'Approvals',
    roles: ['MANAGER', 'ORG_ADMIN'],
    requiresOrg: true,
    items: [
      { label: 'Manager overview', to: '/app/manager', icon: I(QueryStatsOutlined) },
      { label: 'Pending approvals', to: '/app/approvals', icon: I(TaskAltOutlined), end: true },
      { label: 'My team', to: '/app/team', icon: I(GroupsOutlined) },
      { label: 'Delegation', to: '/app/delegations', icon: I(SwapHorizOutlined) },
      { label: 'Approval history', to: '/app/approvals/history', icon: I(HistoryOutlined) },
    ],
  },
  {
    id: 'finance',
    label: 'Finance',
    roles: ['FINANCE'],
    requiresOrg: true,
    items: [
      { label: 'Finance overview', to: '/app/finance', icon: I(AccountBalanceOutlined), end: true },
      { label: 'Verification & payouts', to: '/app/finance/queue', icon: I(RuleOutlined) },
      { label: 'Payment history', to: '/app/finance/payments', icon: I(PaymentsOutlined) },
      { label: 'Failed payments', to: '/app/finance/failed', icon: I(ErrorOutlineOutlined) },
      { label: 'Reconciliation', to: '/app/finance/reconciliation', icon: I(ManageSearchOutlined) },
      { label: 'Reports & exports', to: '/app/finance/reports', icon: I(FileDownloadOutlined) },
    ],
  },
  {
    id: 'org',
    label: 'Organization',
    roles: ['ORG_ADMIN'],
    requiresOrg: true,
    items: [
      { label: 'Organization overview', to: '/app/org', icon: I(CorporateFareOutlined), end: true },
      { label: 'Employees', to: '/app/org/members', icon: I(BadgeOutlined) },
      { label: 'Departments', to: '/app/org/departments', icon: I(AccountTreeOutlined) },
      { label: 'Teams', to: '/app/org/teams', icon: I(WorkspacesOutlined) },
      { label: 'Roles & permissions', to: '/app/org/roles', icon: I(AdminPanelSettingsOutlined) },
      { label: 'Reimbursement policies', to: '/app/org/policies', icon: I(GavelOutlined) },
      { label: 'Expense categories', to: '/app/org/categories', icon: I(CategoryOutlined) },
      { label: 'Approval workflow', to: '/app/org/workflow', icon: I(AltRouteOutlined) },
      { label: 'Budgets', to: '/app/org/budgets', icon: I(SavingsOutlined) },
      { label: 'Payment settings', to: '/app/org/payments', icon: I(CreditCardOutlined) },
      { label: 'Integrations', to: '/app/org/integrations', icon: I(ExtensionOutlined) },
      { label: 'Audit log', to: '/app/org/audit', icon: I(ManageSearchOutlined) },
      { label: 'Settings', to: '/app/org/settings', icon: I(TuneOutlined) },
    ],
  },
  {
    id: 'platform',
    label: 'Platform',
    platformOnly: true,
    items: [
      { label: 'Global dashboard', to: '/app/platform', icon: I(PublicOutlined), end: true },
      { label: 'Organizations', to: '/app/platform/organizations', icon: I(ApartmentOutlined) },
      { label: 'Users', to: '/app/platform/users', icon: I(PeopleAltOutlined) },
      { label: 'Subscriptions', to: '/app/platform/subscriptions', icon: I(WorkspacePremiumOutlined) },
      { label: 'Platform analytics', to: '/app/platform/analytics', icon: I(QueryStatsOutlined) },
      { label: 'AI & OCR usage', to: '/app/platform/ai', icon: I(PsychologyOutlined) },
      { label: 'System health', to: '/app/platform/health', icon: I(MonitorHeartOutlined) },
      { label: 'Support', to: '/app/platform/support', icon: I(SupportAgentOutlined) },
      { label: 'Global configuration', to: '/app/platform/settings', icon: I(SettingsSuggestOutlined) },
    ],
  },
];

export function visibleSections(roles: OrgRole[], isPlatformAdmin: boolean, hasOrg: boolean, features: Record<string, boolean> = {}): NavSection[] {
  return NAV.map((s) => ({ ...s, items: s.items.filter((i) => !i.feature || features[i.feature] !== false) })).filter((s) => {
    if (s.platformOnly) return isPlatformAdmin;
    if (s.requiresOrg && !hasOrg) return false;
    if (s.roles) return s.roles.some((r) => roles.includes(r));
    return true;
  });
}

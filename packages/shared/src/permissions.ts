import type { OrgRole } from './enums.js';

export const PERMISSIONS = [
  'claims:own',
  'receipts:own',
  'approvals:act',
  'team:view',
  'finance:process',
  'finance:reports',
  'org:manage',
  'policies:manage',
  'audit:view',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<OrgRole, Permission[]> = {
  EMPLOYEE: ['claims:own', 'receipts:own'],
  MANAGER: ['claims:own', 'receipts:own', 'approvals:act', 'team:view'],
  FINANCE: ['claims:own', 'receipts:own', 'finance:process', 'finance:reports', 'approvals:act'],
  ORG_ADMIN: ['claims:own', 'receipts:own', 'org:manage', 'policies:manage', 'audit:view', 'finance:reports', 'team:view'],
};

export function permissionsFor(roles: OrgRole[]): Permission[] {
  const set = new Set<Permission>();
  for (const r of roles) for (const p of ROLE_PERMISSIONS[r] ?? []) set.add(p);
  return [...set];
}

export function hasPermission(roles: OrgRole[], permission: Permission): boolean {
  return roles.some((r) => ROLE_PERMISSIONS[r]?.includes(permission));
}

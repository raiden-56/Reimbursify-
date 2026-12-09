import { Suspense, type ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import type { OrgRole } from '@reimbursify/shared';
import { useAppSelector } from '@/store';
import { useSession } from '@/hooks';
import { EmptyState, PageLoader } from '@/components/common';

export function RequireAuth({ children }: { children: ReactNode }) {
  const status = useAppSelector((s) => s.auth.status);
  const location = useLocation();
  if (status === 'booting') return <PageLoader />;
  if (status === 'anonymous') return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  return <>{children}</>;
}

/** Redirect signed-in users away from login/register. */
export function RedirectIfAuthed({ children }: { children: ReactNode }) {
  const status = useAppSelector((s) => s.auth.status);
  if (status === 'authenticated') return <Navigate to="/app" replace />;
  return <>{children}</>;
}

/** Client-side role gate. The API enforces the same rules; this only keeps navigation honest. */
export function RequireRole({ roles, platform, org = true }: { roles?: OrgRole[]; platform?: boolean; org?: boolean }) {
  const { me, isLoading, roles: mine, isPlatformAdmin } = useSession();
  if (isLoading || !me) return <PageLoader />;
  if (platform && !isPlatformAdmin) return <Forbidden />;
  if (org && !me.activeOrg && !platform) return <Navigate to={isPlatformAdmin ? '/app/platform' : '/app/welcome'} replace />;
  if (roles && !roles.some((r) => mine.includes(r))) return <Forbidden />;
  return (
    <Suspense fallback={<PageLoader />}>
      <Outlet />
    </Suspense>
  );
}

function Forbidden() {
  return <EmptyState title="You don’t have access to this page" body="This area is limited to specific roles in your organization. Ask an admin if you think you should have access." />;
}

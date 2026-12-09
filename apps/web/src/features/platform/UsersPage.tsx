import { useEffect, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Box, Card, Chip, IconButton, InputAdornment, ListItemText, Menu, MenuItem, Stack, TextField, Tooltip, Typography } from '@mui/material';
import SearchRounded from '@mui/icons-material/SearchRounded';
import MoreVertRounded from '@mui/icons-material/MoreVertRounded';
import { ROLE_LABELS } from '@reimbursify/shared';
import { EmptyState, ErrorState, PageHeader, UserAvatar } from '@/components/common';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable } from '@/components/tables/DataTable';
import { useDebounced, useNotify, useSession } from '@/hooks';
import { color } from '@/theme/tokens';
import { ago } from '@/utils/format';
import { usePlatformUsersQuery, useUpdatePlatformUserMutation, type PlatformUser } from './api';
import { ActiveChip } from './OrganizationsPage';

type Action = { user: PlatformUser; kind: 'active' | 'admin' };

function RowMenu({ user, onAction, isSelf }: { user: PlatformUser; onAction: (a: Action) => void; isSelf: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  if (isSelf) return <Typography variant="caption">You</Typography>;
  return (
    <>
      <Tooltip title="Actions">
        <IconButton size="small" onClick={(e) => setAnchor(e.currentTarget)} aria-label={`Actions for ${user.name}`}>
          <MoreVertRounded fontSize="small" />
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        <MenuItem
          onClick={() => {
            setAnchor(null);
            onAction({ user, kind: 'active' });
          }}
        >
          <ListItemText primary={user.isActive ? 'Deactivate user' : 'Reactivate user'} />
        </MenuItem>
        <MenuItem
          onClick={() => {
            setAnchor(null);
            onAction({ user, kind: 'admin' });
          }}
        >
          <ListItemText primary={user.isPlatformAdmin ? 'Remove platform admin' : 'Make platform admin'} />
        </MenuItem>
      </Menu>
    </>
  );
}

export default function UsersPage() {
  const { me } = useSession();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [action, setAction] = useState<Action | null>(null);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq]);
  const { data, isFetching, error, refetch } = usePlatformUsersQuery({ page, pageSize: 20, q: dq });
  const [update, { isLoading }] = useUpdatePlatformUserMutation();
  const notify = useNotify();
  const selfId = me?.user.id;

  const columns = useMemo<ColumnDef<PlatformUser, unknown>[]>(
    () => [
      {
        id: 'name',
        header: 'User',
        cell: ({ row }) => (
          <Stack direction="row" spacing={1.25} alignItems="center">
            <UserAvatar name={row.original.name} size={30} />
            <Box sx={{ minWidth: 0 }}>
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                  {row.original.name}
                </Typography>
                {row.original.isPlatformAdmin && <Chip size="small" label="Platform admin" sx={{ bgcolor: color.accentSoft, color: '#9C5640' }} />}
              </Stack>
              <Typography variant="caption" noWrap component="div">
                {row.original.email}
                {row.original.emailVerified ? '' : ' · unverified'}
              </Typography>
            </Box>
          </Stack>
        ),
      },
      {
        id: 'orgs',
        header: 'Organizations',
        cell: ({ row }) =>
          row.original.organizations.length ? (
            <Stack spacing={0.25}>
              {row.original.organizations.map((o) => (
                <Typography key={o.name} variant="body2" noWrap>
                  {o.name}
                  <Typography component="span" variant="caption">
                    {' '}
                    · {o.roles.filter((r) => r !== 'EMPLOYEE').map((r) => ROLE_LABELS[r]).join(', ') || 'Employee'}
                  </Typography>
                </Typography>
              ))}
            </Stack>
          ) : (
            <Typography variant="body2" color="text.secondary">
              None
            </Typography>
          ),
      },
      { id: 'last', header: 'Last sign-in', cell: ({ row }) => (row.original.lastLoginAt ? ago(row.original.lastLoginAt) : 'Never') },
      { id: 'status', header: 'Status', cell: ({ row }) => (row.original.deleted ? <Chip size="small" label="Deleted" /> : <ActiveChip active={row.original.isActive} inactiveLabel="Deactivated" />) },
      { id: 'act', header: '', meta: { align: 'right', width: 56 }, cell: ({ row }) => <RowMenu user={row.original} isSelf={row.original.id === selfId} onAction={setAction} /> },
    ],
    [selfId],
  );

  const confirmText = (() => {
    if (!action) return { title: '', body: '', label: '', tone: 'primary' as const };
    const u = action.user;
    if (action.kind === 'active')
      return u.isActive
        ? { title: `Deactivate ${u.name}?`, body: 'They are signed out everywhere and can’t sign in to any organization. Their data is kept.', label: 'Deactivate', tone: 'error' as const }
        : { title: `Reactivate ${u.name}?`, body: 'They will be able to sign in again.', label: 'Reactivate', tone: 'primary' as const };
    return u.isPlatformAdmin
      ? { title: `Remove platform admin from ${u.name}?`, body: 'They will lose access to platform administration.', label: 'Remove access', tone: 'error' as const }
      : { title: `Make ${u.name} a platform admin?`, body: 'Platform admins can suspend organizations, manage users and subscriptions, and read system logs across every tenant.', label: 'Grant access', tone: 'primary' as const };
  })();

  return (
    <Box>
      <PageHeader title="Users" subtitle="Every account on the platform across all organizations." crumbs={[{ label: 'Platform', to: '/app/platform' }, { label: 'Users' }]} />
      <Card sx={{ p: 1.5, mb: 2 }}>
        <TextField placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} inputProps={{ 'aria-label': 'Search users' }} slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> } }} sx={{ maxWidth: 420 }} />
      </Card>
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          data={data?.items ?? []}
          loading={isFetching && !data}
          total={data?.total}
          page={page}
          pageSize={20}
          onPageChange={setPage}
          getRowId={(u) => u.id}
          empty={<EmptyState compact title="No users found" />}
          mobileCard={(u) => (
            <Card sx={{ p: 1.75 }}>
              <Stack direction="row" spacing={1.25} alignItems="center">
                <UserAvatar name={u.name} size={34} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="subtitle2" noWrap>
                    {u.name}
                  </Typography>
                  <Typography variant="caption" noWrap component="div">
                    {u.email}
                  </Typography>
                </Box>
                <RowMenu user={u} isSelf={u.id === selfId} onAction={setAction} />
              </Stack>
            </Card>
          )}
        />
      )}
      <ConfirmDialog
        open={!!action}
        title={confirmText.title}
        body={confirmText.body}
        confirmLabel={confirmText.label}
        tone={confirmText.tone}
        loading={isLoading}
        onClose={() => setAction(null)}
        onConfirm={async () => {
          if (!action) return;
          const u = action.user;
          try {
            await update({ id: u.id, body: action.kind === 'active' ? { isActive: !u.isActive } : { isPlatformAdmin: !u.isPlatformAdmin } }).unwrap();
            notify.success('User updated');
            setAction(null);
          } catch (e) {
            notify.error(e);
          }
        }}
      />
    </Box>
  );
}

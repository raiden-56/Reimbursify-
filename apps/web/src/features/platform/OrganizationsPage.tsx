import { useEffect, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Box, Button, Card, Chip, InputAdornment, Stack, TextField, Typography } from '@mui/material';
import SearchRounded from '@mui/icons-material/SearchRounded';
import { EmptyState, ErrorState, PageHeader } from '@/components/common';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable } from '@/components/tables/DataTable';
import { useDebounced, useNotify } from '@/hooks';
import { color } from '@/theme/tokens';
import { date } from '@/utils/format';
import { usePlatformOrgsQuery, useSetOrgActiveMutation, type PlatformOrg } from './api';

export function ActiveChip({ active, activeLabel = 'Active', inactiveLabel = 'Suspended' }: { active: boolean; activeLabel?: string; inactiveLabel?: string }) {
  return <Chip size="small" label={active ? activeLabel : inactiveLabel} sx={{ bgcolor: active ? color.successSoft : color.errorSoft, color: active ? '#1D6B48' : '#A2453D' }} />;
}

export default function OrganizationsPage() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<PlatformOrg | null>(null);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq]);
  const { data, isFetching, error, refetch } = usePlatformOrgsQuery({ page, pageSize: 20, q: dq });
  const [setActive, { isLoading }] = useSetOrgActiveMutation();
  const notify = useNotify();

  const columns = useMemo<ColumnDef<PlatformOrg, unknown>[]>(
    () => [
      {
        id: 'name',
        header: 'Organization',
        cell: ({ row }) => (
          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {row.original.name}
              </Typography>
              {row.original.isDemo && <Chip size="small" label="Demo" sx={{ bgcolor: color.accentSoft, color: '#9C5640' }} />}
            </Stack>
            <Typography variant="caption">{row.original.slug}</Typography>
          </Box>
        ),
      },
      { id: 'plan', header: 'Plan', cell: ({ row }) => `${row.original.plan.charAt(0)}${row.original.plan.slice(1).toLowerCase()}${row.original.subscriptionStatus ? ` · ${row.original.subscriptionStatus.toLowerCase().replace('_', ' ')}` : ''}` },
      { id: 'members', header: 'Members', meta: { align: 'right' }, cell: ({ row }) => row.original.members },
      { id: 'claims', header: 'Claims', meta: { align: 'right' }, cell: ({ row }) => row.original.claims },
      { id: 'created', header: 'Created', cell: ({ row }) => date(row.original.createdAt) },
      { id: 'status', header: 'Status', cell: ({ row }) => <ActiveChip active={row.original.isActive} /> },
      {
        id: 'act',
        header: '',
        meta: { align: 'right' },
        cell: ({ row }) => (
          <Button size="small" color={row.original.isActive ? 'error' : 'primary'} onClick={() => setTarget(row.original)}>
            {row.original.isActive ? 'Suspend' : 'Activate'}
          </Button>
        ),
      },
    ],
    [],
  );

  return (
    <Box>
      <PageHeader title="Organizations" subtitle="Every tenant on the platform. Suspending an organization blocks all of its members from signing in to it." crumbs={[{ label: 'Platform', to: '/app/platform' }, { label: 'Organizations' }]} />
      <Card sx={{ p: 1.5, mb: 2 }}>
        <TextField placeholder="Search organizations" value={q} onChange={(e) => setQ(e.target.value)} inputProps={{ 'aria-label': 'Search organizations' }} slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> } }} sx={{ maxWidth: 420 }} />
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
          getRowId={(o) => o.id}
          empty={<EmptyState compact title="No organizations found" />}
          mobileCard={(o) => (
            <Card sx={{ p: 1.75 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle2" noWrap>
                    {o.name}
                  </Typography>
                  <Typography variant="caption">
                    {o.members} members · {o.claims} claims · {o.plan.toLowerCase()}
                  </Typography>
                </Box>
                <ActiveChip active={o.isActive} />
              </Stack>
              <Button size="small" sx={{ mt: 1 }} color={o.isActive ? 'error' : 'primary'} onClick={() => setTarget(o)}>
                {o.isActive ? 'Suspend' : 'Activate'}
              </Button>
            </Card>
          )}
        />
      )}
      <ConfirmDialog
        open={!!target}
        title={target?.isActive ? `Suspend ${target?.name}?` : `Activate ${target?.name}?`}
        body={target?.isActive ? 'Members lose access to this organization immediately. Data is kept and access returns when you activate it again.' : 'Members will be able to sign in to this organization again.'}
        confirmLabel={target?.isActive ? 'Suspend' : 'Activate'}
        tone={target?.isActive ? 'error' : 'primary'}
        loading={isLoading}
        onClose={() => setTarget(null)}
        onConfirm={async () => {
          if (!target) return;
          try {
            await setActive({ id: target.id, isActive: !target.isActive }).unwrap();
            notify.success(target.isActive ? `${target.name} suspended` : `${target.name} activated`);
            setTarget(null);
          } catch (e) {
            notify.error(e);
          }
        }}
      />
    </Box>
  );
}

import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { ColumnDef } from '@tanstack/react-table';
import { Box, Card, Chip, Grid, MenuItem, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { CLAIM_STATUS_LABELS, type ClaimStatus } from '@reimbursify/shared';
import { EmptyState, ErrorState, LoadingRows, PageHeader, SectionCard, StatCard, StatusChip, UserAvatar } from '@/components/common';
import { DataTable } from '@/components/tables/DataTable';
import { BarList, TrendChart } from '@/components/charts';
import { ClaimCard, ClaimRowTitle } from '@/components/claims';
import { color } from '@/theme/tokens';
import { date, money } from '@/utils/format';
import type { ClaimSummary } from '@/types/api';
import { useManagerDashboardQuery, useTeamClaimsQuery, useTeamQuery, type TeamMember } from './api';

function MembersTab({ onOpen }: { onOpen: (memberId: string) => void }) {
  const { data, isLoading, error, refetch } = useTeamQuery();
  const columns = useMemo<ColumnDef<TeamMember, unknown>[]>(
    () => [
      {
        id: 'name',
        header: 'Name',
        cell: ({ row }) => (
          <Stack direction="row" spacing={1.25} alignItems="center">
            <UserAvatar name={row.original.user.name} size={30} />
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                {row.original.user.name}
              </Typography>
              <Typography variant="caption" noWrap component="div">
                {row.original.title ?? row.original.user.email}
              </Typography>
            </Box>
          </Stack>
        ),
      },
      { id: 'dept', header: 'Department', cell: ({ row }) => row.original.department ?? '—' },
      {
        id: 'reports',
        header: 'Reports to',
        cell: ({ row }) => (
          <Stack direction="row" spacing={1} alignItems="center">
            <Typography variant="body2">{row.original.managerName ?? '—'}</Typography>
            {!row.original.direct && <Chip size="small" label="Indirect" sx={{ height: 18, bgcolor: color.slateSoft, color: color.slate }} />}
          </Stack>
        ),
      },
      { id: 'open', header: 'Open claims', meta: { align: 'right' }, cell: ({ row }) => row.original.openClaims },
      { id: 'month', header: 'This month', meta: { align: 'right' }, cell: ({ row }) => <Typography variant="body2" className="tabular" sx={{ fontWeight: 600 }}>{money(row.original.monthTotal)}</Typography> },
    ],
    [],
  );
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  return (
    <DataTable
      columns={columns}
      data={data ?? []}
      loading={isLoading}
      getRowId={(r) => r.memberId}
      onRowClick={(r) => onOpen(r.memberId)}
      mobileCard={(r) => (
        <Card sx={{ p: 1.75 }}>
          <Stack direction="row" spacing={1.25} alignItems="center">
            <UserAvatar name={r.user.name} size={34} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="subtitle2" noWrap>
                {r.user.name}
              </Typography>
              <Typography variant="caption" noWrap component="div">
                {r.title ?? r.department ?? r.user.email}
              </Typography>
            </Box>
            <Box sx={{ textAlign: 'right' }}>
              <Typography className="tabular" sx={{ fontWeight: 700 }}>
                {money(r.monthTotal)}
              </Typography>
              <Typography variant="caption">{r.openClaims} open</Typography>
            </Box>
          </Stack>
        </Card>
      )}
      empty={<EmptyState title="No one reports to you yet" body="An organization admin can assign team members to you from the employees page." />}
    />
  );
}

const STATUS_FILTERS: (ClaimStatus | '')[] = ['', 'PENDING_APPROVAL', 'INFO_REQUESTED', 'PENDING_FINANCE', 'APPROVED', 'REIMBURSED', 'REJECTED'];

function ClaimsTab({ memberId, setMemberId }: { memberId: string; setMemberId: (v: string) => void }) {
  const navigate = useNavigate();
  const [status, setStatus] = useState<string>('');
  const [page, setPage] = useState(1);
  const team = useTeamQuery();
  const { data, isLoading, isFetching, error, refetch } = useTeamClaimsQuery({ memberId: memberId || undefined, status: status || undefined, page, pageSize: 20 });
  const columns = useMemo<ColumnDef<ClaimSummary, unknown>[]>(
    () => [
      { id: 'owner', header: 'Employee', cell: ({ row }) => <Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>{row.original.owner.name}</Typography> },
      { id: 'title', header: 'Claim', cell: ({ row }) => <Box sx={{ maxWidth: 280 }}><ClaimRowTitle claim={row.original} /></Box> },
      { id: 'date', header: 'Expense date', cell: ({ row }) => date(row.original.expenseDate) },
      { id: 'status', header: 'Status', cell: ({ row }) => <StatusChip status={row.original.status} partial={row.original.isPartial} /> },
      { id: 'amount', header: 'Amount', meta: { align: 'right' }, cell: ({ row }) => <Typography variant="body2" className="tabular" sx={{ fontWeight: 600 }}>{money(row.original.amount)}</Typography> },
    ],
    [],
  );
  return (
    <>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
        <TextField select label="Team member" value={memberId} onChange={(e) => { setMemberId(e.target.value); setPage(1); }} sx={{ maxWidth: { sm: 260 } }}>
          <MenuItem value="">Everyone</MenuItem>
          {team.data?.map((m) => (
            <MenuItem key={m.memberId} value={m.memberId}>
              {m.user.name}
            </MenuItem>
          ))}
        </TextField>
        <TextField select label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} sx={{ maxWidth: { sm: 240 } }}>
          {STATUS_FILTERS.map((s) => (
            <MenuItem key={s || 'all'} value={s}>
              {s ? CLAIM_STATUS_LABELS[s] : 'All submitted'}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          data={data?.items ?? []}
          loading={isLoading || (isFetching && !data)}
          total={data?.total}
          page={page}
          pageSize={20}
          onPageChange={setPage}
          getRowId={(r) => r.id}
          onRowClick={(r) => navigate(`/app/approvals/${r.id}`)}
          mobileCard={(r) => <ClaimCard claim={r} showOwner />}
          empty={<EmptyState compact title="No claims match" body="Try another team member or status." />}
        />
      )}
    </>
  );
}

function AnalyticsTab() {
  const { data, isLoading, error, refetch } = useManagerDashboardQuery();
  if (isLoading) return <LoadingRows rows={4} height={80} />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;
  return (
    <Grid container spacing={2.5}>
      <Grid size={{ xs: 6, md: 3 }}>
        <StatCard label="Team spend this month" value={data.teamMonthTotal} />
      </Grid>
      <Grid size={{ xs: 6, md: 3 }}>
        <StatCard label="Claims this month" value={data.teamMonthClaims} isMoney={false} />
      </Grid>
      <Grid size={{ xs: 6, md: 3 }}>
        <StatCard label="Team size" value={data.teamSize} isMoney={false} />
      </Grid>
      <Grid size={{ xs: 6, md: 3 }}>
        <StatCard label="Waiting for you" value={data.pendingAmount} tone="warning" hint={`${data.pendingCount} claims`} />
      </Grid>
      <Grid size={{ xs: 12, md: 8 }}>
        <SectionCard title="Monthly team spend">
          {data.trend.length ? <TrendChart data={data.trend} series={[{ key: 'amount', name: 'Claimed' }]} /> : <EmptyState compact title="No data yet" />}
        </SectionCard>
      </Grid>
      <Grid size={{ xs: 12, md: 4 }}>
        <SectionCard title="By category" subtitle="Last six months">
          {data.byCategory.length ? <BarList data={data.byCategory.map((c) => ({ name: c.name, value: c.amount }))} /> : <EmptyState compact title="No data yet" />}
        </SectionCard>
      </Grid>
    </Grid>
  );
}

export default function TeamPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'members';
  const memberId = params.get('member') ?? '';
  const set = (next: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) v ? p.set(k, v) : p.delete(k);
    setParams(p, { replace: true });
  };
  return (
    <>
      <PageHeader title="My team" subtitle="People in your reporting line, their claims and spending." crumbs={[{ label: 'Approvals', to: '/app/manager' }, { label: 'Team' }]} />
      <Tabs value={tab} onChange={(_e, v: string) => set({ tab: v })} sx={{ mb: 2.5, borderBottom: `1px solid ${color.border}` }}>
        <Tab value="members" label="Members" />
        <Tab value="claims" label="Claims" />
        <Tab value="analytics" label="Analytics" />
      </Tabs>
      {tab === 'members' && <MembersTab onOpen={(id) => set({ tab: 'claims', member: id })} />}
      {tab === 'claims' && <ClaimsTab memberId={memberId} setMemberId={(v) => set({ member: v })} />}
      {tab === 'analytics' && <AnalyticsTab />}
    </>
  );
}

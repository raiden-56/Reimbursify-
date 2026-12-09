import { useMemo, useState } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import { Box, Button, Card, Grid, InputAdornment, Menu, MenuItem, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import SearchRounded from '@mui/icons-material/SearchRounded';
import AddRounded from '@mui/icons-material/AddRounded';
import FileDownloadOutlined from '@mui/icons-material/FileDownloadOutlined';
import AttachFileRounded from '@mui/icons-material/AttachFileRounded';
import type { ColumnDef } from '@tanstack/react-table';
import { EligibilityBadge, ErrorState, EmptyState, PageHeader, StatusChip, WaitingTag } from '@/components/common';
import { DataTable } from '@/components/tables/DataTable';
import { ClaimCard, ClaimRowTitle } from '@/components/claims';
import { useClaimsQuery } from './api';
import { useCategoriesQuery } from '@/features/workspace/api';
import { useDebounced, useNotify } from '@/hooks';
import { date, money } from '@/utils/format';
import { downloadFile } from '@/utils/files';
import type { ClaimSummary } from '@/types/api';

const GROUPS: { key: string; label: string; status?: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'draft', label: 'Drafts', status: 'DRAFT' },
  { key: 'action', label: 'Needs action', status: 'INFO_REQUESTED' },
  { key: 'progress', label: 'In progress', status: 'PENDING_APPROVAL,PENDING_FINANCE,APPROVED,PAYMENT_PROCESSING,PAYMENT_FAILED' },
  { key: 'paid', label: 'Reimbursed', status: 'REIMBURSED' },
  { key: 'closed', label: 'Rejected & cancelled', status: 'REJECTED,CANCELLED' },
];

export default function ClaimsPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const notify = useNotify();
  const statusParam = params.get('status') ?? '';
  const group = GROUPS.find((g) => g.status === statusParam)?.key ?? (statusParam ? 'custom' : 'all');
  const [q, setQ] = useState(params.get('q') ?? '');
  const dq = useDebounced(q);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sort, setSort] = useState<{ sort?: string; dir?: 'asc' | 'desc' }>({ sort: 'createdAt', dir: 'desc' });
  const category = params.get('category') ?? '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const { data: categories = [] } = useCategoriesQuery();
  const { data, isLoading, isFetching, error, refetch } = useClaimsQuery({ page, pageSize, q: dq, status: statusParam || undefined, category: category || undefined, from: from || undefined, to: to || undefined, ...sort });
  const [exportAnchor, setExportAnchor] = useState<HTMLElement | null>(null);

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
    setPage(1);
  };

  const columns = useMemo<ColumnDef<ClaimSummary, unknown>[]>(
    () => [
      { id: 'title', header: 'Claim', cell: ({ row }) => <ClaimRowTitle claim={row.original} />, meta: { sortKey: 'title' } },
      { id: 'category', header: 'Category', cell: ({ row }) => <Typography variant="body2">{row.original.category.name}</Typography> },
      { id: 'date', header: 'Expense date', cell: ({ row }) => <Typography variant="body2" className="tabular">{date(row.original.expenseDate)}</Typography>, meta: { sortKey: 'expenseDate' } },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) => (
          <Stack spacing={0.25} alignItems="flex-start">
            <StatusChip status={row.original.status} partial={row.original.isPartial} />
            <WaitingTag days={row.original.waitingDays} level={row.original.waitingLevel} on={row.original.status === 'DRAFT' ? null : row.original.waitingOn} />
          </Stack>
        ),
        meta: { sortKey: 'status' },
      },
      { id: 'policy', header: 'Policy check', cell: ({ row }) => <EligibilityBadge status={row.original.eligibilityStatus} /> },
      { id: 'receipt', header: '', cell: ({ row }) => (row.original.hasReceipt ? <AttachFileRounded sx={{ fontSize: 16, color: 'text.secondary' }} titleAccess="Receipt attached" /> : null), meta: { width: 32 } },
      {
        id: 'amount',
        header: 'Amount',
        cell: ({ row }) => (
          <Box textAlign="right">
            <Typography variant="body2" className="tabular" sx={{ fontWeight: 700 }}>
              {money(row.original.amount)}
            </Typography>
            {row.original.approvedAmount !== null && row.original.approvedAmount !== row.original.amount && (
              <Typography variant="caption" className="tabular">
                approved {money(row.original.approvedAmount)}
              </Typography>
            )}
          </Box>
        ),
        meta: { sortKey: 'amount', align: 'right' },
      },
    ],
    [],
  );

  const exportAs = async (format: 'csv' | 'xlsx') => {
    setExportAnchor(null);
    try {
      await downloadFile(`/api/exports/my-claims?format=${format}${from ? `&from=${from}` : ''}${to ? `&to=${to}` : ''}`, `my-claims.${format}`);
    } catch (e) {
      notify.error((e as Error).message);
    }
  };

  return (
    <>
      <PageHeader
        title="Claims"
        subtitle="Every claim you’ve created, where it is, and who it’s waiting on."
        crumbs={[{ label: 'Dashboard', to: '/app' }, { label: 'Claims' }]}
        actions={
          <>
            <Button variant="outlined" startIcon={<FileDownloadOutlined />} onClick={(e) => setExportAnchor(e.currentTarget)}>
              Download
            </Button>
            <Button variant="contained" startIcon={<AddRounded />} component={RouterLink} to="/app/claims/new">
              New claim
            </Button>
          </>
        }
      />
      <Menu anchorEl={exportAnchor} open={!!exportAnchor} onClose={() => setExportAnchor(null)}>
        <MenuItem onClick={() => exportAs('xlsx')}>Excel report (.xlsx)</MenuItem>
        <MenuItem onClick={() => exportAs('csv')}>CSV (.csv)</MenuItem>
      </Menu>

      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 2 }}>
        <Tabs value={group === 'custom' ? false : group} onChange={(_e, v: string) => setParam('status', GROUPS.find((g) => g.key === v)?.status ?? '')} variant="scrollable" allowScrollButtonsMobile>
          {GROUPS.map((g) => (
            <Tab key={g.key} value={g.key} label={g.label} />
          ))}
        </Tabs>
      </Box>

      <Card sx={{ p: 1.5, mb: 2 }}>
        <Grid container spacing={1.5}>
          <Grid size={{ xs: 12, md: 5 }}>
            <TextField value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search title, merchant or claim number" slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> } }} />
          </Grid>
          <Grid size={{ xs: 12, sm: 4, md: 3 }}>
            <TextField select value={category} onChange={(e) => setParam('category', e.target.value)} label="Category">
              <MenuItem value="">All categories</MenuItem>
              {categories.map((c) => (
                <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid size={{ xs: 6, sm: 4, md: 2 }}>
            <TextField type="date" label="From" value={from} onChange={(e) => setParam('from', e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          </Grid>
          <Grid size={{ xs: 6, sm: 4, md: 2 }}>
            <TextField type="date" label="To" value={to} onChange={(e) => setParam('to', e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          </Grid>
        </Grid>
      </Card>

      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          data={data?.items ?? []}
          loading={isLoading || (isFetching && !data)}
          total={data?.total}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(s) => { setPageSize(s); setPage(1); }}
          sort={sort}
          onSortChange={(s) => setSort(s)}
          onRowClick={(c) => navigate(`/app/claims/${c.id}`)}
          getRowId={(c) => c.id}
          mobileCard={(c) => <ClaimCard claim={c} />}
          empty={
            <EmptyState
              title={dq || category || from || to || statusParam ? 'No claims match these filters' : 'No claims yet'}
              body={dq || category || from || to || statusParam ? 'Try clearing a filter.' : 'Capture a receipt and we’ll prepare the claim for you.'}
              action={!(dq || category || from || to || statusParam) && <Button variant="contained" component={RouterLink} to="/app/capture">Capture a receipt</Button>}
            />
          }
        />
      )}
    </>
  );
}

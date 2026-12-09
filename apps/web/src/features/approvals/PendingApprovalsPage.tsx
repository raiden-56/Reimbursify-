import { useMemo, useState } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import type { ColumnDef, RowSelectionState } from '@tanstack/react-table';
import { Box, Button, Chip, FormControlLabel, InputAdornment, Stack, Switch, TextField, Typography } from '@mui/material';
import SearchRounded from '@mui/icons-material/SearchRounded';
import DoneAllRounded from '@mui/icons-material/DoneAllRounded';
import { EligibilityBadge, EmptyState, ErrorState, PageHeader, UserAvatar, WaitingTag } from '@/components/common';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable, type SortState } from '@/components/tables/DataTable';
import { ClaimCard, ClaimRowTitle } from '@/components/claims';
import { useDebounced, useNotify } from '@/hooks';
import { color } from '@/theme/tokens';
import { date, money } from '@/utils/format';
import type { ClaimSummary } from '@/types/api';
import { useBulkApproveMutation, usePendingApprovalsQuery } from './api';

export default function PendingApprovalsPage() {
  const navigate = useNavigate();
  const notify = useNotify();
  const [q, setQ] = useState('');
  const [params] = useSearchParams();
  const [flagged, setFlagged] = useState(params.get('flagged') === '1');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sort, setSort] = useState<SortState>({ sort: 'waiting', dir: 'asc' });
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [confirm, setConfirm] = useState(false);
  const debounced = useDebounced(q);
  const { data, isFetching, isLoading, error, refetch } = usePendingApprovalsQuery({ q: debounced, flagged: flagged ? '1' : undefined, page, pageSize, sort: sort.sort === 'waiting' ? undefined : sort.sort, dir: sort.dir });
  const [bulkApprove, { isLoading: bulkLoading }] = useBulkApproveMutation();

  const selectedIds = Object.keys(selection).filter((k) => selection[k]);
  const selectedRows = (data?.items ?? []).filter((c) => selectedIds.includes(c.id));
  const selectedTotal = selectedRows.reduce((s, c) => s + (c.approvedAmount ?? c.amount), 0);

  const columns = useMemo<ColumnDef<ClaimSummary, unknown>[]>(
    () => [
      {
        id: 'owner',
        header: 'Employee',
        cell: ({ row }) => (
          <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 160 }}>
            <UserAvatar name={row.original.owner.name} size={28} />
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                {row.original.owner.name}
              </Typography>
              <Typography variant="caption" noWrap component="div">
                {row.original.department?.name ?? '—'}
              </Typography>
            </Box>
          </Stack>
        ),
      },
      {
        id: 'title',
        header: 'Claim',
        cell: ({ row }) => (
          <Box sx={{ maxWidth: 280 }}>
            <ClaimRowTitle claim={row.original} />
            {row.original.viaDelegation && <Chip size="small" label="Via delegation" sx={{ mt: 0.5, height: 18, bgcolor: color.slateSoft, color: color.slate }} />}
          </Box>
        ),
      },
      { id: 'category', header: 'Category', cell: ({ row }) => row.original.category.name },
      { id: 'expenseDate', header: 'Expense date', meta: { sortKey: 'expenseDate' }, cell: ({ row }) => date(row.original.expenseDate) },
      { id: 'policy', header: 'Policy check', cell: ({ row }) => <EligibilityBadge status={row.original.eligibilityStatus} /> },
      {
        id: 'amount',
        header: 'Amount',
        meta: { sortKey: 'amount', align: 'right' },
        cell: ({ row }) => (
          <Typography variant="body2" className="tabular" sx={{ fontWeight: 600 }}>
            {money(row.original.approvedAmount ?? row.original.amount)}
          </Typography>
        ),
      },
      { id: 'waiting', header: 'Waiting', meta: { sortKey: 'waiting' }, cell: ({ row }) => <WaitingTag days={row.original.waitingDays} level={row.original.waitingLevel} /> },
    ],
    [],
  );

  const runBulk = async () => {
    try {
      const r = await bulkApprove(selectedIds).unwrap();
      const ok = r.results.filter((x) => x.ok).length;
      const failed = r.results.filter((x) => !x.ok);
      if (ok) notify.success(`Approved ${ok} claim${ok > 1 ? 's' : ''}`);
      if (failed.length) notify.warning(`${failed.length} not approved: ${failed[0].error}${failed.length > 1 ? ' (and others)' : ''}`);
      setSelection({});
      setConfirm(false);
    } catch (e) {
      notify.error(e);
    }
  };

  return (
    <>
      <PageHeader
        title="Pending approvals"
        subtitle="Claims waiting for your decision, oldest first. Employees can see who their claim is waiting on."
        crumbs={[{ label: 'Approvals', to: '/app/manager' }, { label: 'Pending' }]}
        actions={
          <Button variant="outlined" component={RouterLink} to="/app/approvals/history">
            Approval history
          </Button>
        }
      />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} sx={{ mb: 2 }}>
        <TextField
          placeholder="Search employee, claim or merchant"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          sx={{ maxWidth: { sm: 360 } }}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> } }}
        />
        <FormControlLabel
          control={<Switch checked={flagged} onChange={(e) => { setFlagged(e.target.checked); setPage(1); }} />}
          label={<Typography variant="body2">Policy flags only</Typography>}
        />
        <Box sx={{ flex: 1 }} />
        {selectedIds.length > 0 && (
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Typography variant="body2" color="text.secondary">
              {selectedIds.length} selected · {money(selectedTotal)}
            </Typography>
            <Button variant="contained" startIcon={<DoneAllRounded />} onClick={() => setConfirm(true)}>
              Approve selected
            </Button>
          </Stack>
        )}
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
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(s) => {
            setPageSize(s);
            setPage(1);
          }}
          sort={sort}
          onSortChange={setSort}
          getRowId={(r) => r.id}
          rowSelection={selection}
          onRowSelectionChange={setSelection}
          onRowClick={(r) => navigate(`/app/approvals/${r.id}`)}
          mobileCard={(r) => <ClaimCard claim={r} showOwner />}
          empty={<EmptyState title={flagged || debounced ? 'No claims match these filters' : 'Nothing waiting for you'} body={flagged || debounced ? 'Try clearing the search or policy filter.' : 'New claims from your team will appear here as soon as they are submitted.'} />}
        />
      )}
      <ConfirmDialog
        open={confirm}
        title={`Approve ${selectedIds.length} claim${selectedIds.length > 1 ? 's' : ''}?`}
        body={`${money(selectedTotal)} in total, each for its full current amount. Claims flagged as likely not eligible are skipped and need individual review.`}
        confirmLabel="Approve all"
        loading={bulkLoading}
        onClose={() => setConfirm(false)}
        onConfirm={runBulk}
      />
    </>
  );
}

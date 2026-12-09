import { useMemo, useState } from 'react';
import type { ColumnDef, RowSelectionState } from '@tanstack/react-table';
import { Box, Button, Card, Checkbox, Grid, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import FileDownloadOutlined from '@mui/icons-material/FileDownloadOutlined';
import DoneAllRounded from '@mui/icons-material/DoneAllRounded';
import { EmptyState, ErrorState, PageHeader, StatCard } from '@/components/common';
import { DataTable } from '@/components/tables/DataTable';
import { useNotify } from '@/hooks';
import { color } from '@/theme/tokens';
import { date, dateTime, money } from '@/utils/format';
import { downloadFile } from '@/utils/files';
import { METHOD_LABELS, useFinanceDashboardQuery, usePaymentsQuery, useReconcilePaymentMutation, type Payment } from './api';
import { PaymentDetailDialog } from './components/PaymentDetailDialog';

export default function ReconciliationPage() {
  const [filter, setFilter] = useState<'0' | '1' | 'all'>('0');
  const [page, setPage] = useState(1);
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const { data, isLoading, isFetching, error, refetch } = usePaymentsQuery({ status: 'SUCCEEDED', reconciled: filter === 'all' ? undefined : filter, page, pageSize: 20 });
  const summary = useFinanceDashboardQuery();
  const [reconcile] = useReconcilePaymentMutation();
  const notify = useNotify();
  const selected = (data?.items ?? []).filter((p) => selection[p.id]);

  const toggle = async (p: Payment) => {
    try {
      await reconcile({ id: p.id, reconciled: !p.reconciled }).unwrap();
      notify.success(p.reconciled ? `${p.number} marked not reconciled` : `${p.number} reconciled`);
    } catch (e) {
      notify.error(e);
    }
  };

  const bulk = async (reconciled: boolean) => {
    setBulkBusy(true);
    let ok = 0;
    for (const p of selected) {
      try {
        await reconcile({ id: p.id, reconciled }).unwrap();
        ok++;
      } catch {
        /* counted below */
      }
    }
    setBulkBusy(false);
    setSelection({});
    if (ok === selected.length) notify.success(`${ok} payment${ok > 1 ? 's' : ''} ${reconciled ? 'reconciled' : 'updated'}`);
    else notify.warning(`${ok} of ${selected.length} updated — try the rest again`);
  };

  const exportFile = (format: 'csv' | 'xlsx') => downloadFile(`/api/exports/reconciliation?format=${format}`, `reconciliation.${format}`).catch((e: Error) => notify.error(e.message));

  const columns = useMemo<ColumnDef<Payment, unknown>[]>(
    () => [
      { id: 'number', header: 'Payment', cell: ({ row }) => <Typography variant="body2" sx={{ fontWeight: 600 }}>{row.original.number}</Typography> },
      { id: 'paidOn', header: 'Paid on', cell: ({ row }) => date(row.original.paidOn) },
      { id: 'method', header: 'Method', cell: ({ row }) => METHOD_LABELS[row.original.method] },
      { id: 'ref', header: 'UTR / reference', cell: ({ row }) => <Typography variant="body2" sx={{ fontFamily: 'ui-monospace, Consolas, monospace', fontSize: '0.78rem' }}>{row.original.reference}</Typography> },
      { id: 'amount', header: 'Amount', meta: { align: 'right' }, cell: ({ row }) => <Typography variant="body2" className="tabular" sx={{ fontWeight: 600 }}>{money(row.original.amount)}</Typography> },
      { id: 'proof', header: 'Proof', cell: ({ row }) => (row.original.hasProof ? 'Attached' : <Typography variant="caption">None</Typography>) },
      {
        id: 'rec',
        header: 'Matched to statement',
        cell: ({ row }) => (
          <Stack direction="row" alignItems="center" spacing={0.5} onClick={(e) => e.stopPropagation()}>
            <Checkbox size="small" checked={row.original.reconciled} onChange={() => toggle(row.original)} inputProps={{ 'aria-label': `Reconciled ${row.original.number}` }} />
            <Typography variant="caption">{row.original.reconciled ? dateTime(row.original.reconciledAt) : 'Not yet'}</Typography>
          </Stack>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <>
      <PageHeader
        title="Reconciliation"
        subtitle="Match each recorded payment against your bank statement by its UTR."
        crumbs={[{ label: 'Finance', to: '/app/finance' }, { label: 'Reconciliation' }]}
        actions={
          <>
            <Button variant="outlined" startIcon={<FileDownloadOutlined />} onClick={() => exportFile('csv')}>
              CSV
            </Button>
            <Button variant="outlined" startIcon={<FileDownloadOutlined />} onClick={() => exportFile('xlsx')}>
              Excel
            </Button>
          </>
        }
      />
      <Grid container spacing={2} sx={{ mb: 2.5 }}>
        <Grid size={{ xs: 6, md: 3 }}>
          <StatCard label="Not reconciled" value={summary.data?.unreconciled.amount} loading={summary.isLoading} hint={`${summary.data?.unreconciled.count ?? 0} payments`} tone="warning" />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <StatCard label="Paid this month" value={summary.data?.paidThisMonth} loading={summary.isLoading} tone="success" />
        </Grid>
      </Grid>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} sx={{ mb: 2 }}>
        <ToggleButtonGroup exclusive size="small" value={filter} onChange={(_e, v) => { if (v) { setFilter(v); setPage(1); setSelection({}); } }}>
          <ToggleButton value="0">Not reconciled</ToggleButton>
          <ToggleButton value="1">Reconciled</ToggleButton>
          <ToggleButton value="all">All</ToggleButton>
        </ToggleButtonGroup>
        <Box sx={{ flex: 1 }} />
        {selected.length > 0 && (
          <Stack direction="row" spacing={1} alignItems="center">
            <Typography variant="body2" color="text.secondary">
              {selected.length} selected · {money(selected.reduce((s, p) => s + p.amount, 0))}
            </Typography>
            {filter !== '1' && (
              <Button variant="contained" startIcon={<DoneAllRounded />} disabled={bulkBusy} onClick={() => bulk(true)}>
                Mark reconciled
              </Button>
            )}
            {filter === '1' && (
              <Button variant="outlined" disabled={bulkBusy} onClick={() => bulk(false)}>
                Undo
              </Button>
            )}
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
          pageSize={20}
          onPageChange={setPage}
          getRowId={(r) => r.id}
          rowSelection={selection}
          onRowSelectionChange={setSelection}
          onRowClick={(r) => setOpenId(r.id)}
          mobileCard={(p) => (
            <Card sx={{ p: 1.75 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle2">{p.number}</Typography>
                  <Typography variant="caption" component="div" noWrap>
                    {date(p.paidOn)} · {p.reference}
                  </Typography>
                  <Typography className="tabular" sx={{ fontWeight: 700, mt: 0.5 }}>
                    {money(p.amount)}
                  </Typography>
                </Box>
                <Button
                  size="small"
                  variant={p.reconciled ? 'outlined' : 'contained'}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(p);
                  }}
                >
                  {p.reconciled ? 'Undo' : 'Reconcile'}
                </Button>
              </Stack>
            </Card>
          )}
          empty={<EmptyState title={filter === '0' ? 'Everything is reconciled' : 'No payments here'} body={filter === '0' ? 'All successful payments have been matched to your bank statement.' : undefined} />}
        />
      )}
      <Typography variant="caption" component="div" sx={{ mt: 1.5, color: color.textSecondary }}>
        Only successful payments can be reconciled. Failed and in-progress payments stay in their own queues.
      </Typography>
      <PaymentDetailDialog payment={data?.items.find((p) => p.id === openId) ?? null} onClose={() => setOpenId(null)} />
    </>
  );
}

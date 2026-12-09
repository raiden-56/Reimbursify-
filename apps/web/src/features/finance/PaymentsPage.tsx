import { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Box, Card, InputAdornment, MenuItem, Stack, TextField, Typography } from '@mui/material';
import SearchRounded from '@mui/icons-material/SearchRounded';
import AttachFileRounded from '@mui/icons-material/AttachFileRounded';
import { EmptyState, ErrorState, PageHeader } from '@/components/common';
import { DataTable } from '@/components/tables/DataTable';
import { useDebounced } from '@/hooks';
import { color } from '@/theme/tokens';
import { date, money } from '@/utils/format';
import { METHOD_LABELS, usePaymentsQuery, type Payment } from './api';
import { PaymentDetailDialog, PaymentStatusChip } from './components/PaymentDetailDialog';

export default function PaymentsPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const debounced = useDebounced(q);
  const { data, isLoading, isFetching, error, refetch } = usePaymentsQuery({ q: debounced, status: status || undefined, page, pageSize: 20 });
  const open = data?.items.find((p) => p.id === openId) ?? null;

  const columns = useMemo<ColumnDef<Payment, unknown>[]>(
    () => [
      { id: 'number', header: 'Payment', cell: ({ row }) => <Typography variant="body2" sx={{ fontWeight: 600 }}>{row.original.number}</Typography> },
      { id: 'paidOn', header: 'Date', cell: ({ row }) => date(row.original.paidOn) },
      { id: 'method', header: 'Method', cell: ({ row }) => METHOD_LABELS[row.original.method] },
      {
        id: 'ref',
        header: 'UTR / reference',
        cell: ({ row }) => (
          <Stack direction="row" spacing={0.5} alignItems="center">
            <Typography variant="body2" sx={{ fontFamily: 'ui-monospace, Consolas, monospace', fontSize: '0.78rem' }}>
              {row.original.reference}
            </Typography>
            {row.original.hasProof && <AttachFileRounded sx={{ fontSize: 14, color: color.textSecondary }} titleAccess="Proof attached" />}
          </Stack>
        ),
      },
      { id: 'claims', header: 'Claims', meta: { align: 'right' }, cell: ({ row }) => row.original.claims.length },
      { id: 'amount', header: 'Amount', meta: { align: 'right' }, cell: ({ row }) => <Typography variant="body2" className="tabular" sx={{ fontWeight: 600 }}>{money(row.original.amount)}</Typography> },
      { id: 'status', header: 'Status', cell: ({ row }) => <PaymentStatusChip status={row.original.status} /> },
      { id: 'rec', header: 'Reconciled', cell: ({ row }) => (row.original.status !== 'SUCCEEDED' ? '—' : row.original.reconciled ? 'Yes' : <Typography variant="body2" sx={{ color: color.warning, fontWeight: 600 }}>No</Typography>) },
    ],
    [],
  );

  return (
    <>
      <PageHeader title="Payment history" subtitle="Every payment recorded by finance, with its bank reference and proof." crumbs={[{ label: 'Finance', to: '/app/finance' }, { label: 'Payment history' }]} />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
        <TextField
          placeholder="Search UTR or payment number"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          sx={{ maxWidth: { sm: 340 } }}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> } }}
        />
        <TextField select label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} sx={{ maxWidth: { sm: 200 } }}>
          <MenuItem value="">All</MenuItem>
          <MenuItem value="SUCCEEDED">Paid</MenuItem>
          <MenuItem value="INITIATED">Awaiting bank</MenuItem>
          <MenuItem value="FAILED">Failed</MenuItem>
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
          onRowClick={(r) => setOpenId(r.id)}
          mobileCard={(p) => (
            <Card sx={{ p: 1.75 }}>
              <Stack direction="row" justifyContent="space-between" spacing={1}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle2">{p.number}</Typography>
                  <Typography variant="caption" component="div" noWrap>
                    {date(p.paidOn)} · {METHOD_LABELS[p.method]} · {p.reference}
                  </Typography>
                </Box>
                <Typography className="tabular" sx={{ fontWeight: 700 }}>
                  {money(p.amount)}
                </Typography>
              </Stack>
              <Box sx={{ mt: 1 }}>
                <PaymentStatusChip status={p.status} />
              </Box>
            </Card>
          )}
          empty={<EmptyState title={debounced || status ? 'No payments match' : 'No payments recorded yet'} body={debounced || status ? 'Try a different search or status.' : 'Record payments from the “Ready to pay” queue once you’ve paid through your bank.'} />}
        />
      )}
      <PaymentDetailDialog payment={open} onClose={() => setOpenId(null)} />
    </>
  );
}

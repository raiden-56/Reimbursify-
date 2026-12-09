import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { RowSelectionState } from '@tanstack/react-table';
import { Box, Button, Card, FormControlLabel, InputAdornment, Stack, Switch, Tab, Tabs, TextField, Typography } from '@mui/material';
import SearchRounded from '@mui/icons-material/SearchRounded';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import { EmptyState, ErrorState, LoadingRows, PageHeader, SectionCard } from '@/components/common';
import type { SortState } from '@/components/tables/DataTable';
import { useDebounced } from '@/hooks';
import { color } from '@/theme/tokens';
import { date, money } from '@/utils/format';
import { METHOD_LABELS, useFinanceQueueQuery, usePaymentsQuery, type FinanceStage, type Payment } from './api';
import { QueueTable } from './components/QueueTable';
import { RecordPaymentDialog } from './components/RecordPaymentDialog';
import { SettlePaymentDialog } from './components/SettlePaymentDialog';

const TABS: { stage: FinanceStage; label: string; help: string }[] = [
  { stage: 'verify', label: 'To verify', help: 'Approved by managers. Check documents, amounts and tax details, then verify for payment.' },
  { stage: 'payable', label: 'Ready to pay', help: 'Verified claims. Pay them through your bank, then record the UTR here.' },
  { stage: 'processing', label: 'Processing', help: 'Payments you’ve initiated but the bank hasn’t confirmed yet.' },
];

function InitiatedPayments() {
  const { data, isLoading, error, refetch } = usePaymentsQuery({ status: 'INITIATED', pageSize: 50 });
  const [settle, setSettle] = useState<Payment | null>(null);
  if (isLoading) return <LoadingRows rows={3} height={64} />;
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data?.items.length) return <Card><EmptyState title="No payments awaiting the bank" body="Payments recorded as “initiated” show here until you confirm the outcome." /></Card>;
  return (
    <SectionCard title="Awaiting bank confirmation" subtitle="Confirm each payment once it appears on your bank statement." padded={false}>
      {data.items.map((p) => (
        <Stack key={p.id} direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} sx={{ px: 2.5, py: 1.75, borderTop: `1px solid ${color.border}` }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {p.number} · {METHOD_LABELS[p.method]} · <Box component="span" sx={{ fontFamily: 'ui-monospace, Consolas, monospace' }}>{p.reference}</Box>
            </Typography>
            <Typography variant="caption">
              Initiated {date(p.paidOn)} by {p.recordedBy} · {p.claims.map((c) => `${c.owner} (${c.number})`).join(', ')}
            </Typography>
          </Box>
          <Typography className="tabular" sx={{ fontWeight: 700 }}>
            {money(p.amount)}
          </Typography>
          <Button variant="outlined" onClick={() => setSettle(p)}>
            Confirm outcome
          </Button>
        </Stack>
      ))}
      <SettlePaymentDialog payment={settle} onClose={() => setSettle(null)} />
    </SectionCard>
  );
}

export default function FinanceQueuePage() {
  const [params, setParams] = useSearchParams();
  const stage = (TABS.some((t) => t.stage === params.get('stage')) ? params.get('stage') : 'verify') as FinanceStage;
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [dupOnly, setDupOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<SortState>({ sort: 'waiting', dir: 'asc' });
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [paying, setPaying] = useState(false);
  const debounced = useDebounced(q);
  const { data, isLoading, isFetching, error, refetch } = useFinanceQueueQuery({ stage, q: debounced, page, pageSize: 20, duplicates: stage === 'verify' && dupOnly ? '1' : undefined, sort: sort.sort === 'waiting' ? undefined : sort.sort, dir: sort.dir });

  useEffect(() => {
    setSelection({});
    setPage(1);
  }, [stage, debounced, dupOnly]);

  const selected = (data?.items ?? []).filter((c) => selection[c.id]);
  const tab = TABS.find((t) => t.stage === stage)!;

  return (
    <>
      <PageHeader title="Verification and payouts" subtitle={tab.help} crumbs={[{ label: 'Finance', to: '/app/finance' }, { label: 'Verification & payouts' }]} />
      <Tabs value={stage} onChange={(_e, v: string) => setParams({ stage: v }, { replace: true })} sx={{ mb: 2.5, borderBottom: `1px solid ${color.border}` }} variant="scrollable" allowScrollButtonsMobile>
        {TABS.map((t) => (
          <Tab key={t.stage} value={t.stage} label={t.label} />
        ))}
      </Tabs>

      {stage === 'processing' && (
        <Box sx={{ mb: 3 }}>
          <InitiatedPayments />
        </Box>
      )}

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }} sx={{ mb: 2 }}>
        <TextField
          placeholder="Search employee, claim or merchant"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          sx={{ maxWidth: { md: 340 } }}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> } }}
        />
        {stage === 'verify' && <FormControlLabel control={<Switch checked={dupOnly} onChange={(e) => setDupOnly(e.target.checked)} />} label={<Typography variant="body2">Possible duplicates only</Typography>} />}
        <Box sx={{ flex: 1 }} />
        {data && (
          <Typography variant="body2" color="text.secondary">
            {data.total} claim{data.total === 1 ? '' : 's'} · {money(data.totalAmount)}
          </Typography>
        )}
        {stage === 'payable' && (
          <Stack direction="row" spacing={1}>
            {selected.length === 0 && (data?.items.length ?? 0) > 0 && (
              <Button variant="outlined" onClick={() => setSelection(Object.fromEntries((data?.items ?? []).map((c) => [c.id, true])))}>
                Select page
              </Button>
            )}
            <Button variant="contained" startIcon={<PaymentsOutlined />} disabled={selected.length === 0} onClick={() => setPaying(true)}>
              Record payment{selected.length ? ` (${selected.length})` : ''}
            </Button>
          </Stack>
        )}
      </Stack>

      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <QueueTable
          data={data?.items ?? []}
          loading={isLoading || (isFetching && !data)}
          total={data?.total}
          page={page}
          pageSize={20}
          onPageChange={setPage}
          sort={sort}
          onSortChange={setSort}
          selection={stage === 'payable' ? selection : undefined}
          onSelectionChange={stage === 'payable' ? setSelection : undefined}
          showPayee={stage === 'payable'}
          onRowClick={(c) => navigate(`/app/finance/claims/${c.id}`)}
          emptyTitle={stage === 'verify' ? 'Nothing to verify' : stage === 'payable' ? 'No claims waiting for payment' : 'No claims in processing'}
          emptyBody={stage === 'verify' ? 'Claims appear here once managers approve them.' : stage === 'payable' ? 'Verified claims appear here, ready for the next payment run.' : undefined}
        />
      )}

      <RecordPaymentDialog open={paying} claims={selected} onClose={() => setPaying(false)} onDone={() => setSelection({})} />
    </>
  );
}

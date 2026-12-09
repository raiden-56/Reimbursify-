import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { RowSelectionState } from '@tanstack/react-table';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import ReplayRounded from '@mui/icons-material/ReplayRounded';
import { ErrorState, PageHeader } from '@/components/common';
import { money } from '@/utils/format';
import { useFinanceQueueQuery, usePaymentsQuery } from './api';
import { QueueTable } from './components/QueueTable';
import { RecordPaymentDialog } from './components/RecordPaymentDialog';

export default function FailedPaymentsPage() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [retrying, setRetrying] = useState(false);
  const { data, isLoading, error, refetch } = useFinanceQueueQuery({ stage: 'failed', page, pageSize: 20 });
  const failedPayments = usePaymentsQuery({ status: 'FAILED', pageSize: 100 });

  /** Latest failure reason recorded for each claim. */
  const failureFor = (claimId: string): string | null => {
    const p = (failedPayments.data?.items ?? []).find((x) => x.claims.some((c) => c.id === claimId));
    return p?.failureReason ?? null;
  };
  const selected = (data?.items ?? []).filter((c) => selection[c.id]);

  return (
    <>
      <PageHeader
        title="Failed payments"
        subtitle="Payments the bank returned. Check the employee’s bank details, pay again, then record the new reference."
        crumbs={[{ label: 'Finance', to: '/app/finance' }, { label: 'Failed payments' }]}
        actions={
          <Button variant="contained" startIcon={<ReplayRounded />} disabled={!selected.length} onClick={() => setRetrying(true)}>
            Record retry{selected.length ? ` (${selected.length})` : ''}
          </Button>
        }
      />
      {data && data.total > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          <Typography variant="body2">
            {data.total} claim{data.total > 1 ? 's' : ''} ({money(data.totalAmount)}) could not be paid. Employees have been told finance will retry.
          </Typography>
        </Alert>
      )}
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <Box>
          <QueueTable
            data={data?.items ?? []}
            loading={isLoading}
            total={data?.total}
            page={page}
            pageSize={20}
            onPageChange={setPage}
            selection={selection}
            onSelectionChange={setSelection}
            showFailure
            failureFor={(c) => failureFor(c.id)}
            onRowClick={(c) => navigate(`/app/finance/claims/${c.id}`)}
            emptyTitle="No failed payments"
            emptyBody="When a bank returns a payment, record it as failed and it will appear here for a retry."
          />
          {(data?.items.length ?? 0) > 0 && selected.length === 0 && (
            <Stack direction="row" justifyContent="flex-end" sx={{ mt: 1.5 }}>
              <Button size="small" onClick={() => setSelection(Object.fromEntries((data?.items ?? []).map((c) => [c.id, true])))}>
                Select all on this page
              </Button>
            </Stack>
          )}
        </Box>
      )}
      <RecordPaymentDialog open={retrying} title="Record payment retry" claims={selected} onClose={() => setRetrying(false)} onDone={() => setSelection({})} />
    </>
  );
}

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ColumnDef } from '@tanstack/react-table';
import { Box, Card, Chip, Stack, Typography } from '@mui/material';
import { EmptyState, ErrorState, PageHeader, StatusChip } from '@/components/common';
import { DataTable } from '@/components/tables/DataTable';
import { color } from '@/theme/tokens';
import { dateTime, money } from '@/utils/format';
import { useApprovalHistoryQuery, type ApprovalHistoryItem } from './api';

const DECISION: Record<ApprovalHistoryItem['decision'], { label: string; bg: string; fg: string }> = {
  APPROVED: { label: 'Approved', bg: color.successSoft, fg: '#1D6B48' },
  PARTIALLY_APPROVED: { label: 'Partially approved', bg: color.warningSoft, fg: '#9A6A1C' },
  REJECTED: { label: 'Rejected', bg: color.errorSoft, fg: '#A2453D' },
  INFO_REQUESTED: { label: 'Info requested', bg: color.accentSoft, fg: '#9C5640' },
  FINANCE_VERIFIED: { label: 'Verified by finance', bg: color.primarySoft, fg: color.primary },
};

function DecisionChip({ d }: { d: ApprovalHistoryItem['decision'] }) {
  const s = DECISION[d];
  return <Chip size="small" label={s.label} sx={{ bgcolor: s.bg, color: s.fg }} />;
}

export default function ApprovalHistoryPage() {
  const [page, setPage] = useState(1);
  const navigate = useNavigate();
  const { data, isLoading, error, refetch } = useApprovalHistoryQuery({ page, pageSize: 20 });

  const columns = useMemo<ColumnDef<ApprovalHistoryItem, unknown>[]>(
    () => [
      { id: 'when', header: 'Decided', cell: ({ row }) => <Typography variant="body2" noWrap>{dateTime(row.original.createdAt)}</Typography> },
      {
        id: 'claim',
        header: 'Claim',
        cell: ({ row }) => (
          <Box sx={{ minWidth: 0, maxWidth: 300 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
              {row.original.claim.title}
            </Typography>
            <Typography variant="caption" noWrap component="div">
              {row.original.claim.number} · {row.original.claim.owner.name}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'decision',
        header: 'Your decision',
        cell: ({ row }) => (
          <Stack direction="row" spacing={0.75} alignItems="center">
            <DecisionChip d={row.original.decision} />
            {row.original.delegated && <Typography variant="caption">as delegate</Typography>}
          </Stack>
        ),
      },
      { id: 'comment', header: 'Comment', cell: ({ row }) => <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 280 }} noWrap title={row.original.comment ?? ''}>{row.original.comment ?? '—'}</Typography> },
      { id: 'amount', header: 'Amount', meta: { align: 'right' }, cell: ({ row }) => <Typography variant="body2" className="tabular" sx={{ fontWeight: 600 }}>{money(row.original.amount ?? row.original.claim.amount)}</Typography> },
      { id: 'now', header: 'Current status', cell: ({ row }) => <StatusChip status={row.original.claim.status} /> },
    ],
    [],
  );

  return (
    <>
      <PageHeader title="Approval history" subtitle="Every decision you’ve made, including those made while covering for someone." crumbs={[{ label: 'Approvals', to: '/app/approvals' }, { label: 'History' }]} />
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          data={data?.items ?? []}
          loading={isLoading}
          total={data?.total}
          page={page}
          pageSize={20}
          onPageChange={setPage}
          getRowId={(r) => r.id}
          onRowClick={(r) => navigate(`/app/approvals/${r.claim.id}`)}
          mobileCard={(r) => (
            <Card sx={{ p: 1.75 }}>
              <Stack direction="row" justifyContent="space-between" spacing={1}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle2" noWrap>
                    {r.claim.title}
                  </Typography>
                  <Typography variant="caption" component="div" noWrap>
                    {r.claim.owner.name} · {dateTime(r.createdAt)}
                  </Typography>
                </Box>
                <Typography className="tabular" sx={{ fontWeight: 700 }}>
                  {money(r.amount ?? r.claim.amount)}
                </Typography>
              </Stack>
              <Box sx={{ mt: 1 }}>
                <DecisionChip d={r.decision} />
              </Box>
            </Card>
          )}
          empty={<EmptyState title="No decisions yet" body="Claims you approve, reject or send back appear here." />}
        />
      )}
    </>
  );
}

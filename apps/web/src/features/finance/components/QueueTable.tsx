import { useMemo } from 'react';
import type { ColumnDef, RowSelectionState, OnChangeFn } from '@tanstack/react-table';
import { Box, Stack, Typography } from '@mui/material';
import { EligibilityBadge, EmptyState, UserAvatar, WaitingTag } from '@/components/common';
import { DataTable, type SortState } from '@/components/tables/DataTable';
import { ClaimCard, ClaimRowTitle } from '@/components/claims';
import { color } from '@/theme/tokens';
import { date, money } from '@/utils/format';
import type { ClaimSummary } from '@/types/api';

export function QueueTable({
  data,
  loading,
  total,
  page,
  pageSize,
  onPageChange,
  sort,
  onSortChange,
  onRowClick,
  selection,
  onSelectionChange,
  showPayee,
  showFailure,
  failureFor,
  emptyTitle,
  emptyBody,
}: {
  data: ClaimSummary[];
  loading: boolean;
  total?: number;
  page: number;
  pageSize: number;
  onPageChange: (p: number) => void;
  sort?: SortState;
  onSortChange?: (s: SortState) => void;
  onRowClick: (c: ClaimSummary) => void;
  selection?: RowSelectionState;
  onSelectionChange?: OnChangeFn<RowSelectionState>;
  showPayee?: boolean;
  showFailure?: boolean;
  failureFor?: (c: ClaimSummary) => string | null;
  emptyTitle: string;
  emptyBody?: string;
}) {
  const columns = useMemo<ColumnDef<ClaimSummary, unknown>[]>(() => {
    const cols: ColumnDef<ClaimSummary, unknown>[] = [
      {
        id: 'owner',
        header: 'Employee',
        meta: { sortKey: 'owner' },
        cell: ({ row }) => (
          <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 150 }}>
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
      { id: 'title', header: 'Claim', cell: ({ row }) => <Box sx={{ maxWidth: 260 }}><ClaimRowTitle claim={row.original} /></Box> },
      { id: 'date', header: 'Expense date', cell: ({ row }) => date(row.original.expenseDate) },
    ];
    if (showPayee)
      cols.push({
        id: 'payee',
        header: 'Pay to',
        cell: ({ row }) => {
          const p = row.original.payee;
          if (!p || (!p.accountLast4 && !p.upiId)) return <Typography variant="caption" sx={{ color: color.error }}>No bank details</Typography>;
          return (
            <Box>
              <Typography variant="body2" className="tabular" noWrap>
                {p.accountLast4 ? `•••• ${p.accountLast4}` : p.upiId}
              </Typography>
              <Typography variant="caption" noWrap component="div">
                {p.ifsc ?? ''}
                {p.ifsc && p.upiId && p.accountLast4 ? ' · ' : ''}
                {p.accountLast4 ? p.upiId ?? '' : ''}
              </Typography>
            </Box>
          );
        },
      });
    else if (showFailure)
      cols.push({ id: 'failure', header: 'Failure reason', cell: ({ row }) => <Typography variant="body2" sx={{ color: color.error, maxWidth: 260 }} noWrap title={failureFor?.(row.original) ?? ''}>{failureFor?.(row.original) ?? 'Not recorded'}</Typography> });
    else cols.push({ id: 'policy', header: 'Policy check', cell: ({ row }) => <EligibilityBadge status={row.original.eligibilityStatus} /> });
    cols.push(
      {
        id: 'amount',
        header: 'Amount',
        meta: { sortKey: 'amount', align: 'right' },
        cell: ({ row }) => (
          <Box>
            <Typography variant="body2" className="tabular" sx={{ fontWeight: 600 }}>
              {money(row.original.approvedAmount ?? row.original.amount)}
            </Typography>
            {row.original.isPartial && (
              <Typography variant="caption" className="tabular">
                of {money(row.original.amount)}
              </Typography>
            )}
          </Box>
        ),
      },
      { id: 'waiting', header: showPayee ? 'Due' : 'Waiting', meta: { sortKey: 'waiting' }, cell: ({ row }) => (showPayee && row.original.expectedPaymentDate ? <Typography variant="body2" sx={{ color: row.original.expectedPaymentDate < new Date().toISOString().slice(0, 10) ? color.error : undefined }}>{date(row.original.expectedPaymentDate)}</Typography> : <WaitingTag days={row.original.waitingDays} level={row.original.waitingLevel} />) },
    );
    return cols;
  }, [showPayee, showFailure, failureFor]);

  return (
    <DataTable
      columns={columns}
      data={data}
      loading={loading}
      total={total}
      page={page}
      pageSize={pageSize}
      onPageChange={onPageChange}
      sort={sort}
      onSortChange={onSortChange}
      getRowId={(r) => r.id}
      rowSelection={selection}
      onRowSelectionChange={onSelectionChange}
      onRowClick={onRowClick}
      mobileCard={(r) => <ClaimCard claim={r} showOwner />}
      empty={<EmptyState title={emptyTitle} body={emptyBody} />}
    />
  );
}

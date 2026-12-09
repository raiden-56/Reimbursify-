import { type ReactNode } from 'react';
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
  type OnChangeFn,
} from '@tanstack/react-table';
import {
  Box,
  Card,
  Checkbox,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TableSortLabel,
} from '@mui/material';
import { color } from '@/theme/tokens';
import { useIsMobile } from '@/hooks';
import { EmptyState } from '@/components/common';

export interface SortState {
  sort?: string;
  dir?: 'asc' | 'desc';
}

/**
 * Server-driven data table (TanStack Table + MUI). Sorting and pagination are delegated to the API.
 * On small screens, pass `mobileCard` to render each row as a card instead of a wide table.
 * Column `meta.sortKey` opts a column into sorting; `meta.align` / `meta.width` tune layout.
 */
export function DataTable<T>({
  columns,
  data,
  loading,
  total,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  sort,
  onSortChange,
  onRowClick,
  mobileCard,
  empty,
  getRowId,
  rowSelection,
  onRowSelectionChange,
  dense,
  bare,
}: {
  columns: ColumnDef<T, unknown>[];
  data: T[];
  loading?: boolean;
  total?: number;
  page?: number;
  pageSize?: number;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  sort?: SortState;
  onSortChange?: (s: SortState) => void;
  onRowClick?: (row: T) => void;
  mobileCard?: (row: T) => ReactNode;
  empty?: ReactNode;
  getRowId?: (row: T) => string;
  rowSelection?: RowSelectionState;
  onRowSelectionChange?: OnChangeFn<RowSelectionState>;
  dense?: boolean;
  bare?: boolean;
}) {
  const isMobile = useIsMobile();
  const selectable = !!onRowSelectionChange;
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    getRowId,
    enableRowSelection: selectable,
    state: { rowSelection: rowSelection ?? {} },
    onRowSelectionChange,
  });

  const pagination =
    total !== undefined && page !== undefined && pageSize !== undefined && onPageChange ? (
      <TablePagination
        component="div"
        count={total}
        page={Math.max(0, page - 1)}
        rowsPerPage={pageSize}
        onPageChange={(_e, p) => onPageChange(p + 1)}
        rowsPerPageOptions={onPageSizeChange ? [10, 20, 50] : [pageSize]}
        onRowsPerPageChange={(e) => onPageSizeChange?.(Number(e.target.value))}
        labelDisplayedRows={({ from, to, count }) => `${from}–${to} of ${count}`}
        sx={{ borderTop: `1px solid ${color.border}`, '& .MuiTablePagination-toolbar': { minHeight: 48 } }}
      />
    ) : null;

  const Wrapper = (bare ? Box : Card) as typeof Box;

  if (isMobile && mobileCard) {
    return (
      <Box>
        {loading ? (
          <Stack spacing={1.25}>
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} variant="rounded" height={84} />
            ))}
          </Stack>
        ) : data.length === 0 ? (
          <Card>{empty ?? <EmptyState title="Nothing here yet" compact />}</Card>
        ) : (
          <Stack spacing={1.25}>
            {data.map((row, i) => (
              <Box key={getRowId ? getRowId(row) : i} onClick={onRowClick ? () => onRowClick(row) : undefined} sx={{ cursor: onRowClick ? 'pointer' : 'default' }}>
                {mobileCard(row)}
              </Box>
            ))}
          </Stack>
        )}
        {pagination && <Card sx={{ mt: 1.5 }}>{pagination}</Card>}
      </Box>
    );
  }

  return (
    <Wrapper sx={{ overflow: 'hidden' }}>
      <TableContainer sx={{ overflowX: 'auto' }}>
        <Table size={dense ? 'small' : 'medium'} sx={{ minWidth: 640 }}>
          <TableHead>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id}>
                {selectable && (
                  <TableCell padding="checkbox">
                    <Checkbox size="small" checked={table.getIsAllRowsSelected()} indeterminate={table.getIsSomeRowsSelected()} onChange={table.getToggleAllRowsSelectedHandler()} inputProps={{ 'aria-label': 'Select all' }} />
                  </TableCell>
                )}
                {hg.headers.map((h) => {
                  const meta = (h.column.columnDef.meta ?? {}) as { sortKey?: string; align?: 'left' | 'right' | 'center'; width?: number | string };
                  const active = meta.sortKey && sort?.sort === meta.sortKey;
                  return (
                    <TableCell key={h.id} align={meta.align} sx={{ width: meta.width }}>
                      {meta.sortKey && onSortChange ? (
                        <TableSortLabel
                          active={!!active}
                          direction={active ? sort?.dir ?? 'desc' : 'desc'}
                          onClick={() => onSortChange({ sort: meta.sortKey, dir: active && sort?.dir === 'desc' ? 'asc' : 'desc' })}
                        >
                          {flexRender(h.column.columnDef.header, h.getContext())}
                        </TableSortLabel>
                      ) : (
                        flexRender(h.column.columnDef.header, h.getContext())
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableHead>
          <TableBody>
            {loading
              ? Array.from({ length: Math.min(pageSize ?? 6, 8) }).map((_, i) => (
                  <TableRow key={i}>
                    {selectable && <TableCell padding="checkbox" />}
                    {columns.map((_c, j) => (
                      <TableCell key={j}>
                        <Skeleton height={20} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    hover
                    selected={row.getIsSelected()}
                    onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                    onKeyDown={onRowClick ? (e) => e.key === 'Enter' && onRowClick(row.original) : undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                    sx={{ cursor: onRowClick ? 'pointer' : 'default', '&:last-child td': { borderBottom: pagination ? undefined : 0 }, '&:focus-visible': { outline: `2px solid ${color.primary}`, outlineOffset: -2 } }}
                  >
                    {selectable && (
                      <TableCell padding="checkbox" onClick={(e) => e.stopPropagation()}>
                        <Checkbox size="small" checked={row.getIsSelected()} disabled={!row.getCanSelect()} onChange={row.getToggleSelectedHandler()} inputProps={{ 'aria-label': 'Select row' }} />
                      </TableCell>
                    )}
                    {row.getVisibleCells().map((cell) => {
                      const meta = (cell.column.columnDef.meta ?? {}) as { align?: 'left' | 'right' | 'center' };
                      return (
                        <TableCell key={cell.id} align={meta.align}>
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))}
          </TableBody>
        </Table>
      </TableContainer>
      {!loading && data.length === 0 && (empty ?? <EmptyState title="Nothing here yet" compact />)}
      {pagination}
    </Wrapper>
  );
}

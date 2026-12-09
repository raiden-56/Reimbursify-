import { useMemo, useState } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Box,
  Button,
  Card,
  CardActionArea,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  InputAdornment,
  MenuItem,
  Pagination,
  Skeleton,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import SearchRounded from '@mui/icons-material/SearchRounded';
import GridViewRounded from '@mui/icons-material/GridViewRounded';
import ViewListRounded from '@mui/icons-material/ViewListRounded';
import PictureAsPdfOutlined from '@mui/icons-material/PictureAsPdfOutlined';
import type { ColumnDef } from '@tanstack/react-table';
import { CLAIM_STATUS_LABELS, DEFAULT_CATEGORIES, RECEIPT_STAGE_LABELS } from '@reimbursify/shared';
import { EmptyState, ErrorState, KeyValue, PageHeader, StatusChip } from '@/components/common';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable } from '@/components/tables/DataTable';
import { ReceiptPreview } from '@/components/receipt';
import { useAuthedObjectUrl, useDebounced, useLocalStorage, useNotify } from '@/hooks';
import { useDeleteReceiptMutation, useReceiptsQuery } from '@/features/claims/api';
import { color } from '@/theme/tokens';
import { ago, bytes, date, money } from '@/utils/format';
import { downloadFile } from '@/utils/files';
import type { Receipt } from '@/types/api';

const STATUS_FILTERS = [
  { value: '', label: 'All receipts' },
  { value: 'unsubmitted', label: 'Not claimed yet' },
  { value: 'claimed', label: 'Linked to a claim' },
  { value: 'processing', label: 'Processing' },
  { value: 'needs_manual', label: 'Needs manual entry' },
];

function Thumb({ r }: { r: Receipt }) {
  const isImage = r.mimeType.startsWith('image/') && r.mimeType !== 'image/heic';
  const { src } = useAuthedObjectUrl(isImage ? `/api/receipts/${r.id}/file` : null);
  return (
    <Box sx={{ height: 150, bgcolor: '#EFEFEA', display: 'grid', placeItems: 'center', overflow: 'hidden', borderBottom: `1px solid ${color.border}` }}>
      {isImage ? (
        src ? <Box component="img" src={src} alt="" loading="lazy" sx={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top' }} /> : <Skeleton variant="rectangular" width="100%" height="100%" />
      ) : (
        <Stack alignItems="center" spacing={0.5} sx={{ color: color.textSecondary }}>
          <PictureAsPdfOutlined />
          <Typography variant="caption">{r.mimeType.includes('pdf') ? 'PDF' : 'HEIC'}</Typography>
        </Stack>
      )}
    </Box>
  );
}

function ReceiptStatusTag({ r }: { r: Receipt }) {
  if (r.claim) return <StatusChip status={r.claim.status} />;
  if (['READY'].includes(r.status)) return <Chip size="small" label="Not claimed" sx={{ bgcolor: color.accentSoft, color: '#9C5640' }} />;
  if (['NEEDS_MANUAL', 'FAILED'].includes(r.status)) return <Chip size="small" label={RECEIPT_STAGE_LABELS[r.status]} sx={{ bgcolor: color.warningSoft, color: '#9A6A1C' }} />;
  return <Chip size="small" label="Processing" sx={{ bgcolor: color.slateSoft, color: color.slate }} />;
}

export default function VaultPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const notify = useNotify();
  const [view, setView] = useLocalStorage<'grid' | 'table'>('rf.vaultView', 'grid');
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ sort?: string; dir?: 'asc' | 'desc' }>({ sort: 'createdAt', dir: 'desc' });
  const [selected, setSelected] = useState<Receipt | null>(null);
  const [toDelete, setToDelete] = useState<Receipt | null>(null);
  const [del, { isLoading: deleting }] = useDeleteReceiptMutation();
  const status = params.get('status') ?? '';
  const category = params.get('category') ?? '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const minAmount = params.get('min') ?? '';
  const maxAmount = params.get('max') ?? '';
  const duplicates = params.get('duplicates') === '1';
  const pageSize = 24;
  const { data, isLoading, error, refetch } = useReceiptsQuery({ page, pageSize, q: dq, status, category, from, to, minAmount, maxAmount, duplicates: duplicates ? '1' : undefined, ...sort });

  const setParam = (k: string, v: string) => {
    const n = new URLSearchParams(params);
    if (v) n.set(k, v);
    else n.delete(k);
    setParams(n, { replace: true });
    setPage(1);
  };

  const open = (r: Receipt) => {
    if (!r.claim && ['READY', 'NEEDS_MANUAL', 'FAILED'].includes(r.status)) navigate(`/app/capture/${r.id}`);
    else setSelected(r);
  };

  const columns = useMemo<ColumnDef<Receipt, unknown>[]>(
    () => [
      { id: 'merchant', header: 'Merchant', meta: { sortKey: 'merchant' }, cell: ({ row }) => <Box><Typography variant="body2" sx={{ fontWeight: 600 }}>{row.original.merchant ?? 'Unknown merchant'}</Typography><Typography variant="caption">{row.original.originalName}</Typography></Box> },
      { id: 'date', header: 'Receipt date', meta: { sortKey: 'date' }, cell: ({ row }) => <Typography variant="body2">{date(row.original.receiptDate)}</Typography> },
      { id: 'cat', header: 'Category', cell: ({ row }) => <Typography variant="body2">{DEFAULT_CATEGORIES.find((c) => c.code === row.original.categoryCode)?.name ?? '—'}</Typography> },
      { id: 'status', header: 'Status', cell: ({ row }) => <ReceiptStatusTag r={row.original} /> },
      { id: 'dup', header: '', cell: ({ row }) => (row.original.duplicateMatches.length ? <Chip size="small" label="Possible duplicate" sx={{ bgcolor: color.warningSoft, color: '#9A6A1C' }} /> : null) },
      { id: 'uploaded', header: 'Uploaded', meta: { sortKey: 'createdAt' }, cell: ({ row }) => <Typography variant="body2">{ago(row.original.createdAt)}</Typography> },
      { id: 'amount', header: 'Amount', meta: { sortKey: 'amount', align: 'right' }, cell: ({ row }) => <Typography variant="body2" className="tabular" sx={{ fontWeight: 700 }}>{money(row.original.totalAmount)}</Typography> },
    ],
    [],
  );

  return (
    <>
      <PageHeader
        title="Receipt vault"
        subtitle="Every receipt you’ve uploaded, stored privately. Search, download originals and turn unclaimed receipts into claims."
        crumbs={[{ label: 'Dashboard', to: '/app' }, { label: 'Receipt vault' }]}
        actions={
          <>
            <ToggleButtonGroup size="small" exclusive value={view} onChange={(_e, v) => v && setView(v)} aria-label="View">
              <ToggleButton value="grid" aria-label="Gallery view"><GridViewRounded fontSize="small" /></ToggleButton>
              <ToggleButton value="table" aria-label="Table view"><ViewListRounded fontSize="small" /></ToggleButton>
            </ToggleButtonGroup>
            <Button variant="contained" component={RouterLink} to="/app/capture">Upload</Button>
          </>
        }
      />
      {!!data?.unsubmitted && status !== 'unsubmitted' && (
        <Card sx={{ mb: 2, bgcolor: color.ivory }}>
          <CardActionArea onClick={() => setParam('status', 'unsubmitted')} sx={{ px: 2, py: 1.5 }}>
            <Typography variant="body2">
              <strong>{data.unsubmitted} receipt{data.unsubmitted > 1 ? 's' : ''} not claimed yet.</strong> Show them →
            </Typography>
          </CardActionArea>
        </Card>
      )}
      <Card sx={{ p: 1.5, mb: 2 }}>
        <Grid container spacing={1.5}>
          <Grid size={{ xs: 12, md: 4 }}>
            <TextField value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Merchant, file name or invoice no." slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> } }} />
          </Grid>
          <Grid size={{ xs: 6, md: 2 }}>
            <TextField select label="Status" value={status} onChange={(e) => setParam('status', e.target.value)}>
              {STATUS_FILTERS.map((s) => <MenuItem key={s.value} value={s.value}>{s.label}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 6, md: 2 }}>
            <TextField select label="Category" value={category} onChange={(e) => setParam('category', e.target.value)}>
              <MenuItem value="">All</MenuItem>
              {DEFAULT_CATEGORIES.map((c) => <MenuItem key={c.code} value={c.code}>{c.name}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 6, md: 2 }}>
            <TextField type="date" label="From" value={from} onChange={(e) => setParam('from', e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          </Grid>
          <Grid size={{ xs: 6, md: 2 }}>
            <TextField type="date" label="To" value={to} onChange={(e) => setParam('to', e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          </Grid>
          <Grid size={{ xs: 6, md: 2 }}>
            <TextField label="Min ₹" type="number" value={minAmount} onChange={(e) => setParam('min', e.target.value)} />
          </Grid>
          <Grid size={{ xs: 6, md: 2 }}>
            <TextField label="Max ₹" type="number" value={maxAmount} onChange={(e) => setParam('max', e.target.value)} />
          </Grid>
          <Grid size={{ xs: 12, md: 'grow' }}>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ height: '100%' }}>
              <Chip label="Possible duplicates" clickable onClick={() => setParam('duplicates', duplicates ? '' : '1')} variant={duplicates ? 'filled' : 'outlined'} color={duplicates ? 'warning' : 'default'} />
              {view === 'grid' && (
                <TextField select size="small" value={`${sort.sort}:${sort.dir}`} onChange={(e) => { const [s, d] = e.target.value.split(':'); setSort({ sort: s, dir: d as 'asc' | 'desc' }); }} sx={{ width: 190 }} aria-label="Sort">
                  <MenuItem value="createdAt:desc">Newest uploads</MenuItem>
                  <MenuItem value="date:desc">Receipt date</MenuItem>
                  <MenuItem value="amount:desc">Highest amount</MenuItem>
                  <MenuItem value="merchant:asc">Merchant A–Z</MenuItem>
                </TextField>
              )}
            </Stack>
          </Grid>
        </Grid>
      </Card>

      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : view === 'table' ? (
        <DataTable columns={columns} data={data?.items ?? []} loading={isLoading} total={data?.total} page={page} pageSize={pageSize} onPageChange={setPage} sort={sort} onSortChange={setSort} onRowClick={open} getRowId={(r) => r.id} empty={<EmptyState title="No receipts found" body="Upload receipts and they’ll appear here." />} />
      ) : isLoading ? (
        <Grid container spacing={2}>
          {Array.from({ length: 8 }).map((_, i) => (
            <Grid key={i} size={{ xs: 6, sm: 4, lg: 3 }}>
              <Skeleton variant="rounded" height={230} />
            </Grid>
          ))}
        </Grid>
      ) : !data?.items.length ? (
        <Card>
          <EmptyState title="No receipts found" body={q || status || category ? 'Try changing your filters.' : 'Upload receipts and they’ll be stored here securely.'} action={<Button variant="contained" component={RouterLink} to="/app/capture">Upload a receipt</Button>} />
        </Card>
      ) : (
        <>
          <Grid container spacing={2}>
            {data.items.map((r) => (
              <Grid key={r.id} size={{ xs: 6, sm: 4, lg: 3 }}>
                <Card sx={{ height: '100%', transition: 'border-color 120ms', '&:hover': { borderColor: color.borderStrong } }}>
                  <CardActionArea onClick={() => open(r)} sx={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'stretch' }}>
                    <Thumb r={r} />
                    <Box sx={{ p: 1.5, flex: 1 }}>
                      <Stack direction="row" justifyContent="space-between" spacing={1}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>{r.merchant ?? 'Unknown merchant'}</Typography>
                        <Typography variant="body2" className="tabular" sx={{ fontWeight: 700, flexShrink: 0 }}>{r.totalAmount ? money(r.totalAmount) : '—'}</Typography>
                      </Stack>
                      <Typography variant="caption" component="div" sx={{ mb: 1 }}>{r.receiptDate ? date(r.receiptDate) : ago(r.createdAt)}</Typography>
                      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                        <ReceiptStatusTag r={r} />
                        {r.duplicateMatches.length > 0 && <Chip size="small" label="Duplicate?" sx={{ bgcolor: color.warningSoft, color: '#9A6A1C' }} />}
                      </Stack>
                    </Box>
                  </CardActionArea>
                </Card>
              </Grid>
            ))}
          </Grid>
          {data.total > pageSize && (
            <Stack alignItems="center" sx={{ mt: 3 }}>
              <Pagination count={Math.ceil(data.total / pageSize)} page={page} onChange={(_e, p) => setPage(p)} shape="rounded" />
            </Stack>
          )}
        </>
      )}

      <Dialog open={!!selected} onClose={() => setSelected(null)} maxWidth="md" fullWidth>
        {selected && (
          <>
            <DialogTitle>{selected.merchant ?? selected.originalName}</DialogTitle>
            <DialogContent>
              <Grid container spacing={2.5}>
                <Grid size={{ xs: 12, md: 7 }}>
                  <ReceiptPreview receiptId={selected.id} mimeType={selected.mimeType} height={440} />
                </Grid>
                <Grid size={{ xs: 12, md: 5 }}>
                  <Stack spacing={1.75}>
                    <KeyValue label="Amount" value={money(selected.totalAmount)} />
                    <KeyValue label="Receipt date" value={date(selected.receiptDate)} />
                    <KeyValue label="Invoice no." value={selected.invoiceNumber} />
                    <KeyValue label="Category" value={DEFAULT_CATEGORIES.find((c) => c.code === selected.categoryCode)?.name} />
                    <KeyValue label="File" value={`${selected.originalName} · ${bytes(selected.sizeBytes)}`} />
                    <KeyValue label="Read with" value={selected.ocrEngine ?? '—'} />
                    <KeyValue label="Malware scan" value={selected.scanStatus === 'NOT_SCANNED' ? 'No scanner configured' : selected.scanStatus.toLowerCase()} />
                    <KeyValue label="Claim" value={selected.claim ? <RouterLink to={`/app/claims/${selected.claim.id}`}>{selected.claim.number} · {CLAIM_STATUS_LABELS[selected.claim.status]}</RouterLink> : 'Not claimed'} />
                  </Stack>
                </Grid>
              </Grid>
            </DialogContent>
            <DialogActions>
              {(!selected.claim || selected.claim.status === 'DRAFT') && (
                <Button color="error" onClick={() => { setToDelete(selected); setSelected(null); }}>Delete</Button>
              )}
              <Box sx={{ flex: 1 }} />
              <Button variant="outlined" onClick={() => downloadFile(`/api/receipts/${selected.id}/file?download=1`, selected.originalName).catch((e: Error) => notify.error(e.message))}>Download original</Button>
              {selected.claim ? (
                <Button variant="contained" component={RouterLink} to={`/app/claims/${selected.claim.id}`}>Open claim</Button>
              ) : (
                <Button variant="contained" component={RouterLink} to={`/app/capture/${selected.id}`}>Create claim</Button>
              )}
            </DialogActions>
          </>
        )}
      </Dialog>
      <ConfirmDialog
        open={!!toDelete}
        title="Delete this receipt?"
        body="It will be removed from your vault. Receipts attached to submitted claims are kept for audit and can’t be deleted."
        confirmLabel="Delete"
        tone="error"
        loading={deleting}
        onClose={() => setToDelete(null)}
        onConfirm={async () => {
          try {
            await del(toDelete!.id).unwrap();
            notify.success('Receipt deleted');
            setToDelete(null);
          } catch (e) {
            notify.error(e);
          }
        }}
      />
    </>
  );
}

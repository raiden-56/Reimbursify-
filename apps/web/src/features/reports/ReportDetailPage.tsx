import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, Grid, List, ListItemButton, ListItemIcon, ListItemText, Stack, Typography } from '@mui/material';
import type { ColumnDef } from '@tanstack/react-table';
import { EmptyState, ErrorState, PageHeader, PageLoader, StatCard, StatusChip } from '@/components/common';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable } from '@/components/tables/DataTable';
import { ClaimCard, ClaimRowTitle } from '@/components/claims';
import { useNotify } from '@/hooks';
import { useDeleteReportMutation, useReportQuery, useSubmitReportMutation, useUpdateReportMutation } from '@/features/workspace/api';
import { useClaimsQuery } from '@/features/claims/api';
import { date, money } from '@/utils/format';
import type { ClaimSummary } from '@/types/api';

export default function ReportDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const notify = useNotify();
  const { data: r, isLoading, error, refetch } = useReportQuery(id);
  const [update, { isLoading: updating }] = useUpdateReportMutation();
  const [submitAll, { isLoading: submitting, data: submitResult }] = useSubmitReportMutation();
  const [del, { isLoading: deleting }] = useDeleteReportMutation();
  const [adding, setAdding] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const { data: candidates } = useClaimsQuery({ pageSize: 100, sort: 'expenseDate', dir: 'desc' }, { skip: !adding });

  const columns = useMemo<ColumnDef<ClaimSummary, unknown>[]>(
    () => [
      { id: 't', header: 'Claim', cell: ({ row }) => <ClaimRowTitle claim={row.original} /> },
      { id: 'd', header: 'Date', cell: ({ row }) => date(row.original.expenseDate) },
      { id: 's', header: 'Status', cell: ({ row }) => <StatusChip status={row.original.status} partial={row.original.isPartial} /> },
      { id: 'a', header: 'Amount', meta: { align: 'right' }, cell: ({ row }) => <Typography variant="body2" className="tabular" sx={{ fontWeight: 700 }}>{money(row.original.amount)}</Typography> },
      {
        id: 'x',
        header: '',
        meta: { align: 'right', width: 90 },
        cell: ({ row }) => (
          <Button size="small" onClick={(e) => { e.stopPropagation(); update({ id, removeClaimIds: [row.original.id] }).unwrap().then(() => notify.success('Removed from report')).catch((er) => notify.error(er)); }}>
            Remove
          </Button>
        ),
      },
    ],
    [id, update, notify],
  );

  if (isLoading) return <PageLoader />;
  if (error || !r) return <ErrorState error={error} onRetry={refetch} />;
  const total = r.claims.reduce((s, c) => s + c.amount, 0);
  const approved = r.claims.reduce((s, c) => s + (c.approvedAmount ?? 0), 0);
  const paid = r.claims.reduce((s, c) => s + (c.paidAmount ?? 0), 0);
  const drafts = r.claims.filter((c) => c.status === 'DRAFT').length;
  const available = (candidates?.items ?? []).filter((c) => c.reportId !== r.id);

  return (
    <>
      <PageHeader
        title={r.title}
        subtitle={r.description ?? undefined}
        crumbs={[{ label: 'Expense reports', to: '/app/reports' }, { label: r.title }]}
        actions={
          <>
            <Button variant="outlined" color="error" onClick={() => setConfirmDelete(true)}>Delete report</Button>
            <Button variant="outlined" onClick={() => { setPicked([]); setAdding(true); }}>Add claims</Button>
            <Button variant="contained" disabled={!drafts || submitting} onClick={() => submitAll(r.id).unwrap().then((res) => notify.success(`${res.results.filter((x) => x.ok).length} of ${res.results.length} drafts submitted`)).catch((e) => notify.error(e))}>
              Submit {drafts || ''} draft{drafts === 1 ? '' : 's'}
            </Button>
          </>
        }
      />
      {submitResult?.results.some((x) => !x.ok) && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {submitResult.results.filter((x) => !x.ok).map((x) => <Typography key={x.id} variant="body2">{x.title}: {x.error}</Typography>)}
        </Alert>
      )}
      <Grid container spacing={2} sx={{ mb: 2.5 }}>
        <Grid size={{ xs: 6, md: 3 }}><StatCard label="Total claimed" value={total} /></Grid>
        <Grid size={{ xs: 6, md: 3 }}><StatCard label="Approved" value={approved} tone="success" /></Grid>
        <Grid size={{ xs: 6, md: 3 }}><StatCard label="Reimbursed" value={paid} tone="success" /></Grid>
        <Grid size={{ xs: 6, md: 3 }}><StatCard label="Claims" value={r.claims.length} isMoney={false} hint={`${drafts} draft${drafts === 1 ? '' : 's'}`} tone="accent" /></Grid>
      </Grid>
      <DataTable columns={columns} data={r.claims} onRowClick={(c) => navigate(`/app/claims/${c.id}`)} getRowId={(c) => c.id} mobileCard={(c) => <ClaimCard claim={c} />} empty={<EmptyState title="No claims in this report" body="Add existing claims, or choose this report when creating a new claim." action={<Button variant="contained" onClick={() => setAdding(true)}>Add claims</Button>} />} />

      <Dialog open={adding} onClose={() => setAdding(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Add claims to “{r.title}”</DialogTitle>
        <DialogContent>
          {available.length === 0 ? (
            <Typography color="text.secondary">No other claims available.</Typography>
          ) : (
            <List dense sx={{ maxHeight: 420, overflowY: 'auto' }}>
              {available.map((c) => (
                <ListItemButton key={c.id} onClick={() => setPicked((p) => (p.includes(c.id) ? p.filter((x) => x !== c.id) : [...p, c.id]))}>
                  <ListItemIcon><Checkbox edge="start" checked={picked.includes(c.id)} tabIndex={-1} /></ListItemIcon>
                  <ListItemText primary={c.title} secondary={`${c.number} · ${date(c.expenseDate)} · ${money(c.amount)}${c.report ? ` · in ${c.report.title}` : ''}`} />
                </ListItemButton>
              ))}
            </List>
          )}
        </DialogContent>
        <DialogActions>
          <Box sx={{ flex: 1 }}><Typography variant="body2" color="text.secondary">{picked.length} selected</Typography></Box>
          <Button variant="outlined" onClick={() => setAdding(false)}>Cancel</Button>
          <Button variant="contained" disabled={!picked.length || updating} onClick={() => update({ id: r.id, addClaimIds: picked }).unwrap().then(() => { notify.success('Claims added'); setAdding(false); }).catch((e) => notify.error(e))}>Add</Button>
        </DialogActions>
      </Dialog>
      <ConfirmDialog open={confirmDelete} title="Delete this report?" body="The claims stay as they are — they’re just no longer grouped." confirmLabel="Delete report" tone="error" loading={deleting} onClose={() => setConfirmDelete(false)} onConfirm={() => del(r.id).unwrap().then(() => { notify.success('Report deleted'); navigate('/app/reports'); }).catch((e) => notify.error(e))} />
      <Stack sx={{ mt: 2 }} />
    </>
  );
}

import { useEffect, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Box, Button, Card, Dialog, DialogActions, DialogContent, DialogTitle, Grid, InputAdornment, MenuItem, Stack, TextField, Typography } from '@mui/material';
import SearchRounded from '@mui/icons-material/SearchRounded';
import FileDownloadOutlined from '@mui/icons-material/FileDownloadOutlined';
import { EmptyState, ErrorState, KeyValue, PageHeader } from '@/components/common';
import { DataTable } from '@/components/tables/DataTable';
import { useDebounced, useNotify } from '@/hooks';
import { color } from '@/theme/tokens';
import { dateTime } from '@/utils/format';
import { downloadFile } from '@/utils/files';
import { useAuditLogQuery, type AuditEntry } from './api';

const ENTITY_TYPES = ['Claim', 'Receipt', 'Payment', 'User', 'OrganizationMember', 'Invitation', 'Organization', 'Department', 'Team', 'ExpenseCategory', 'ReimbursementPolicy', 'PolicyRule', 'ApprovalWorkflow', 'Delegation', 'Integration', 'Export'];

const mono = { fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: '0.78rem' };

export default function AuditLogPage() {
  const [q, setQ] = useState('');
  const [entityType, setEntityType] = useState('');
  const [from, setFrom] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [open, setOpen] = useState<AuditEntry | null>(null);
  const [exporting, setExporting] = useState(false);
  const notify = useNotify();
  const dq = useDebounced(q);
  const { data, isFetching, error, refetch } = useAuditLogQuery({ page, pageSize, q: dq, entityType, from });
  useEffect(() => setPage(1), [dq, entityType, from]);

  const columns = useMemo<ColumnDef<AuditEntry, unknown>[]>(
    () => [
      { id: 'time', header: 'Time', cell: ({ row }) => <Typography variant="body2" sx={{ whiteSpace: 'nowrap' }}>{dateTime(row.original.createdAt)}</Typography> },
      { id: 'actor', header: 'Actor', cell: ({ row }) => row.original.actorEmail ?? 'System' },
      { id: 'action', header: 'Action', cell: ({ row }) => <Box component="span" sx={mono}>{row.original.action}</Box> },
      {
        id: 'entity',
        header: 'Entity',
        cell: ({ row }) => (
          <Box>
            <Typography variant="body2">{row.original.entityType}</Typography>
            {row.original.entityId && <Typography variant="caption" sx={mono}>{row.original.entityId}</Typography>}
          </Box>
        ),
      },
      { id: 'ip', header: 'IP', cell: ({ row }) => <Box component="span" sx={mono}>{row.original.ip ?? '—'}</Box> },
    ],
    [],
  );

  const exportCsv = async () => {
    setExporting(true);
    try {
      await downloadFile(`/api/exports/audit?format=csv${from ? `&from=${from}` : ''}`, 'audit.csv');
      notify.success('Audit log exported');
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <Box>
      <PageHeader
        title="Audit log"
        subtitle="Every sign-in, approval, payment, policy change and export, with who did it and from where."
        crumbs={[{ label: 'Organization', to: '/app/org' }, { label: 'Audit log' }]}
        actions={
          <Button variant="outlined" startIcon={<FileDownloadOutlined />} onClick={exportCsv} disabled={exporting}>
            {exporting ? 'Exporting…' : 'Export CSV'}
          </Button>
        }
      />
      <Card sx={{ p: 1.5, mb: 2 }}>
        <Grid container spacing={1.5}>
          <Grid size={{ xs: 12, md: 5 }}>
            <TextField
              placeholder="Search action, email or ID"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              inputProps={{ 'aria-label': 'Search audit log' }}
              slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> } }}
            />
          </Grid>
          <Grid size={{ xs: 6, md: 4 }}>
            <TextField select label="Entity" value={entityType} onChange={(e) => setEntityType(e.target.value)}>
              <MenuItem value="">All entities</MenuItem>
              {ENTITY_TYPES.map((t) => (
                <MenuItem key={t} value={t}>
                  {t}
                </MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid size={{ xs: 6, md: 3 }}>
            <TextField type="date" label="From" value={from} onChange={(e) => setFrom(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          </Grid>
        </Grid>
      </Card>
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          data={data?.items ?? []}
          loading={isFetching && !data}
          total={data?.total}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(s) => {
            setPageSize(s);
            setPage(1);
          }}
          getRowId={(r) => r.id}
          onRowClick={setOpen}
          dense
          empty={<EmptyState compact title="No audit entries match" />}
          mobileCard={(r) => (
            <Card sx={{ p: 1.5 }}>
              <Typography variant="body2" sx={{ ...mono, fontWeight: 600 }}>
                {r.action}
              </Typography>
              <Typography variant="caption" component="div">
                {r.actorEmail ?? 'System'} · {dateTime(r.createdAt)}
              </Typography>
            </Card>
          )}
        />
      )}
      <Dialog open={!!open} onClose={() => setOpen(null)} maxWidth="sm" fullWidth>
        {open && (
          <>
            <DialogTitle sx={mono}>{open.action}</DialogTitle>
            <DialogContent>
              <Grid container spacing={2} sx={{ mb: 2 }}>
                <Grid size={6}>
                  <KeyValue label="When" value={dateTime(open.createdAt)} />
                </Grid>
                <Grid size={6}>
                  <KeyValue label="Actor" value={open.actorEmail ?? 'System'} />
                </Grid>
                <Grid size={6}>
                  <KeyValue label="Entity" value={open.entityType} />
                </Grid>
                <Grid size={6}>
                  <KeyValue label="Entity ID" value={open.entityId} mono />
                </Grid>
                <Grid size={6}>
                  <KeyValue label="IP address" value={open.ip} mono />
                </Grid>
                <Grid size={12}>
                  <KeyValue label="Device" value={open.userAgent} />
                </Grid>
              </Grid>
              <Typography variant="caption" component="div" sx={{ mb: 0.5 }}>
                Details
              </Typography>
              <Box component="pre" sx={{ ...mono, m: 0, p: 1.5, bgcolor: color.surfaceMuted, border: `1px solid ${color.border}`, borderRadius: 1.5, overflowX: 'auto', maxHeight: 320, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {open.data ? JSON.stringify(open.data, null, 2) : 'No additional data'}
              </Box>
            </DialogContent>
            <DialogActions>
              <Stack direction="row" sx={{ flex: 1 }} />
              <Button variant="contained" onClick={() => setOpen(null)}>
                Close
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </Box>
  );
}

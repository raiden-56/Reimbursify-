import { useState } from 'react';
import { Box, Button, Card, CardContent, Grid, Stack, TextField, Typography } from '@mui/material';
import FileDownloadOutlined from '@mui/icons-material/FileDownloadOutlined';
import { PageHeader } from '@/components/common';
import { useNotify, useSession } from '@/hooks';
import { color } from '@/theme/tokens';
import { downloadFile } from '@/utils/files';

interface ReportDef {
  id: string;
  title: string;
  description: string;
  requires?: 'finance:reports' | 'audit:view' | 'team:view';
  dateLabel?: string;
}

const REPORTS: ReportDef[] = [
  { id: 'my-claims', title: 'My claims', description: 'Your own submitted claims with amounts, status and payment dates.' },
  { id: 'team-claims', title: 'Team claims', description: 'Claims from everyone in your reporting line.', requires: 'team:view' },
  { id: 'all-claims', title: 'All claims', description: 'Every submitted claim in the organization — the base for accounting exports.', requires: 'finance:reports' },
  { id: 'pending', title: 'Pending reimbursements', description: 'Claims still owed: under approval, verification, ready to pay, processing or failed.', requires: 'finance:reports' },
  { id: 'rejected', title: 'Rejected claims', description: 'Rejected claims with reasons, for policy reviews.', requires: 'finance:reports' },
  { id: 'department', title: 'Department-wise expenses', description: 'Totals by department plus the underlying claims (Excel has both sheets).', requires: 'finance:reports' },
  { id: 'reconciliation', title: 'Finance reconciliation', description: 'Payments with UTR references and reconciliation status, one row per claim.', requires: 'finance:reports', dateLabel: 'Paid between' },
  { id: 'audit', title: 'Audit report', description: 'Every recorded action in the organization (uses the start date only).', requires: 'audit:view' },
];

function ReportCard({ r }: { r: ReportDef }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const notify = useNotify();
  const invalid = !!from && !!to && to < from;
  const go = async (format: 'csv' | 'xlsx') => {
    setBusy(format);
    try {
      const params = new URLSearchParams({ format });
      if (from) params.set('from', from);
      if (to && r.id !== 'audit') params.set('to', to);
      await downloadFile(`/api/exports/${r.id}?${params}`, `${r.id}.${format}`);
      notify.success(`${r.title} downloaded`);
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card sx={{ height: '100%' }}>
      <CardContent sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
        <Typography variant="h6">{r.title}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 2, flex: 1 }}>
          {r.description}
        </Typography>
        <Typography variant="caption" sx={{ mb: 0.75 }}>
          {r.dateLabel ?? 'Expense date between'} (optional)
        </Typography>
        <Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
          <TextField type="date" size="small" label="From" value={from} onChange={(e) => setFrom(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          {r.id !== 'audit' && <TextField type="date" size="small" label="To" value={to} onChange={(e) => setTo(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} error={invalid} helperText={invalid ? 'Before start' : undefined} />}
        </Stack>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" size="small" startIcon={<FileDownloadOutlined />} disabled={!!busy || invalid} onClick={() => go('csv')}>
            {busy === 'csv' ? 'Preparing…' : 'CSV'}
          </Button>
          <Button variant="contained" size="small" startIcon={<FileDownloadOutlined />} disabled={!!busy || invalid} onClick={() => go('xlsx')}>
            {busy === 'xlsx' ? 'Preparing…' : 'Excel'}
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}

export default function ExportCenterPage() {
  const { org } = useSession();
  const perms = org?.permissions ?? [];
  const visible = REPORTS.filter((r) => !r.requires || perms.includes(r.requires));
  return (
    <>
      <PageHeader title="Reports and exports" subtitle="Download reports for accounting, audits and reviews. Every export only includes data you’re allowed to see, and each download is recorded in the audit log." crumbs={[{ label: 'Finance', to: '/app/finance' }, { label: 'Reports & exports' }]} />
      <Grid container spacing={2}>
        {visible.map((r) => (
          <Grid key={r.id} size={{ xs: 12, sm: 6, lg: 4 }}>
            <ReportCard r={r} />
          </Grid>
        ))}
      </Grid>
      <Box sx={{ mt: 3, p: 2, borderRadius: 2, bgcolor: color.surfaceMuted, border: `1px solid ${color.border}` }}>
        <Typography variant="subtitle2">Using these with Tally or Zoho Books</Typography>
        <Typography variant="body2" color="text.secondary">
          The “All claims” and “Reconciliation” Excel files use one row per claim with INR amounts, invoice numbers and supplier GSTINs, ready to map into your accounting import template. Tax values are informational and are not used to decide eligibility.
        </Typography>
      </Box>
    </>
  );
}

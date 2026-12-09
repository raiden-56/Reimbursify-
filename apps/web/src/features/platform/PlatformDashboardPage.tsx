import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Grid, Stack, Typography } from '@mui/material';
import { ErrorState, FadeIn, KeyValue, PageHeader, PageLoader, SectionCard, StatCard } from '@/components/common';
import { DonutChart } from '@/components/charts';
import { color } from '@/theme/tokens';
import { RECEIPT_STAGE_LABELS, type ReceiptStatus } from '@reimbursify/shared';
import { useAiUsageQuery, usePlatformOverviewQuery, useSystemHealthQuery } from './api';

export default function PlatformDashboardPage() {
  const { data, isLoading, error, refetch } = usePlatformOverviewQuery();
  const { data: health } = useSystemHealthQuery();
  const { data: ai } = useAiUsageQuery({ days: 30 });
  if (isLoading) return <PageLoader />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;

  const tiles = [
    <StatCard key="o" label="Organizations" value={data.organizations} isMoney={false} to="/app/platform/organizations" />,
    <StatCard key="u" label="Users" value={data.users} isMoney={false} to="/app/platform/users" />,
    <StatCard key="c" label="Submitted claims" value={data.claims} isMoney={false} hint="All time, all organizations" />,
    <StatCard key="p" label="Reimbursements paid" value={data.totalPaid} tone="success" hint="Recorded by finance teams" />,
  ];

  return (
    <Box>
      <PageHeader title="Global dashboard" subtitle="Platform-wide health, usage and support at a glance." crumbs={[{ label: 'Platform' }, { label: 'Dashboard' }]} />
      <Grid container spacing={2} sx={{ mb: 2 }}>
        {tiles.map((t, i) => (
          <Grid key={i} size={{ xs: 12, sm: 6, lg: 3 }}>
            <FadeIn delay={i * 0.05}>{t}</FadeIn>
          </Grid>
        ))}
      </Grid>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 6, lg: 4 }}>
          <SectionCard title="System" action={<Button size="small" component={RouterLink} to="/app/platform/health">Details</Button>}>
            {health ? (
              <Stack spacing={1.5}>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: health.status === 'healthy' ? color.success : color.warning }} />
                  <Typography variant="subtitle2">{health.status === 'healthy' ? 'All systems healthy' : 'Degraded — needs attention'}</Typography>
                </Stack>
                <Grid container spacing={1.5}>
                  <Grid size={6}>
                    <KeyValue label="Database latency" value={`${health.database.latencyMs} ms`} />
                  </Grid>
                  <Grid size={6}>
                    <KeyValue label="Stuck receipts" value={health.queue.stuckReceipts} />
                  </Grid>
                  <Grid size={6}>
                    <KeyValue label="Failed receipts (24h)" value={health.queue.failedLast24h} />
                  </Grid>
                  <Grid size={6}>
                    <KeyValue label="Open support tickets" value={data.openTickets} />
                  </Grid>
                </Grid>
              </Stack>
            ) : (
              <Typography variant="body2" color="text.secondary">Checking…</Typography>
            )}
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, md: 6, lg: 4 }}>
          <SectionCard title="Receipt processing" subtitle="Last 30 days">
            {data.receiptsByStatus.length === 0 ? (
              <Typography variant="body2" color="text.secondary">No receipts uploaded in the last 30 days.</Typography>
            ) : (
              <DonutChart valueFormat="count" height={150} centerLabel="receipts" data={data.receiptsByStatus.map((r) => ({ name: RECEIPT_STAGE_LABELS[r.status as ReceiptStatus] ?? r.status, value: r.count }))} />
            )}
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, lg: 4 }}>
          <SectionCard title="AI and OCR" subtitle="Last 30 days" action={<Button size="small" component={RouterLink} to="/app/platform/ai">Details</Button>}>
            <Grid container spacing={1.5}>
              <Grid size={6}>
                <KeyValue label="Calls" value={data.aiCalls30d.toLocaleString('en-IN')} />
              </Grid>
              <Grid size={6}>
                <KeyValue label="Average duration" value={`${data.aiAvgMs.toLocaleString('en-IN')} ms`} />
              </Grid>
              <Grid size={6}>
                <KeyValue label="OCR provider" value={ai?.config.ocrProvider ?? '—'} />
              </Grid>
              <Grid size={6}>
                <KeyValue label="AI provider" value={ai ? (ai.config.aiConfigured ? `${ai.config.aiProvider} · ${ai.config.model}` : 'Not configured (rules-based parsing)') : '—'} />
              </Grid>
            </Grid>
          </SectionCard>
        </Grid>
      </Grid>
    </Box>
  );
}

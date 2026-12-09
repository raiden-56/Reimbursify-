import { Box, Grid, Typography } from '@mui/material';
import { RECEIPT_STAGE_LABELS, type ReceiptStatus } from '@reimbursify/shared';
import { EmptyState, ErrorState, FadeIn, PageHeader, PageLoader, SectionCard, StatCard } from '@/components/common';
import { BarList, DonutChart } from '@/components/charts';
import { monthName } from '@/utils/format';
import { usePlatformOverviewQuery } from './api';

export default function PlatformAnalyticsPage() {
  const { data, isLoading, error, refetch } = usePlatformOverviewQuery();
  if (isLoading) return <PageLoader />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;
  const completed = data.receiptsByStatus.filter((r) => r.status === 'READY').reduce((s, r) => s + r.count, 0);
  const total = data.receiptsByStatus.reduce((s, r) => s + r.count, 0);

  return (
    <Box>
      <PageHeader title="Platform analytics" subtitle="Growth and processing across all organizations." crumbs={[{ label: 'Platform', to: '/app/platform' }, { label: 'Analytics' }]} />
      <Grid container spacing={2} sx={{ mb: 2 }}>
        {[
          <StatCard key="o" label="Organizations" value={data.organizations} isMoney={false} />,
          <StatCard key="u" label="Users" value={data.users} isMoney={false} />,
          <StatCard key="c" label="Claims submitted" value={data.claims} isMoney={false} />,
          <StatCard key="p" label="Total paid out" value={data.totalPaid} tone="success" />,
        ].map((c, i) => (
          <Grid key={i} size={{ xs: 12, sm: 6, lg: 3 }}>
            <FadeIn delay={i * 0.05}>{c}</FadeIn>
          </Grid>
        ))}
      </Grid>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 6 }}>
          <SectionCard title="New users" subtitle="Sign-ups per month, last 6 months">
            {data.signups.length === 0 ? <EmptyState compact title="No sign-ups in this period" /> : <BarList format="count" data={data.signups.map((s) => ({ name: monthName(s.month), value: s.count }))} />}
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <SectionCard title="Receipts by outcome" subtitle="Last 30 days">
            {total === 0 ? (
              <EmptyState compact title="No receipts in the last 30 days" />
            ) : (
              <>
                <DonutChart valueFormat="count" centerLabel="receipts" data={data.receiptsByStatus.map((r) => ({ name: RECEIPT_STAGE_LABELS[r.status as ReceiptStatus] ?? r.status, value: r.count }))} />
                <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                  {Math.round((completed / total) * 100)}% of receipts were read automatically and ready for review. The rest needed manual entry, failed, or are still processing.
                </Typography>
              </>
            )}
          </SectionCard>
        </Grid>
      </Grid>
    </Box>
  );
}

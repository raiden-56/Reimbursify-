import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Grid, Stack, Typography } from '@mui/material';
import ArrowForwardRounded from '@mui/icons-material/ArrowForwardRounded';
import { DemoNotice, EmptyState, ErrorState, FadeIn, PageHeader, PageLoader, SectionCard, StatCard } from '@/components/common';
import { TrendChart, UsageMeter } from '@/components/charts';
import { useSession } from '@/hooks';
import { color } from '@/theme/tokens';
import { money } from '@/utils/format';
import { useFinanceDashboardQuery } from './api';

const LINKS = [
  { to: '/app/finance/queue?stage=verify', label: 'Verify approved claims' },
  { to: '/app/finance/queue?stage=payable', label: 'Record payments' },
  { to: '/app/finance/failed', label: 'Retry failed payments' },
  { to: '/app/finance/reconciliation', label: 'Reconcile with bank statement' },
  { to: '/app/finance/reports', label: 'Download reports' },
];

export default function FinanceDashboardPage() {
  const { data, isLoading, error, refetch } = useFinanceDashboardQuery();
  const { org } = useSession();
  if (isLoading) return <PageLoader />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;

  const cards = [
    { label: 'Awaiting verification', value: data.pendingVerification.amount, hint: `${data.pendingVerification.count} claims`, tone: 'warning' as const, to: '/app/finance/queue?stage=verify' },
    { label: 'Approved, not yet paid', value: data.approvedUnpaid.amount, hint: `${data.approvedUnpaid.count} claims`, tone: 'default' as const, to: '/app/finance/queue?stage=payable' },
    { label: 'Total liability', value: data.liability, hint: 'Everything submitted and not yet paid', tone: 'accent' as const },
    { label: 'Paid this month', value: data.paidThisMonth, tone: 'success' as const, to: '/app/finance/payments' },
    { label: 'Failed payments', value: data.failed.amount, hint: `${data.failed.count} claims`, tone: data.failed.count ? ('error' as const) : ('default' as const), to: '/app/finance/failed' },
    { label: 'Processing at bank', value: data.processing.amount, hint: `${data.processing.count} claims`, tone: 'default' as const, to: '/app/finance/queue?stage=processing' },
    { label: 'Not reconciled', value: data.unreconciled.amount, hint: `${data.unreconciled.count} payments`, tone: 'warning' as const, to: '/app/finance/reconciliation' },
    { label: 'Possible duplicates', value: data.duplicatesFlagged, hint: 'Open claims flagged', tone: data.duplicatesFlagged ? ('error' as const) : ('default' as const), isMoney: false, to: '/app/finance/queue?stage=verify' },
  ];

  return (
    <>
      <PageHeader
        title="Finance overview"
        subtitle="What’s owed, what’s been paid and what needs attention."
        crumbs={[{ label: 'Finance' }, { label: 'Overview' }]}
        actions={
          <Button variant="contained" component={RouterLink} to="/app/finance/queue?stage=verify">
            Open queue
          </Button>
        }
      />
      {org?.isDemo && <DemoNotice />}
      <Grid container spacing={2} sx={{ mb: 2.5 }}>
        {cards.map((c, i) => (
          <Grid key={c.label} size={{ xs: 6, md: 3 }}>
            <FadeIn delay={i * 0.04}>
              <StatCard {...c} />
            </FadeIn>
          </Grid>
        ))}
      </Grid>
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, lg: 8 }}>
          <SectionCard title="Monthly reimbursement expenditure" subtitle="Successful payments, last 12 months">
            {data.monthlyPaid.length ? <TrendChart data={data.monthlyPaid} series={[{ key: 'amount', name: 'Paid' }]} kind="bar" /> : <EmptyState compact title="No payments recorded yet" />}
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, lg: 4 }}>
          <SectionCard title="Quick actions">
            <Stack>
              {LINKS.map((l, i) => (
                <Box
                  key={l.to}
                  component={RouterLink}
                  to={l.to}
                  sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', py: 1.25, borderTop: i ? `1px solid ${color.border}` : 'none', color: color.text, textDecoration: 'none', '&:hover': { color: color.primary } }}
                >
                  <Typography variant="body2" sx={{ fontWeight: 500 }}>
                    {l.label}
                  </Typography>
                  <ArrowForwardRounded sx={{ fontSize: 18, color: color.textMuted }} />
                </Box>
              ))}
            </Stack>
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12 }}>
          <SectionCard title="Department spend this month" subtitle="Submitted claims by department against the configured monthly budget">
            {data.departments.length === 0 ? (
              <EmptyState compact title="No departments yet" body="Organization admins can add departments and budgets." />
            ) : (
              <Grid container spacing={2.5}>
                {data.departments.map((d) => (
                  <Grid key={d.id} size={{ xs: 12, sm: 6, md: 4 }}>
                    <UsageMeter label={d.name} used={d.spent} limit={d.budget} sub={d.budget ? `${money(d.spent)} of ${money(d.budget)}` : `${money(d.spent)} · no budget set`} />
                  </Grid>
                ))}
              </Grid>
            )}
          </SectionCard>
        </Grid>
      </Grid>
    </>
  );
}

import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Grid, Stack, Typography } from '@mui/material';
import ArrowForwardRounded from '@mui/icons-material/ArrowForwardRounded';
import { DemoNotice, EmptyState, ErrorState, FadeIn, PageHeader, PageLoader, SectionCard, StatCard } from '@/components/common';
import { BarList, DonutChart, TrendChart, UsageMeter } from '@/components/charts';
import { useSession } from '@/hooks';
import { color } from '@/theme/tokens';
import { money } from '@/utils/format';
import { useOrgOverviewQuery } from './api';

const LINKS = [
  { to: '/app/org/members', label: 'Employees and invitations' },
  { to: '/app/org/policies', label: 'Reimbursement policies' },
  { to: '/app/org/workflow', label: 'Approval workflow' },
  { to: '/app/org/budgets', label: 'Department budgets' },
  { to: '/app/org/payments', label: 'Payment cycle and mileage rates' },
  { to: '/app/org/audit', label: 'Audit log' },
];

export default function OrgDashboardPage() {
  const { org } = useSession();
  const { data, isLoading, error, refetch } = useOrgOverviewQuery();
  if (isLoading) return <PageLoader />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;

  const trend = data.trend.map((t) => ({ month: t.month, spend: t.spend }));
  const violations = data.trend.map((t) => ({ name: t.month, value: t.violations }));

  return (
    <Box>
      <PageHeader
        title="Organization overview"
        subtitle={`How ${org?.name ?? 'your organization'} is spending and how quickly claims move.`}
        crumbs={[{ label: 'Organization' }, { label: 'Overview' }]}
        actions={
          <Button variant="outlined" component={RouterLink} to="/app/org/members">
            Invite employees
          </Button>
        }
      />
      {org?.isDemo && <DemoNotice />}
      <Grid container spacing={2} sx={{ mb: 2 }}>
        {[
          <StatCard key="a" label="Active members" value={data.members.active} isMoney={false} hint={`${data.members.pendingInvites} pending invite${data.members.pendingInvites === 1 ? '' : 's'} · ${data.members.suspended} suspended`} to="/app/org/members" />,
          <StatCard key="b" label="Spend this month" value={data.monthSpend} hint={`${data.monthClaims} submitted claim${data.monthClaims === 1 ? '' : 's'}`} />,
          <StatCard key="c" label="Open liability" value={data.liability} tone="warning" hint="Submitted but not yet paid" />,
          <StatCard
            key="d"
            label="Average approval time"
            value={data.avgApprovalHours ?? 0}
            isMoney={false}
            tone="accent"
            hint={
              data.avgApprovalHours === null
                ? 'No decisions yet'
                : `hours to decide · ${data.avgProcessingDays === null ? 'no payouts yet' : `${data.avgProcessingDays} days submit → paid`}`
            }
          />,
        ].map((c, i) => (
          <Grid key={i} size={{ xs: 12, sm: 6, lg: 3 }}>
            <FadeIn delay={i * 0.05}>{c}</FadeIn>
          </Grid>
        ))}
      </Grid>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, lg: 8 }}>
          <SectionCard title="Reimbursement spend" subtitle="Submitted claims by expense month, last 6 months">
            <TrendChart data={trend} series={[{ key: 'spend', name: 'Spend' }]} />
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, lg: 4 }}>
          <SectionCard title="Policy flags" subtitle="Claims the advisory check flagged (limits, missing info, likely ineligible)">
            {violations.every((v) => v.value === 0) ? (
              <EmptyState compact title="No flagged claims" body="Every claim in this period passed the policy check." />
            ) : (
              <BarList data={violations.map((v) => ({ name: v.name, value: v.value }))} format="count" />
            )}
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, md: 6, lg: 4 }}>
          <SectionCard title="Department budgets" subtitle="This month" action={<Button size="small" component={RouterLink} to="/app/org/budgets">Manage</Button>}>
            {data.budgets.length === 0 ? (
              <EmptyState compact title="No departments yet" action={<Button size="small" component={RouterLink} to="/app/org/departments">Add a department</Button>} />
            ) : (
              <Stack spacing={2}>
                {data.budgets.map((b) => (
                  <UsageMeter key={b.id} label={b.name} used={b.spent} limit={b.budget} sub={`${money(b.spent)} spent${b.budget ? ` of ${money(b.budget)}` : ''}`} />
                ))}
              </Stack>
            )}
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, md: 6, lg: 4 }}>
          <SectionCard title="Spend by category" subtitle="This month">
            {data.categories.length === 0 ? <EmptyState compact title="No spend this month yet" /> : <DonutChart data={data.categories.slice(0, 6).map((c) => ({ name: c.name, value: c.amount }))} height={160} centerLabel="this month" />}
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, md: 6, lg: 4 }}>
          <SectionCard title="Top claimants" subtitle="This month">
            {data.topEmployees.length === 0 ? (
              <EmptyState compact title="No claims this month yet" />
            ) : (
              <BarList data={data.topEmployees.map((e) => ({ name: e.name, value: e.amount, hint: `${e.count} claim${e.count === 1 ? '' : 's'}` }))} />
            )}
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, md: 6, lg: 12 }}>
          <SectionCard title="Administration">
            <Grid container spacing={1}>
              {LINKS.map((l) => (
                <Grid key={l.to} size={{ xs: 12, sm: 6, lg: 4 }}>
                  <Box
                    component={RouterLink}
                    to={l.to}
                    sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 1.75, py: 1.25, borderRadius: 1.5, border: `1px solid ${color.border}`, textDecoration: 'none', color: color.text, '&:hover': { borderColor: color.borderStrong, bgcolor: color.surfaceMuted } }}
                  >
                    <Typography variant="body2" sx={{ fontWeight: 500 }}>
                      {l.label}
                    </Typography>
                    <ArrowForwardRounded sx={{ fontSize: 16, color: color.textSecondary }} />
                  </Box>
                </Grid>
              ))}
            </Grid>
          </SectionCard>
        </Grid>
      </Grid>
    </Box>
  );
}

import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Box, Button, Grid, Stack, Typography } from '@mui/material';
import { DemoNotice, EligibilityBadge, EmptyState, ErrorState, FadeIn, PageHeader, PageLoader, SectionCard, StatCard, UserAvatar, WaitingTag } from '@/components/common';
import { BarList, TrendChart } from '@/components/charts';
import { useSession } from '@/hooks';
import { color } from '@/theme/tokens';
import { date, money } from '@/utils/format';
import { useManagerDashboardQuery } from './api';

function hours(h: number | null) {
  if (h === null) return '—';
  if (h < 24) return `${h} h`;
  return `${(h / 24).toFixed(1)} days`;
}

export default function ManagerDashboardPage() {
  const { data, isLoading, error, refetch } = useManagerDashboardQuery();
  const { org } = useSession();
  const navigate = useNavigate();
  if (isLoading) return <PageLoader />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;

  return (
    <>
      <PageHeader
        title="Manager overview"
        subtitle={`${data.teamSize} people report to you directly or indirectly. Target turnaround is ${data.slaDays} days.`}
        crumbs={[{ label: 'Approvals' }, { label: 'Overview' }]}
        actions={
          <Button variant="contained" component={RouterLink} to="/app/approvals">
            Review {data.pendingCount} pending
          </Button>
        }
      />
      {org?.isDemo && <DemoNotice />}
      <Grid container spacing={2} sx={{ mb: 2.5 }}>
        {[
          { label: 'Waiting for you', value: data.pendingAmount, hint: `${data.pendingCount} claim${data.pendingCount === 1 ? '' : 's'}`, tone: 'warning' as const, to: '/app/approvals' },
          { label: 'Past target time', value: data.overdueCount, hint: `Waiting more than ${data.slaDays} days`, tone: data.overdueCount ? ('error' as const) : ('default' as const), isMoney: false, to: '/app/approvals' },
          { label: 'Policy flags', value: data.policyFlags, hint: 'Pending claims with findings', tone: 'accent' as const, isMoney: false, to: '/app/approvals?flagged=1' },
          { label: 'Team spend this month', value: data.teamMonthTotal, hint: `${data.teamMonthClaims} submitted claims`, tone: 'default' as const, to: '/app/team' },
        ].map((s, i) => (
          <Grid key={s.label} size={{ xs: 6, lg: 3 }}>
            <FadeIn delay={i * 0.05}>
              <StatCard {...s} />
            </FadeIn>
          </Grid>
        ))}
      </Grid>
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, lg: 8 }}>
          <SectionCard title="Team spend" subtitle="Submitted claims by expense month, last six months">
            {data.trend.length ? <TrendChart data={data.trend} series={[{ key: 'amount', name: 'Claimed' }]} kind="bar" /> : <EmptyState compact title="No team claims yet" />}
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, lg: 4 }}>
          <SectionCard title="Your approval speed" subtitle="Last 90 days">
            <Typography className="tabular" sx={{ fontFamily: 'Manrope Variable, sans-serif', fontWeight: 700, fontSize: '2rem' }}>
              {hours(data.avgApprovalHours)}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
              Average time from submission to your decision.
            </Typography>
            <Typography variant="subtitle2" sx={{ mb: 1.5 }}>
              Spend by category
            </Typography>
            {data.byCategory.length ? <BarList data={data.byCategory.slice(0, 6).map((c) => ({ name: c.name, value: c.amount }))} /> : <Typography variant="body2" color="text.secondary">No data yet.</Typography>}
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12 }}>
          <SectionCard
            title="Needs your attention"
            subtitle="Oldest pending claims first"
            action={
              <Button size="small" component={RouterLink} to="/app/approvals">
                View all
              </Button>
            }
            padded={false}
          >
            {data.attention.length === 0 ? (
              <EmptyState compact title="You’re all caught up" body="No claims are waiting for your approval." />
            ) : (
              <Box>
                {data.attention.map((c) => (
                  <Stack
                    key={c.id}
                    direction={{ xs: 'column', sm: 'row' }}
                    spacing={{ xs: 1, sm: 2 }}
                    alignItems={{ sm: 'center' }}
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate(`/app/approvals/${c.id}`)}
                    onKeyDown={(e) => e.key === 'Enter' && navigate(`/app/approvals/${c.id}`)}
                    sx={{ px: 2.5, py: 1.5, borderTop: `1px solid ${color.border}`, cursor: 'pointer', '&:hover': { bgcolor: color.surfaceMuted } }}
                  >
                    <Stack direction="row" spacing={1.25} alignItems="center" sx={{ flex: 1, minWidth: 0 }}>
                      <UserAvatar name={c.owner.name} size={30} />
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                          {c.title}
                        </Typography>
                        <Typography variant="caption" noWrap component="div">
                          {c.owner.name} · {c.category.name} · {date(c.expenseDate)}
                        </Typography>
                      </Box>
                    </Stack>
                    <Stack direction="row" spacing={2} alignItems="center" justifyContent="space-between">
                      <EligibilityBadge status={c.eligibilityStatus} />
                      <WaitingTag days={c.waitingDays} level={c.waitingLevel} />
                      <Typography className="tabular" sx={{ fontWeight: 700, minWidth: 90, textAlign: 'right' }}>
                        {money(c.amount)}
                      </Typography>
                    </Stack>
                  </Stack>
                ))}
              </Box>
            )}
          </SectionCard>
        </Grid>
      </Grid>
    </>
  );
}

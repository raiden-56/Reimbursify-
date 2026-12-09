import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Grid, Link, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { EmptyState, ErrorState, FadeIn, PageHeader, PageLoader, SectionCard, StatCard } from '@/components/common';
import { BarList, DonutChart, TrendChart } from '@/components/charts';
import { useAnalyticsQuery } from '@/features/workspace/api';
import { chartPalette, color } from '@/theme/tokens';
import { money } from '@/utils/format';

export default function AnalyticsPage() {
  const [months, setMonths] = useState(12);
  const { data, isLoading, error, refetch } = useAnalyticsQuery({ months });
  if (isLoading) return <PageLoader />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;
  const t = data.totals;
  return (
    <>
      <PageHeader
        title="Your reimbursement analytics"
        subtitle="Where your work spending goes and how quickly it comes back."
        crumbs={[{ label: 'Dashboard', to: '/app' }, { label: 'Analytics' }]}
        actions={
          <TextField select size="small" value={months} onChange={(e) => setMonths(Number(e.target.value))} sx={{ width: 170 }} aria-label="Period">
            <MenuItem value={3}>Last 3 months</MenuItem>
            <MenuItem value={6}>Last 6 months</MenuItem>
            <MenuItem value={12}>Last 12 months</MenuItem>
            <MenuItem value={24}>Last 24 months</MenuItem>
          </TextField>
        }
      />
      {t.count === 0 ? (
        <EmptyState title="No submitted claims in this period" body="Analytics appear once you submit claims." />
      ) : (
        <>
          <Grid container spacing={2} sx={{ mb: 2.5 }}>
            {[
              { label: 'Total claimed', value: t.claimed, hint: `${t.count} claims` },
              { label: 'Reimbursed', value: t.reimbursed, tone: 'success' as const, hint: t.claimed ? `${Math.round((t.reimbursed / t.claimed) * 100)}% of claimed` : undefined },
              { label: 'Outstanding', value: t.outstanding, tone: 'warning' as const, hint: 'Submitted, not yet paid' },
              { label: 'Not reimbursed', value: t.rejected + t.notApproved, tone: 'error' as const, hint: `${money(t.rejected)} rejected · ${money(t.notApproved)} above limits` },
            ].map((c, i) => (
              <Grid key={c.label} size={{ xs: 6, lg: 3 }}>
                <FadeIn delay={i * 0.05}><StatCard {...c} /></FadeIn>
              </Grid>
            ))}
          </Grid>
          <Grid container spacing={2.5}>
            <Grid size={{ xs: 12, lg: 8 }}>
              <SectionCard title="Monthly trend" subtitle="Claimed, approved and reimbursed by expense month">
                <TrendChart kind="bar" data={data.trend} series={[{ key: 'claimed', name: 'Claimed', color: chartPalette[5] }, { key: 'approved', name: 'Approved', color: chartPalette[2] }, { key: 'reimbursed', name: 'Reimbursed', color: chartPalette[0] }]} height={300} />
              </SectionCard>
            </Grid>
            <Grid size={{ xs: 12, lg: 4 }}>
              <SectionCard title="By category">
                <DonutChart data={data.categories.slice(0, 7).map((c) => ({ name: c.name, value: c.amount }))} height={170} centerLabel="claimed" />
              </SectionCard>
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <SectionCard title="Most frequent merchants">
                {data.merchants.length ? <BarList data={data.merchants.map((m) => ({ name: m.name, value: m.amount, hint: `${m.count}×` }))} /> : <Typography variant="body2" color="text.secondary">No merchant data yet.</Typography>}
              </SectionCard>
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <SectionCard title="What didn’t get reimbursed" subtitle="Learn from rejections and limits to claim more next time">
                {data.rejections.length === 0 && data.partials.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">Everything you submitted in this period was approved in full.</Typography>
                ) : (
                  <Stack spacing={1.5}>
                    {data.rejections.map((r) => (
                      <Stack key={r.id} spacing={0.25}>
                        <Link component={RouterLink} to={`/app/claims/${r.id}`} variant="body2" sx={{ fontWeight: 600 }} color="inherit">{r.title} · {money(r.amount)}</Link>
                        <Typography variant="caption" sx={{ color: color.error }}>Rejected — {r.reason}</Typography>
                      </Stack>
                    ))}
                    {data.partials.map((p) => (
                      <Stack key={p.id} spacing={0.25}>
                        <Link component={RouterLink} to={`/app/claims/${p.id}`} variant="body2" sx={{ fontWeight: 600 }} color="inherit">{p.title}</Link>
                        <Typography variant="caption" sx={{ color: color.warning }}>{money(p.amount - (p.approvedAmount ?? 0))} of {money(p.amount)} not approved</Typography>
                      </Stack>
                    ))}
                  </Stack>
                )}
              </SectionCard>
            </Grid>
          </Grid>
        </>
      )}
    </>
  );
}

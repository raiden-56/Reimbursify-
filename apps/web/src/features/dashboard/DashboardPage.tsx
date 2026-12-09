import { useMemo, useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Alert, Box, Button, Card, CardActionArea, Grid, IconButton, MenuItem, Stack, TextField, Typography } from '@mui/material';
import AddRounded from '@mui/icons-material/AddRounded';
import PhotoCameraOutlined from '@mui/icons-material/PhotoCameraOutlined';
import DirectionsCarOutlined from '@mui/icons-material/DirectionsCarOutlined';
import FactCheckOutlined from '@mui/icons-material/FactCheckOutlined';
import ArrowForwardRounded from '@mui/icons-material/ArrowForwardRounded';
import SendRounded from '@mui/icons-material/SendRounded';
import dayjs from 'dayjs';
import { DemoNotice, EmptyState, ErrorState, FadeIn, PageLoader, SectionCard, StatCard, StatusChip, WaitingTag } from '@/components/common';
import { DonutChart, TrendChart, UsageMeter, BarList } from '@/components/charts';
import { ClaimCard } from '@/components/claims';
import { useIsMobile, useSession } from '@/hooks';
import { useDashboardQuery } from '@/features/workspace/api';
import { chartPalette, color } from '@/theme/tokens';
import { ago, date, money } from '@/utils/format';
import type { ClaimStatus } from '@reimbursify/shared';

const STATUS_COLOR: Partial<Record<ClaimStatus, string>> = {
  DRAFT: '#B9BDB5',
  PENDING_APPROVAL: color.warning,
  INFO_REQUESTED: color.accent,
  PENDING_FINANCE: color.slate,
  APPROVED: '#4F7A66',
  PAYMENT_PROCESSING: '#8FB3A0',
  PAYMENT_FAILED: color.error,
  REIMBURSED: color.primary,
  REJECTED: '#A35E48',
  CANCELLED: '#D5D8CF',
};

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function AskBox() {
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  const ask = (question: string) => navigate(`/app/assistant?q=${encodeURIComponent(question)}`);
  return (
    <SectionCard title="Ask the policy assistant" subtitle="Answers come from your company’s policy and your own claims.">
      <Box component="form" onSubmit={(e) => { e.preventDefault(); if (q.trim()) ask(q.trim()); }}>
        <TextField
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Can I claim my internet bill?"
          slotProps={{ input: { endAdornment: <IconButton type="submit" size="small" aria-label="Ask" disabled={!q.trim()}><SendRounded fontSize="small" /></IconButton> } }}
        />
      </Box>
      <Stack direction="row" flexWrap="wrap" gap={0.75} sx={{ mt: 1.5 }}>
        {['How much can I claim this month?', 'Which documents are missing?', 'When will I be paid?'].map((s) => (
          <Button key={s} size="small" variant="outlined" onClick={() => ask(s)} sx={{ fontWeight: 500, fontSize: '0.75rem', minHeight: 26 }}>
            {s}
          </Button>
        ))}
      </Stack>
    </SectionCard>
  );
}

export default function DashboardPage() {
  const { me, org, feature } = useSession();
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => dayjs().subtract(i, 'month').format('YYYY-MM')), []);
  const [month, setMonth] = useState(months[0]);
  const { data, isLoading, error, refetch, isFetching } = useDashboardQuery({ month });

  if (isLoading) return <PageLoader />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;
  const s = data.summary;
  const firstName = me?.user.name.split(' ')[0] ?? '';
  const isCurrent = month === months[0];

  return (
    <>
      {org?.isDemo && <DemoNotice />}
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'stretch', sm: 'flex-end' }} spacing={2} sx={{ mb: 3 }}>
        <Box>
          <Typography variant="h3" component="h1" sx={{ fontSize: { xs: '1.375rem', md: '1.625rem' } }}>
            {greeting()}, {firstName}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.5 }}>
            {s.pendingCount > 0 ? `${money(s.pendingAmount)} is on its way back to you across ${s.pendingCount} claim${s.pendingCount > 1 ? 's' : ''}.` : 'Nothing pending right now. Capture a receipt whenever you spend for work.'}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <TextField select size="small" value={month} onChange={(e) => setMonth(e.target.value)} sx={{ minWidth: 150 }} aria-label="Month">
            {months.map((m) => (
              <MenuItem key={m} value={m}>
                {dayjs(`${m}-01`).format('MMMM YYYY')}
              </MenuItem>
            ))}
          </TextField>
          {!isMobile && (
            <Button variant="contained" startIcon={<AddRounded />} component={RouterLink} to="/app/capture">
              New claim
            </Button>
          )}
        </Stack>
      </Stack>

      {data.reminders.some((r) => r.severity === 'critical') && (
        <Alert severity="warning" sx={{ mb: 2.5 }} action={<Button color="inherit" size="small" component={RouterLink} to={data.reminders.find((r) => r.severity === 'critical')!.link}>Open</Button>}>
          <strong>{data.reminders.find((r) => r.severity === 'critical')!.title}.</strong> {data.reminders.find((r) => r.severity === 'critical')!.detail}
        </Alert>
      )}

      <Grid container spacing={2} sx={{ mb: 2.5, opacity: isFetching ? 0.7 : 1, transition: 'opacity 150ms' }}>
        {[
          { label: 'Total expenses', value: s.totalExpenses, hint: `${isCurrent ? 'This month' : dayjs(`${month}-01`).format('MMMM')} · ${s.draftCount} draft${s.draftCount === 1 ? '' : 's'}`, to: '/app/claims' },
          { label: 'Submitted', value: s.submittedAmount, hint: `${s.submittedCount} claim${s.submittedCount === 1 ? '' : 's'} · ${s.rejectedCount} rejected`, tone: 'accent' as const, to: '/app/claims' },
          { label: 'Pending reimbursement', value: s.pendingAmount, hint: `${s.pendingCount} in progress (all months)`, tone: 'warning' as const, to: '/app/claims?status=PENDING_APPROVAL,INFO_REQUESTED,PENDING_FINANCE,APPROVED,PAYMENT_PROCESSING,PAYMENT_FAILED' },
          { label: 'Reimbursed', value: s.reimbursedAmount, hint: `Approved ${money(s.approvedAmount)}`, tone: 'success' as const, to: '/app/claims?status=REIMBURSED' },
        ].map((c, i) => (
          <Grid key={c.label} size={{ xs: 6, lg: 3 }}>
            <FadeIn delay={i * 0.05}>
              <StatCard {...c} />
            </FadeIn>
          </Grid>
        ))}
      </Grid>

      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, lg: 8 }}>
          <Stack spacing={2.5}>
            {isMobile && (
              <Grid container spacing={1.5}>
                {[
                  { icon: <PhotoCameraOutlined />, label: 'Scan receipt', to: '/app/capture?camera=1' },
                  { icon: <DirectionsCarOutlined />, label: 'Mileage', to: '/app/claims/new?type=MILEAGE' },
                  { icon: <FactCheckOutlined />, label: 'Check eligibility', to: '/app/eligibility' },
                ].map((q) => (
                  <Grid key={q.label} size={4}>
                    <Card>
                      <CardActionArea component={RouterLink} to={q.to} sx={{ p: 1.5, textAlign: 'center' }}>
                        <Box sx={{ color: color.primary }}>{q.icon}</Box>
                        <Typography variant="caption" component="div" sx={{ fontWeight: 600, color: color.text }}>
                          {q.label}
                        </Typography>
                      </CardActionArea>
                    </Card>
                  </Grid>
                ))}
              </Grid>
            )}
            <FadeIn delay={0.1}>
              <SectionCard title="Reimbursement trend" subtitle="Claimed vs reimbursed over the last six months">
                {data.trend.some((t) => t.claimed > 0) ? (
                  <TrendChart data={data.trend} series={[{ key: 'claimed', name: 'Claimed', color: chartPalette[1] }, { key: 'reimbursed', name: 'Reimbursed', color: chartPalette[0] }]} height={240} />
                ) : (
                  <EmptyState compact title="No claims in this period" body="Your trend appears once you submit claims." />
                )}
              </SectionCard>
            </FadeIn>

            <FadeIn delay={0.15}>
              <SectionCard title="Recent claims" action={<Button size="small" endIcon={<ArrowForwardRounded />} component={RouterLink} to="/app/claims">All claims</Button>} padded={!isMobile}>
                {data.recentClaims.length === 0 ? (
                  <EmptyState compact title="No claims yet" body="Upload your first receipt — it takes under a minute." action={<Button variant="contained" component={RouterLink} to="/app/capture">Capture a receipt</Button>} />
                ) : isMobile ? (
                  <Stack spacing={1.25} sx={{ p: 2, pt: 0 }}>
                    {data.recentClaims.map((c) => (
                      <ClaimCard key={c.id} claim={c} onClick={() => navigate(`/app/claims/${c.id}`)} />
                    ))}
                  </Stack>
                ) : (
                  <Stack>
                    {data.recentClaims.map((c, i) => (
                      <Stack
                        key={c.id}
                        component={RouterLink}
                        to={`/app/claims/${c.id}`}
                        direction="row"
                        alignItems="center"
                        spacing={2}
                        sx={{ py: 1.5, borderTop: i ? `1px solid ${color.border}` : 'none', textDecoration: 'none', color: 'inherit', borderRadius: 1, mx: -1, px: 1, '&:hover': { bgcolor: color.surfaceMuted } }}
                      >
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                            {c.title}
                          </Typography>
                          <Typography variant="caption">
                            {c.category.name} · {date(c.expenseDate)}
                          </Typography>
                        </Box>
                        <Box sx={{ width: 190, display: { xs: 'none', md: 'block' } }}>
                          <StatusChip status={c.status} partial={c.isPartial} />
                          <Box>
                            <WaitingTag days={c.waitingDays} level={c.waitingLevel} on={c.status === 'DRAFT' ? null : c.waitingOn} />
                          </Box>
                        </Box>
                        <Typography className="tabular" sx={{ fontWeight: 700, minWidth: 96, textAlign: 'right' }}>
                          {money(c.amount)}
                        </Typography>
                      </Stack>
                    ))}
                  </Stack>
                )}
              </SectionCard>
            </FadeIn>

            <Grid container spacing={2.5}>
              <Grid size={{ xs: 12, md: 6 }}>
                <SectionCard title="Claim status" subtitle={isCurrent ? 'This month' : dayjs(`${month}-01`).format('MMMM YYYY')}>
                  {data.statusDistribution.length ? (
                    <DonutChart valueFormat="count" centerLabel="claims" height={150} data={data.statusDistribution.map((d) => ({ name: d.label, value: d.count, color: STATUS_COLOR[d.status] }))} />
                  ) : (
                    <EmptyState compact title="No claims this month" />
                  )}
                </SectionCard>
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <SectionCard title="Spending by category" subtitle={isCurrent ? 'This month' : dayjs(`${month}-01`).format('MMMM YYYY')}>
                  {data.categories.length ? <BarList data={data.categories.slice(0, 5).map((c) => ({ name: c.name, value: c.amount }))} /> : <EmptyState compact title="No spending recorded" />}
                </SectionCard>
              </Grid>
            </Grid>
          </Stack>
        </Grid>

        <Grid size={{ xs: 12, lg: 4 }}>
          <Stack spacing={2.5}>
            <SectionCard title="Needs your attention" subtitle={data.reminders.length ? `${data.reminders.length} item${data.reminders.length > 1 ? 's' : ''}` : undefined}>
              {data.reminders.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  You’re all caught up. No drafts, missing documents or deadlines.
                </Typography>
              ) : (
                <Stack spacing={1.5}>
                  {data.reminders.slice(0, 5).map((r) => (
                    <Stack key={r.id} component={RouterLink} to={r.link} direction="row" spacing={1.25} sx={{ textDecoration: 'none', color: 'inherit', '&:hover .t': { textDecoration: 'underline' } }}>
                      <Box sx={{ width: 3, borderRadius: 2, bgcolor: r.severity === 'critical' ? color.accent : r.severity === 'warning' ? color.warning : color.borderStrong, flexShrink: 0 }} />
                      <Box sx={{ minWidth: 0 }}>
                        <Typography className="t" variant="body2" sx={{ fontWeight: 600 }}>
                          {r.title}
                        </Typography>
                        <Typography variant="caption" component="div">
                          {r.detail}
                          {r.dueDate ? ` Due ${date(r.dueDate)}.` : ''}
                        </Typography>
                      </Box>
                    </Stack>
                  ))}
                </Stack>
              )}
            </SectionCard>

            <SectionCard title="Upcoming payments">
              {data.upcomingPayments.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No approved claims are waiting for payment.
                </Typography>
              ) : (
                <Stack spacing={1.5}>
                  {data.upcomingPayments.map((p) => (
                    <Stack key={p.id} component={RouterLink} to={`/app/claims/${p.id}`} direction="row" justifyContent="space-between" sx={{ textDecoration: 'none', color: 'inherit' }}>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>
                          {p.title}
                        </Typography>
                        <Typography variant="caption">{p.expectedPaymentDate ? `Expected ${date(p.expectedPaymentDate)}` : 'Being processed'}</Typography>
                      </Box>
                      <Typography variant="body2" className="tabular" sx={{ fontWeight: 700 }}>
                        {money(p.amount)}
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              )}
            </SectionCard>

            <SectionCard title="Available limits" subtitle="What’s left under your policy" action={<Button size="small" component={RouterLink} to="/app/policy">Policy</Button>}>
              {data.allowances.filter((a) => a.monthlyLimit || a.annualLimit).length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  Your organization hasn’t set monthly or annual limits.
                </Typography>
              ) : (
                <Stack spacing={2}>
                  {data.allowances
                    .filter((a) => a.monthlyLimit || a.annualLimit)
                    .slice(0, 5)
                    .map((a) => (
                      <UsageMeter
                        key={a.categoryId}
                        label={a.categoryName}
                        used={a.monthlyLimit ? a.usedThisMonth : a.usedThisYear}
                        limit={a.monthlyLimit ?? a.annualLimit}
                        sub={a.monthlyLimit ? `${money(a.usedThisMonth)} of ${money(a.monthlyLimit)} this month` : `${money(a.usedThisYear)} of ${money(a.annualLimit)} this financial year`}
                      />
                    ))}
                </Stack>
              )}
            </SectionCard>

            {data.unsubmittedReceipts > 0 && (
              <Card sx={{ bgcolor: color.ivory }}>
                <CardActionArea component={RouterLink} to="/app/vault?status=unsubmitted" sx={{ p: 2 }}>
                  <Typography variant="subtitle2">
                    {data.unsubmittedReceipts} scanned receipt{data.unsubmittedReceipts > 1 ? 's' : ''} not claimed
                  </Typography>
                  <Typography variant="caption">Turn them into claims in a couple of taps →</Typography>
                </CardActionArea>
              </Card>
            )}

            {feature('assistant') && <AskBox />}

            <SectionCard title="Recent notifications" action={<Button size="small" component={RouterLink} to="/app/notifications">All</Button>}>
              {data.notifications.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No notifications yet.
                </Typography>
              ) : (
                <Stack spacing={1.5}>
                  {data.notifications.slice(0, 4).map((n) => (
                    <Box key={n.id} component={n.link ? RouterLink : 'div'} {...(n.link ? { to: n.link } : {})} sx={{ textDecoration: 'none', color: 'inherit' }}>
                      <Typography variant="body2" sx={{ fontWeight: n.readAt ? 500 : 700 }}>
                        {n.title}
                      </Typography>
                      <Typography variant="caption">{ago(n.createdAt)}</Typography>
                    </Box>
                  ))}
                </Stack>
              )}
            </SectionCard>
          </Stack>
        </Grid>
      </Grid>
    </>
  );
}

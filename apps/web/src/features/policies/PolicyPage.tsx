import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Accordion, AccordionDetails, AccordionSummary, Box, Button, Card, CardContent, Chip, Grid, InputAdornment, Stack, TextField, Typography } from '@mui/material';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import { VEHICLE_LABELS, type VehicleType } from '@reimbursify/shared';
import { ErrorState, PageHeader, PageLoader, SectionCard } from '@/components/common';
import { usePolicyQuery, type PolicyRuleView } from '@/features/workspace/api';
import { color } from '@/theme/tokens';
import { money } from '@/utils/format';

const fmtRule = (r: PolicyRuleView) => (r.unit === 'money' ? money(r.value) : r.unit === 'days' ? `${r.value} days` : '');
const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function PolicyPage() {
  const { data, isLoading, error, refetch } = usePolicyQuery();
  const [q, setQ] = useState('');
  if (isLoading) return <PageLoader />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;
  const cats = data.categories.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase()) || (c.description ?? '').toLowerCase().includes(q.toLowerCase()));
  const cycle = data.paymentCycle;
  return (
    <>
      <PageHeader
        title="Reimbursement policy"
        subtitle="What your organization reimburses, the limits, and when you get paid."
        crumbs={[{ label: 'Dashboard', to: '/app' }, { label: 'Policy' }]}
        actions={<Button variant="outlined" component={RouterLink} to="/app/eligibility">Check an expense</Button>}
      />
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Stack spacing={2.5}>
            <SectionCard title="Applies to every claim">
              {data.general.length === 0 ? (
                <Typography variant="body2" color="text.secondary">No general rules configured.</Typography>
              ) : (
                <Stack spacing={1.25}>
                  {data.general.map((r) => (
                    <Stack key={r.id} direction="row" justifyContent="space-between" spacing={2}>
                      <Typography variant="body2">{r.label}</Typography>
                      <Typography variant="body2" sx={{ fontWeight: 600 }} className="tabular">{fmtRule(r)}</Typography>
                    </Stack>
                  ))}
                </Stack>
              )}
            </SectionCard>
            <SectionCard title="When you get paid">
              <Typography variant="body2">
                Approved claims are paid {cycle.frequency === 'MONTHLY' ? `monthly on the ${cycle.dayOfMonth ?? 25}th` : cycle.frequency === 'WEEKLY' ? `every ${DOW[cycle.dayOfWeek ?? 5]}` : `every other ${DOW[cycle.dayOfWeek ?? 5]}`}
                {cycle.processingDays ? `, at least ${cycle.processingDays} days after finance verifies them` : ''}.
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                Submit by the {data.claimDeadlineDay}th to make this month’s cycle.
              </Typography>
            </SectionCard>
            {data.mileageRates && (
              <SectionCard title="Mileage rates">
                <Stack spacing={1}>
                  {Object.entries(data.mileageRates).map(([k, v]) => (
                    <Stack key={k} direction="row" justifyContent="space-between">
                      <Typography variant="body2">{VEHICLE_LABELS[k as VehicleType] ?? k}</Typography>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>{money(v, { decimals: true })}/km</Typography>
                    </Stack>
                  ))}
                </Stack>
              </SectionCard>
            )}
            <Card sx={{ bgcolor: color.ivory }}>
              <CardContent>
                <Typography variant="body2">
                  Policy checks in Reimbursify are advisory. Your approver and finance team make the final decision. GST shown on invoices is informational and doesn’t change what you can claim.
                </Typography>
              </CardContent>
            </Card>
          </Stack>
        </Grid>
        <Grid size={{ xs: 12, md: 8 }}>
          <TextField value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search categories" sx={{ mb: 2 }} slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> } }} />
          <Box>
            {cats.map((c) => {
              const blocked = c.rules.some((r) => r.type === 'NOT_REIMBURSABLE');
              return (
                <Accordion key={c.id} disableGutters variant="outlined" sx={{ '&:before': { display: 'none' }, mb: 1, borderRadius: '10px !important', overflow: 'hidden' }}>
                  <AccordionSummary expandIcon={<ExpandMoreRounded />}>
                    <Stack direction="row" alignItems="center" spacing={1.5} sx={{ width: '100%', pr: 1 }}>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="subtitle2">{c.name}</Typography>
                        <Typography variant="caption" noWrap component="div">{c.description}</Typography>
                      </Box>
                      {blocked ? <Chip size="small" label="Not reimbursable" sx={{ bgcolor: color.errorSoft, color: '#A2453D' }} /> : c.rules.length ? <Chip size="small" label={`${c.rules.length} rule${c.rules.length > 1 ? 's' : ''}`} /> : <Chip size="small" label="General rules only" variant="outlined" />}
                    </Stack>
                  </AccordionSummary>
                  <AccordionDetails>
                    {c.rules.length === 0 ? (
                      <Typography variant="body2" color="text.secondary">No category-specific limits. General rules apply and your manager reviews each claim.</Typography>
                    ) : (
                      <Stack spacing={1}>
                        {c.rules.map((r) => (
                          <Box key={r.id}>
                            <Stack direction="row" justifyContent="space-between">
                              <Typography variant="body2">{r.label}</Typography>
                              <Typography variant="body2" sx={{ fontWeight: 600 }}>{fmtRule(r)}</Typography>
                            </Stack>
                            {r.message && <Typography variant="caption">{r.message}</Typography>}
                          </Box>
                        ))}
                      </Stack>
                    )}
                    <Button size="small" sx={{ mt: 1.5, ml: -1 }} component={RouterLink} to="/app/eligibility">Check a {c.name.toLowerCase()} expense</Button>
                  </AccordionDetails>
                </Accordion>
              );
            })}
          </Box>
        </Grid>
      </Grid>
    </>
  );
}

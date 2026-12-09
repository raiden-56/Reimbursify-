import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Card, Chip, Container, Grid, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import CheckRounded from '@mui/icons-material/CheckRounded';
import { color } from '@/theme/tokens';
import { FinalCta, Section } from './components';

type Billing = 'monthly' | 'annual';

const PLANS = [
  { name: 'Free', monthly: 0, desc: 'For individuals and small teams getting started.', limit: 'Up to 5 users', cta: 'Start free', to: '/register', points: ['Receipt capture and OCR', 'Eligibility checks', 'Claim tracking', 'Receipt vault'] },
  { name: 'Team', monthly: 149, desc: 'For growing teams with a manager approval step.', limit: 'Per user / month', cta: 'Start with Team', to: '/register', featured: true, points: ['Everything in Free', 'Approval workflows and delegation', 'Policy rules and limits', 'Expense reports and mileage', 'Email notifications'] },
  { name: 'Business', monthly: 299, desc: 'For organizations with finance operations.', limit: 'Per user / month', cta: 'Start with Business', to: '/register', points: ['Everything in Team', 'Finance verification and payouts', 'Reconciliation and exports', 'Department budgets', 'Audit log'] },
  { name: 'Enterprise', monthly: null, desc: 'For large organizations with custom needs.', limit: 'Custom pricing', cta: 'Talk to us', to: '/contact', points: ['Everything in Business', 'Custom integrations', 'Data retention controls', 'Dedicated support', 'Volume pricing'] },
];

const COMPARE: { feature: string; plans: (boolean | string)[] }[] = [
  { feature: 'Users', plans: ['Up to 5', 'Unlimited', 'Unlimited', 'Unlimited'] },
  { feature: 'Receipt capture, OCR and vault', plans: [true, true, true, true] },
  { feature: 'Eligibility checks and policy assistant', plans: [true, true, true, true] },
  { feature: 'Duplicate detection', plans: [true, true, true, true] },
  { feature: 'Approval workflows', plans: ['Single step', 'Multi-step', 'Multi-step', 'Custom'] },
  { feature: 'Delegation and approval limits', plans: [false, true, true, true] },
  { feature: 'Mileage and recurring expenses', plans: [false, true, true, true] },
  { feature: 'Finance verification and payment recording', plans: [false, false, true, true] },
  { feature: 'Reconciliation and accounting exports', plans: [false, false, true, true] },
  { feature: 'Department budgets', plans: [false, false, true, true] },
  { feature: 'Audit log', plans: [false, '30 days', '1 year', 'Configurable'] },
  { feature: 'Integrations', plans: [false, false, 'Standard', 'Custom'] },
  { feature: 'Support', plans: ['Email', 'Email', 'Priority', 'Dedicated'] },
];

function price(monthly: number | null, billing: Billing) {
  if (monthly === null) return 'Custom';
  if (monthly === 0) return '₹0';
  return `₹${billing === 'annual' ? Math.round((monthly * 10) / 12) : monthly}`;
}

export default function PricingPage() {
  const [billing, setBilling] = useState<Billing>('monthly');
  return (
    <>
      <Container maxWidth="lg" sx={{ pt: { xs: 5, md: 9 }, pb: 4 }}>
        <Stack alignItems="center" textAlign="center">
          <Typography variant="subtitle2" sx={{ color: color.accent, mb: 1.5 }}>
            Pricing
          </Typography>
          <Typography variant="h1" sx={{ fontSize: { xs: '2.125rem', md: '3rem' }, maxWidth: 700 }}>
            Simple per-user pricing
          </Typography>
          <Typography sx={{ mt: 2, color: color.textSecondary, fontSize: '1.125rem', maxWidth: 560 }}>
            Start free. Upgrade when your team needs approvals, finance tools and integrations.
          </Typography>
          <ToggleButtonGroup exclusive size="small" value={billing} onChange={(_e, v: Billing | null) => v && setBilling(v)} sx={{ mt: 3.5, bgcolor: '#fff' }} aria-label="Billing period">
            <ToggleButton value="monthly">Monthly</ToggleButton>
            <ToggleButton value="annual">Annual · 2 months free</ToggleButton>
          </ToggleButtonGroup>
        </Stack>

        <Grid container spacing={2} sx={{ mt: 4 }}>
          {PLANS.map((p) => (
            <Grid key={p.name} size={{ xs: 12, sm: 6, lg: 3 }}>
              <Card sx={{ p: 3, height: '100%', display: 'flex', flexDirection: 'column', ...(p.featured ? { borderColor: color.primary, borderWidth: 1.5 } : {}) }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="h5">{p.name}</Typography>
                  {p.featured && <Chip size="small" label="Most popular" sx={{ bgcolor: color.primarySoft, color: color.primary }} />}
                </Stack>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1, minHeight: 40 }}>
                  {p.desc}
                </Typography>
                <Stack direction="row" alignItems="baseline" spacing={0.75} sx={{ mt: 2.5 }}>
                  <Typography className="tabular" sx={{ fontFamily: 'Manrope Variable, sans-serif', fontWeight: 700, fontSize: '2.25rem', letterSpacing: '-0.02em' }}>
                    {price(p.monthly, billing)}
                  </Typography>
                </Stack>
                <Typography variant="caption">
                  {p.limit}
                  {billing === 'annual' && p.monthly ? ', billed annually' : ''}
                </Typography>
                <Button variant={p.featured ? 'contained' : 'outlined'} component={RouterLink} to={p.to} sx={{ mt: 2.5 }} fullWidth>
                  {p.cta}
                </Button>
                <Stack spacing={1.25} sx={{ mt: 3 }}>
                  {p.points.map((pt) => (
                    <Stack key={pt} direction="row" spacing={1} alignItems="flex-start">
                      <CheckRounded sx={{ fontSize: 18, color: color.primary, mt: 0.15 }} />
                      <Typography variant="body2">{pt}</Typography>
                    </Stack>
                  ))}
                </Stack>
              </Card>
            </Grid>
          ))}
        </Grid>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2, textAlign: 'center' }}>
          Indicative pricing. Prices exclude 18% GST.
        </Typography>
      </Container>

      <Section tone="white">
        <Typography variant="h3" sx={{ mb: 3 }}>
          Compare plans
        </Typography>
        <Card>
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table sx={{ minWidth: 640 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Feature</TableCell>
                  {PLANS.map((p) => (
                    <TableCell key={p.name} align="center">
                      {p.name}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {COMPARE.map((r) => (
                  <TableRow key={r.feature}>
                    <TableCell sx={{ fontWeight: 500 }}>{r.feature}</TableCell>
                    {r.plans.map((v, i) => (
                      <TableCell key={i} align="center">
                        {v === true ? (
                          <CheckRounded sx={{ fontSize: 18, color: color.primary }} aria-label="Included" />
                        ) : v === false ? (
                          <Box component="span" sx={{ color: color.textMuted }} aria-label="Not included">
                            —
                          </Box>
                        ) : (
                          v
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Card>
      </Section>
      <FinalCta />
    </>
  );
}

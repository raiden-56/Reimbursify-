import { Link as RouterLink } from 'react-router-dom';
import { Accordion, AccordionDetails, AccordionSummary, Box, Button, Card, Container, Grid, Stack, Typography } from '@mui/material';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import ArrowForwardRounded from '@mui/icons-material/ArrowForwardRounded';
import { motion } from 'motion/react';
import { EligibilityBadge } from '@/components/common';
import { color } from '@/theme/tokens';
import { FinalCta, ProductPreview, Reveal, Section, SectionHeading } from './components';

const STEPS = [
  { n: '01', title: 'Capture', body: 'Snap a photo, upload a PDF or drop a batch of receipts.' },
  { n: '02', title: 'AI understands', body: 'Merchant, date, total, GSTIN and taxes are read and categorised.' },
  { n: '03', title: 'Eligibility', body: 'Checked against your company policy before you submit.' },
  { n: '04', title: 'Submit', body: 'The claim is prepared for you. Review it and confirm.' },
  { n: '05', title: 'Approve', body: 'Routed to the right approver, with reminders if it stalls.' },
  { n: '06', title: 'Paid', body: 'Finance records the bank transfer and you see the UTR.' },
];

const FEATURES = [
  { title: 'One-tap reimbursement', body: 'Upload a receipt and the claim is drafted for you — title, category, amount, purpose. You review and confirm.' },
  { title: 'Eligibility before you spend', body: 'Check whether a hotel, laptop or client dinner is covered, and how much, before paying from your own pocket.' },
  { title: 'Deadline tracker', body: 'See who your claim is waiting on and for how long. Reminders go out before monthly cut-offs.' },
  { title: 'Policy assistant', body: 'Ask “How much can I claim this month?” and get an answer from your actual policy and claims.' },
  { title: 'Receipt vault with duplicate checks', body: 'Every receipt searchable in one place. Re-submitted invoices are flagged for review, never silently rejected.' },
  { title: 'Mileage and recurring expenses', body: 'Per-kilometre mileage at your company’s rates, and reminders for monthly internet or phone bills.' },
];

const INDIA = ['GSTIN validation with checksum', 'CGST, SGST and IGST extraction', 'UPI, NEFT, IMPS and RTGS references', 'UTR recorded on every payout', 'Configurable financial year (April–March default)', 'INR first, foreign currency with your exchange rate'];

const ROLES = [
  { role: 'Managers', points: ['A single queue of claims waiting on you', 'Original receipt and policy check side by side', 'Approve, partially approve or ask for documents', 'Delegate approvals while you are away'] },
  { role: 'Finance', points: ['Verified claims grouped into payment runs', 'Record UTR and payment proof in seconds', 'Failed payments and retries tracked to closure', 'Reconciliation and accounting exports'] },
  { role: 'Admins', points: ['Category limits, receipt rules and submission windows', 'Multi-step approval routing by amount', 'Departments, budgets and cost centres', 'A complete audit log of every action'] },
];

const TESTIMONIALS = [
  { quote: 'Our travel claims used to take three weeks and four follow-ups. Now the team can see exactly where each one is.', name: 'Meenal R.', role: 'Operations lead, logistics company' },
  { quote: 'The policy check before submission cut our rejected claims in half. People fix things before they reach me.', name: 'Karthik S.', role: 'Engineering manager, SaaS startup' },
  { quote: 'Recording NEFT batches with UTRs and reconciling them in one place saves my team a day every month.', name: 'Anjali P.', role: 'Finance controller, design studio' },
];

const FAQ = [
  { q: 'Does AI decide whether my claim is approved?', a: 'No. The eligibility check is advisory — it predicts the outcome using your organization’s configured policy so you can fix issues early. Your approver and finance team always make the final decision.' },
  { q: 'Where are receipts stored?', a: 'In private storage that is only reachable through authenticated requests. Receipts are never exposed through public links, and people in one organization can never see another organization’s documents.' },
  { q: 'Does Reimbursify pay employees automatically?', a: 'No. Finance pays through your bank as usual (NEFT, IMPS, UPI or payroll) and records the payment with its UTR or reference. Employees then see the payment details on their claim.' },
  { q: 'How do you handle GST and input tax credit?', a: 'GSTIN, CGST, SGST and IGST are extracted and stored for your records. Tax treatment is kept separate from reimbursement eligibility — we never assume an expense qualifies for input credit.' },
  { q: 'What if the receipt can’t be read?', a: 'You’ll see exactly which fields were not found or have low confidence, and can type them in. You can always create a claim manually without a scan.' },
  { q: 'Does it work on mobile?', a: 'Yes. The app is designed camera-first on phones, with a capture button always one tap away.' },
];

export default function LandingPage() {
  return (
    <>
      {/* Hero */}
      <Container maxWidth="lg" sx={{ pt: { xs: 5, md: 9 }, pb: { xs: 6, md: 10 } }}>
        <Grid container spacing={{ xs: 5, md: 6 }} alignItems="center">
          <Grid size={{ xs: 12, md: 5.5 }}>
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}>
              <Typography variant="subtitle2" sx={{ color: color.accent, mb: 2 }}>
                Reimbursements for Indian teams
              </Typography>
              <Typography variant="h1" sx={{ fontSize: { xs: '2.25rem', sm: '2.75rem', md: '3.25rem' } }}>
                Your Expenses. Your Receipts. Your Money Back.
              </Typography>
              <Typography sx={{ mt: 2.5, fontSize: { xs: '1.0625rem', md: '1.1875rem' }, color: color.textSecondary, maxWidth: 520 }}>
                Stop chasing reimbursements. Capture your receipts, submit smarter claims and track every rupee from one simple platform.
              </Typography>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ mt: 4 }}>
                <Button variant="contained" size="large" component={RouterLink} to="/register" endIcon={<ArrowForwardRounded />}>
                  Get started free
                </Button>
                <Button variant="outlined" size="large" component={RouterLink} to="/how-it-works">
                  See how it works
                </Button>
              </Stack>
              <Stack direction="row" spacing={3} sx={{ mt: 4, flexWrap: 'wrap', rowGap: 1 }}>
                {['Claims in under 30 seconds', 'GST-aware', 'Private receipt storage'].map((t) => (
                  <Stack key={t} direction="row" spacing={1} alignItems="center">
                    <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: color.primary }} />
                    <Typography variant="body2" color="text.secondary">
                      {t}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            </motion.div>
          </Grid>
          <Grid size={{ xs: 12, md: 6.5 }}>
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}>
              <ProductPreview />
            </motion.div>
          </Grid>
        </Grid>
      </Container>

      {/* How it works */}
      <Section tone="white" id="how">
        <SectionHeading kicker="How it works" title="From receipt to bank credit, without the chasing" body="Every claim follows the same transparent path. You always know which step it is on and who it is waiting for." />
        <Grid container spacing={{ xs: 2, md: 0 }}>
          {STEPS.map((s, i) => (
            <Grid key={s.n} size={{ xs: 12, sm: 6, md: 2 }}>
              <Reveal delay={i * 0.05}>
                <Box sx={{ pr: { md: 2.5 }, borderTop: `2px solid ${i === STEPS.length - 1 ? color.success : color.primary}`, pt: 2 }}>
                  <Typography className="tabular" variant="caption" sx={{ fontWeight: 600 }}>
                    {s.n}
                  </Typography>
                  <Typography variant="h5" sx={{ mt: 0.5 }}>
                    {s.title}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
                    {s.body}
                  </Typography>
                </Box>
              </Reveal>
            </Grid>
          ))}
        </Grid>
      </Section>

      {/* Features */}
      <Section>
        <SectionHeading kicker="Built for the person waiting on the money" title="Less paperwork, fewer surprises" />
        <Grid container spacing={2}>
          {FEATURES.map((f, i) => (
            <Grid key={f.title} size={{ xs: 12, sm: 6, md: 4 }}>
              <Reveal delay={(i % 3) * 0.05}>
                <Card sx={{ height: '100%', p: 3 }}>
                  <Typography variant="h5">{f.title}</Typography>
                  <Typography color="text.secondary" sx={{ mt: 1 }}>
                    {f.body}
                  </Typography>
                </Card>
              </Reveal>
            </Grid>
          ))}
        </Grid>

        <Reveal>
          <Card sx={{ mt: 2, p: { xs: 3, md: 4 }, bgcolor: color.ivory }}>
            <Grid container spacing={3} alignItems="center">
              <Grid size={{ xs: 12, md: 4 }}>
                <Typography variant="h4">India-ready from day one</Typography>
                <Typography color="text.secondary" sx={{ mt: 1 }}>
                  Designed around how Indian organizations actually reimburse.
                </Typography>
              </Grid>
              <Grid size={{ xs: 12, md: 8 }}>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
                  {INDIA.map((t) => (
                    <Stack key={t} direction="row" spacing={1.25} alignItems="center">
                      <Box sx={{ width: 16, height: 2, bgcolor: color.accent, flexShrink: 0 }} />
                      <Typography variant="body2">{t}</Typography>
                    </Stack>
                  ))}
                </Box>
              </Grid>
            </Grid>
          </Card>
        </Reveal>
      </Section>

      {/* Eligibility spotlight */}
      <Section tone="dark">
        <Grid container spacing={{ xs: 4, md: 8 }} alignItems="center">
          <Grid size={{ xs: 12, md: 6 }}>
            <SectionHeading inverted kicker="Transparent eligibility" title="Know what you’ll get back before you submit" body="Every claim is checked against limits, receipt rules and submission windows. You see the eligible amount, what isn’t covered and why — in plain language." />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <Reveal>
              <Card sx={{ p: 3 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }} spacing={1}>
                  <Typography variant="h6">Team dinner · ₹2,500</Typography>
                  <EligibilityBadge status="ELIGIBLE_WITH_LIMITATIONS" />
                </Stack>
                {[
                  ['Likely reimbursable', '₹1,500'],
                  ['Above policy limit', '₹1,000'],
                  ['Receipt', 'Attached'],
                ].map(([k, v]) => (
                  <Stack key={k} direction="row" justifyContent="space-between" sx={{ py: 1, borderTop: `1px solid ${color.border}` }}>
                    <Typography variant="body2" color="text.secondary">
                      {k}
                    </Typography>
                    <Typography variant="body2" className="tabular" sx={{ fontWeight: 600 }}>
                      {v}
                    </Typography>
                  </Stack>
                ))}
                <Typography variant="body2" sx={{ mt: 2, p: 1.5, bgcolor: color.ivory, borderRadius: 1.5 }}>
                  Meals are reimbursed up to ₹1,500 per claim. Submit the claim; the remaining ₹1,000 is above your policy limit.
                </Typography>
                <Typography variant="caption" component="div" sx={{ mt: 1.5 }}>
                  Advisory only — your approver makes the final decision. Sample data.
                </Typography>
              </Card>
            </Reveal>
          </Grid>
        </Grid>
      </Section>

      {/* Organization benefits */}
      <Section>
        <SectionHeading kicker="For organizations" title="Manageable for everyone who touches a claim" />
        <Grid container spacing={2}>
          {ROLES.map((r, i) => (
            <Grid key={r.role} size={{ xs: 12, md: 4 }}>
              <Reveal delay={i * 0.05}>
                <Card sx={{ p: 3, height: '100%' }}>
                  <Typography variant="h5" sx={{ mb: 2 }}>
                    {r.role}
                  </Typography>
                  <Stack spacing={1.25}>
                    {r.points.map((p) => (
                      <Stack key={p} direction="row" spacing={1.25}>
                        <Box sx={{ width: 5, height: 5, borderRadius: '50%', bgcolor: color.primary, mt: 1, flexShrink: 0 }} />
                        <Typography variant="body2" color="text.secondary">
                          {p}
                        </Typography>
                      </Stack>
                    ))}
                  </Stack>
                </Card>
              </Reveal>
            </Grid>
          ))}
        </Grid>
      </Section>

      {/* Testimonials */}
      <Section tone="ivory">
        <SectionHeading title="What teams tell us" body="Sample testimonials — illustrative. Names and roles are fictional." />
        <Grid container spacing={2}>
          {TESTIMONIALS.map((t, i) => (
            <Grid key={t.name} size={{ xs: 12, md: 4 }}>
              <Reveal delay={i * 0.05}>
                <Card sx={{ p: 3, height: '100%', display: 'flex', flexDirection: 'column' }}>
                  <Typography sx={{ flex: 1, fontSize: '1.0625rem', lineHeight: 1.6 }}>“{t.quote}”</Typography>
                  <Box sx={{ mt: 2.5, pt: 2, borderTop: `1px solid ${color.border}` }}>
                    <Typography variant="subtitle2">{t.name}</Typography>
                    <Typography variant="caption">{t.role}</Typography>
                  </Box>
                </Card>
              </Reveal>
            </Grid>
          ))}
        </Grid>
      </Section>

      {/* Pricing preview */}
      <Section>
        <Grid container spacing={4} alignItems="center">
          <Grid size={{ xs: 12, md: 5 }}>
            <SectionHeading kicker="Pricing" title="Start free. Pay per active user as you grow." body="Free for up to 5 users. Team and Business plans add approval workflows, finance tools and integrations." />
            <Button variant="outlined" component={RouterLink} to="/pricing" endIcon={<ArrowForwardRounded />} sx={{ mt: -2 }}>
              Compare plans
            </Button>
          </Grid>
          <Grid size={{ xs: 12, md: 7 }}>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: 1.5 }}>
              {[
                { name: 'Free', price: '₹0', note: 'up to 5 users' },
                { name: 'Team', price: '₹149', note: 'per user / month' },
                { name: 'Business', price: '₹299', note: 'per user / month' },
              ].map((p) => (
                <Card key={p.name} sx={{ p: 2.5, ...(p.name === 'Team' ? { borderColor: color.primary } : {}) }}>
                  <Typography variant="subtitle2" color="text.secondary">
                    {p.name}
                  </Typography>
                  <Typography variant="h3" className="tabular" sx={{ mt: 1 }}>
                    {p.price}
                  </Typography>
                  <Typography variant="caption">{p.note}</Typography>
                </Card>
              ))}
            </Box>
            <Typography variant="caption" sx={{ display: 'block', mt: 1 }}>
              Indicative pricing. Prices exclude 18% GST.
            </Typography>
          </Grid>
        </Grid>
      </Section>

      {/* FAQ */}
      <Section tone="white">
        <Grid container spacing={4}>
          <Grid size={{ xs: 12, md: 4 }}>
            <SectionHeading title="Questions, answered" body="Can’t find what you need? Talk to us." />
            <Button component={RouterLink} to="/contact" variant="outlined" sx={{ mt: -2 }}>
              Contact us
            </Button>
          </Grid>
          <Grid size={{ xs: 12, md: 8 }}>
            {FAQ.map((f) => (
              <Accordion key={f.q} disableGutters elevation={0} sx={{ borderBottom: `1px solid ${color.border}`, bgcolor: 'transparent', '&:before': { display: 'none' } }}>
                <AccordionSummary expandIcon={<ExpandMoreRounded />} sx={{ px: 0 }}>
                  <Typography variant="subtitle1">{f.q}</Typography>
                </AccordionSummary>
                <AccordionDetails sx={{ px: 0, pt: 0 }}>
                  <Typography color="text.secondary">{f.a}</Typography>
                </AccordionDetails>
              </Accordion>
            ))}
          </Grid>
        </Grid>
      </Section>

      <FinalCta />
    </>
  );
}

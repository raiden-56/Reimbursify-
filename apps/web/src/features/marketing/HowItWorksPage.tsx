import { Box, Card, Chip, Container, Grid, Stack, Typography } from '@mui/material';
import type { TimelineStep } from '@reimbursify/shared';
import { ClaimTimeline } from '@/components/claims';
import { color } from '@/theme/tokens';
import { FinalCta, Reveal, Section, SectionHeading } from './components';

const JOURNEY: TimelineStep[] = [
  { key: 'UPLOADED', label: 'Receipt uploaded', state: 'done' },
  { key: 'EXTRACTED', label: 'Information extracted', state: 'done' },
  { key: 'SUBMITTED', label: 'Claim submitted', state: 'done' },
  { key: 'MANAGER_REVIEW', label: 'Manager review', state: 'done' },
  { key: 'FINANCE_REVIEW', label: 'Finance verification', state: 'done' },
  { key: 'APPROVED', label: 'Approved', state: 'done' },
  { key: 'PAYMENT', label: 'Payment processing', state: 'current' },
  { key: 'REIMBURSED', label: 'Reimbursed', state: 'upcoming' },
];

const STAGES = [
  ['Receipt uploaded', 'The original file is validated and stored privately. Duplicate files are detected immediately.'],
  ['Information extracted', 'OCR reads the text and fields are parsed with a confidence score. Low-confidence fields are highlighted for you.'],
  ['Claim submitted', 'You confirm the details and the eligibility check. The claim is routed by your organization’s workflow.'],
  ['Manager review', 'Your manager sees the receipt, the policy check and any notes, and approves, partially approves or asks for more.'],
  ['Finance verification', 'Finance confirms the claim and schedules it for the next payment run.'],
  ['Approved', 'You see the approved amount and the expected payment date.'],
  ['Payment processing', 'Finance pays through the bank and records the method and UTR.'],
  ['Reimbursed', 'The payment reference appears on your claim. Done.'],
];

const WORKFLOWS = [
  { title: 'Normal reimbursement', flow: ['Upload', 'Extract', 'Verify', 'Eligibility', 'Submit', 'Manager', 'Finance', 'Paid'], body: 'Most claims follow the straight path. You only act twice: capture the receipt and confirm the claim.' },
  { title: 'Policy violation', flow: ['Upload', 'Policy check', 'Warning', 'Correct or explain', 'Submit', 'Review'], body: 'If an expense exceeds a limit or misses a rule, you see why before submitting. You can correct it or add an explanation; an authorised person still decides.' },
  { title: 'Missing document', flow: ['Submit', 'Document check', 'Request', 'Upload', 'Resume'], body: 'A reviewer can request a document. The claim waits with you, and returns to the same reviewer as soon as you respond.' },
  { title: 'Partial approval', flow: ['₹5,000 claimed', '₹3,500 approved', 'Finance pays ₹3,500', 'Explanation shown'], body: 'Approvers can approve part of an amount, with a required reason. You see exactly what wasn’t approved and why.' },
  { title: 'Payment failure', flow: ['Approved', 'Payment initiated', 'Failed', 'Finance notified', 'Retry', 'Paid'], body: 'If the bank returns a payment, the failure reason is recorded and you are told. Finance retries until it is paid.' },
  { title: 'Duplicate receipt', flow: ['Upload', 'Duplicate check', 'Existing claim shown', 'Your review', 'Continue with reason'], body: 'Matching invoices, images or amounts are flagged with the earlier claim. Legitimate repeat purchases can continue with an explanation — nothing is rejected automatically.' },
];

export default function HowItWorksPage() {
  return (
    <>
      <Container maxWidth="lg" sx={{ pt: { xs: 5, md: 9 }, pb: { xs: 4, md: 6 } }}>
        <Typography variant="subtitle2" sx={{ color: color.accent, mb: 1.5 }}>
          How it works
        </Typography>
        <Typography variant="h1" sx={{ fontSize: { xs: '2.125rem', md: '3rem' }, maxWidth: 760 }}>
          Eight clear steps from receipt to reimbursement
        </Typography>
        <Typography sx={{ mt: 2, color: color.textSecondary, fontSize: '1.125rem', maxWidth: 640 }}>
          Nobody should have to ask HR or finance where their money is. Every claim shows its stage, who it is waiting on and since when.
        </Typography>
        <Card sx={{ mt: 5, p: { xs: 2, md: 3 } }}>
          <ClaimTimeline orientation="horizontal" steps={JOURNEY} />
          <Typography variant="caption" sx={{ display: 'block', mt: 1 }}>
            Illustration of a claim currently in payment processing.
          </Typography>
        </Card>
      </Container>

      <Section tone="white">
        <Grid container spacing={2}>
          {STAGES.map(([t, b], i) => (
            <Grid key={t} size={{ xs: 12, sm: 6, md: 3 }}>
              <Reveal delay={(i % 4) * 0.04}>
                <Box sx={{ borderTop: `2px solid ${color.primary}`, pt: 2, pr: 1 }}>
                  <Typography variant="caption" className="tabular" sx={{ fontWeight: 600 }}>
                    Step {i + 1}
                  </Typography>
                  <Typography variant="h6" sx={{ mt: 0.5 }}>
                    {t}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
                    {b}
                  </Typography>
                </Box>
              </Reveal>
            </Grid>
          ))}
        </Grid>
      </Section>

      <Section>
        <SectionHeading kicker="Workflows" title="What happens when things don’t go perfectly" body="Real reimbursement is messy. Each situation has a defined path, a clear status and a full activity history." />
        <Grid container spacing={2}>
          {WORKFLOWS.map((w, i) => (
            <Grid key={w.title} size={{ xs: 12, md: 6 }}>
              <Reveal delay={(i % 2) * 0.05}>
                <Card sx={{ p: 3, height: '100%' }}>
                  <Typography variant="h5">{w.title}</Typography>
                  <Stack direction="row" sx={{ mt: 1.75, flexWrap: 'wrap', gap: 0.75 }} alignItems="center">
                    {w.flow.map((f, j) => (
                      <Stack key={f} direction="row" alignItems="center" spacing={0.75}>
                        <Chip size="small" label={f} sx={{ bgcolor: j === w.flow.length - 1 ? color.primarySoft : color.surfaceMuted, color: j === w.flow.length - 1 ? color.primary : color.text, border: `1px solid ${color.border}` }} />
                        {j < w.flow.length - 1 && (
                          <Typography variant="caption" aria-hidden>
                            →
                          </Typography>
                        )}
                      </Stack>
                    ))}
                  </Stack>
                  <Typography color="text.secondary" sx={{ mt: 1.75 }}>
                    {w.body}
                  </Typography>
                </Card>
              </Reveal>
            </Grid>
          ))}
        </Grid>
      </Section>
      <FinalCta title="See it with your own receipts." />
    </>
  );
}

import { Box, Card, Container, Grid, Stack, Typography } from '@mui/material';
import { color } from '@/theme/tokens';
import { FinalCta, Reveal, Section, SectionHeading } from './components';

const GROUPS = [
  {
    id: 'employees',
    role: 'For employees',
    title: 'Submit in seconds, then stop worrying about it',
    intro: 'The whole experience is built around capturing a receipt and knowing when your money will arrive.',
    items: [
      ['Camera-first capture', 'Photograph a receipt on your phone, upload JPG, PNG, WEBP, HEIC or PDF, or drop up to ten files at once.'],
      ['Readable extraction', 'Merchant, invoice number, date, total, GSTIN and CGST/SGST/IGST are read with a confidence for each field. Anything uncertain is highlighted for you to check.'],
      ['Eligibility before submission', 'See the likely reimbursable amount, the part above policy, and any missing documents — with a plain explanation.'],
      ['Claims prepared for you', 'Title, category, purpose and amount are filled in. Save as draft, add notes or attach documents before submitting.'],
      ['Grouped expense reports', 'Bundle a trip’s claims into one report and submit them together.'],
      ['Mileage and recurring bills', 'Per-kilometre mileage at your company’s rates, and reminders when a monthly internet or phone bill is due. Nothing is ever submitted without you.'],
      ['Live tracking', 'An 8-step timeline shows exactly where a claim is, who it is waiting on and the expected payment date.'],
      ['Policy assistant', 'Ask about your limits, missing documents or rejected claims and get answers grounded in your own data.'],
    ],
  },
  {
    id: 'managers',
    role: 'For managers',
    title: 'Approve with context, not guesswork',
    intro: 'Everything needed to decide is on one screen: the original receipt, extracted details and the policy check.',
    items: [
      ['One approval queue', 'Claims waiting on you, sorted by how long they have waited, with policy flags surfaced first.'],
      ['Partial approvals', 'Approve part of an amount with a required explanation so the employee understands the difference.'],
      ['Request documents', 'Send a claim back for information; it returns to you once the employee responds.'],
      ['Delegation', 'Hand your approvals to a colleague for a date range while you are away.'],
      ['Approval limits', 'Claims above your limit automatically escalate to your own manager.'],
      ['Team view', 'See spend and open claims across your reporting line.'],
    ],
  },
  {
    id: 'finance',
    role: 'For finance',
    title: 'From verification to reconciliation in one place',
    intro: 'Payments are recorded, never simulated. Reimbursify tracks what your bank actually did.',
    items: [
      ['Verification queue', 'Verify approved claims and schedule them for your configured payment cycle.'],
      ['Payment recording', 'Record NEFT, IMPS, RTGS, UPI or payroll payouts in batches with UTR references and proof.'],
      ['Failures and retries', 'Failed payments are tracked with the bank’s reason until they are paid.'],
      ['Duplicate detection', 'Same invoice, image or amount from the same merchant is flagged before money goes out.'],
      ['Reconciliation', 'Mark payments reconciled against bank statements and export the trail.'],
      ['Exports', 'CSV and Excel for pending, rejected, department-wise, reconciliation and audit reports.'],
    ],
  },
  {
    id: 'admins',
    role: 'For administrators',
    title: 'Your policy, enforced consistently',
    intro: 'Configure how reimbursement works in your organization without writing a line of code.',
    items: [
      ['Policy rules', 'Per-claim, monthly and annual limits, receipt and GST invoice thresholds, submission windows and non-reimbursable categories.'],
      ['Approval workflows', 'Multi-step routing by amount and category: reporting manager, department head, a specific person or a role.'],
      ['People and structure', 'Invite employees, assign managers, departments, teams and cost centres.'],
      ['Budgets', 'Monthly department budgets with utilisation tracking.'],
      ['Audit log', 'Every approval, payment, setting change and export is recorded.'],
      ['Integrations', 'Accounting exports built in; email, chat, storage and accounting connectors available on request.'],
    ],
  },
];

export default function FeaturesPage() {
  return (
    <>
      <Container maxWidth="lg" sx={{ pt: { xs: 5, md: 9 }, pb: { xs: 2, md: 4 } }}>
        <Typography variant="subtitle2" sx={{ color: color.accent, mb: 1.5 }}>
          Features
        </Typography>
        <Typography variant="h1" sx={{ fontSize: { xs: '2.125rem', md: '3rem' }, maxWidth: 760 }}>
          One reimbursement system for everyone involved
        </Typography>
        <Typography sx={{ mt: 2, color: color.textSecondary, fontSize: '1.125rem', maxWidth: 640 }}>
          Employees, managers, finance and administrators each get a workspace designed for their part of the process.
        </Typography>
        <Stack direction="row" spacing={1} sx={{ mt: 3, flexWrap: 'wrap', rowGap: 1 }}>
          {GROUPS.map((g) => (
            <Box key={g.id} component="a" href={`#${g.id}`} sx={{ px: 1.5, py: 0.75, border: `1px solid ${color.borderStrong}`, borderRadius: 1.5, color: color.text, textDecoration: 'none', fontSize: '0.875rem', fontWeight: 500, bgcolor: '#fff', '&:hover': { borderColor: color.primary } }}>
              {g.role}
            </Box>
          ))}
        </Stack>
      </Container>

      {GROUPS.map((g, gi) => (
        <Section key={g.id} id={g.id} tone={gi % 2 ? 'white' : 'plain'}>
          <Grid container spacing={{ xs: 3, md: 6 }}>
            <Grid size={{ xs: 12, md: 4 }}>
              <Box sx={{ position: { md: 'sticky' }, top: 96 }}>
                <SectionHeading kicker={g.role} title={g.title} body={g.intro} />
              </Box>
            </Grid>
            <Grid size={{ xs: 12, md: 8 }}>
              <Grid container spacing={2}>
                {g.items.map(([t, b], i) => (
                  <Grid key={t} size={{ xs: 12, sm: 6 }}>
                    <Reveal delay={(i % 2) * 0.05}>
                      <Card sx={{ p: 2.5, height: '100%' }}>
                        <Typography variant="h6">{t}</Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
                          {b}
                        </Typography>
                      </Card>
                    </Reveal>
                  </Grid>
                ))}
              </Grid>
            </Grid>
          </Grid>
        </Section>
      ))}
      <FinalCta />
    </>
  );
}

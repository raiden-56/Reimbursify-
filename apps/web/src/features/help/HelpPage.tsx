import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Accordion, AccordionDetails, AccordionSummary, Box, Button, Card, CardContent, Chip, Grid, MenuItem, Stack, TextField, Typography } from '@mui/material';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import { PageHeader, SectionCard } from '@/components/common';
import { useNotify } from '@/hooks';
import { useCreateTicketMutation, useSupportTicketsQuery } from '@/features/workspace/api';
import { color } from '@/theme/tokens';
import { ago } from '@/utils/format';

const FAQ = [
  { q: 'How do I submit a claim quickly?', a: 'Tap the camera button, photograph the receipt and review the details we extract. If everything looks right, press Submit — usually under 30 seconds.' },
  { q: 'Does the AI decide whether I get paid?', a: 'No. The policy check is advisory. It tells you what your organization’s rules are likely to allow. Your approver and finance team make the decision.' },
  { q: 'Why does a field say “low confidence”?', a: 'The receipt was hard to read in that spot — crumpled paper, glare or a faint print. Compare the field with your receipt and correct it if needed.' },
  { q: 'What if my claim is partially approved?', a: 'The claim page shows the approved amount and the reason for the difference. Only the approved amount is paid.' },
  { q: 'What happens if a payment fails?', a: 'You’ll be notified, and finance retries. Check that your bank details under Settings → Bank account are correct.' },
  { q: 'Why is my receipt flagged as a possible duplicate?', a: 'It matches an earlier receipt (same invoice number, merchant, date or amount, or an identical image). If it’s a genuine separate purchase, explain why — you can still submit.' },
  { q: 'Who can see my receipts?', a: 'You, the approvers on your claim, finance and your organization admins. Files are never available on public links.' },
  { q: 'Can I claim in another currency?', a: 'Yes. Choose the currency, enter the amount paid and the exchange rate from your card statement. Finance may verify the rate.' },
];

const schema = z.object({ subject: z.string().trim().min(4, 'At least 4 characters').max(140), body: z.string().trim().min(10, 'Tell us a little more (at least 10 characters)').max(4000), priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']) });

export default function HelpPage() {
  const [q, setQ] = useState('');
  const { data: tickets } = useSupportTicketsQuery();
  const [create, { isLoading }] = useCreateTicketMutation();
  const notify = useNotify();
  const { control, handleSubmit, reset, formState: { errors } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { subject: '', body: '', priority: 'MEDIUM' } });
  const faqs = FAQ.filter((f) => !q || (f.q + f.a).toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHeader title="Help and support" subtitle="Answers to common questions, or get in touch with the support team." crumbs={[{ label: 'Dashboard', to: '/app' }, { label: 'Help' }]} />
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 7 }}>
          <TextField value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search help" sx={{ mb: 2 }} />
          {faqs.map((f) => (
            <Accordion key={f.q} disableGutters variant="outlined" sx={{ mb: 1, borderRadius: '10px !important', '&:before': { display: 'none' } }}>
              <AccordionSummary expandIcon={<ExpandMoreRounded />}><Typography variant="subtitle2">{f.q}</Typography></AccordionSummary>
              <AccordionDetails><Typography variant="body2" color="text.secondary">{f.a}</Typography></AccordionDetails>
            </Accordion>
          ))}
          {!faqs.length && <Typography color="text.secondary">No matching answers. Try the policy assistant or contact support.</Typography>}
          <Card sx={{ mt: 2, bgcolor: color.ivory }}>
            <CardContent>
              <Typography variant="body2">
                Questions about your company’s rules? Ask the <RouterLink to="/app/assistant">policy assistant</RouterLink> or read your <RouterLink to="/app/policy">reimbursement policy</RouterLink>.
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 12, md: 5 }}>
          <Stack spacing={2.5}>
            <SectionCard title="Contact support">
              <Stack component="form" spacing={2} onSubmit={handleSubmit(async (v) => {
                try {
                  await create(v).unwrap();
                  notify.success('Request sent. We’ll reply here and by notification.');
                  reset();
                } catch (e) {
                  notify.error(e);
                }
              })}>
                <Controller control={control} name="subject" render={({ field }) => <TextField {...field} label="Subject" error={!!errors.subject} helperText={errors.subject?.message} />} />
                <Controller control={control} name="body" render={({ field }) => <TextField {...field} label="How can we help?" multiline minRows={4} error={!!errors.body} helperText={errors.body?.message} />} />
                <Controller control={control} name="priority" render={({ field }) => <TextField {...field} select label="Priority"><MenuItem value="LOW">Low</MenuItem><MenuItem value="MEDIUM">Normal</MenuItem><MenuItem value="HIGH">High</MenuItem><MenuItem value="URGENT">Urgent — blocking payments</MenuItem></TextField>} />
                <Box><Button type="submit" variant="contained" disabled={isLoading}>Send request</Button></Box>
              </Stack>
            </SectionCard>
            {!!tickets?.length && (
              <SectionCard title="Your requests">
                <Stack spacing={1.5}>
                  {tickets.map((t) => (
                    <Box key={t.id}>
                      <Stack direction="row" justifyContent="space-between" spacing={1}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>{t.subject}</Typography>
                        <Chip size="small" label={t.status.replace('_', ' ').toLowerCase()} />
                      </Stack>
                      <Typography variant="caption">{ago(t.createdAt)}{t.replies.length ? ` · ${t.replies.length} repl${t.replies.length > 1 ? 'ies' : 'y'}` : ''}</Typography>
                      {t.replies.slice(-1).map((r) => (
                        <Typography key={r.at} variant="body2" color="text.secondary" sx={{ mt: 0.5, pl: 1.5, borderLeft: `2px solid ${color.border}` }}>{r.author}: {r.body}</Typography>
                      ))}
                    </Box>
                  ))}
                </Stack>
              </SectionCard>
            )}
          </Stack>
        </Grid>
      </Grid>
    </>
  );
}

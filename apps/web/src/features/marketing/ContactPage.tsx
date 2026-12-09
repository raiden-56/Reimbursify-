import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Alert, Box, Button, Card, Container, Grid, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { errorMessage } from '@/services/api';
import { color } from '@/theme/tokens';
import { useSendContactMutation } from './api';

const schema = z.object({
  name: z.string().trim().min(2, 'Enter your name').max(80),
  email: z.string().trim().email('Enter a valid work email'),
  company: z.string().trim().max(120).optional().or(z.literal('')),
  teamSize: z.enum(['1-10', '11-50', '51-200', '201-1000', '1000+']),
  topic: z.enum(['DEMO', 'PRICING', 'SUPPORT', 'PARTNERSHIP', 'OTHER']),
  message: z.string().trim().min(10, 'Tell us a little more (at least 10 characters)').max(3000),
});
type Form = z.infer<typeof schema>;

const TOPICS: Record<Form['topic'], string> = { DEMO: 'Book a demo', PRICING: 'Pricing question', SUPPORT: 'Product support', PARTNERSHIP: 'Partnership', OTHER: 'Something else' };

export default function ContactPage() {
  const [send, { isLoading, error }] = useSendContactMutation();
  const [sent, setSent] = useState<string | null>(null);
  const { control, register, handleSubmit, reset, formState } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', email: '', company: '', teamSize: '11-50', topic: 'DEMO', message: '' },
  });
  const e = formState.errors;

  return (
    <Container maxWidth="lg" sx={{ pt: { xs: 5, md: 9 }, pb: 4 }}>
      <Grid container spacing={{ xs: 4, md: 8 }}>
        <Grid size={{ xs: 12, md: 5 }}>
          <Typography variant="subtitle2" sx={{ color: color.accent, mb: 1.5 }}>
            Contact
          </Typography>
          <Typography variant="h1" sx={{ fontSize: { xs: '2.125rem', md: '2.75rem' } }}>
            Talk to us
          </Typography>
          <Typography sx={{ mt: 2, color: color.textSecondary, fontSize: '1.0625rem' }}>
            Tell us about your team and how you reimburse today. We’ll reply within one working day.
          </Typography>
          <Stack spacing={2.5} sx={{ mt: 4 }}>
            {[
              ['Demos', 'A 30-minute walkthrough using your own policy and a few real receipts.'],
              ['Migration', 'We help you import categories, limits and your approval structure.'],
              ['Support', 'Existing customers can also raise tickets from Help inside the app.'],
            ].map(([t, b]) => (
              <Box key={t} sx={{ borderLeft: `2px solid ${color.primary}`, pl: 2 }}>
                <Typography variant="subtitle1">{t}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {b}
                </Typography>
              </Box>
            ))}
          </Stack>
        </Grid>
        <Grid size={{ xs: 12, md: 7 }}>
          <Card sx={{ p: { xs: 2.5, md: 4 } }}>
            {sent ? (
              <Stack spacing={2} alignItems="flex-start">
                <Typography variant="h4">Thanks, {sent}.</Typography>
                <Typography color="text.secondary">Your message has been received. We’ll get back to you by email within one working day.</Typography>
                <Button
                  variant="outlined"
                  onClick={() => {
                    reset();
                    setSent(null);
                  }}
                >
                  Send another message
                </Button>
              </Stack>
            ) : (
              <Box
                component="form"
                noValidate
                onSubmit={handleSubmit(async (v) => {
                  await send(v)
                    .unwrap()
                    .then(() => setSent(v.name.split(' ')[0]))
                    .catch(() => undefined);
                })}
              >
                <Grid container spacing={2}>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField label="Full name" autoComplete="name" {...register('name')} error={!!e.name} helperText={e.name?.message} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField label="Work email" type="email" autoComplete="email" {...register('email')} error={!!e.email} helperText={e.email?.message} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField label="Company (optional)" autoComplete="organization" {...register('company')} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Controller
                      control={control}
                      name="teamSize"
                      render={({ field }) => (
                        <TextField select label="Team size" {...field}>
                          {['1-10', '11-50', '51-200', '201-1000', '1000+'].map((s) => (
                            <MenuItem key={s} value={s}>
                              {s} people
                            </MenuItem>
                          ))}
                        </TextField>
                      )}
                    />
                  </Grid>
                  <Grid size={12}>
                    <Controller
                      control={control}
                      name="topic"
                      render={({ field }) => (
                        <TextField select label="What can we help with?" {...field}>
                          {Object.entries(TOPICS).map(([k, l]) => (
                            <MenuItem key={k} value={k}>
                              {l}
                            </MenuItem>
                          ))}
                        </TextField>
                      )}
                    />
                  </Grid>
                  <Grid size={12}>
                    <TextField label="Message" multiline minRows={5} {...register('message')} error={!!e.message} helperText={e.message?.message} />
                  </Grid>
                </Grid>
                {error && (
                  <Alert severity="error" sx={{ mt: 2 }}>
                    {errorMessage(error, 'Your message could not be sent. Please try again.')}
                  </Alert>
                )}
                <Button type="submit" variant="contained" size="large" disabled={isLoading} sx={{ mt: 3 }}>
                  {isLoading ? 'Sending…' : 'Send message'}
                </Button>
              </Box>
            )}
          </Card>
        </Grid>
      </Grid>
    </Container>
  );
}

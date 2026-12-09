import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordSchema } from '@reimbursify/shared';
import type { z } from 'zod';
import { Alert, Box, Button, Link, Stack, TextField, Typography } from '@mui/material';
import { errorMessage } from '@/services/api';
import { useForgotPasswordMutation } from './api';
import { AuthHeading, DevLinkAlert } from './components';

type Form = z.input<typeof forgotPasswordSchema>;

export default function ForgotPasswordPage() {
  const [forgot, { isLoading, error }] = useForgotPasswordMutation();
  const [done, setDone] = useState<{ email: string; devLink?: string } | null>(null);
  const { register, handleSubmit, formState } = useForm<Form>({ resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: '' } });

  if (done)
    return (
      <Box>
        <AuthHeading title="Check your email" subtitle={`If an account exists for ${done.email}, we’ve sent a link to reset your password. The link expires in 1 hour.`} />
        {done.devLink && <DevLinkAlert href={done.devLink} label="Open the password reset link" />}
        <Button component={RouterLink} to="/login" variant="outlined" fullWidth sx={{ mt: 3 }}>
          Back to sign in
        </Button>
      </Box>
    );

  return (
    <Box>
      <AuthHeading title="Reset your password" subtitle="Enter the email you use for Reimbursify and we’ll send you a reset link." />
      <Box
        component="form"
        noValidate
        onSubmit={handleSubmit(async (v) => {
          try {
            const r = await forgot({ email: v.email }).unwrap();
            setDone({ email: v.email, devLink: r.devResetLink });
          } catch {
            /* shown below */
          }
        })}
      >
        <Stack spacing={2}>
          <TextField label="Work email" type="email" autoComplete="email" autoFocus {...register('email')} error={!!formState.errors.email} helperText={formState.errors.email?.message} />
          {error && <Alert severity="error">{errorMessage(error)}</Alert>}
          <Button type="submit" variant="contained" size="large" disabled={isLoading} fullWidth>
            {isLoading ? 'Sending…' : 'Send reset link'}
          </Button>
        </Stack>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 3, textAlign: 'center' }}>
        Remembered it?{' '}
        <Link component={RouterLink} to="/login" underline="hover">
          Sign in
        </Link>
      </Typography>
    </Box>
  );
}

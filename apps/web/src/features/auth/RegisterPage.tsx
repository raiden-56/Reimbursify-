import { useEffect, useState } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { registerSchema } from '@reimbursify/shared';
import type { z } from 'zod';
import { Alert, Box, Button, Link, Stack, TextField, Typography } from '@mui/material';
import { useAppDispatch } from '@/store';
import { tokenReceived } from '@/store/authSlice';
import { api, errorMessage } from '@/services/api';
import { useInvitationQuery, useRegisterMutation } from './api';
import { AuthHeading, DevLinkAlert, PasswordField, PasswordHints } from './components';
import { safeNext } from './LoginPage';

type Form = z.input<typeof registerSchema>;

export default function RegisterPage() {
  const [params] = useSearchParams();
  const inviteToken = params.get('invite') ?? undefined;
  const invitation = useInvitationQuery(inviteToken ?? '', { skip: !inviteToken });
  const [registerUser, { isLoading, error }] = useRegisterMutation();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [pendingToken, setPendingToken] = useState<{ token: string; link: string } | null>(null);
  const { register, handleSubmit, watch, setValue, formState } = useForm<Form>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: '', email: '', password: '', organizationName: '' },
  });
  const e = formState.errors;
  const password = watch('password') ?? '';

  useEffect(() => {
    if (invitation.data) {
      setValue('email', invitation.data.email);
      if (invitation.data.name) setValue('name', invitation.data.name);
    }
  }, [invitation.data, setValue]);

  const finish = (token: string) => {
    dispatch(api.util.resetApiState());
    dispatch(tokenReceived(token));
    navigate(safeNext(params.get('next')), { replace: true });
  };

  if (pendingToken) {
    return (
      <Box>
        <AuthHeading title="Account created" subtitle="We’ve sent a link to verify your email address. You can start using Reimbursify right away." />
        <DevLinkAlert href={pendingToken.link} label="Open the email verification link" />
        <Button variant="contained" size="large" fullWidth sx={{ mt: 3 }} onClick={() => finish(pendingToken.token)}>
          Continue to Reimbursify
        </Button>
      </Box>
    );
  }

  return (
    <Box>
      <AuthHeading
        title={invitation.data ? `Join ${invitation.data.organizationName}` : 'Create your account'}
        subtitle={invitation.data ? 'You’ve been invited to submit and track reimbursements here.' : 'Set up in under a minute. Free for teams of up to 5.'}
      />
      {inviteToken && invitation.isError && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          This invitation link is invalid or has expired. You can still create an account, or ask your admin for a new invitation.
        </Alert>
      )}
      <Box
        component="form"
        noValidate
        onSubmit={handleSubmit(async (v) => {
          try {
            const r = await registerUser({
              name: v.name,
              email: v.email,
              password: v.password,
              organizationName: invitation.data ? undefined : v.organizationName || undefined,
              inviteToken: invitation.data ? inviteToken : undefined,
            }).unwrap();
            if (r.devVerificationLink) setPendingToken({ token: r.accessToken, link: r.devVerificationLink });
            else finish(r.accessToken);
          } catch {
            /* shown below */
          }
        })}
      >
        <Stack spacing={2}>
          <TextField label="Full name" autoComplete="name" autoFocus {...register('name')} slotProps={{ inputLabel: { shrink: !!watch('name') || undefined } }} error={!!e.name} helperText={e.name?.message} />
          <TextField
            label="Work email"
            type="email"
            autoComplete="email"
            {...register('email')}
            error={!!e.email}
            helperText={e.email?.message ?? (invitation.data ? 'Use the address your invitation was sent to.' : undefined)}
            slotProps={{ input: { readOnly: !!invitation.data }, inputLabel: { shrink: !!watch('email') || undefined } }}
          />
          <Box>
            <PasswordField label="Password" autoComplete="new-password" {...register('password')} error={!!e.password} helperText={e.password?.message} />
            <PasswordHints value={password} />
          </Box>
          {!invitation.data && (
            <TextField label="Organization name (optional)" autoComplete="organization" {...register('organizationName')} helperText="Leave blank if you’re joining by invitation. You become the organization’s admin." />
          )}
          {error && <Alert severity="error">{errorMessage(error, 'We couldn’t create your account. Please try again.')}</Alert>}
          <Button type="submit" variant="contained" size="large" disabled={isLoading || (!!inviteToken && invitation.isLoading)} fullWidth>
            {isLoading ? 'Creating account…' : 'Create account'}
          </Button>
        </Stack>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 3, textAlign: 'center' }}>
        Already have an account?{' '}
        <Link component={RouterLink} to={inviteToken ? `/login?next=${encodeURIComponent(`/invite/${inviteToken}`)}` : '/login'} underline="hover">
          Sign in
        </Link>
      </Typography>
    </Box>
  );
}

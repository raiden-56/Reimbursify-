import { useState } from 'react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { passwordSchema } from '@reimbursify/shared';
import { Alert, Box, Button, Stack } from '@mui/material';
import { errorMessage } from '@/services/api';
import { useResetPasswordMutation } from './api';
import { AuthHeading, PasswordField, PasswordHints } from './components';

const schema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: 'Passwords don’t match', path: ['confirm'] });
type Form = z.infer<typeof schema>;

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [reset, { isLoading, error }] = useResetPasswordMutation();
  const [done, setDone] = useState(false);
  const { register, handleSubmit, watch, formState } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { password: '', confirm: '' } });
  const e = formState.errors;

  if (!token)
    return (
      <Box>
        <AuthHeading title="Reset link missing" subtitle="This page needs the link from your reset email. Request a new one to continue." />
        <Button component={RouterLink} to="/forgot-password" variant="contained" fullWidth>
          Request a new link
        </Button>
      </Box>
    );

  if (done)
    return (
      <Box>
        <AuthHeading title="Password updated" subtitle="You’ve been signed out of other devices. Sign in with your new password." />
        <Button component={RouterLink} to="/login" variant="contained" size="large" fullWidth>
          Sign in
        </Button>
      </Box>
    );

  return (
    <Box>
      <AuthHeading title="Choose a new password" />
      <Box
        component="form"
        noValidate
        onSubmit={handleSubmit(async (v) => {
          try {
            await reset({ token, password: v.password }).unwrap();
            setDone(true);
          } catch {
            /* shown below */
          }
        })}
      >
        <Stack spacing={2}>
          <Box>
            <PasswordField label="New password" autoComplete="new-password" autoFocus {...register('password')} error={!!e.password} helperText={e.password?.message} />
            <PasswordHints value={watch('password') ?? ''} />
          </Box>
          <PasswordField label="Confirm new password" autoComplete="new-password" {...register('confirm')} error={!!e.confirm} helperText={e.confirm?.message} />
          {error && (
            <Alert severity="error" action={<Button color="inherit" size="small" component={RouterLink} to="/forgot-password">New link</Button>}>
              {errorMessage(error)}
            </Alert>
          )}
          <Button type="submit" variant="contained" size="large" disabled={isLoading} fullWidth>
            {isLoading ? 'Updating…' : 'Update password'}
          </Button>
        </Stack>
      </Box>
    </Box>
  );
}

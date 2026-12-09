import { useState } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema } from '@reimbursify/shared';
import type { z } from 'zod';
import { Alert, Box, Button, Collapse, Link, Stack, TextField, Typography } from '@mui/material';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import { useAppDispatch } from '@/store';
import { tokenReceived } from '@/store/authSlice';
import { api, errorMessage } from '@/services/api';
import { color } from '@/theme/tokens';
import { IS_DEMO } from '@/config';
import { useLoginMutation } from './api';
import { AuthHeading, PasswordField } from './components';

type Form = z.input<typeof loginSchema>;

const DEMO = [
  { email: 'priya@demo.reimbursify.test', role: 'Employee' },
  { email: 'arjun@demo.reimbursify.test', role: 'Manager' },
  { email: 'vikram@demo.reimbursify.test', role: 'Finance' },
  { email: 'ananya@demo.reimbursify.test', role: 'Org admin' },
  { email: 'admin@reimbursify.test', role: 'Platform admin' },
];

export function safeNext(next: string | null): string {
  if (next && (next.startsWith('/app') || next.startsWith('/invite/'))) return next;
  return '/app';
}

export default function LoginPage() {
  const [login, { isLoading, error }] = useLoginMutation();
  const [params] = useSearchParams();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [demoOpen, setDemoOpen] = useState(IS_DEMO);
  const { register, handleSubmit, setValue, watch, formState } = useForm<Form>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });
  const e = formState.errors;

  return (
    <Box>
      <AuthHeading title="Sign in" subtitle="Welcome back. Pick up where your claims left off." />
      <Box
        component="form"
        noValidate
        onSubmit={handleSubmit(async (v) => {
          try {
            const r = await login({ email: v.email, password: v.password }).unwrap();
            dispatch(api.util.resetApiState());
            dispatch(tokenReceived(r.accessToken));
            navigate(safeNext(params.get('next')), { replace: true });
          } catch {
            /* shown below */
          }
        })}
      >
        <Stack spacing={2}>
          <TextField label="Work email" type="email" autoComplete="email" autoFocus {...register('email')} slotProps={{ inputLabel: { shrink: !!watch('email') || undefined } }} error={!!e.email} helperText={e.email?.message} />
          <Box>
            <PasswordField label="Password" autoComplete="current-password" {...register('password')} slotProps={{ inputLabel: { shrink: !!watch('password') || undefined } }} error={!!e.password} helperText={e.password?.message} />
            <Box sx={{ textAlign: 'right', mt: 0.75 }}>
              <Link component={RouterLink} to="/forgot-password" variant="body2" underline="hover">
                Forgot password?
              </Link>
            </Box>
          </Box>
          {error && <Alert severity="error">{errorMessage(error, 'We couldn’t sign you in. Please try again.')}</Alert>}
          <Button type="submit" variant="contained" size="large" disabled={isLoading} fullWidth>
            {isLoading ? 'Signing in…' : 'Sign in'}
          </Button>
        </Stack>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 3, textAlign: 'center' }}>
        New to Reimbursify?{' '}
        <Link component={RouterLink} to={params.get('next') ? `/register?next=${encodeURIComponent(params.get('next')!)}` : '/register'} underline="hover">
          Create an account
        </Link>
      </Typography>

      <Box sx={{ mt: 4, border: `1px solid ${color.border}`, borderRadius: 2, bgcolor: '#fff' }}>
        <Button fullWidth onClick={() => setDemoOpen((o) => !o)} endIcon={<ExpandMoreRounded sx={{ transform: demoOpen ? 'rotate(180deg)' : 'none', transition: 'transform 150ms' }} />} sx={{ justifyContent: 'space-between', color: color.text, px: 2, py: 1.25 }} aria-expanded={demoOpen}>
          Demo accounts
        </Button>
        <Collapse in={demoOpen}>
          <Box sx={{ px: 2, pb: 2 }}>
            <Typography variant="caption" component="div" sx={{ mb: 1.25 }}>
              {IS_DEMO ? 'This is a read-only demo with sample data, so changes aren’t saved. ' : 'Demo environment only. '}Every account uses the password <strong>Demo@12345</strong>. Select one to fill the form.
            </Typography>
            <Stack spacing={0.75}>
              {DEMO.map((d) => (
                <Box
                  key={d.email}
                  component="button"
                  type="button"
                  onClick={() => {
                    setValue('email', d.email, { shouldValidate: true });
                    setValue('password', 'Demo@12345', { shouldValidate: true });
                  }}
                  sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, border: `1px solid ${color.border}`, borderRadius: 1.5, px: 1.5, py: 1, bgcolor: color.surfaceMuted, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', '&:hover': { borderColor: color.primary } }}
                >
                  <Typography variant="body2" noWrap sx={{ minWidth: 0 }}>
                    {d.email}
                  </Typography>
                  <Typography variant="caption" sx={{ flexShrink: 0 }}>
                    {d.role}
                  </Typography>
                </Box>
              ))}
            </Stack>
          </Box>
        </Collapse>
      </Box>
    </Box>
  );
}

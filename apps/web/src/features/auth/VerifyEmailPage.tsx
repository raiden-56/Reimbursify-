import { useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, Stack, Typography } from '@mui/material';
import { useAppSelector } from '@/store';
import { errorMessage } from '@/services/api';
import { useResendVerificationMutation, useVerifyEmailMutation } from './api';
import { AuthHeading, DevLinkAlert } from './components';

export default function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const authed = useAppSelector((s) => s.auth.status) === 'authenticated';
  const [verify, verifyState] = useVerifyEmailMutation();
  const [resend, resendState] = useResendVerificationMutation();
  const [devLink, setDevLink] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (token && !started.current) {
      started.current = true;
      verify({ token });
    }
  }, [token, verify]);

  const continueTo = authed ? '/app' : '/login';

  if (token) {
    if (verifyState.isLoading || verifyState.isUninitialized)
      return (
        <Stack alignItems="center" spacing={2} sx={{ py: 6 }}>
          <CircularProgress size={28} />
          <Typography color="text.secondary">Verifying your email…</Typography>
        </Stack>
      );
    if (verifyState.isSuccess)
      return (
        <Box>
          <AuthHeading title="Email verified" subtitle="Thanks — your email address is confirmed." />
          <Button component={RouterLink} to={continueTo} variant="contained" size="large" fullWidth>
            {authed ? 'Go to dashboard' : 'Sign in'}
          </Button>
        </Box>
      );
    return (
      <Box>
        <AuthHeading title="We couldn’t verify your email" />
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorMessage(verifyState.error, 'This verification link is invalid or has expired.')}
        </Alert>
        {authed ? (
          <ResendBlock onResend={async () => setDevLink((await resend().unwrap()).devVerificationLink ?? null)} loading={resendState.isLoading} sent={resendState.isSuccess} devLink={devLink} error={resendState.error} />
        ) : (
          <Typography color="text.secondary">Sign in to request a new verification link.</Typography>
        )}
        <Button component={RouterLink} to={continueTo} variant="outlined" fullWidth sx={{ mt: 3 }}>
          {authed ? 'Back to dashboard' : 'Sign in'}
        </Button>
      </Box>
    );
  }

  return (
    <Box>
      <AuthHeading title="Verify your email" subtitle="Open the link we emailed you to confirm your address." />
      {authed ? (
        <ResendBlock
          onResend={async () => {
            const r = await resend().unwrap();
            setDevLink(r.devVerificationLink ?? null);
          }}
          loading={resendState.isLoading}
          sent={resendState.isSuccess}
          already={resendState.data?.alreadyVerified}
          devLink={devLink}
          error={resendState.error}
        />
      ) : (
        <Button component={RouterLink} to="/login?next=/app" variant="contained" fullWidth>
          Sign in to resend the link
        </Button>
      )}
    </Box>
  );
}

function ResendBlock({ onResend, loading, sent, already, devLink, error }: { onResend: () => Promise<void>; loading: boolean; sent: boolean; already?: boolean; devLink: string | null; error: unknown }) {
  return (
    <Box>
      {sent && !already && <Alert severity="success">A new verification link has been sent.</Alert>}
      {already && <Alert severity="success">Your email is already verified.</Alert>}
      {error ? <Alert severity="error">{errorMessage(error)}</Alert> : null}
      {devLink && <DevLinkAlert href={devLink} label="Open the email verification link" />}
      {!already && (
        <Button variant="contained" fullWidth sx={{ mt: 2 }} disabled={loading} onClick={() => onResend().catch(() => undefined)}>
          {loading ? 'Sending…' : 'Resend verification email'}
        </Button>
      )}
    </Box>
  );
}

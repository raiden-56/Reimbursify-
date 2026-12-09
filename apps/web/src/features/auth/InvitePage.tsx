import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { Alert, Box, Button, Card, Chip, Skeleton, Stack, Typography } from '@mui/material';
import { ROLE_LABELS, type OrgRole } from '@reimbursify/shared';
import { useAppDispatch, useAppSelector } from '@/store';
import { tokenReceived } from '@/store/authSlice';
import { api, errorMessage } from '@/services/api';
import { color } from '@/theme/tokens';
import { useAcceptInvitationMutation, useInvitationQuery } from './api';
import { AuthHeading } from './components';

export default function InvitePage() {
  const { token = '' } = useParams();
  const { data, isLoading, isError } = useInvitationQuery(token, { skip: !token });
  const authed = useAppSelector((s) => s.auth.status) === 'authenticated';
  const [accept, acceptState] = useAcceptInvitationMutation();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  if (isLoading)
    return (
      <Box>
        <Skeleton width="70%" height={40} />
        <Skeleton width="90%" />
        <Skeleton variant="rounded" height={120} sx={{ mt: 3 }} />
      </Box>
    );

  if (isError || !data)
    return (
      <Box>
        <AuthHeading title="Invitation not available" subtitle="This invitation is invalid, has already been used or has expired. Ask your organization admin to send a new one." />
        <Button component={RouterLink} to={authed ? '/app' : '/login'} variant="outlined" fullWidth>
          {authed ? 'Go to dashboard' : 'Sign in'}
        </Button>
      </Box>
    );

  return (
    <Box>
      <AuthHeading title={`Join ${data.organizationName}`} subtitle="You’ve been invited to submit and track reimbursements with your team." />
      <Card sx={{ p: 2.5, mb: 3 }}>
        <Typography variant="caption">Invitation for</Typography>
        <Typography variant="subtitle1" sx={{ wordBreak: 'break-all' }}>
          {data.email}
        </Typography>
        <Stack direction="row" spacing={0.75} sx={{ mt: 1.5, flexWrap: 'wrap', rowGap: 0.75 }}>
          {data.roles.map((r) => (
            <Chip key={r} size="small" label={ROLE_LABELS[r as OrgRole] ?? r} sx={{ bgcolor: color.primarySoft, color: color.primary }} />
          ))}
        </Stack>
      </Card>

      {authed ? (
        <Stack spacing={2}>
          {acceptState.error ? <Alert severity="error">{errorMessage(acceptState.error)}</Alert> : null}
          <Button
            variant="contained"
            size="large"
            fullWidth
            disabled={acceptState.isLoading}
            onClick={async () => {
              try {
                const r = await accept(token).unwrap();
                dispatch(api.util.resetApiState());
                dispatch(tokenReceived(r.accessToken));
                navigate('/app', { replace: true });
              } catch {
                /* shown above */
              }
            }}
          >
            {acceptState.isLoading ? 'Joining…' : 'Accept invitation'}
          </Button>
          <Typography variant="caption" align="center">
            You must be signed in as {data.email} to accept.
          </Typography>
        </Stack>
      ) : (
        <Stack spacing={1.25}>
          {data.hasAccount ? (
            <>
              <Button component={RouterLink} to={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} variant="contained" size="large" fullWidth>
                Sign in to accept
              </Button>
              <Typography variant="caption" align="center">
                An account already exists for this email.
              </Typography>
            </>
          ) : (
            <>
              <Button component={RouterLink} to={`/register?invite=${encodeURIComponent(token)}`} variant="contained" size="large" fullWidth>
                Create account
              </Button>
              <Button component={RouterLink} to={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} variant="outlined" size="large" fullWidth>
                I already have an account
              </Button>
            </>
          )}
        </Stack>
      )}
    </Box>
  );
}

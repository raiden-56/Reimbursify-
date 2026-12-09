import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Button, Card, Chip, Grid, Stack, Typography } from '@mui/material';
import { ErrorState, LoadingRows, PageHeader } from '@/components/common';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useNotify, useSession } from '@/hooks';
import { color } from '@/theme/tokens';
import { date } from '@/utils/format';
import { useIntegrationActionMutation, useIntegrationsQuery, type Integration } from './api';

const STATUS: Record<Integration['status'], { label: string; bg: string; fg: string }> = {
  NOT_CONNECTED: { label: 'Not connected', bg: '#EEEFEA', fg: '#5F655E' },
  PENDING_AUTHORIZATION: { label: 'Awaiting authorization', bg: color.warningSoft, fg: '#9A6A1C' },
  CONNECTED: { label: 'Connected', bg: color.successSoft, fg: '#1D6B48' },
  ERROR: { label: 'Error', bg: color.errorSoft, fg: '#A2453D' },
};

function IntegrationCard({ it }: { it: Integration }) {
  const { isFinance } = useSession();
  const notify = useNotify();
  const [act, { isLoading }] = useIntegrationActionMutation();
  const [confirm, setConfirm] = useState(false);
  const s = STATUS[it.status];
  const run = async (action: 'request' | 'disconnect') => {
    try {
      await act({ provider: it.provider, action }).unwrap();
      notify.success(action === 'request' ? `Connection to ${it.name} requested` : `${it.name} disconnected`);
      setConfirm(false);
    } catch (e) {
      notify.error(e);
    }
  };
  const builtIn = it.provider === 'ACCOUNTING_EXPORT';
  return (
    <Card sx={{ p: 2, height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
        <Typography variant="subtitle1">{it.name}</Typography>
        <Chip size="small" label={builtIn ? 'Built in' : s.label} sx={{ bgcolor: builtIn ? color.successSoft : s.bg, color: builtIn ? '#1D6B48' : s.fg, flexShrink: 0 }} />
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, flex: 1 }}>
        {it.description}
      </Typography>
      {it.status === 'PENDING_AUTHORIZATION' && (
        <Typography variant="caption" component="div" sx={{ mt: 1 }}>
          Requested. A platform administrator must configure the OAuth app before anyone can authorize it.
        </Typography>
      )}
      {it.connectedAt && <Typography variant="caption" sx={{ mt: 1 }}>Connected {date(it.connectedAt)}</Typography>}
      {it.lastError && <Typography variant="caption" color="error" sx={{ mt: 1 }}>{it.lastError}</Typography>}
      <Box sx={{ mt: 2 }}>
        {builtIn ? (
          isFinance ? (
            <Button size="small" variant="outlined" component={RouterLink} to="/app/finance/reports">
              Open export center
            </Button>
          ) : (
            <Typography variant="caption">Finance team members download CSV and Excel exports from Reports and exports.</Typography>
          )
        ) : it.status === 'NOT_CONNECTED' ? (
          <Button size="small" variant="outlined" disabled={isLoading} onClick={() => run('request')}>
            Request connection
          </Button>
        ) : (
          <Button size="small" color="error" disabled={isLoading} onClick={() => setConfirm(true)}>
            {it.status === 'PENDING_AUTHORIZATION' ? 'Cancel request' : 'Disconnect'}
          </Button>
        )}
      </Box>
      <ConfirmDialog
        open={confirm}
        title={it.status === 'PENDING_AUTHORIZATION' ? `Cancel the ${it.name} request?` : `Disconnect ${it.name}?`}
        body="Reimbursify will stop using this integration. You can request it again later."
        confirmLabel={it.status === 'PENDING_AUTHORIZATION' ? 'Cancel request' : 'Disconnect'}
        tone="error"
        loading={isLoading}
        onClose={() => setConfirm(false)}
        onConfirm={() => run('disconnect')}
      />
    </Card>
  );
}

export default function IntegrationsPage() {
  const { data, isLoading, error, refetch } = useIntegrationsQuery();
  const groups = new Map<string, Integration[]>();
  for (const it of data ?? []) groups.set(it.category, [...(groups.get(it.category) ?? []), it]);

  return (
    <Box>
      <PageHeader title="Integrations" subtitle="Optional connections to email, chat, storage and accounting tools." crumbs={[{ label: 'Organization', to: '/app/org' }, { label: 'Integrations' }]} />
      <Alert severity="info" sx={{ mb: 2 }}>
        Each integration needs an OAuth app configured by the platform and authorization from your admin. Nothing is connected or simulated until that happens — requesting a connection only records your intent.
      </Alert>
      {error && <ErrorState error={error} onRetry={refetch} />}
      {isLoading ? (
        <LoadingRows rows={4} height={120} />
      ) : (
        <Stack spacing={3}>
          {[...groups.entries()].map(([cat, items]) => (
            <Box key={cat}>
              <Typography variant="h6" sx={{ mb: 1.25 }}>
                {cat}
              </Typography>
              <Grid container spacing={2}>
                {items.map((it) => (
                  <Grid key={it.provider} size={{ xs: 12, sm: 6, lg: 4 }}>
                    <IntegrationCard it={it} />
                  </Grid>
                ))}
              </Grid>
            </Box>
          ))}
        </Stack>
      )}
    </Box>
  );
}

import { useEffect, useState } from 'react';
import { Alert, Box, Button, Card, Stack, Switch, Typography } from '@mui/material';
import { ErrorState, PageHeader, PageLoader } from '@/components/common';
import { useNotify } from '@/hooks';
import { color } from '@/theme/tokens';
import { usePlatformSettingsQuery, useSavePlatformSettingsMutation } from './api';

const FEATURES: Record<string, { label: string; description: string }> = {
  assistant: { label: 'Policy assistant', description: 'Lets employees ask questions about their policy and claims. Answers use only their organization’s rules and their own data.' },
  mileageClaims: { label: 'Mileage claims', description: 'Per-kilometre claims for personal vehicles, using each organization’s configured rates.' },
  recurringExpenses: { label: 'Recurring expenses', description: 'Reminders when a monthly bill such as internet or mobile is due. Claims are never submitted automatically.' },
  bulkApprovals: { label: 'Bulk approvals', description: 'Lets managers approve several in-policy claims at once. Flagged claims still need individual review.' },
  emailReceiptForwarding: { label: 'Email receipt forwarding', description: 'Accept receipts forwarded to a dedicated address. Requires an inbound email provider to be configured.' },
  selfServeSignup: { label: 'Self-serve sign-up', description: 'Allow new organizations to register without an invitation.' },
};

export default function GlobalConfigPage() {
  const { data, isLoading, error, refetch } = usePlatformSettingsQuery();
  const [save, { isLoading: saving }] = useSavePlatformSettingsMutation();
  const notify = useNotify();
  const [features, setFeatures] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (data) setFeatures(data.features);
  }, [data]);

  if (isLoading) return <PageLoader />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;
  const dirty = Object.keys(features).some((k) => features[k] !== data.features[k]);

  return (
    <Box>
      <PageHeader
        title="Global configuration"
        subtitle="Platform-wide feature flags."
        crumbs={[{ label: 'Platform', to: '/app/platform' }, { label: 'Global configuration' }]}
        actions={
          <>
            <Button variant="outlined" disabled={!dirty || saving} onClick={() => setFeatures(data.features)}>
              Discard
            </Button>
            <Button
              variant="contained"
              disabled={!dirty || saving}
              onClick={async () => {
                try {
                  await save({ features }).unwrap();
                  notify.success('Configuration saved');
                } catch (e) {
                  notify.error(e);
                }
              }}
            >
              {saving ? 'Saving…' : 'Save changes'}
            </Button>
          </>
        }
      />
      <Alert severity="info" sx={{ mb: 2 }}>
        Flags are stored centrally and recorded in the platform log. Secrets such as AI keys are configured as server environment variables, never here.
      </Alert>
      <Card>
        {Object.keys(features).map((k, i) => {
          const meta = FEATURES[k] ?? { label: k, description: '' };
          return (
            <Stack key={k} direction="row" spacing={2} alignItems="center" sx={{ px: 2.5, py: 2, borderTop: i ? `1px solid ${color.border}` : 'none' }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="subtitle2">{meta.label}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {meta.description}
                </Typography>
              </Box>
              <Switch checked={!!features[k]} onChange={(e) => setFeatures({ ...features, [k]: e.target.checked })} inputProps={{ 'aria-label': meta.label }} />
            </Stack>
          );
        })}
      </Card>
    </Box>
  );
}

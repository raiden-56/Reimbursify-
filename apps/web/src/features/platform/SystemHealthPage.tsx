import { useState } from 'react';
import { Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Grid, Stack, Typography } from '@mui/material';
import RefreshRounded from '@mui/icons-material/RefreshRounded';
import { EmptyState, ErrorState, KeyValue, PageHeader, PageLoader, SectionCard } from '@/components/common';
import { color } from '@/theme/tokens';
import { ago, dateTime } from '@/utils/format';
import { useEmailOutboxQuery, useSystemHealthQuery, type OutboxEmail } from './api';

function Dot({ ok }: { ok: boolean }) {
  return <Box component="span" sx={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', bgcolor: ok ? color.success : color.error, mr: 1 }} />;
}

function uptime(s: number) {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return [d ? `${d}d` : null, h ? `${h}h` : null, `${m}m`].filter(Boolean).join(' ');
}

export default function SystemHealthPage() {
  const { data, isLoading, isFetching, error, refetch, fulfilledTimeStamp } = useSystemHealthQuery(undefined, { pollingInterval: 30_000 });
  const outbox = useEmailOutboxQuery();
  const [mail, setMail] = useState<OutboxEmail | null>(null);
  if (isLoading) return <PageLoader />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;

  const healthy = data.status === 'healthy';
  return (
    <Box>
      <PageHeader
        title="System health"
        subtitle={`Refreshes every 30 seconds${fulfilledTimeStamp ? ` · checked ${ago(new Date(fulfilledTimeStamp).toISOString())}` : ''}`}
        crumbs={[{ label: 'Platform', to: '/app/platform' }, { label: 'System health' }]}
        actions={
          <Button
            variant="outlined"
            startIcon={<RefreshRounded />}
            disabled={isFetching}
            onClick={() => {
              refetch();
              outbox.refetch();
            }}
          >
            {isFetching ? 'Checking…' : 'Refresh'}
          </Button>
        }
      />
      <Box sx={{ mb: 2, p: 2, borderRadius: 2, border: `1px solid ${healthy ? color.successSoft : color.warningSoft}`, bgcolor: healthy ? color.successSoft : color.warningSoft }}>
        <Typography variant="subtitle1">
          <Dot ok={healthy} />
          {healthy ? 'All systems are operating normally' : 'Degraded — one or more checks need attention'}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Up {uptime(data.uptimeSeconds)} · Node {data.node} · {data.environment}
        </Typography>
      </Box>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 6, lg: 4 }}>
          <SectionCard title="Database">
            <Stack spacing={1.5}>
              <KeyValue label="Status" value={<><Dot ok={data.database.ok} />{data.database.ok ? 'Connected' : 'Unreachable'}</>} />
              <KeyValue label="Query latency" value={`${data.database.latencyMs} ms`} />
              {data.database.error && <KeyValue label="Error" value={data.database.error} mono />}
            </Stack>
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, md: 6, lg: 4 }}>
          <SectionCard title="Receipt processing">
            <Stack spacing={1.5}>
              <KeyValue label="Stuck for over 10 minutes" value={<><Dot ok={data.queue.stuckReceipts === 0} />{data.queue.stuckReceipts}</>} />
              <KeyValue label="Failed in the last 24 hours" value={data.queue.failedLast24h} />
            </Stack>
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, md: 6, lg: 4 }}>
          <SectionCard title="Storage and memory">
            <Stack spacing={1.5}>
              <KeyValue label="Receipt storage" value={<><Dot ok={data.storage.ok} />{data.storage.driver} · {data.storage.ok ? 'writable' : 'not writable'}</>} />
              <KeyValue label="Memory" value={`${data.memory.rssMb} MB resident · ${data.memory.heapUsedMb} MB heap`} />
            </Stack>
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, lg: 6 }}>
          <SectionCard title="Providers">
            <Grid container spacing={1.5}>
              <Grid size={6}>
                <KeyValue label="OCR" value={data.providers.ocr} />
              </Grid>
              <Grid size={6}>
                <KeyValue label="AI" value={data.providers.aiConfigured ? data.providers.ai : `${data.providers.ai} (not configured)`} />
              </Grid>
              <Grid size={6}>
                <KeyValue label="Email" value={data.providers.email === 'log' ? 'Log only (development)' : data.providers.email} />
              </Grid>
              <Grid size={6}>
                <KeyValue label="Malware scanner" value={<Chip size="small" label={data.providers.malwareScanner} sx={{ bgcolor: color.warningSoft, color: '#9A6A1C' }} />} />
              </Grid>
            </Grid>
            <Typography variant="caption" component="div" sx={{ mt: 1.5 }}>
              Uploaded files are type-checked by their contents. No malware scanner is connected, so files are recorded as “not scanned” rather than “clean”.
            </Typography>
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, lg: 6 }}>
          <SectionCard title="Development email log" subtitle={`${data.email.loggedLast24h} messages logged in the last 24 hours. With the log provider, emails are recorded here instead of being sent.`}>
            {outbox.isLoading ? (
              <Typography variant="body2" color="text.secondary">Loading…</Typography>
            ) : !outbox.data?.length ? (
              <EmptyState compact title="No emails logged yet" />
            ) : (
              <Stack divider={<Box sx={{ borderTop: `1px solid ${color.border}` }} />} sx={{ maxHeight: 360, overflowY: 'auto' }}>
                {outbox.data.slice(0, 20).map((m) => (
                  <Box key={m.id} role="button" tabIndex={0} onClick={() => setMail(m)} onKeyDown={(e) => e.key === 'Enter' && setMail(m)} sx={{ py: 1, cursor: 'pointer', '&:hover': { bgcolor: color.surfaceMuted } }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                      {m.subject}
                    </Typography>
                    <Typography variant="caption" noWrap component="div">
                      To {m.to} · {ago(m.createdAt)}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            )}
          </SectionCard>
        </Grid>
      </Grid>
      <Dialog open={!!mail} onClose={() => setMail(null)} maxWidth="sm" fullWidth>
        {mail && (
          <>
            <DialogTitle>{mail.subject}</DialogTitle>
            <DialogContent>
              <Typography variant="caption" component="div" sx={{ mb: 1.5 }}>
                To {mail.to} · {dateTime(mail.createdAt)} · {mail.provider}
              </Typography>
              <Box component="pre" sx={{ m: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: 'inherit', fontSize: '0.875rem' }}>
                {mail.body}
              </Box>
            </DialogContent>
            <DialogActions>
              <Button variant="contained" onClick={() => setMail(null)}>
                Close
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </Box>
  );
}

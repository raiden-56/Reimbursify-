import { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Alert, Box, Card, Chip, Grid, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { RECEIPT_STAGE_LABELS, type ReceiptStatus } from '@reimbursify/shared';
import { EmptyState, ErrorState, KeyValue, PageHeader, PageLoader, SectionCard } from '@/components/common';
import { DataTable } from '@/components/tables/DataTable';
import { color } from '@/theme/tokens';
import { dateTime } from '@/utils/format';
import { useAiUsageQuery, type AiUsage } from './api';

type ProviderRow = AiUsage['providers'][number];

export default function AiUsagePage() {
  const [days, setDays] = useState(30);
  const { data, isLoading, isFetching, error, refetch } = useAiUsageQuery({ days });

  const columns = useMemo<ColumnDef<ProviderRow, unknown>[]>(
    () => [
      { id: 'kind', header: 'Task', cell: ({ row }) => row.original.kind.charAt(0) + row.original.kind.slice(1).toLowerCase() },
      { id: 'provider', header: 'Provider', cell: ({ row }) => row.original.provider },
      { id: 'calls', header: 'Calls', meta: { align: 'right' }, cell: ({ row }) => row.original.calls.toLocaleString('en-IN') },
      {
        id: 'success',
        header: 'Success rate',
        meta: { align: 'right' },
        cell: ({ row }) => (
          <Typography variant="body2" className="tabular" sx={{ color: row.original.successRate < 0.9 ? color.error : undefined, fontWeight: 600 }}>
            {(row.original.successRate * 100).toFixed(1)}%
          </Typography>
        ),
      },
      { id: 'ms', header: 'Avg duration', meta: { align: 'right' }, cell: ({ row }) => `${row.original.avgMs.toLocaleString('en-IN')} ms` },
      { id: 'tokens', header: 'Tokens in / out', meta: { align: 'right' }, cell: ({ row }) => (row.original.inputTokens || row.original.outputTokens ? `${row.original.inputTokens.toLocaleString('en-IN')} / ${row.original.outputTokens.toLocaleString('en-IN')}` : '—') },
    ],
    [],
  );

  if (isLoading) return <PageLoader />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;

  const totalCalls = data.daily.reduce((s, d) => s + d.success + d.failed, 0);

  return (
    <Box>
      <PageHeader
        title="AI and OCR usage"
        subtitle="Every OCR run, extraction and assistant answer is logged with its outcome and duration."
        crumbs={[{ label: 'Platform', to: '/app/platform' }, { label: 'AI and OCR usage' }]}
        actions={
          <TextField select size="small" value={days} onChange={(e) => setDays(Number(e.target.value))} sx={{ width: 150 }} label="Period">
            <MenuItem value={7}>Last 7 days</MenuItem>
            <MenuItem value={30}>Last 30 days</MenuItem>
            <MenuItem value={90}>Last 90 days</MenuItem>
          </TextField>
        }
      />
      <SectionCard title="Configuration" sx={{ mb: 2 }}>
        <Grid container spacing={2}>
          <Grid size={{ xs: 6, md: 3 }}>
            <KeyValue label="OCR provider" value={data.config.ocrProvider === 'tesseract' ? 'Tesseract (local, free)' : data.config.ocrProvider} />
          </Grid>
          <Grid size={{ xs: 6, md: 3 }}>
            <KeyValue label="PDF text layer" value="Built in" />
          </Grid>
          <Grid size={{ xs: 6, md: 3 }}>
            <KeyValue label="AI extraction" value={data.config.aiConfigured ? `${data.config.aiProvider} · ${data.config.model}` : 'Off — rules-based parser'} />
          </Grid>
          <Grid size={{ xs: 6, md: 3 }}>
            <Stack spacing={0.25}>
              <Typography variant="caption">Status</Typography>
              <Chip size="small" label={data.config.aiConfigured ? 'AI configured' : 'AI not configured'} sx={{ alignSelf: 'flex-start', bgcolor: data.config.aiConfigured ? color.successSoft : color.slateSoft, color: data.config.aiConfigured ? '#1D6B48' : '#46545B' }} />
            </Stack>
          </Grid>
        </Grid>
        {!data.config.aiConfigured && (
          <Alert severity="info" sx={{ mt: 2 }}>
            Set AI_PROVIDER=gemini and GEMINI_API_KEY on the API server to enable image-based extraction. Keys stay on the server and are never sent to browsers.
          </Alert>
        )}
      </SectionCard>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, lg: 8 }}>
          <SectionCard title="Daily calls" subtitle={`${totalCalls.toLocaleString('en-IN')} calls in the period`}>
            {totalCalls === 0 ? (
              <EmptyState compact title="No AI or OCR calls in this period" body="Usage appears here once receipts are uploaded." />
            ) : (
              <Box sx={{ height: 260 }}>
                <ResponsiveContainer>
                  <BarChart data={data.daily} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke={color.border} />
                    <XAxis dataKey="date" tickFormatter={(d: string) => d.slice(5)} tick={{ fontSize: 11, fill: color.textSecondary }} axisLine={false} tickLine={false} minTickGap={16} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: color.textSecondary }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: color.primaryTint }} contentStyle={{ borderRadius: 8, border: `1px solid ${color.border}`, fontSize: 12 }} />
                    <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="success" name="Succeeded" stackId="a" fill={color.primary} />
                    <Bar dataKey="failed" name="Failed" stackId="a" fill={color.error} radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            )}
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, lg: 4 }}>
          <SectionCard title="Receipt outcomes" subtitle="With average extraction confidence">
            {data.receipts.length === 0 ? (
              <EmptyState compact title="No receipts in this period" />
            ) : (
              <Stack spacing={1.25}>
                {data.receipts.map((r) => (
                  <Stack key={r.status} direction="row" justifyContent="space-between">
                    <Typography variant="body2">{RECEIPT_STAGE_LABELS[r.status as ReceiptStatus] ?? r.status}</Typography>
                    <Typography variant="body2" className="tabular" sx={{ fontWeight: 600 }}>
                      {r.count}
                      <Typography component="span" variant="caption">
                        {r.avgConfidence !== null ? ` · ${Math.round(r.avgConfidence * 100)}%` : ''}
                      </Typography>
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            )}
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12 }}>
          <Typography variant="h6" sx={{ mb: 1.25 }}>
            By provider
          </Typography>
          <DataTable
            columns={columns}
            data={data.providers}
            loading={isFetching && !data}
            getRowId={(p) => `${p.kind}:${p.provider}`}
            empty={<EmptyState compact title="No provider activity yet" />}
            mobileCard={(p) => (
              <Card sx={{ p: 1.5 }}>
                <Typography variant="subtitle2">
                  {p.kind.toLowerCase()} · {p.provider}
                </Typography>
                <Typography variant="caption">
                  {p.calls} calls · {(p.successRate * 100).toFixed(1)}% ok · {p.avgMs} ms
                </Typography>
              </Card>
            )}
          />
        </Grid>
        <Grid size={{ xs: 12 }}>
          <SectionCard title="Recent errors">
            {data.recentErrors.length === 0 ? (
              <EmptyState compact title="No errors in this period" />
            ) : (
              <Stack divider={<Box sx={{ borderTop: `1px solid ${color.border}` }} />}>
                {data.recentErrors.map((e, i) => (
                  <Box key={i} sx={{ py: 1 }}>
                    <Typography variant="caption">
                      {dateTime(e.at)} · {e.kind.toLowerCase()} · {e.provider}
                    </Typography>
                    <Typography variant="body2" sx={{ fontFamily: 'ui-monospace, Consolas, monospace', fontSize: '0.78rem', wordBreak: 'break-word' }}>
                      {e.error}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            )}
          </SectionCard>
        </Grid>
      </Grid>
    </Box>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import { Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Grid, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { EmptyState, ErrorState, PageHeader, StatCard } from '@/components/common';
import { DataTable } from '@/components/tables/DataTable';
import { MoneyField } from '@/components/forms/MoneyField';
import { UsageMeter } from '@/components/charts';
import { useNotify } from '@/hooks';
import { color } from '@/theme/tokens';
import { date, money } from '@/utils/format';
import { useSubscriptionsQuery, useUpdateSubscriptionMutation, type Plan, type SubStatus, type Subscription } from './api';

const PLANS: Plan[] = ['FREE', 'TEAM', 'BUSINESS', 'ENTERPRISE'];
const STATUSES: SubStatus[] = ['TRIALING', 'ACTIVE', 'PAST_DUE', 'CANCELLED'];
const label = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace('_', ' ');
const STATUS_STYLE: Record<SubStatus, { bg: string; fg: string }> = {
  TRIALING: { bg: color.slateSoft, fg: '#46545B' },
  ACTIVE: { bg: color.successSoft, fg: '#1D6B48' },
  PAST_DUE: { bg: color.warningSoft, fg: '#9A6A1C' },
  CANCELLED: { bg: color.errorSoft, fg: '#A2453D' },
};

const schema = z.object({
  plan: z.enum(['FREE', 'TEAM', 'BUSINESS', 'ENTERPRISE']),
  status: z.enum(['TRIALING', 'ACTIVE', 'PAST_DUE', 'CANCELLED']),
  seats: z.number().int().min(1, 'At least 1 seat').max(100000),
  pricePerSeat: z.number().int().nonnegative(),
});
type Form = z.infer<typeof schema>;

function EditDialog({ sub, onClose }: { sub: Subscription | null; onClose: () => void }) {
  const notify = useNotify();
  const [update, { isLoading }] = useUpdateSubscriptionMutation();
  const { control, handleSubmit, reset, formState, watch } = useForm<Form>({ resolver: zodResolver(schema) });
  useEffect(() => {
    if (sub) reset({ plan: sub.plan, status: sub.status, seats: sub.seats, pricePerSeat: sub.pricePerSeat });
  }, [sub, reset]);
  const seats = watch('seats');
  const price = watch('pricePerSeat');
  return (
    <Dialog open={!!sub} onClose={onClose} maxWidth="xs" fullWidth>
      <form
        noValidate
        onSubmit={handleSubmit(async (v) => {
          if (!sub) return;
          try {
            await update({ id: sub.id, body: v }).unwrap();
            notify.success('Subscription updated');
            onClose();
          } catch (e) {
            notify.error(e);
          }
        })}
      >
        <DialogTitle>{sub?.orgName}</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ pt: 1 }}>
            <Grid size={6}>
              <Controller name="plan" control={control} render={({ field }) => <TextField select label="Plan" {...field} value={field.value ?? 'FREE'}>{PLANS.map((p) => <MenuItem key={p} value={p}>{label(p)}</MenuItem>)}</TextField>} />
            </Grid>
            <Grid size={6}>
              <Controller name="status" control={control} render={({ field }) => <TextField select label="Status" {...field} value={field.value ?? 'TRIALING'}>{STATUSES.map((s) => <MenuItem key={s} value={s}>{label(s)}</MenuItem>)}</TextField>} />
            </Grid>
            <Grid size={6}>
              <Controller
                name="seats"
                control={control}
                render={({ field }) => (
                  <TextField type="number" label="Seats" value={Number.isFinite(field.value) ? field.value : ''} onChange={(e) => field.onChange(e.target.value === '' ? NaN : Math.round(Number(e.target.value)))} error={!!formState.errors.seats} helperText={formState.errors.seats?.message ?? (sub ? `${sub.usedSeats} in use` : ' ')} />
                )}
              />
            </Grid>
            <Grid size={6}>
              <Controller name="pricePerSeat" control={control} render={({ field }) => <MoneyField label="Price per seat / month" value={field.value} onChange={(v) => field.onChange(v ?? 0)} />} />
            </Grid>
          </Grid>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            Monthly value: <strong className="tabular">{money((Number.isFinite(seats) ? seats : 0) * (price ?? 0))}</strong>. Billing is not processed by Reimbursify — this records the agreed plan.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={isLoading}>
            Save
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export default function SubscriptionsPage() {
  const { data, isLoading, error, refetch } = useSubscriptionsQuery();
  const [editing, setEditing] = useState<Subscription | null>(null);
  const mrr = (data ?? []).filter((s) => s.status === 'ACTIVE').reduce((sum, s) => sum + s.seats * s.pricePerSeat, 0);
  const trialing = (data ?? []).filter((s) => s.status === 'TRIALING').length;
  const pastDue = (data ?? []).filter((s) => s.status === 'PAST_DUE').length;

  const columns = useMemo<ColumnDef<Subscription, unknown>[]>(
    () => [
      { id: 'org', header: 'Organization', cell: ({ row }) => <Typography variant="body2" sx={{ fontWeight: 600 }}>{row.original.orgName}</Typography> },
      { id: 'plan', header: 'Plan', cell: ({ row }) => label(row.original.plan) },
      { id: 'status', header: 'Status', cell: ({ row }) => <Chip size="small" label={label(row.original.status)} sx={{ bgcolor: STATUS_STYLE[row.original.status].bg, color: STATUS_STYLE[row.original.status].fg }} /> },
      { id: 'seats', header: 'Seats', meta: { width: 200 }, cell: ({ row }) => <UsageMeter label={`${row.original.usedSeats} of ${row.original.seats}`} used={row.original.usedSeats} limit={row.original.seats} /> },
      { id: 'price', header: 'Per seat', meta: { align: 'right' }, cell: ({ row }) => money(row.original.pricePerSeat) },
      { id: 'renews', header: 'Period ends', cell: ({ row }) => date(row.original.currentPeriodEnd) },
      { id: 'act', header: '', meta: { align: 'right' }, cell: ({ row }) => <Button size="small" onClick={() => setEditing(row.original)}>Edit</Button> },
    ],
    [],
  );

  return (
    <Box>
      <PageHeader title="Subscriptions" subtitle="Plans, seats and pricing for each organization." crumbs={[{ label: 'Platform', to: '/app/platform' }, { label: 'Subscriptions' }]} />
      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard label="Monthly recurring value" value={mrr} loading={isLoading} hint="Active subscriptions · seats × price" />
        </Grid>
        <Grid size={{ xs: 6, sm: 4 }}>
          <StatCard label="Trials" value={trialing} isMoney={false} loading={isLoading} tone="accent" />
        </Grid>
        <Grid size={{ xs: 6, sm: 4 }}>
          <StatCard label="Past due" value={pastDue} isMoney={false} loading={isLoading} tone={pastDue ? 'warning' : 'success'} />
        </Grid>
      </Grid>
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          data={data ?? []}
          loading={isLoading}
          getRowId={(s) => s.id}
          onRowClick={setEditing}
          empty={<EmptyState compact title="No subscriptions" />}
          mobileCard={(s) => (
            <Card sx={{ p: 1.75 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography variant="subtitle2">{s.orgName}</Typography>
                <Chip size="small" label={label(s.status)} sx={{ bgcolor: STATUS_STYLE[s.status].bg, color: STATUS_STYLE[s.status].fg }} />
              </Stack>
              <UsageMeter label={`${label(s.plan)} · ${s.usedSeats}/${s.seats} seats`} used={s.usedSeats} limit={s.seats} />
            </Card>
          )}
        />
      )}
      <EditDialog sub={editing} onClose={() => setEditing(null)} />
    </Box>
  );
}

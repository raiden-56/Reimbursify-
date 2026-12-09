import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Alert, Box, Button, Grid, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { DEFAULT_MILEAGE_RATES, nextPaymentDate, VEHICLE_LABELS, VEHICLE_TYPES, type PaymentCycleConfig } from '@reimbursify/shared';
import { ErrorState, KeyValue, PageHeader, PageLoader, SectionCard } from '@/components/common';
import { MoneyField } from '@/components/forms/MoneyField';
import { useNotify } from '@/hooks';
import { color } from '@/theme/tokens';
import { date, money, todayISO } from '@/utils/format';
import { orgBody, useOrganizationQuery, useUpdateOrganizationMutation } from './api';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const schema = z.object({
  frequency: z.enum(['MONTHLY', 'WEEKLY', 'BIWEEKLY']),
  dayOfMonth: z.number().int().min(1, '1–28').max(28, '1–28'),
  dayOfWeek: z.number().int().min(0).max(6),
  processingDays: z.number().int().min(0, '0–30').max(30, '0–30'),
  claimDeadlineDay: z.number().int().min(1, '1–28').max(28, '1–28'),
  mileageRates: z.object(Object.fromEntries(VEHICLE_TYPES.map((v) => [v, z.number().int().positive('Enter a rate')])) as Record<(typeof VEHICLE_TYPES)[number], z.ZodNumber>),
});
type Form = z.infer<typeof schema>;

function NumberInput({ value, onChange, ...rest }: { value: number; onChange: (n: number) => void; label: string; error?: boolean; helperText?: string }) {
  return <TextField type="number" value={Number.isFinite(value) ? value : ''} onChange={(e) => onChange(e.target.value === '' ? NaN : Math.round(Number(e.target.value)))} {...rest} />;
}

export default function PaymentSettingsPage() {
  const { data: org, isLoading, error, refetch } = useOrganizationQuery();
  const [update, { isLoading: saving }] = useUpdateOrganizationMutation();
  const notify = useNotify();
  const { control, handleSubmit, reset, watch, formState } = useForm<Form>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (!org) return;
    const s = org.settings ?? {};
    const c = s.paymentCycle ?? { frequency: 'MONTHLY', dayOfMonth: 25, processingDays: 2 };
    reset({
      frequency: c.frequency,
      dayOfMonth: c.dayOfMonth ?? 25,
      dayOfWeek: c.dayOfWeek ?? 5,
      processingDays: c.processingDays ?? 2,
      claimDeadlineDay: s.claimDeadlineDay ?? 25,
      mileageRates: Object.fromEntries(VEHICLE_TYPES.map((v) => [v, s.mileageRates?.[v] ?? DEFAULT_MILEAGE_RATES[v]])) as Form['mileageRates'],
    });
  }, [org, reset]);

  if (isLoading) return <PageLoader />;
  if (error || !org) return <ErrorState error={error} onRetry={refetch} />;

  const v = watch();
  const cycle: PaymentCycleConfig = { frequency: v.frequency ?? 'MONTHLY', dayOfMonth: v.dayOfMonth, dayOfWeek: v.dayOfWeek, processingDays: Number.isFinite(v.processingDays) ? v.processingDays : 2 };
  let preview: string | null = null;
  try {
    preview = nextPaymentDate(todayISO(), cycle);
  } catch {
    preview = null;
  }

  const submit = handleSubmit(async (f) => {
    const paymentCycle: PaymentCycleConfig =
      f.frequency === 'MONTHLY' ? { frequency: 'MONTHLY', dayOfMonth: f.dayOfMonth, processingDays: f.processingDays } : { frequency: f.frequency, dayOfWeek: f.dayOfWeek, processingDays: f.processingDays };
    try {
      await update(orgBody(org, { settings: { paymentCycle, claimDeadlineDay: f.claimDeadlineDay, mileageRates: f.mileageRates } })).unwrap();
      notify.success('Payment settings saved');
    } catch (e) {
      notify.error(e);
    }
  });

  return (
    <Box component="form" onSubmit={submit} noValidate>
      <PageHeader
        title="Payment settings"
        subtitle="When approved reimbursements are paid out, and how mileage is calculated."
        crumbs={[{ label: 'Organization', to: '/app/org' }, { label: 'Payment settings' }]}
        actions={
          <Button type="submit" variant="contained" disabled={saving || !formState.isDirty}>
            {saving ? 'Saving…' : 'Save changes'}
          </Button>
        }
      />
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, lg: 7 }}>
          <SectionCard title="Payment cycle" subtitle="Used to show employees an expected payment date once finance verifies a claim.">
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Controller
                  name="frequency"
                  control={control}
                  render={({ field }) => (
                    <TextField select label="Payout frequency" {...field} value={field.value ?? 'MONTHLY'}>
                      <MenuItem value="MONTHLY">Monthly</MenuItem>
                      <MenuItem value="BIWEEKLY">Every two weeks</MenuItem>
                      <MenuItem value="WEEKLY">Weekly</MenuItem>
                    </TextField>
                  )}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                {v.frequency === 'MONTHLY' ? (
                  <Controller name="dayOfMonth" control={control} render={({ field }) => <NumberInput label="Payout day of month" value={field.value} onChange={field.onChange} error={!!formState.errors.dayOfMonth} helperText={formState.errors.dayOfMonth?.message ?? '1–28'} />} />
                ) : (
                  <Controller
                    name="dayOfWeek"
                    control={control}
                    render={({ field }) => (
                      <TextField select label="Payout day" value={field.value ?? 5} onChange={(e) => field.onChange(Number(e.target.value))}>
                        {DAYS.map((d, i) => (
                          <MenuItem key={d} value={i}>
                            {d}
                          </MenuItem>
                        ))}
                      </TextField>
                    )}
                  />
                )}
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Controller name="processingDays" control={control} render={({ field }) => <NumberInput label="Finance processing days" value={field.value} onChange={field.onChange} error={!!formState.errors.processingDays} helperText={formState.errors.processingDays?.message ?? 'Minimum days between approval and payout'} />} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Controller name="claimDeadlineDay" control={control} render={({ field }) => <NumberInput label="Monthly claim cut-off day" value={field.value} onChange={field.onChange} error={!!formState.errors.claimDeadlineDay} helperText={formState.errors.claimDeadlineDay?.message ?? 'Employees get reminders before this day'} />} />
              </Grid>
            </Grid>
            <Box sx={{ mt: 2.5, p: 2, borderRadius: 2, bgcolor: color.primaryTint, border: `1px solid ${color.primarySoft}` }}>
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <KeyValue label="If a claim is verified today, expected payout" value={preview ? date(preview) : '—'} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <KeyValue label="Payments are recorded" value="Manually by finance, with a UTR / reference" />
                </Grid>
              </Grid>
            </Box>
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, lg: 5 }}>
          <SectionCard title="Mileage rates" subtitle="Per kilometre, for claims using a personal vehicle.">
            <Stack spacing={2}>
              {VEHICLE_TYPES.map((vt) => (
                <Controller
                  key={vt}
                  name={`mileageRates.${vt}`}
                  control={control}
                  render={({ field }) => (
                    <MoneyField
                      label={`${VEHICLE_LABELS[vt]} · per km`}
                      value={Number.isFinite(field.value) ? field.value : null}
                      onChange={(m) => field.onChange(m ?? NaN)}
                      error={!!formState.errors.mileageRates?.[vt]}
                      helperText={formState.errors.mileageRates?.[vt]?.message ?? (Number.isFinite(field.value) ? `40 km trip = ${money(field.value * 40)}` : ' ')}
                    />
                  )}
                />
              ))}
            </Stack>
          </SectionCard>
        </Grid>
      </Grid>
      <Alert severity="info" sx={{ mt: 2 }}>
        Reimbursify doesn’t move money. Finance pays through your bank or payroll and records each payment with its UTR here, so employees always see the real status.
      </Alert>
      <Typography variant="caption" component="div" sx={{ mt: 1 }}>
        Rate changes apply to new mileage claims. Existing claims keep the rate they were created with.
      </Typography>
    </Box>
  );
}

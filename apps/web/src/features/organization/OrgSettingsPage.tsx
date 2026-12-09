import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Alert, Box, Button, FormControlLabel, Grid, MenuItem, Stack, Switch, TextField, Typography } from '@mui/material';
import { financialYearOf, gstStateName, isValidGstin } from '@reimbursify/shared';
import { DemoNotice, ErrorState, PageHeader, PageLoader, SectionCard } from '@/components/common';
import { useNotify } from '@/hooks';
import { todayISO } from '@/utils/format';
import { orgBody, useOrganizationQuery, useUpdateOrganizationMutation } from './api';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const schema = z.object({
  name: z.string().trim().min(2, 'Enter a name').max(120),
  legalName: z.string().trim().max(160),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => v === '' || isValidGstin(v), 'This GSTIN is not valid (checksum or format failed)'),
  pan: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => v === '' || /^[A-Z]{5}\d{4}[A-Z]$/.test(v), 'Enter a valid PAN (e.g. AAGCN4821P)'),
  address: z.string().trim().max(400),
  fyStartMonth: z.number().int().min(1).max(12),
  approvalSlaDays: z.number().int().min(1, '1–30').max(30, '1–30'),
  retentionYears: z.number().int().min(1, '1–15').max(15, '1–15'),
  gstInputCreditTracking: z.boolean(),
});
type Form = z.infer<typeof schema>;

export default function OrgSettingsPage() {
  const { data: org, isLoading, error, refetch } = useOrganizationQuery();
  const [update, { isLoading: saving }] = useUpdateOrganizationMutation();
  const notify = useNotify();
  const { control, register, handleSubmit, reset, watch, formState } = useForm<Form>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (org)
      reset({
        name: org.name,
        legalName: org.legalName ?? '',
        gstin: org.gstin ?? '',
        pan: org.pan ?? '',
        address: org.address ?? '',
        fyStartMonth: org.fyStartMonth,
        approvalSlaDays: org.settings?.approvalSlaDays ?? 3,
        retentionYears: org.settings?.retentionYears ?? 8,
        gstInputCreditTracking: org.settings?.gstInputCreditTracking ?? false,
      });
  }, [org, reset]);

  if (isLoading) return <PageLoader />;
  if (error || !org) return <ErrorState error={error} onRetry={refetch} />;

  const gstin = watch('gstin');
  const fy = financialYearOf(todayISO(), watch('fyStartMonth') ?? 4);

  const submit = handleSubmit(async (v) => {
    try {
      await update(
        orgBody(org, {
          name: v.name,
          legalName: v.legalName || null,
          gstin: v.gstin || null,
          pan: v.pan || '',
          address: v.address || null,
          fyStartMonth: v.fyStartMonth,
          settings: { approvalSlaDays: v.approvalSlaDays, retentionYears: v.retentionYears, gstInputCreditTracking: v.gstInputCreditTracking },
        }),
      ).unwrap();
      notify.success('Organization settings saved');
    } catch (e) {
      notify.error(e);
    }
  });

  const num = (name: 'approvalSlaDays' | 'retentionYears', label: string, help: string) => (
    <Controller
      name={name}
      control={control}
      render={({ field }) => (
        <TextField type="number" label={label} value={Number.isFinite(field.value) ? field.value : ''} onChange={(e) => field.onChange(e.target.value === '' ? NaN : Math.round(Number(e.target.value)))} error={!!formState.errors[name]} helperText={formState.errors[name]?.message ?? help} />
      )}
    />
  );

  return (
    <Box component="form" onSubmit={submit} noValidate>
      <PageHeader
        title="Organization settings"
        subtitle="Legal details, financial year and data retention."
        crumbs={[{ label: 'Organization', to: '/app/org' }, { label: 'Settings' }]}
        actions={
          <Button type="submit" variant="contained" disabled={saving || !formState.isDirty}>
            {saving ? 'Saving…' : 'Save changes'}
          </Button>
        }
      />
      {org.isDemo && <DemoNotice />}
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, lg: 7 }}>
          <SectionCard title="Company details">
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="Display name" {...register('name')} error={!!formState.errors.name} helperText={formState.errors.name?.message} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="Legal name" {...register('legalName')} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  label="GSTIN"
                  {...register('gstin')}
                  slotProps={{ htmlInput: { style: { textTransform: 'uppercase' }, maxLength: 15 } }}
                  error={!!formState.errors.gstin}
                  helperText={formState.errors.gstin?.message ?? (gstin && isValidGstin(gstin) ? `Valid · ${gstStateName(gstin.toUpperCase()) ?? 'state code recognised'}` : 'Optional · 15 characters')}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="PAN" {...register('pan')} slotProps={{ htmlInput: { style: { textTransform: 'uppercase' }, maxLength: 10 } }} error={!!formState.errors.pan} helperText={formState.errors.pan?.message ?? 'Optional'} />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <TextField label="Registered address" multiline minRows={2} {...register('address')} />
              </Grid>
            </Grid>
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, lg: 5 }}>
          <Stack spacing={2}>
            <SectionCard title="Finance">
              <Stack spacing={2}>
                <Controller
                  name="fyStartMonth"
                  control={control}
                  render={({ field }) => (
                    <TextField select label="Financial year starts in" value={field.value ?? 4} onChange={(e) => field.onChange(Number(e.target.value))} helperText={`Current financial year: ${fy.label}. Annual policy limits reset at the start of each year.`}>
                      {MONTHS.map((m, i) => (
                        <MenuItem key={m} value={i + 1}>
                          {m}
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                />
                <TextField label="Base currency" value="INR — Indian rupee" disabled helperText="Claims in other currencies are converted to INR using the rate the employee enters." />
                {num('approvalSlaDays', 'Approval target (days)', 'Claims waiting longer show as overdue and approvers are reminded.')}
              </Stack>
            </SectionCard>
            <SectionCard title="Tax and records">
              <Stack spacing={2}>
                <Controller
                  name="gstInputCreditTracking"
                  control={control}
                  render={({ field }) => <FormControlLabel control={<Switch checked={!!field.value} onChange={(e) => field.onChange(e.target.checked)} />} label="Track GST details for input credit review" />}
                />
                <Alert severity="info">
                  GSTIN, CGST/SGST/IGST and invoice data are recorded for your accountants only. They never affect whether a claim is eligible, and Reimbursify doesn’t assume any expense qualifies for input credit.
                </Alert>
                {num('retentionYears', 'Keep receipts and claims for (years)', 'Indian tax records are commonly kept for 8 years. Confirm with your auditor.')}
              </Stack>
            </SectionCard>
          </Stack>
        </Grid>
      </Grid>
      <Typography variant="caption" component="div" sx={{ mt: 2 }}>
        Changes are recorded in the audit log.
      </Typography>
    </Box>
  );
}

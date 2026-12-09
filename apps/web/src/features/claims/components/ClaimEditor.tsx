import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Collapse,
  FormControlLabel,
  Grid,
  InputAdornment,
  MenuItem,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import {
  computeMileage,
  convertToBase,
  CURRENCIES,
  DEFAULT_MILEAGE_RATES,
  isValidGstin,
  VEHICLE_LABELS,
  VEHICLE_TYPES,
  type ClaimInput,
  type EligibilityResult,
  type ExtractedField,
  type VehicleType,
} from '@reimbursify/shared';
import { MoneyField } from '@/components/forms/MoneyField';
import { useCategoriesQuery, usePolicyQuery, useReportsQuery } from '@/features/workspace/api';
import { useCheckEligibilityMutation } from '@/features/claims/api';
import { useDebounced, useSession } from '@/hooks';
import { color } from '@/theme/tokens';
import { money, todayISO } from '@/utils/format';
import type { DuplicateMatchView } from '@/types/api';
import { EligibilityPanel } from './EligibilityPanel';
import { DuplicateWarning } from './DuplicateWarning';

const schema = z
  .object({
    type: z.enum(['EXPENSE', 'MILEAGE', 'RECURRING']),
    title: z.string().trim().min(3, 'Give the claim a short title').max(120),
    categoryId: z.string().min(1, 'Choose a category'),
    merchant: z.string().trim().max(120).optional(),
    amount: z.number({ invalid_type_error: 'Enter the amount' }).int().nonnegative().nullable(),
    currency: z.enum(CURRENCIES),
    originalAmount: z.number().int().nonnegative().nullable(),
    exchangeRate: z.number().positive('Enter a rate above 0').nullable(),
    expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date').refine((d) => d <= todayISO(), 'The date can’t be in the future'),
    businessPurpose: z.string().trim().max(500).optional(),
    notes: z.string().trim().max(2000).optional(),
    projectCode: z.string().trim().max(40).optional(),
    costCenter: z.string().trim().max(40).optional(),
    invoiceNumber: z.string().trim().max(60).optional(),
    gstin: z.string().trim().toUpperCase().max(15).optional().refine((v) => !v || isValidGstin(v), 'This GSTIN is not valid — check for misread characters'),
    taxAmount: z.number().int().nonnegative().nullable(),
    reportId: z.string().optional(),
    duplicateResolution: z.string().trim().max(500).optional(),
    mileageFrom: z.string().trim().optional(),
    mileageTo: z.string().trim().optional(),
    distanceKm: z.number().nonnegative().nullable(),
    vehicleType: z.enum(VEHICLE_TYPES),
    roundTrip: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.type === 'MILEAGE') {
      if (!v.mileageFrom || v.mileageFrom.length < 2) ctx.addIssue({ code: 'custom', path: ['mileageFrom'], message: 'Enter the starting point' });
      if (!v.mileageTo || v.mileageTo.length < 2) ctx.addIssue({ code: 'custom', path: ['mileageTo'], message: 'Enter the destination' });
      if (!v.distanceKm || v.distanceKm <= 0) ctx.addIssue({ code: 'custom', path: ['distanceKm'], message: 'Enter the distance' });
    } else if (v.currency === 'INR') {
      if (!v.amount || v.amount <= 0) ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Enter the amount you paid' });
    } else {
      if (!v.originalAmount || v.originalAmount <= 0) ctx.addIssue({ code: 'custom', path: ['originalAmount'], message: 'Enter the amount paid' });
      if (!v.exchangeRate) ctx.addIssue({ code: 'custom', path: ['exchangeRate'], message: 'Enter the exchange rate' });
    }
  });

export type ClaimFormValues = z.infer<typeof schema>;

export interface ClaimEditorProps {
  initial?: Partial<ClaimFormValues>;
  receiptId?: string | null;
  claimId?: string;
  /** Per-field confidence from OCR, keyed by form field name. */
  confidence?: Partial<Record<keyof ClaimFormValues, ExtractedField<unknown>>>;
  duplicates?: DuplicateMatchView[];
  hasReceiptOrAttachment?: boolean;
  submitting?: boolean;
  primaryLabel?: string;
  allowDraft?: boolean;
  onSubmit: (input: ClaimInput, opts: { submit: boolean }) => void;
}

function ConfidenceHint({ f }: { f?: ExtractedField<unknown> }) {
  if (!f) return null;
  if (f.value === null || f.value === undefined) return <span style={{ color: color.accent }}>Not found on receipt — please enter</span>;
  if (f.confidence >= 0.8) return <span style={{ color: color.success }}>Read from receipt · high confidence</span>;
  if (f.confidence >= 0.5) return <span style={{ color: color.warning }}>Read from receipt · please check</span>;
  return <span style={{ color: color.error }}>Low confidence · verify against the receipt</span>;
}

const lowConf = (f?: ExtractedField<unknown>) => !!f && (f.value === null || f.confidence < 0.6);

export function toClaimInput(v: ClaimFormValues, receiptId?: string | null): ClaimInput {
  const opt = (s?: string) => (s && s.trim() ? s.trim() : null);
  return {
    type: v.type,
    title: v.title,
    categoryId: v.categoryId,
    merchant: opt(v.merchant),
    amount: v.type === 'MILEAGE' ? 0 : v.currency === 'INR' ? v.amount ?? 0 : 0,
    currency: v.type === 'MILEAGE' ? 'INR' : v.currency,
    originalAmount: v.currency !== 'INR' ? v.originalAmount : null,
    exchangeRate: v.currency !== 'INR' ? v.exchangeRate : null,
    expenseDate: v.expenseDate,
    businessPurpose: opt(v.businessPurpose),
    notes: opt(v.notes),
    projectCode: opt(v.projectCode),
    costCenter: opt(v.costCenter),
    receiptId: receiptId ?? null,
    reportId: opt(v.reportId),
    invoiceNumber: opt(v.invoiceNumber),
    gstin: opt(v.gstin),
    taxAmount: v.taxAmount,
    duplicateResolution: opt(v.duplicateResolution),
    mileage:
      v.type === 'MILEAGE'
        ? { from: v.mileageFrom ?? '', to: v.mileageTo ?? '', distanceKm: v.distanceKm ?? 0, vehicleType: v.vehicleType, roundTrip: v.roundTrip }
        : null,
  };
}

export function ClaimEditor({ initial, receiptId, claimId, confidence, duplicates, hasReceiptOrAttachment, submitting, primaryLabel = 'Submit claim', allowDraft = true, onSubmit }: ClaimEditorProps) {
  const { data: categories = [] } = useCategoriesQuery();
  const { data: policy } = usePolicyQuery();
  const { feature } = useSession();
  const { data: reports = [] } = useReportsQuery();
  const [more, setMore] = useState(!!(initial?.projectCode || initial?.costCenter || initial?.notes || initial?.reportId));
  const [check, { data: eligibility, isLoading: checking }] = useCheckEligibilityMutation();
  const [lastResult, setLastResult] = useState<EligibilityResult | null>(null);

  const { control, handleSubmit, setValue, formState: { errors } } = useForm<ClaimFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      type: 'EXPENSE',
      title: '',
      categoryId: '',
      merchant: '',
      amount: null,
      currency: 'INR',
      originalAmount: null,
      exchangeRate: null,
      expenseDate: todayISO(),
      businessPurpose: '',
      notes: '',
      projectCode: '',
      costCenter: '',
      invoiceNumber: '',
      gstin: '',
      taxAmount: null,
      reportId: '',
      duplicateResolution: '',
      mileageFrom: '',
      mileageTo: '',
      distanceKm: null,
      vehicleType: 'CAR',
      roundTrip: false,
      ...initial,
    },
  });

  const v = useWatch({ control });
  const isMileage = v.type === 'MILEAGE';
  const rate = (policy?.mileageRates?.[v.vehicleType as VehicleType] ?? DEFAULT_MILEAGE_RATES[(v.vehicleType as VehicleType) ?? 'CAR']) || 0;
  const mileageAmount = isMileage ? computeMileage(v.distanceKm ?? 0, rate, !!v.roundTrip) : 0;
  const baseAmount = isMileage ? mileageAmount : v.currency !== 'INR' ? (v.originalAmount && v.exchangeRate ? convertToBase(v.originalAmount, v.currency ?? 'USD', v.exchangeRate) : 0) : v.amount ?? 0;

  // When switching to mileage, pick the mileage category automatically.
  useEffect(() => {
    if (isMileage) {
      const m = categories.find((c) => c.code === 'MILEAGE');
      if (m && v.categoryId !== m.id) setValue('categoryId', m.id);
    }
  }, [isMileage, categories, v.categoryId, setValue]);

  // Live, debounced advisory eligibility check.
  const key = useDebounced(JSON.stringify([v.categoryId, baseAmount, v.expenseDate, v.gstin, v.businessPurpose, v.currency, hasReceiptOrAttachment || !!receiptId]), 450);
  useEffect(() => {
    if (!v.categoryId || !baseAmount || !v.expenseDate) return;
    check({ categoryId: v.categoryId, amount: baseAmount, expenseDate: v.expenseDate, hasReceipt: !!receiptId || !!hasReceiptOrAttachment || isMileage, hasGstin: !!v.gstin && isValidGstin(v.gstin), businessPurpose: v.businessPurpose || null, currency: v.currency, claimId })
      .unwrap()
      .then(setLastResult)
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const dupCount = duplicates?.length ?? 0;
  const needsDupResolution = dupCount > 0 && (v.duplicateResolution ?? '').trim().length < 10;

  const submit = (submitNow: boolean) =>
    handleSubmit((values) => {
      if (submitNow && dupCount > 0 && (values.duplicateResolution ?? '').trim().length < 10) return;
      onSubmit(toClaimInput(values, receiptId), { submit: submitNow });
    });

  const selectedCategory = categories.find((c) => c.id === v.categoryId);
  const categoryRules = policy?.categories.find((c) => c.id === v.categoryId)?.rules ?? [];

  return (
    <Box component="form" noValidate onSubmit={(e) => { e.preventDefault(); submit(true)(); }}>
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, lg: 7 }}>
          <Card>
            <CardContent>
              <Stack spacing={2.25}>
                <Controller
                  control={control}
                  name="type"
                  render={({ field }) => (
                    <ToggleButtonGroup exclusive size="small" value={field.value === 'RECURRING' ? 'EXPENSE' : field.value} onChange={(_e, val) => val && field.onChange(val)} aria-label="Claim type">
                      <ToggleButton value="EXPENSE">Expense</ToggleButton>
                      {(feature('mileageClaims') || field.value === 'MILEAGE') && <ToggleButton value="MILEAGE">Mileage</ToggleButton>}
                    </ToggleButtonGroup>
                  )}
                />
                <Controller control={control} name="title" render={({ field }) => <TextField {...field} label="Claim title" placeholder="e.g. Client lunch at Truffles" error={!!errors.title} helperText={errors.title?.message} required />} />
                <Grid container spacing={2}>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Controller
                      control={control}
                      name="categoryId"
                      render={({ field }) => (
                        <TextField {...field} select label="Category" required error={!!errors.categoryId} helperText={errors.categoryId?.message ?? <ConfidenceHint f={confidence?.categoryId} />} disabled={isMileage} sx={lowConf(confidence?.categoryId) ? { '& fieldset': { borderColor: `${color.warning} !important` } } : undefined}>
                          {categories.filter((c) => (isMileage ? c.code === 'MILEAGE' : c.code !== 'MILEAGE')).map((c) => (
                            <MenuItem key={c.id} value={c.id}>
                              {c.name}
                            </MenuItem>
                          ))}
                        </TextField>
                      )}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Controller control={control} name="expenseDate" render={({ field }) => <TextField {...field} type="date" label="Expense date" required slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: todayISO() } }} error={!!errors.expenseDate} helperText={errors.expenseDate?.message ?? <ConfidenceHint f={confidence?.expenseDate} />} sx={lowConf(confidence?.expenseDate) ? { '& fieldset': { borderColor: `${color.warning} !important` } } : undefined} />} />
                  </Grid>
                </Grid>

                {isMileage ? (
                  <Box sx={{ p: 2, borderRadius: 2, bgcolor: color.surfaceMuted, border: `1px solid ${color.border}` }}>
                    <Grid container spacing={2}>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Controller control={control} name="mileageFrom" render={({ field }) => <TextField {...field} label="Starting location" error={!!errors.mileageFrom} helperText={errors.mileageFrom?.message} />} />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Controller control={control} name="mileageTo" render={({ field }) => <TextField {...field} label="Destination" error={!!errors.mileageTo} helperText={errors.mileageTo?.message} />} />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Controller
                          control={control}
                          name="distanceKm"
                          render={({ field }) => (
                            <TextField
                              label="Distance (one way)"
                              type="number"
                              value={field.value ?? ''}
                              onChange={(e) => field.onChange(e.target.value === '' ? null : Number(e.target.value))}
                              error={!!errors.distanceKm}
                              helperText={errors.distanceKm?.message}
                              slotProps={{ input: { endAdornment: <InputAdornment position="end">km</InputAdornment> }, htmlInput: { min: 0, step: 0.1 } }}
                            />
                          )}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 5 }}>
                        <Controller control={control} name="vehicleType" render={({ field }) => (
                          <TextField {...field} select label="Vehicle">
                            {VEHICLE_TYPES.map((t) => (
                              <MenuItem key={t} value={t}>{VEHICLE_LABELS[t]}</MenuItem>
                            ))}
                          </TextField>
                        )} />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 3 }}>
                        <Controller control={control} name="roundTrip" render={({ field }) => <FormControlLabel control={<Switch checked={field.value} onChange={(e) => field.onChange(e.target.checked)} />} label="Round trip" sx={{ mt: 0.5 }} />} />
                      </Grid>
                    </Grid>
                    <Stack direction="row" justifyContent="space-between" sx={{ mt: 2 }}>
                      <Typography variant="body2" color="text.secondary">
                        {money(rate, { decimals: true })} per km{v.roundTrip ? ' × 2 (round trip)' : ''}
                      </Typography>
                      <Typography variant="subtitle1" className="tabular">
                        {money(mileageAmount)}
                      </Typography>
                    </Stack>
                  </Box>
                ) : (
                  <Grid container spacing={2}>
                    <Grid size={{ xs: 12, sm: 4 }}>
                      <Controller control={control} name="currency" render={({ field }) => (
                        <TextField {...field} select label="Currency">
                          {CURRENCIES.map((c) => (
                            <MenuItem key={c} value={c}>{c}</MenuItem>
                          ))}
                        </TextField>
                      )} />
                    </Grid>
                    {v.currency === 'INR' ? (
                      <Grid size={{ xs: 12, sm: 8 }}>
                        <Controller control={control} name="amount" render={({ field }) => <MoneyField label="Total amount paid" value={field.value} onChange={field.onChange} required error={!!errors.amount} helperText={errors.amount?.message ?? <ConfidenceHint f={confidence?.amount} />} sx={lowConf(confidence?.amount) ? { '& fieldset': { borderColor: `${color.warning} !important` } } : undefined} />} />
                      </Grid>
                    ) : (
                      <>
                        <Grid size={{ xs: 6, sm: 4 }}>
                          <Controller control={control} name="originalAmount" render={({ field }) => <MoneyField label={`Amount (${v.currency})`} currency={v.currency} value={field.value} onChange={field.onChange} error={!!errors.originalAmount} helperText={errors.originalAmount?.message} />} />
                        </Grid>
                        <Grid size={{ xs: 6, sm: 4 }}>
                          <Controller control={control} name="exchangeRate" render={({ field }) => (
                            <TextField label={`1 ${v.currency} = ₹`} type="number" value={field.value ?? ''} onChange={(e) => field.onChange(e.target.value === '' ? null : Number(e.target.value))} error={!!errors.exchangeRate} helperText={errors.exchangeRate?.message ?? 'Rate on your card statement'} slotProps={{ htmlInput: { min: 0, step: 0.0001 } }} />
                          )} />
                        </Grid>
                        <Grid size={12}>
                          <Typography variant="body2" color="text.secondary">
                            INR amount: <strong className="tabular">{money(baseAmount)}</strong>
                          </Typography>
                        </Grid>
                      </>
                    )}
                  </Grid>
                )}

                {!isMileage && (
                  <Controller control={control} name="merchant" render={({ field }) => <TextField {...field} label="Merchant" helperText={<ConfidenceHint f={confidence?.merchant} />} sx={lowConf(confidence?.merchant) ? { '& fieldset': { borderColor: `${color.warning} !important` } } : undefined} />} />
                )}
                <Controller control={control} name="businessPurpose" render={({ field }) => <TextField {...field} label="Business purpose" multiline minRows={2} placeholder="Why was this expense needed for work?" helperText={errors.businessPurpose?.message} />} />

                {!isMileage && (
                  <Box sx={{ pt: 0.5 }}>
                    <Typography variant="subtitle2" sx={{ mb: 1.25 }}>
                      Invoice and tax details{' '}
                      <Typography component="span" variant="caption">
                        (informational — tax never affects eligibility)
                      </Typography>
                    </Typography>
                    <Grid container spacing={2}>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Controller control={control} name="invoiceNumber" render={({ field }) => <TextField {...field} label="Invoice / bill no." helperText={<ConfidenceHint f={confidence?.invoiceNumber} />} />} />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Controller control={control} name="gstin" render={({ field }) => <TextField {...field} onChange={(e) => field.onChange(e.target.value.toUpperCase())} label="Supplier GSTIN" error={!!errors.gstin} helperText={errors.gstin?.message ?? <ConfidenceHint f={confidence?.gstin} />} slotProps={{ htmlInput: { maxLength: 15, style: { fontFamily: 'ui-monospace, Consolas, monospace' } } }} />} />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Controller control={control} name="taxAmount" render={({ field }) => <MoneyField label="GST amount" value={field.value} onChange={field.onChange} helperText={<ConfidenceHint f={confidence?.taxAmount} />} />} />
                      </Grid>
                    </Grid>
                  </Box>
                )}

                <Button onClick={() => setMore((m) => !m)} endIcon={<ExpandMoreRounded sx={{ transform: more ? 'rotate(180deg)' : 'none', transition: 'transform 150ms' }} />} sx={{ alignSelf: 'flex-start', ml: -1 }}>
                  {more ? 'Fewer details' : 'Project, cost centre, report and notes'}
                </Button>
                <Collapse in={more} unmountOnExit>
                  <Grid container spacing={2}>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Controller control={control} name="projectCode" render={({ field }) => <TextField {...field} label="Project code" />} />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Controller control={control} name="costCenter" render={({ field }) => <TextField {...field} label="Cost centre" placeholder="Defaults to your cost centre" />} />
                    </Grid>
                    <Grid size={12}>
                      <Controller control={control} name="reportId" render={({ field }) => (
                        <TextField {...field} select label="Add to expense report">
                          <MenuItem value="">None</MenuItem>
                          {reports.map((r) => (
                            <MenuItem key={r.id} value={r.id}>{r.title}</MenuItem>
                          ))}
                        </TextField>
                      )} />
                    </Grid>
                    <Grid size={12}>
                      <Controller control={control} name="notes" render={({ field }) => <TextField {...field} label="Notes for your approver" multiline minRows={2} />} />
                    </Grid>
                  </Grid>
                </Collapse>
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, lg: 5 }}>
          <Stack spacing={2} sx={{ position: { lg: 'sticky' }, top: { lg: 88 } }}>
            {dupCount > 0 && (
              <Box>
                <DuplicateWarning matches={duplicates ?? []} />
                <Controller control={control} name="duplicateResolution" render={({ field }) => (
                  <TextField {...field} label="Why is this not a duplicate?" multiline minRows={2} sx={{ mt: 1.5 }} placeholder="e.g. Separate lunch on a different day; the restaurant reuses bill numbers" helperText={needsDupResolution ? 'Required to submit (at least 10 characters). You can still save as a draft.' : 'Your approver will see this explanation.'} />
                )} />
              </Box>
            )}
            {v.categoryId && baseAmount > 0 ? (
              <EligibilityPanel result={eligibility ?? lastResult} loading={checking} amount={baseAmount} />
            ) : (
              <Card>
                <CardContent>
                  <Typography variant="subtitle2">Policy check</Typography>
                  <Typography variant="body2" color="text.secondary">
                    Choose a category and enter the amount to see what your policy covers.
                  </Typography>
                </CardContent>
              </Card>
            )}
            {selectedCategory && categoryRules.length > 0 && (
              <Alert severity="info" icon={false}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>{selectedCategory.name} rules</Typography>
                {categoryRules.map((r) => (
                  <Typography key={r.id} variant="body2">
                    {r.label}
                    {r.unit === 'money' ? `: ${money(r.value)}` : r.unit === 'days' ? `: ${r.value} days` : ''}
                  </Typography>
                ))}
              </Alert>
            )}
            <Card>
              <CardContent>
                <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ mb: 2 }}>
                  <Typography color="text.secondary">Claim total</Typography>
                  <Typography variant="h4" className="tabular">
                    {money(baseAmount)}
                  </Typography>
                </Stack>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                  <Button type="submit" variant="contained" size="large" fullWidth disabled={submitting || needsDupResolution}>
                    {submitting ? 'Saving…' : primaryLabel}
                  </Button>
                  {allowDraft && (
                    <Button variant="outlined" size="large" fullWidth disabled={submitting} onClick={() => submit(false)()}>
                      Save as draft
                    </Button>
                  )}
                </Stack>
                <Typography variant="caption" component="p" sx={{ mt: 1.5 }}>
                  Submitting sends the claim to your approver. You can track it at every step.
                </Typography>
              </CardContent>
            </Card>
          </Stack>
        </Grid>
      </Grid>
    </Box>
  );
}

export function useCategoryIdByCode() {
  const { data: categories = [] } = useCategoriesQuery();
  return useMemo(() => (code: string | null | undefined) => categories.find((c) => c.code === code)?.id ?? '', [categories]);
}

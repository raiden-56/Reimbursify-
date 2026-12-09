import { useEffect } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { PAYMENT_METHODS } from '@reimbursify/shared';
import { useNotify } from '@/hooks';
import { color } from '@/theme/tokens';
import { money, todayISO } from '@/utils/format';
import type { ClaimSummary } from '@/types/api';
import { METHOD_LABELS, useRecordPaymentMutation } from '../api';

const schema = z
  .object({
    method: z.enum(PAYMENT_METHODS),
    reference: z.string().trim().min(4, 'Enter the UTR / transaction reference').max(40),
    paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick the payment date'),
    status: z.enum(['SUCCEEDED', 'INITIATED', 'FAILED']),
    failureReason: z.string().trim().max(500).optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .refine((v) => v.status !== 'FAILED' || (v.failureReason ?? '').length >= 3, { path: ['failureReason'], message: 'Add the reason the bank gave' })
  .refine((v) => v.paidOn <= todayISO(), { path: ['paidOn'], message: 'The date can’t be in the future' });
type Form = z.infer<typeof schema>;

function payee(c: ClaimSummary) {
  const p = c.payee;
  if (!p || (!p.accountLast4 && !p.upiId)) return 'No bank details on file';
  return [p.accountLast4 ? `A/c •••• ${p.accountLast4}` : null, p.ifsc, p.upiId].filter(Boolean).join(' · ');
}

/** Records a payment that finance has made outside Reimbursify (bank portal, UPI, payroll). Nothing is sent to a bank from here. */
export function RecordPaymentDialog({ open, claims, onClose, onDone, title = 'Record payment' }: { open: boolean; claims: ClaimSummary[]; onClose: () => void; onDone?: () => void; title?: string }) {
  const [record, { isLoading }] = useRecordPaymentMutation();
  const notify = useNotify();
  const { control, handleSubmit, reset, formState } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { method: 'NEFT', reference: '', paidOn: todayISO(), status: 'SUCCEEDED', failureReason: '', notes: '' } });
  const status = useWatch({ control, name: 'status' });
  useEffect(() => {
    if (open) reset({ method: 'NEFT', reference: '', paidOn: todayISO(), status: 'SUCCEEDED', failureReason: '', notes: '' });
  }, [open, reset]);
  const total = claims.reduce((s, c) => s + (c.approvedAmount ?? c.amount), 0);
  const missingBank = claims.filter((c) => !c.payee?.accountLast4 && !c.payee?.upiId);

  const submit = handleSubmit(async (v) => {
    try {
      const r = await record({ claimIds: claims.map((c) => c.id), method: v.method, reference: v.reference, paidOn: v.paidOn, status: v.status, failureReason: v.status === 'FAILED' ? v.failureReason : null, notes: v.notes || null }).unwrap();
      notify.success(v.status === 'SUCCEEDED' ? `${r.number} recorded — employees notified` : v.status === 'FAILED' ? `${r.number} recorded as failed` : `${r.number} recorded as processing`);
      onDone?.();
      onClose();
    } catch (e) {
      notify.error(e);
    }
  });

  return (
    <Dialog open={open} onClose={isLoading ? undefined : onClose} maxWidth="sm" fullWidth>
      <form onSubmit={submit} noValidate>
        <DialogTitle>{title}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Record a payment you have made through your bank, UPI or payroll. Reimbursify does not move money — it keeps the reference so employees and auditors can trace it.
          </Typography>
          <Box sx={{ border: `1px solid ${color.border}`, borderRadius: 2, mb: 2, maxHeight: 220, overflowY: 'auto' }}>
            {claims.map((c, i) => (
              <Stack key={c.id} direction="row" spacing={2} justifyContent="space-between" sx={{ px: 1.75, py: 1.25, borderTop: i ? `1px solid ${color.border}` : 'none' }}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                    {c.owner.name} · {c.number}
                  </Typography>
                  <Typography variant="caption" noWrap component="div" sx={{ color: !c.payee?.accountLast4 && !c.payee?.upiId ? color.error : undefined }}>
                    {payee(c)}
                  </Typography>
                </Box>
                <Typography variant="body2" className="tabular" sx={{ fontWeight: 600 }}>
                  {money(c.approvedAmount ?? c.amount)}
                </Typography>
              </Stack>
            ))}
            <Stack direction="row" justifyContent="space-between" sx={{ px: 1.75, py: 1.25, borderTop: `1px solid ${color.border}`, bgcolor: color.surfaceMuted }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                Total ({claims.length})
              </Typography>
              <Typography className="tabular" sx={{ fontWeight: 700 }}>
                {money(total)}
              </Typography>
            </Stack>
          </Box>
          {missingBank.length > 0 && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {missingBank.map((c) => c.owner.name).join(', ')} {missingBank.length > 1 ? 'have' : 'has'} no bank details on file. Confirm how they were paid before recording.
            </Alert>
          )}
          <Stack spacing={2}>
            <Controller
              name="status"
              control={control}
              render={({ field }) => (
                <ToggleButtonGroup exclusive size="small" value={field.value} onChange={(_e, v) => v && field.onChange(v)} fullWidth>
                  <ToggleButton value="SUCCEEDED">Paid</ToggleButton>
                  <ToggleButton value="INITIATED">Initiated · awaiting bank</ToggleButton>
                  <ToggleButton value="FAILED">Failed</ToggleButton>
                </ToggleButtonGroup>
              )}
            />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
              <Controller
                name="method"
                control={control}
                render={({ field }) => (
                  <TextField select label="Method" {...field}>
                    {PAYMENT_METHODS.map((m) => (
                      <MenuItem key={m} value={m}>
                        {METHOD_LABELS[m]}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
              />
              <Controller name="paidOn" control={control} render={({ field }) => <TextField type="date" label={status === 'INITIATED' ? 'Initiated on' : 'Paid on'} {...field} slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: todayISO() } }} error={!!formState.errors.paidOn} helperText={formState.errors.paidOn?.message} />} />
            </Stack>
            <Controller
              name="reference"
              control={control}
              render={({ field }) => (
                <TextField label="UTR / transaction reference" {...field} onChange={(e) => field.onChange(e.target.value.toUpperCase())} error={!!formState.errors.reference} helperText={formState.errors.reference?.message ?? 'From your bank statement or UPI app, e.g. HDFCN52026120812345'} slotProps={{ htmlInput: { style: { fontFamily: 'ui-monospace, Consolas, monospace' } } }} />
              )}
            />
            {status === 'FAILED' && (
              <Controller name="failureReason" control={control} render={({ field }) => <TextField label="Failure reason" placeholder="e.g. Beneficiary account closed" {...field} error={!!formState.errors.failureReason} helperText={formState.errors.failureReason?.message} />} />
            )}
            <Controller name="notes" control={control} render={({ field }) => <TextField label="Notes (optional)" {...field} />} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button variant="contained" type="submit" disabled={isLoading || claims.length === 0}>
            {isLoading ? 'Recording…' : status === 'SUCCEEDED' ? `Record ${money(total)} paid` : status === 'FAILED' ? 'Record failure' : 'Record as processing'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

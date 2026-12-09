import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Grid, MenuItem, Stack, TextField, Typography } from '@mui/material';
import AddRounded from '@mui/icons-material/AddRounded';
import { EmptyState, ErrorState, LoadingRows, PageHeader, SectionCard } from '@/components/common';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { MoneyField } from '@/components/forms/MoneyField';
import { useNotify, useSession } from '@/hooks';
import { color } from '@/theme/tokens';
import { date, money, todayISO } from '@/utils/format';
import { useCreateDelegationMutation, useDelegatesQuery, useDelegationsQuery, useRevokeDelegationMutation, useSaveApprovalLimitMutation, type Delegation } from './api';

const schema = z
  .object({
    toMemberId: z.string().min(1, 'Choose who will cover'),
    startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a start date'),
    endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick an end date'),
    reason: z.string().trim().max(200).optional(),
  })
  .refine((v) => v.endsOn >= v.startsOn, { path: ['endsOn'], message: 'End date must be on or after the start date' });
type Form = z.infer<typeof schema>;

function NewDelegationDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const delegates = useDelegatesQuery(undefined, { skip: !open });
  const [create, { isLoading }] = useCreateDelegationMutation();
  const notify = useNotify();
  const { control, handleSubmit, reset, formState } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { toMemberId: '', startsOn: todayISO(), endsOn: todayISO(), reason: '' } });
  useEffect(() => {
    if (open) reset({ toMemberId: '', startsOn: todayISO(), endsOn: todayISO(), reason: '' });
  }, [open, reset]);
  const submit = handleSubmit(async (v) => {
    try {
      await create({ ...v, reason: v.reason || undefined }).unwrap();
      notify.success('Delegation created — they’ve been notified');
      onClose();
    } catch (e) {
      notify.error(e);
    }
  });
  return (
    <Dialog open={open} onClose={isLoading ? undefined : onClose} maxWidth="xs" fullWidth>
      <form onSubmit={submit} noValidate>
        <DialogTitle>Delegate your approvals</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            While active, claims waiting for you can also be approved by your delegate. Their decisions are recorded as made on your behalf.
          </Typography>
          <Stack spacing={2}>
            <Controller
              name="toMemberId"
              control={control}
              render={({ field }) => (
                <TextField select label="Delegate" {...field} error={!!formState.errors.toMemberId} helperText={formState.errors.toMemberId?.message ?? (delegates.data?.length === 0 ? 'No other managers or admins are available' : ' ')}>
                  {(delegates.data ?? []).map((d) => (
                    <MenuItem key={d.memberId} value={d.memberId}>
                      {d.name}
                      {d.title ? ` · ${d.title}` : ''}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            />
            <Stack direction="row" spacing={1.5}>
              <Controller name="startsOn" control={control} render={({ field }) => <TextField type="date" label="From" {...field} slotProps={{ inputLabel: { shrink: true } }} error={!!formState.errors.startsOn} helperText={formState.errors.startsOn?.message} />} />
              <Controller name="endsOn" control={control} render={({ field }) => <TextField type="date" label="Until" {...field} slotProps={{ inputLabel: { shrink: true } }} error={!!formState.errors.endsOn} helperText={formState.errors.endsOn?.message} />} />
            </Stack>
            <Controller name="reason" control={control} render={({ field }) => <TextField label="Reason (optional)" placeholder="e.g. Annual leave" {...field} />} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button variant="contained" type="submit" disabled={isLoading}>
            {isLoading ? 'Saving…' : 'Delegate'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function ApprovalLimitCard() {
  const { org, refetch } = useSession();
  const [value, setValue] = useState<number | null>(org?.approvalLimit ?? null);
  const [save, { isLoading }] = useSaveApprovalLimitMutation();
  const notify = useNotify();
  useEffect(() => setValue(org?.approvalLimit ?? null), [org?.approvalLimit]);
  const dirty = value !== (org?.approvalLimit ?? null);
  return (
    <SectionCard title="Your approval limit" subtitle="Claims above this amount are escalated to your own manager after you approve.">
      <Stack spacing={2}>
        <Typography variant="body2">
          Current limit: <strong>{org?.approvalLimit ? money(org.approvalLimit) : 'No limit'}</strong>
        </Typography>
        <MoneyField label="New limit" value={value} onChange={setValue} helperText="Leave empty for no limit" />
        <Stack direction="row" spacing={1}>
          <Button
            variant="contained"
            disabled={!dirty || isLoading || (value !== null && value <= 0)}
            onClick={async () => {
              try {
                await save({ approvalLimit: value && value > 0 ? value : null }).unwrap();
                await refetch();
                notify.success('Approval limit saved');
              } catch (e) {
                notify.error(e);
              }
            }}
          >
            Save limit
          </Button>
          {org?.approvalLimit && (
            <Button
              variant="text"
              disabled={isLoading}
              onClick={async () => {
                try {
                  await save({ approvalLimit: null }).unwrap();
                  await refetch();
                  notify.success('Limit removed');
                } catch (e) {
                  notify.error(e);
                }
              }}
            >
              Remove limit
            </Button>
          )}
        </Stack>
      </Stack>
    </SectionCard>
  );
}

function DelegationRow({ d, onRevoke }: { d: Delegation; onRevoke: () => void }) {
  const state = d.revoked ? { label: 'Revoked', bg: '#EEEFEA', fg: color.textSecondary } : d.active ? { label: 'Active', bg: color.successSoft, fg: '#1D6B48' } : d.endsOn < todayISO() ? { label: 'Ended', bg: '#EEEFEA', fg: color.textSecondary } : { label: 'Scheduled', bg: color.slateSoft, fg: color.slate };
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} sx={{ py: 1.5, borderTop: `1px solid ${color.border}` }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {d.direction === 'OUTGOING' ? `${d.toName} covers for you` : `You cover for ${d.fromName}`}
        </Typography>
        <Typography variant="caption">
          {date(d.startsOn)} – {date(d.endsOn)}
          {d.reason ? ` · ${d.reason}` : ''}
        </Typography>
      </Box>
      <Stack direction="row" spacing={1} alignItems="center">
        <Chip size="small" label={state.label} sx={{ bgcolor: state.bg, color: state.fg }} />
        {d.direction === 'OUTGOING' && !d.revoked && d.endsOn >= todayISO() && (
          <Button size="small" color="error" onClick={onRevoke}>
            Revoke
          </Button>
        )}
      </Stack>
    </Stack>
  );
}

export default function DelegationsPage() {
  const { data, isLoading, error, refetch } = useDelegationsQuery();
  const [open, setOpen] = useState(false);
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const [revoke, { isLoading: revoking }] = useRevokeDelegationMutation();
  const notify = useNotify();
  return (
    <>
      <PageHeader
        title="Delegation and limits"
        subtitle="Hand over approvals while you’re away, and set how much you can approve on your own."
        crumbs={[{ label: 'Approvals', to: '/app/manager' }, { label: 'Delegation' }]}
        actions={
          <Button variant="contained" startIcon={<AddRounded />} onClick={() => setOpen(true)}>
            New delegation
          </Button>
        }
      />
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 7 }}>
          <SectionCard title="Delegations" subtitle="Only you can revoke delegations you’ve created.">
            {isLoading ? (
              <LoadingRows rows={3} />
            ) : error ? (
              <ErrorState error={error} onRetry={refetch} />
            ) : !data?.length ? (
              <EmptyState compact title="No delegations" body="Going on leave? Delegate your approvals so your team isn’t kept waiting." action={<Button variant="outlined" onClick={() => setOpen(true)}>Delegate approvals</Button>} />
            ) : (
              <Box sx={{ mt: -1.5 }}>
                {data.map((d) => (
                  <DelegationRow key={d.id} d={d} onRevoke={() => setRevokeId(d.id)} />
                ))}
              </Box>
            )}
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, md: 5 }}>
          <ApprovalLimitCard />
        </Grid>
      </Grid>
      <NewDelegationDialog open={open} onClose={() => setOpen(false)} />
      <ConfirmDialog
        open={!!revokeId}
        title="Revoke this delegation?"
        body="Your delegate will no longer be able to approve claims on your behalf."
        tone="error"
        confirmLabel="Revoke"
        loading={revoking}
        onClose={() => setRevokeId(null)}
        onConfirm={async () => {
          try {
            await revoke(revokeId!).unwrap();
            notify.success('Delegation revoked');
            setRevokeId(null);
          } catch (e) {
            notify.error(e);
          }
        }}
      />
    </>
  );
}

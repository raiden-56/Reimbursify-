import { useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useNotify } from '@/hooks';
import { money } from '@/utils/format';
import { useSettlePaymentMutation, type Payment } from '../api';

/** Confirms the bank outcome of a payment recorded as "initiated". */
export function SettlePaymentDialog({ payment, onClose }: { payment: Payment | null; onClose: () => void }) {
  const [outcome, setOutcome] = useState<'SUCCEEDED' | 'FAILED'>('SUCCEEDED');
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const [settle, { isLoading }] = useSettlePaymentMutation();
  const notify = useNotify();
  const invalid = outcome === 'FAILED' ? reason.trim().length < 3 : reference.trim().length > 0 && reference.trim().length < 4;
  return (
    <Dialog
      open={!!payment}
      onClose={isLoading ? undefined : onClose}
      maxWidth="xs"
      fullWidth
      TransitionProps={{
        onExited: () => {
          setOutcome('SUCCEEDED');
          setReference('');
          setReason('');
        },
      }}
    >
      <DialogTitle>Confirm bank outcome</DialogTitle>
      <DialogContent>
        {payment && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {payment.number} · {payment.method} · ref {payment.reference} · {money(payment.amount)} for {payment.claims.length} claim{payment.claims.length > 1 ? 's' : ''}.
          </Typography>
        )}
        <Stack spacing={2}>
          <ToggleButtonGroup exclusive fullWidth size="small" value={outcome} onChange={(_e, v) => v && setOutcome(v)}>
            <ToggleButton value="SUCCEEDED">Bank confirmed payment</ToggleButton>
            <ToggleButton value="FAILED">Payment failed</ToggleButton>
          </ToggleButtonGroup>
          {outcome === 'SUCCEEDED' ? (
            <TextField label="Final UTR (optional)" value={reference} onChange={(e) => setReference(e.target.value.toUpperCase())} helperText="Only if the bank issued a different reference" />
          ) : (
            <TextField label="Failure reason" value={reason} onChange={(e) => setReason(e.target.value)} helperText="Employees are told the payment failed and that finance will retry" />
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={onClose} disabled={isLoading}>
          Cancel
        </Button>
        <Button
          variant="contained"
          color={outcome === 'FAILED' ? 'error' : 'primary'}
          disabled={isLoading || invalid}
          onClick={async () => {
            if (!payment) return;
            try {
              await settle({ id: payment.id, status: outcome, reference: reference.trim() || undefined, failureReason: outcome === 'FAILED' ? reason.trim() : undefined }).unwrap();
              notify.success(outcome === 'SUCCEEDED' ? 'Payment confirmed — claims marked reimbursed' : 'Payment marked as failed');
              onClose();
            } catch (e) {
              notify.error(e);
            }
          }}
        >
          {isLoading ? 'Saving…' : outcome === 'SUCCEEDED' ? 'Confirm paid' : 'Mark failed'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

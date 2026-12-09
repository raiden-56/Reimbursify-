import { useState, type ReactNode } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from '@mui/material';

/**
 * Confirmation dialog. With `reasonLabel` it collects a mandatory reason (e.g. rejection) and
 * enforces a minimum length before the confirm button enables.
 */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel = 'Confirm',
  tone = 'primary',
  loading,
  reasonLabel,
  reasonMin = 10,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  tone?: 'primary' | 'error';
  loading?: boolean;
  reasonLabel?: string;
  reasonMin?: number;
  onConfirm: (reason?: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const short = reasonLabel ? reason.trim().length < reasonMin : false;
  return (
    <Dialog open={open} onClose={loading ? undefined : onClose} maxWidth="xs" fullWidth TransitionProps={{ onExited: () => setReason('') }}>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        {typeof body === 'string' ? <Typography color="text.secondary">{body}</Typography> : body}
        {reasonLabel && (
          <TextField
            autoFocus
            multiline
            minRows={3}
            label={reasonLabel}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            sx={{ mt: 2 }}
            helperText={short ? `At least ${reasonMin} characters (${reason.trim().length}/${reasonMin})` : ' '}
          />
        )}
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={onClose} disabled={loading}>
          Cancel
        </Button>
        <Button variant="contained" color={tone} disabled={loading || short} onClick={() => onConfirm(reasonLabel ? reason.trim() : undefined)}>
          {loading ? 'Working…' : confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

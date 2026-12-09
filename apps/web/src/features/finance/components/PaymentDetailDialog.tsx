import { useRef } from 'react';
import { Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Grid, Stack, Typography } from '@mui/material';
import UploadFileOutlined from '@mui/icons-material/UploadFileOutlined';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import { Link as RouterLink } from 'react-router-dom';
import { KeyValue } from '@/components/common';
import { useNotify } from '@/hooks';
import { color } from '@/theme/tokens';
import { date, dateTime, money } from '@/utils/format';
import { downloadFile } from '@/utils/files';
import { METHOD_LABELS, useReconcilePaymentMutation, useUploadPaymentProofMutation, type Payment } from '../api';

export function PaymentStatusChip({ status }: { status: Payment['status'] }) {
  const s = status === 'SUCCEEDED' ? { label: 'Paid', bg: color.successSoft, fg: '#1D6B48' } : status === 'FAILED' ? { label: 'Failed', bg: color.errorSoft, fg: '#A2453D' } : { label: 'Awaiting bank', bg: color.slateSoft, fg: '#46545B' };
  return <Chip size="small" label={s.label} sx={{ bgcolor: s.bg, color: s.fg }} />;
}

export function PaymentDetailDialog({ payment, onClose }: { payment: Payment | null; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [upload, { isLoading: uploading }] = useUploadPaymentProofMutation();
  const [reconcile, { isLoading: reconciling }] = useReconcilePaymentMutation();
  const notify = useNotify();
  const p = payment;
  return (
    <Dialog open={!!p} onClose={onClose} maxWidth="sm" fullWidth>
      {p && (
        <>
          <DialogTitle>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <span>{p.number}</span>
              <PaymentStatusChip status={p.status} />
            </Stack>
          </DialogTitle>
          <DialogContent>
            <Grid container spacing={2} sx={{ mb: 2 }}>
              <Grid size={{ xs: 6, sm: 4 }}>
                <KeyValue label="Amount" value={money(p.amount)} />
              </Grid>
              <Grid size={{ xs: 6, sm: 4 }}>
                <KeyValue label="Method" value={METHOD_LABELS[p.method]} />
              </Grid>
              <Grid size={{ xs: 6, sm: 4 }}>
                <KeyValue label={p.status === 'INITIATED' ? 'Initiated on' : 'Paid on'} value={date(p.paidOn)} />
              </Grid>
              <Grid size={{ xs: 12, sm: 8 }}>
                <KeyValue label="UTR / reference" value={p.reference} mono />
              </Grid>
              <Grid size={{ xs: 6, sm: 4 }}>
                <KeyValue label="Recorded by" value={p.recordedBy} />
              </Grid>
              {p.failureReason && (
                <Grid size={{ xs: 12 }}>
                  <KeyValue label="Failure reason" value={p.failureReason} />
                </Grid>
              )}
              {p.notes && (
                <Grid size={{ xs: 12 }}>
                  <KeyValue label="Notes" value={p.notes} />
                </Grid>
              )}
              <Grid size={{ xs: 12 }}>
                <KeyValue label="Reconciliation" value={p.reconciled ? `Reconciled ${dateTime(p.reconciledAt)}` : 'Not reconciled'} />
              </Grid>
            </Grid>

            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              Claims in this payment
            </Typography>
            <Box sx={{ border: `1px solid ${color.border}`, borderRadius: 2, mb: 2 }}>
              {p.claims.map((c, i) => (
                <Stack key={c.id} direction="row" justifyContent="space-between" spacing={2} sx={{ px: 1.75, py: 1.1, borderTop: i ? `1px solid ${color.border}` : 'none' }}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" component={RouterLink} to={`/app/finance/claims/${c.id}`} onClick={onClose} sx={{ fontWeight: 600, color: color.text, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }} noWrap>
                      {c.number} · {c.title}
                    </Typography>
                    <Typography variant="caption" component="div">
                      {c.owner}
                    </Typography>
                  </Box>
                  <Typography variant="body2" className="tabular" sx={{ fontWeight: 600 }}>
                    {money(c.amount)}
                  </Typography>
                </Stack>
              ))}
            </Box>

            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              Transaction log
            </Typography>
            <Stack spacing={0.75} sx={{ mb: 2 }}>
              {p.transactions.map((t, i) => (
                <Typography key={i} variant="body2">
                  {dateTime(t.createdAt)} · {t.status === 'SUCCEEDED' ? 'Paid' : t.status === 'FAILED' ? 'Failed' : 'Initiated'}
                  {t.reference ? ` · ${t.reference}` : ''}
                  {t.message ? ` — ${t.message}` : ''}
                </Typography>
              ))}
            </Stack>
            <Divider sx={{ mb: 2 }} />
            <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
              Payment proof
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              Attach the bank advice, UPI screenshot or statement extract (JPG, PNG, WEBP or PDF). It is stored privately.
            </Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {p.hasProof && (
                <Button variant="outlined" startIcon={<VisibilityOutlined />} onClick={() => downloadFile(`/api/finance/payments/${p.id}/proof`, `${p.number}-proof`).catch((e: Error) => notify.error(e.message))}>
                  Download proof
                </Button>
              )}
              <Button variant="outlined" startIcon={<UploadFileOutlined />} disabled={uploading} onClick={() => input.current?.click()}>
                {uploading ? 'Uploading…' : p.hasProof ? 'Replace proof' : 'Upload proof'}
              </Button>
              <input
                ref={input}
                type="file"
                hidden
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  if (file.size > 15 * 1024 * 1024) return notify.error('That file is larger than 15 MB.');
                  try {
                    await upload({ id: p.id, file }).unwrap();
                    notify.success('Payment proof uploaded');
                  } catch (err) {
                    notify.error(err);
                  }
                }}
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            {p.status === 'SUCCEEDED' && (
              <Button
                variant="outlined"
                disabled={reconciling}
                onClick={async () => {
                  try {
                    await reconcile({ id: p.id, reconciled: !p.reconciled }).unwrap();
                    notify.success(p.reconciled ? 'Marked as not reconciled' : 'Marked as reconciled');
                    onClose();
                  } catch (e) {
                    notify.error(e);
                  }
                }}
              >
                {p.reconciled ? 'Undo reconciliation' : 'Mark reconciled'}
              </Button>
            )}
            <Button variant="contained" onClick={onClose}>
              Done
            </Button>
          </DialogActions>
        </>
      )}
    </Dialog>
  );
}

import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Grid,
  Link,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import CheckRounded from '@mui/icons-material/CheckRounded';
import AttachFileRounded from '@mui/icons-material/AttachFileRounded';
import { ELIGIBILITY_DISCLAIMER, VEHICLE_LABELS, type ReceiptExtraction, type VehicleType } from '@reimbursify/shared';
import { EligibilityBadge, KeyValue, SectionCard, StatusChip, UserAvatar, WaitingTag } from '@/components/common';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ActivityFeed, ClaimTimeline } from '@/components/claims';
import { ReceiptPreview } from '@/components/receipt';
import { MoneyField } from '@/components/forms/MoneyField';
import { useAddCommentMutation } from '@/features/claims/api';
import { useIsMobile, useNotify } from '@/hooks';
import { useAppSelector } from '@/store';
import { color } from '@/theme/tokens';
import { date, dateTime, money } from '@/utils/format';
import type { ClaimDetail } from '@/types/api';
import { useApprovalDecisionMutation, type DecisionBody } from '../api';
import { useFinanceDecisionMutation } from '@/features/finance/api';

type Variant = 'manager' | 'finance';

const FIELD_LABELS: [keyof ReceiptExtraction, string, 'money' | 'date' | 'text'][] = [
  ['merchantName', 'Merchant', 'text'],
  ['receiptDate', 'Receipt date', 'date'],
  ['totalAmount', 'Total', 'money'],
  ['invoiceNumber', 'Invoice no.', 'text'],
  ['gstin', 'GSTIN', 'text'],
  ['taxAmount', 'Tax', 'money'],
  ['paymentMethod', 'Paid via', 'text'],
];

function confidenceColor(c: number) {
  return c >= 0.8 ? color.success : c >= 0.6 ? color.warning : color.error;
}

function ExtractedFields({ x }: { x: ReceiptExtraction }) {
  return (
    <Stack spacing={1}>
      {FIELD_LABELS.map(([key, label, kind]) => {
        const f = x[key] as { value: string | number | null; confidence: number } | undefined;
        if (!f) return null;
        const v = f.value === null ? null : kind === 'money' ? money(f.value as number) : kind === 'date' ? date(f.value as string) : String(f.value);
        return (
          <Stack key={key} direction="row" alignItems="center" spacing={1}>
            <Typography variant="caption" sx={{ width: 96, flexShrink: 0 }}>
              {label}
            </Typography>
            <Typography variant="body2" sx={{ flex: 1, minWidth: 0, fontWeight: 500, color: v ? color.text : color.textMuted }} noWrap>
              {v ?? 'Not found'}
            </Typography>
            {v && (
              <Tooltip title={`Read with ${Math.round(f.confidence * 100)}% confidence`}>
                <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: confidenceColor(f.confidence), flexShrink: 0 }} />
              </Tooltip>
            )}
          </Stack>
        );
      })}
      <Typography variant="caption">Read by {x.engine === 'gemini' ? 'AI' : x.engine === 'heuristic' ? 'rules-based parser' : x.engine}. The employee reviewed these values before submitting.</Typography>
    </Stack>
  );
}

function PolicyComparison({ claim }: { claim: ClaimDetail }) {
  const e = claim.eligibility;
  if (!e) return <Typography variant="body2" color="text.secondary">No policy check was recorded for this claim.</Typography>;
  return (
    <Stack spacing={1.5}>
      <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap" useFlexGap>
        <EligibilityBadge status={e.status} />
        <Typography variant="caption">Checked {dateTime(e.evaluatedAt)}</Typography>
      </Stack>
      <Grid container spacing={1.5}>
        <Grid size={{ xs: 4 }}>
          <KeyValue label="Claimed" value={money(claim.amount)} />
        </Grid>
        <Grid size={{ xs: 4 }}>
          <KeyValue label="Within policy" value={money(e.eligibleAmount)} />
        </Grid>
        <Grid size={{ xs: 4 }}>
          <KeyValue label="Above policy" value={e.nonReimbursableAmount ? money(e.nonReimbursableAmount) : '—'} />
        </Grid>
      </Grid>
      {e.findings.length > 0 && (
        <Stack spacing={0.75}>
          {e.findings.map((f, i) => (
            <Stack key={i} direction="row" spacing={1}>
              <Box sx={{ width: 6, height: 6, borderRadius: '50%', mt: 0.85, flexShrink: 0, bgcolor: f.severity === 'BLOCKING' ? color.error : f.severity === 'LIMIT' ? color.warning : f.severity === 'INFO_NEEDED' ? color.accent : color.slate }} />
              <Typography variant="body2">{f.message}</Typography>
            </Stack>
          ))}
        </Stack>
      )}
      {e.missingDocuments.length > 0 && (
        <Typography variant="body2" sx={{ color: color.accent }}>
          Missing: {e.missingDocuments.join(', ')}
        </Typography>
      )}
      <Typography variant="caption">{ELIGIBILITY_DISCLAIMER}</Typography>
    </Stack>
  );
}

function Comments({ claim, variant }: { claim: ClaimDetail; variant: Variant }) {
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(true);
  const [add, { isLoading }] = useAddCommentMutation();
  const notify = useNotify();
  return (
    <Stack spacing={1.5}>
      {claim.comments.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          No comments yet.
        </Typography>
      )}
      {claim.comments.map((c) => (
        <Stack key={c.id} direction="row" spacing={1.25}>
          <UserAvatar name={c.author.name} size={26} />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {c.author.name}
              </Typography>
              {c.isInternal && <Chip size="small" label="Internal" sx={{ height: 18, bgcolor: color.slateSoft, color: color.slate }} />}
              <Typography variant="caption">{dateTime(c.createdAt)}</Typography>
            </Stack>
            <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
              {c.body}
            </Typography>
          </Box>
        </Stack>
      ))}
      <Divider />
      <TextField multiline minRows={2} placeholder={internal ? 'Add a note for other reviewers' : `Write to ${claim.owner.name}`} value={body} onChange={(e) => setBody(e.target.value)} />
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <FormControlLabel
          control={<Switch size="small" checked={internal} onChange={(e) => setInternal(e.target.checked)} />}
          label={<Typography variant="body2">{internal ? `Internal note (hidden from ${claim.owner.name.split(' ')[0]})` : 'Visible to the employee'}</Typography>}
        />
        <Button
          variant="outlined"
          size="small"
          disabled={!body.trim() || isLoading}
          onClick={async () => {
            try {
              await add({ id: claim.id, body: body.trim(), isInternal: internal }).unwrap();
              setBody('');
              notify.success(internal ? 'Internal note added' : 'Comment sent to the employee');
            } catch (e) {
              notify.error(e);
            }
          }}
        >
          {variant === 'finance' ? 'Add' : 'Post'}
        </Button>
      </Stack>
    </Stack>
  );
}

function PartialDialog({ open, max, variant, loading, onClose, onConfirm }: { open: boolean; max: number; variant: Variant; loading: boolean; onClose: () => void; onConfirm: (amount: number, comment: string) => void }) {
  const [amount, setAmount] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const amountError = amount === null ? 'Enter an amount' : amount <= 0 ? 'Must be more than ₹0' : amount >= max ? `Must be less than ${money(max)} — use full approval otherwise` : null;
  const commentError = comment.trim().length < 10 ? `Explain the difference (${comment.trim().length}/10)` : null;
  return (
    <Dialog open={open} onClose={loading ? undefined : onClose} maxWidth="xs" fullWidth TransitionProps={{ onExited: () => { setAmount(null); setComment(''); } }}>
      <DialogTitle>{variant === 'finance' ? 'Verify a lower amount' : 'Approve partially'}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          The employee sees the approved amount and your explanation for the rest. Currently {money(max)}.
        </Typography>
        <MoneyField label="Amount to approve" value={amount} onChange={setAmount} error={!!amount && !!amountError} helperText={amount !== null ? amountError ?? `${money(max - (amount ?? 0))} will not be reimbursed` : ' '} autoFocus />
        <TextField multiline minRows={3} label="Reason for the reduction" value={comment} onChange={(e) => setComment(e.target.value)} sx={{ mt: 2 }} helperText={commentError ?? ' '} />
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={onClose} disabled={loading}>
          Cancel
        </Button>
        <Button variant="contained" disabled={!!amountError || !!commentError || loading} onClick={() => amount && onConfirm(amount, comment.trim())}>
          {loading ? 'Saving…' : `Approve ${amount ? money(amount) : ''}`}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function ReviewPanel({ claim, variant, onDone }: { claim: ClaimDetail; variant: Variant; onDone?: (decision: DecisionBody['decision']) => void }) {
  const [approve, a] = useApprovalDecisionMutation();
  const [verify, f] = useFinanceDecisionMutation();
  const notify = useNotify();
  const isMobile = useIsMobile();
  const collapsed = useAppSelector((st) => st.ui.sidebarCollapsed);
  const [dialog, setDialog] = useState<null | 'partial' | 'reject' | 'info' | 'approve'>(null);
  const loading = a.isLoading || f.isLoading;
  const canApprove = claim.actions.includes(variant === 'finance' ? 'FINANCE_VERIFY' : 'APPROVE');
  const canReject = claim.actions.includes('REJECT');
  const canInfo = claim.actions.includes('REQUEST_INFO');
  const current = claim.approvedAmount ?? claim.amount;
  const x = claim.receipt?.extraction ?? null;

  const decide = async (body: DecisionBody, msg: string) => {
    try {
      if (variant === 'finance') await verify({ id: claim.id, body }).unwrap();
      else await approve({ id: claim.id, body }).unwrap();
      setDialog(null);
      notify.success(msg);
      onDone?.(body.decision);
    } catch (e) {
      notify.error(e);
    }
  };

  const hasActions = canApprove || canReject || canInfo;
  const barLeft = isMobile ? 0 : collapsed ? 72 : 256;
  const dups = claim.duplicateMatches ?? [];

  return (
    <Box sx={{ pb: hasActions ? 10 : 0 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }} sx={{ mb: 2.5 }}>
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ flex: 1, minWidth: 0 }}>
          <UserAvatar name={claim.owner.name} size={40} />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle1" noWrap>
              {claim.owner.name}
            </Typography>
            <Typography variant="caption" noWrap component="div">
              {claim.owner.email}
              {claim.department ? ` · ${claim.department.name}` : ''}
            </Typography>
          </Box>
        </Stack>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <StatusChip status={claim.status} partial={claim.isPartial} />
          <EligibilityBadge status={claim.eligibilityStatus} />
          <WaitingTag days={claim.waitingDays} level={claim.waitingLevel} />
        </Stack>
      </Stack>

      {claim.viaDelegation && <Alert severity="info" sx={{ mb: 2 }}>You are reviewing this claim as a delegate.</Alert>}
      {dups.length > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          <Typography variant="subtitle2">Possible duplicate</Typography>
          {dups.map((d) => (
            <Typography key={d.id} variant="body2">
              {d.claimNumber ? (
                <Link component={RouterLink} to={variant === 'finance' ? `/app/finance/claims/${d.claimId}` : `/app/approvals/${d.claimId}`} color="inherit" sx={{ fontWeight: 600 }}>
                  {d.claimNumber}
                </Link>
              ) : (
                'An earlier receipt'
              )}{' '}
              · {d.reasons.join(', ')} ({Math.round(d.score * 100)}% match)
            </Typography>
          ))}
          {claim.duplicateResolution && (
            <Typography variant="body2" sx={{ mt: 0.5 }}>
              Employee’s explanation: “{claim.duplicateResolution}”
            </Typography>
          )}
        </Alert>
      )}

      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 5 }}>
          <Stack spacing={2.5} sx={{ position: { md: 'sticky' }, top: { md: 88 } }}>
            {claim.receiptId ? (
              <ReceiptPreview receiptId={claim.receiptId} mimeType={claim.receipt?.mimeType} height={440} />
            ) : (
              <SectionCard title="Receipt">
                <Typography variant="body2" color="text.secondary">
                  {claim.type === 'MILEAGE' ? 'Mileage claims are calculated from distance; no receipt is required.' : 'No receipt was attached to this claim.'}
                </Typography>
              </SectionCard>
            )}
            {claim.attachments.length > 0 && (
              <SectionCard title="Supporting documents">
                <Stack spacing={1}>
                  {claim.attachments.map((at) => (
                    <AttachmentLink key={at.id} claimId={claim.id} id={at.id} name={at.originalName} />
                  ))}
                </Stack>
              </SectionCard>
            )}
            {x && (
              <SectionCard title="Extracted from receipt">
                <ExtractedFields x={x} />
              </SectionCard>
            )}
          </Stack>
        </Grid>
        <Grid size={{ xs: 12, md: 7 }}>
          <Stack spacing={2.5}>
            <SectionCard title={claim.title} subtitle={`${claim.number} · ${claim.category.name}`}>
              <Grid container spacing={2}>
                <Grid size={{ xs: 6, sm: 4 }}>
                  <KeyValue label="Claimed" value={money(claim.amount)} />
                </Grid>
                <Grid size={{ xs: 6, sm: 4 }}>
                  <KeyValue label="Approved so far" value={claim.approvedAmount !== null ? money(claim.approvedAmount) : '—'} />
                </Grid>
                <Grid size={{ xs: 6, sm: 4 }}>
                  <KeyValue label="Expense date" value={date(claim.expenseDate)} />
                </Grid>
                <Grid size={{ xs: 6, sm: 4 }}>
                  <KeyValue label="Merchant" value={claim.merchant} />
                </Grid>
                <Grid size={{ xs: 6, sm: 4 }}>
                  <KeyValue label="Submitted" value={claim.submittedAt ? dateTime(claim.submittedAt) : 'Not submitted'} />
                </Grid>
                <Grid size={{ xs: 6, sm: 4 }}>
                  <KeyValue label="Project / cost centre" value={[claim.projectCode, claim.costCenter].filter(Boolean).join(' / ')} />
                </Grid>
                {claim.currency !== 'INR' && (
                  <Grid size={{ xs: 12 }}>
                    <KeyValue label="Foreign currency" value={`${money(claim.originalAmount, { currency: claim.currency })} at ${claim.exchangeRate} INR`} />
                  </Grid>
                )}
                <Grid size={{ xs: 12 }}>
                  <KeyValue label="Business purpose" value={claim.businessPurpose} />
                </Grid>
                {claim.notes && (
                  <Grid size={{ xs: 12 }}>
                    <KeyValue label="Notes" value={claim.notes} />
                  </Grid>
                )}
                {(claim.invoiceNumber || claim.gstin || claim.taxAmount) && (
                  <>
                    <Grid size={{ xs: 6, sm: 4 }}>
                      <KeyValue label="Invoice no." value={claim.invoiceNumber} mono />
                    </Grid>
                    <Grid size={{ xs: 6, sm: 4 }}>
                      <KeyValue label="Supplier GSTIN" value={claim.gstin} mono />
                    </Grid>
                    <Grid size={{ xs: 6, sm: 4 }}>
                      <KeyValue label="Tax (informational)" value={claim.taxAmount !== null ? money(claim.taxAmount) : null} />
                    </Grid>
                  </>
                )}
              </Grid>
              {claim.mileage && (
                <Box sx={{ mt: 2, p: 1.5, borderRadius: 1.5, bgcolor: color.surfaceMuted, border: `1px solid ${color.border}` }}>
                  <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
                    Mileage
                  </Typography>
                  <Typography variant="body2">
                    {claim.mileage.from} → {claim.mileage.to}
                    {claim.mileage.roundTrip ? ' (round trip)' : ''}
                  </Typography>
                  <Typography variant="caption">
                    {claim.mileage.distanceKm} km{claim.mileage.roundTrip ? ' × 2' : ''} · {VEHICLE_LABELS[claim.mileage.vehicleType as VehicleType] ?? claim.mileage.vehicleType} · {money(claim.mileage.ratePerKm, { decimals: true })}/km
                  </Typography>
                </Box>
              )}
              {claim.infoRequest && (
                <Alert severity="warning" sx={{ mt: 2 }}>
                  Waiting for the employee: {claim.infoRequest}
                </Alert>
              )}
            </SectionCard>

            <SectionCard title="Policy check" subtitle="Compared against your organization’s configured rules">
              <PolicyComparison claim={claim} />
            </SectionCard>

            {claim.steps.length > 0 && (
              <SectionCard title="Approval route">
                <Stack spacing={1.25}>
                  {claim.steps.map((s, i) => (
                    <Stack key={i} direction="row" spacing={1.25} alignItems="flex-start">
                      <Box sx={{ width: 22, height: 22, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', bgcolor: s.status === 'APPROVED' ? color.primary : '#fff', border: `2px solid ${s.status === 'APPROVED' ? color.primary : s.status === 'SKIPPED' ? color.border : color.borderStrong}` }}>
                        {s.status === 'APPROVED' && <CheckRounded sx={{ fontSize: 14, color: '#fff' }} />}
                      </Box>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600, color: s.status === 'SKIPPED' ? color.textMuted : color.text }}>
                          {s.name} · {s.approverName ?? 'Unassigned'}
                        </Typography>
                        <Typography variant="caption" component="div">
                          {s.status === 'APPROVED' ? `Approved by ${s.actedByName} · ${dateTime(s.actedAt)}` : s.status === 'SKIPPED' ? s.note ?? 'Skipped' : 'Pending'}
                          {s.status === 'APPROVED' && s.note ? ` — “${s.note}”` : ''}
                        </Typography>
                      </Box>
                    </Stack>
                  ))}
                  <Stack direction="row" spacing={1.25}>
                    <Box sx={{ width: 22, height: 22, borderRadius: '50%', flexShrink: 0, border: `2px solid ${['APPROVED', 'PAYMENT_PROCESSING', 'PAYMENT_FAILED', 'REIMBURSED'].includes(claim.status) ? color.primary : color.borderStrong}`, bgcolor: ['APPROVED', 'PAYMENT_PROCESSING', 'PAYMENT_FAILED', 'REIMBURSED'].includes(claim.status) ? color.primary : '#fff', display: 'grid', placeItems: 'center' }}>
                      {['APPROVED', 'PAYMENT_PROCESSING', 'PAYMENT_FAILED', 'REIMBURSED'].includes(claim.status) && <CheckRounded sx={{ fontSize: 14, color: '#fff' }} />}
                    </Box>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      Finance verification
                    </Typography>
                  </Stack>
                </Stack>
              </SectionCard>
            )}

            <SectionCard title="Progress">
              <ClaimTimeline steps={claim.timeline} orientation="horizontal" />
            </SectionCard>

            {claim.payments.length > 0 && (
              <SectionCard title="Payments">
                <Stack spacing={1}>
                  {claim.payments.map((p) => (
                    <Stack key={p.id} direction="row" justifyContent="space-between" spacing={2}>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                          {p.number} · {p.method} · {p.reference}
                        </Typography>
                        <Typography variant="caption">
                          {date(p.paidOn)} · {p.status === 'SUCCEEDED' ? 'Paid' : p.status === 'FAILED' ? `Failed: ${p.failureReason}` : 'Awaiting bank confirmation'}
                        </Typography>
                      </Box>
                      <Typography variant="body2" className="tabular" sx={{ fontWeight: 600 }}>
                        {money(p.amount)}
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              </SectionCard>
            )}

            <SectionCard title="Comments" subtitle="Internal notes are only visible to reviewers and finance">
              <Comments claim={claim} variant={variant} />
            </SectionCard>

            <SectionCard title="Activity">
              <ActivityFeed events={claim.events} />
            </SectionCard>
          </Stack>
        </Grid>
      </Grid>

      {hasActions && (
        <Box sx={{ position: 'fixed', left: barLeft, right: 0, bottom: { xs: 62, md: 0 }, zIndex: 1050, bgcolor: 'rgba(255,255,255,0.96)', backdropFilter: 'blur(6px)', borderTop: `1px solid ${color.border}`, pb: { xs: 'env(safe-area-inset-bottom)', md: 0 } }}>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ maxWidth: 1480, mx: 'auto', px: { xs: 2, md: 3 }, py: 1.5, flexWrap: 'wrap', rowGap: 1 }}>
            <Box sx={{ flex: 1, minWidth: 160 }}>
              <Typography variant="caption" component="div">
                {variant === 'finance' ? 'Verifying' : 'Reviewing'}
              </Typography>
              <Typography className="tabular" sx={{ fontWeight: 700 }}>
                {money(current)}
                {current < claim.amount && (
                  <Typography component="span" variant="caption" sx={{ ml: 1 }}>
                    of {money(claim.amount)} claimed
                  </Typography>
                )}
              </Typography>
            </Box>
            {canInfo && (
              <Button variant="outlined" onClick={() => setDialog('info')} disabled={loading}>
                Request info
              </Button>
            )}
            {canReject && (
              <Button variant="outlined" color="error" onClick={() => setDialog('reject')} disabled={loading} sx={{ borderColor: color.error, color: color.error }}>
                Reject
              </Button>
            )}
            {canApprove && (
              <Button variant="outlined" onClick={() => setDialog('partial')} disabled={loading}>
                {variant === 'finance' ? 'Lower amount' : 'Approve partially'}
              </Button>
            )}
            {canApprove && (
              <Button variant="contained" startIcon={<CheckRounded />} onClick={() => setDialog('approve')} disabled={loading}>
                {variant === 'finance' ? 'Verify for payment' : 'Approve'}
              </Button>
            )}
          </Stack>
        </Box>
      )}

      <ConfirmDialog
        open={dialog === 'approve'}
        title={variant === 'finance' ? 'Verify for payment?' : 'Approve this claim?'}
        body={
          variant === 'finance'
            ? `${money(current)} will be scheduled for the next payment run. Record the payment once you’ve made it through your bank.`
            : `You are approving ${money(current)} for ${claim.owner.name}.${claim.eligibilityStatus && claim.eligibilityStatus !== 'ELIGIBLE' ? ' The policy check flagged this claim — make sure you’ve reviewed the findings.' : ''}`
        }
        confirmLabel={variant === 'finance' ? 'Verify' : 'Approve'}
        loading={loading}
        onClose={() => setDialog(null)}
        onConfirm={() => decide({ decision: 'APPROVE' }, variant === 'finance' ? 'Verified and scheduled for payment' : 'Claim approved')}
      />
      <PartialDialog open={dialog === 'partial'} max={current} variant={variant} loading={loading} onClose={() => setDialog(null)} onConfirm={(amt, comment) => decide({ decision: 'APPROVE', approvedAmount: amt, comment }, `Approved ${money(amt)}`)} />
      <ConfirmDialog
        open={dialog === 'reject'}
        title="Reject this claim"
        body={`${claim.owner.name} will see your reason. Rejection ends the claim; they can raise a new one if it can be fixed.`}
        tone="error"
        reasonLabel="Reason for rejection"
        confirmLabel="Reject claim"
        loading={loading}
        onClose={() => setDialog(null)}
        onConfirm={(reason) => decide({ decision: 'REJECT', reason: reason! }, 'Claim rejected')}
      />
      <ConfirmDialog
        open={dialog === 'info'}
        title="Request more information"
        body="The claim goes back to the employee. It returns to you once they respond."
        reasonLabel="What do you need?"
        confirmLabel="Send request"
        loading={loading}
        onClose={() => setDialog(null)}
        onConfirm={(reason) => decide({ decision: 'REQUEST_INFO', reason: reason! }, 'Information requested')}
      />
    </Box>
  );
}

function AttachmentLink({ claimId, id, name }: { claimId: string; id: string; name: string }) {
  const notify = useNotify();
  return (
    <Button
      variant="text"
      size="small"
      startIcon={<AttachFileRounded fontSize="small" />}
      sx={{ justifyContent: 'flex-start', color: color.text }}
      onClick={async () => {
        const { downloadFile } = await import('@/utils/files');
        downloadFile(`/api/claims/${claimId}/attachments/${id}?download=1`, name).catch((e: Error) => notify.error(e.message));
      }}
    >
      {name}
    </Button>
  );
}

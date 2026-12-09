import { useRef, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { Alert, Box, Button, Card, CardContent, Divider, Grid, Stack, TextField, Typography } from '@mui/material';
import EditOutlined from '@mui/icons-material/EditOutlined';
import PictureAsPdfOutlined from '@mui/icons-material/PictureAsPdfOutlined';
import AttachFileRounded from '@mui/icons-material/AttachFileRounded';
import SendRounded from '@mui/icons-material/SendRounded';
import { motion } from 'motion/react';
import { CLAIM_STATUS_LABELS, VEHICLE_LABELS, type VehicleType } from '@reimbursify/shared';
import { ErrorState, KeyValue, PageHeader, PageLoader, SectionCard, StatusChip, UserAvatar } from '@/components/common';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ActivityFeed, ClaimTimeline } from '@/components/claims';
import { ReceiptPreview } from '@/components/receipt';
import { useIsMobile, useNotify } from '@/hooks';
import { color } from '@/theme/tokens';
import { bytes, date, dateTime, money } from '@/utils/format';
import { downloadFile } from '@/utils/files';
import { useAddAttachmentsMutation, useAddCommentMutation, useCancelClaimMutation, useClaimQuery, useDeleteClaimMutation, useRespondToClaimMutation, useSubmitClaimMutation } from './api';
import { EligibilityPanel } from './components/EligibilityPanel';
import { DuplicateWarning } from './components/DuplicateWarning';

export default function ClaimDetailPage() {
  const { id = '' } = useParams();
  const { data: c, isLoading, error, refetch } = useClaimQuery(id);
  const navigate = useNavigate();
  const notify = useNotify();
  const isMobile = useIsMobile();
  const [submit, { isLoading: submitting }] = useSubmitClaimMutation();
  const [cancel, { isLoading: cancelling }] = useCancelClaimMutation();
  const [remove, { isLoading: deleting }] = useDeleteClaimMutation();
  const [respond, { isLoading: responding }] = useRespondToClaimMutation();
  const [comment, { isLoading: commenting }] = useAddCommentMutation();
  const [attach, { isLoading: attaching }] = useAddAttachmentsMutation();
  const [dialog, setDialog] = useState<null | 'cancel' | 'delete'>(null);
  const [reply, setReply] = useState('');
  const [note, setNote] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  if (isLoading) return <PageLoader />;
  if (error || !c) return <ErrorState error={error} onRetry={refetch} title="We couldn’t load this claim" />;

  const can = (a: string) => c.actions.includes(a as never);
  const editable = c.isOwner && (c.status === 'DRAFT' || c.status === 'INFO_REQUESTED');
  const nonReimbursed = c.approvedAmount !== null ? c.amount - c.approvedAmount : 0;
  const partialReason = c.approvals.filter((a) => a.decision === 'PARTIALLY_APPROVED' || (a.amount !== null && a.amount < c.amount && a.comment)).map((a) => a.comment).filter(Boolean)[0];

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      notify.success(ok);
    } catch (e) {
      notify.error(e);
    }
  };

  return (
    <>
      <PageHeader
        title={c.title}
        crumbs={[{ label: 'Claims', to: '/app/claims' }, { label: c.number }]}
        subtitle={
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap component="span">
            <StatusChip status={c.status} partial={c.isPartial} />
            <Typography component="span" variant="body2" color="text.secondary">
              {c.number} · {c.category.name} · {date(c.expenseDate)}
              {c.report ? ` · in “${c.report.title}”` : ''}
            </Typography>
          </Stack>
        }
        actions={
          <>
            <Button variant="outlined" startIcon={<PictureAsPdfOutlined />} onClick={() => downloadFile(`/api/claims/${c.id}/summary.pdf`, `${c.number}.pdf`).catch((e: Error) => notify.error(e.message))}>
              PDF
            </Button>
            {editable && (
              <Button variant="outlined" startIcon={<EditOutlined />} component={RouterLink} to={`/app/claims/${c.id}/edit`}>
                Edit
              </Button>
            )}
            {c.isOwner && c.status === 'DRAFT' && (
              <Button variant="outlined" color="error" onClick={() => setDialog('delete')}>
                Delete draft
              </Button>
            )}
            {can('CANCEL') && c.status !== 'DRAFT' && (
              <Button variant="outlined" onClick={() => setDialog('cancel')}>
                Withdraw
              </Button>
            )}
            {can('SUBMIT') && (
              <Button variant="contained" startIcon={<SendRounded />} disabled={submitting} onClick={() => run(() => submit(c.id).unwrap(), 'Claim submitted')}>
                Submit
              </Button>
            )}
          </>
        }
      />

      {c.status === 'INFO_REQUESTED' && c.isOwner && (
        <Card sx={{ mb: 2.5, borderColor: color.accent, borderLeftWidth: 4 }}>
          <CardContent>
            <Typography variant="subtitle1">Your reviewer needs more information</Typography>
            <Typography variant="body2" sx={{ mt: 0.5, mb: 2 }}>
              “{c.infoRequest}”
            </Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
              <TextField value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Reply to your reviewer, e.g. client name and meeting details" multiline minRows={1} />
              <Button variant="outlined" startIcon={<AttachFileRounded />} disabled={attaching} onClick={() => fileInput.current?.click()} sx={{ flexShrink: 0 }}>
                Attach
              </Button>
              <Button variant="contained" disabled={responding || reply.trim().length < 3} sx={{ flexShrink: 0 }} onClick={() => run(async () => { await respond({ id: c.id, message: reply.trim() }).unwrap(); setReply(''); }, 'Sent back for review')}>
                Send and resume
              </Button>
            </Stack>
            <Typography variant="caption" component="p" sx={{ mt: 1 }}>
              You can also edit the claim first. Sending resumes the approval where it paused.
            </Typography>
          </CardContent>
        </Card>
      )}
      {c.status === 'REJECTED' && (
        <Alert severity="error" sx={{ mb: 2.5 }}>
          <Typography variant="subtitle2">Rejected</Typography>
          <Typography variant="body2">{c.rejectionReason}</Typography>
        </Alert>
      )}
      {c.status === 'PAYMENT_FAILED' && (
        <Alert severity="error" sx={{ mb: 2.5 }} action={<Button color="inherit" size="small" component={RouterLink} to="/app/settings#bank">Check bank details</Button>}>
          The payment for this claim failed{c.payments.find((p) => p.status === 'FAILED')?.failureReason ? `: ${c.payments.find((p) => p.status === 'FAILED')!.failureReason}` : ''}. Finance has been notified and will retry.
        </Alert>
      )}
      {c.hasDuplicateWarning && c.status === 'DRAFT' && c.duplicateMatches && (
        <Box sx={{ mb: 2.5 }}>
          <DuplicateWarning matches={c.duplicateMatches} />
          {c.duplicateResolution ? (
            <Typography variant="body2" sx={{ mt: 1 }}>
              Your explanation: “{c.duplicateResolution}”
            </Typography>
          ) : (
            <Typography variant="body2" sx={{ mt: 1 }}>
              <RouterLink to={`/app/claims/${c.id}/edit`}>Edit the claim</RouterLink> to explain why it isn’t a duplicate before submitting.
            </Typography>
          )}
        </Box>
      )}

      <Card sx={{ mb: 2.5 }}>
        <CardContent sx={{ px: { xs: 1.5, md: 3 } }}>
          <ClaimTimeline steps={c.timeline} orientation="horizontal" />
        </CardContent>
      </Card>

      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 7, lg: 8 }}>
          <Stack spacing={2.5}>
            <Card>
              <CardContent>
                <Grid container spacing={2}>
                  {[
                    { label: 'Claimed', value: c.amount, tone: color.text },
                    { label: 'Approved', value: c.approvedAmount, tone: c.isPartial ? color.warning : color.primary },
                    { label: 'Paid', value: c.paidAmount, tone: color.success },
                  ].map((m, i) => (
                    <Grid key={m.label} size={4}>
                      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }}>
                        <Typography variant="caption">{m.label}</Typography>
                        <Typography className="tabular" sx={{ fontFamily: 'Manrope Variable, sans-serif', fontWeight: 700, fontSize: { xs: '1.0625rem', md: '1.375rem' }, color: m.value === null ? color.textMuted : m.tone }}>
                          {m.value === null ? '—' : money(m.value)}
                        </Typography>
                      </motion.div>
                    </Grid>
                  ))}
                </Grid>
                {c.isPartial && nonReimbursed > 0 && (
                  <Alert severity="warning" sx={{ mt: 2 }}>
                    <strong>{money(nonReimbursed)} was not approved.</strong> {partialReason ?? 'See the approval notes below.'}
                  </Alert>
                )}
                {c.currency !== 'INR' && c.originalAmount && (
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
                    Paid {money(c.originalAmount, { currency: c.currency, decimals: true })} at ₹{c.exchangeRate} per {c.currency}.
                  </Typography>
                )}
                <Divider sx={{ my: 2 }} />
                <Grid container spacing={2}>
                  <Grid size={{ xs: 6, sm: 4 }}><KeyValue label="Merchant" value={c.merchant} /></Grid>
                  <Grid size={{ xs: 6, sm: 4 }}><KeyValue label="Submitted" value={c.submittedAt ? dateTime(c.submittedAt) : 'Not yet'} /></Grid>
                  <Grid size={{ xs: 6, sm: 4 }}><KeyValue label="Expected payment" value={c.expectedPaymentDate ? date(c.expectedPaymentDate) : c.status === 'REIMBURSED' ? `Paid ${date(c.paidAt)}` : 'After approval'} /></Grid>
                  <Grid size={12}><KeyValue label="Business purpose" value={c.businessPurpose} /></Grid>
                  <Grid size={{ xs: 6, sm: 4 }}><KeyValue label="Project" value={c.projectCode} /></Grid>
                  <Grid size={{ xs: 6, sm: 4 }}><KeyValue label="Cost centre" value={c.costCenter} /></Grid>
                  <Grid size={{ xs: 6, sm: 4 }}><KeyValue label="Department" value={c.department?.name} /></Grid>
                  {c.mileage && (
                    <Grid size={12}>
                      <KeyValue label="Trip" value={`${c.mileage.from} → ${c.mileage.to} · ${c.mileage.distanceKm} km${c.mileage.roundTrip ? ' each way (round trip)' : ''} · ${VEHICLE_LABELS[c.mileage.vehicleType as VehicleType] ?? c.mileage.vehicleType} at ${money(c.mileage.ratePerKm, { decimals: true })}/km`} />
                    </Grid>
                  )}
                  {(c.invoiceNumber || c.gstin || c.taxAmount) && (
                    <>
                      <Grid size={{ xs: 6, sm: 4 }}><KeyValue label="Invoice no." value={c.invoiceNumber} /></Grid>
                      <Grid size={{ xs: 6, sm: 4 }}><KeyValue label="Supplier GSTIN" value={c.gstin} mono /></Grid>
                      <Grid size={{ xs: 6, sm: 4 }}><KeyValue label="GST (informational)" value={c.taxAmount ? money(c.taxAmount, { decimals: true }) : null} /></Grid>
                    </>
                  )}
                  {c.notes && <Grid size={12}><KeyValue label="Notes" value={c.notes} /></Grid>}
                </Grid>
              </CardContent>
            </Card>

            {c.eligibility && <EligibilityPanel result={c.eligibility} amount={c.amount} />}

            {c.steps.length > 0 && (
              <SectionCard title="Approval path">
                <Stack spacing={1.5}>
                  {c.steps.map((s, i) => (
                    <Stack key={i} direction="row" spacing={1.5} alignItems="center">
                      <UserAvatar name={s.approverName ?? s.name} size={30} />
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                          {s.approverName ?? 'Not assigned'}
                        </Typography>
                        <Typography variant="caption">
                          {s.name}
                          {s.note ? ` · ${s.note}` : ''}
                        </Typography>
                      </Box>
                      <Typography variant="caption" sx={{ color: s.status === 'APPROVED' ? color.success : s.status === 'SKIPPED' ? color.textMuted : color.warning, fontWeight: 600 }}>
                        {s.status === 'APPROVED' ? `Approved ${s.actedAt ? date(s.actedAt) : ''}` : s.status === 'SKIPPED' ? 'Skipped' : c.status === 'PENDING_APPROVAL' && c.currentApproverName === s.approverName ? `Waiting · ${c.waitingDays ?? 0}d` : 'Pending'}
                      </Typography>
                    </Stack>
                  ))}
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <UserAvatar name="Finance" size={30} />
                    <Box sx={{ flex: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>Finance team</Typography>
                      <Typography variant="caption">Verification and payment</Typography>
                    </Box>
                    <Typography variant="caption" sx={{ fontWeight: 600, color: ['APPROVED', 'PAYMENT_PROCESSING', 'REIMBURSED'].includes(c.status) ? color.success : c.status === 'PENDING_FINANCE' ? color.warning : color.textMuted }}>
                      {['APPROVED', 'PAYMENT_PROCESSING', 'REIMBURSED', 'PAYMENT_FAILED'].includes(c.status) ? 'Verified' : c.status === 'PENDING_FINANCE' ? `Waiting · ${c.waitingDays ?? 0}d` : 'Upcoming'}
                    </Typography>
                  </Stack>
                </Stack>
                {c.approvals.length > 0 && (
                  <>
                    <Divider sx={{ my: 2 }} />
                    <Stack spacing={1}>
                      {c.approvals.map((a) => (
                        <Typography key={a.id} variant="body2">
                          <strong>{a.approverName}</strong>
                          {a.delegated ? ' (delegate)' : ''} · {a.decision.replace('_', ' ').toLowerCase()}
                          {a.amount !== null ? ` ${money(a.amount)}` : ''}
                          {a.comment ? ` — “${a.comment}”` : ''}
                          <Typography component="span" variant="caption"> · {dateTime(a.createdAt)}</Typography>
                        </Typography>
                      ))}
                    </Stack>
                  </>
                )}
              </SectionCard>
            )}

            <SectionCard title="Conversation" subtitle="Messages between you and your reviewers">
              <Stack spacing={1.5}>
                {c.comments.length === 0 && (
                  <Typography variant="body2" color="text.secondary">
                    No messages yet.
                  </Typography>
                )}
                {c.comments.map((m) => (
                  <Stack key={m.id} direction="row" spacing={1.25}>
                    <UserAvatar name={m.author.name} size={28} />
                    <Box sx={{ bgcolor: m.isInternal ? color.warningSoft : color.surfaceMuted, border: `1px solid ${color.border}`, borderRadius: 2, px: 1.5, py: 1, flex: 1 }}>
                      <Typography variant="caption">
                        {m.author.name} · {dateTime(m.createdAt)}
                        {m.isInternal ? ' · internal note' : ''}
                      </Typography>
                      <Typography variant="body2">{m.body}</Typography>
                    </Box>
                  </Stack>
                ))}
                <Stack direction="row" spacing={1}>
                  <TextField value={note} onChange={(e) => setNote(e.target.value)} placeholder="Write a message" />
                  <Button variant="outlined" disabled={commenting || !note.trim()} onClick={() => run(async () => { await comment({ id: c.id, body: note.trim() }).unwrap(); setNote(''); }, 'Message sent')}>
                    Send
                  </Button>
                </Stack>
              </Stack>
            </SectionCard>

            <SectionCard title="Activity">
              <ActivityFeed events={c.events} />
            </SectionCard>
          </Stack>
        </Grid>

        <Grid size={{ xs: 12, md: 5, lg: 4 }}>
          <Stack spacing={2.5} sx={{ position: { md: 'sticky' }, top: { md: 88 } }}>
            {c.waitingOn && !['REIMBURSED', 'REJECTED', 'CANCELLED'].includes(c.status) && (
              <Card sx={{ bgcolor: c.waitingLevel === 'overdue' ? color.errorSoft : c.waitingLevel === 'attention' ? color.warningSoft : color.primaryTint, borderColor: 'transparent' }}>
                <CardContent>
                  <Typography variant="caption">Currently with</Typography>
                  <Typography variant="h5">{c.waitingOn}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {CLAIM_STATUS_LABELS[c.status]} for {c.waitingDays ?? 0} day{c.waitingDays === 1 ? '' : 's'}
                    {c.waitingLevel === 'overdue' ? ' — longer than usual. A reminder has been sent.' : c.waitingLevel === 'attention' ? ' — slightly longer than the target.' : '.'}
                  </Typography>
                </CardContent>
              </Card>
            )}
            <SectionCard title="Receipt" action={c.receipt ? <Button size="small" onClick={() => downloadFile(`/api/receipts/${c.receipt!.id}/file?download=1`, c.receipt!.originalName).catch((e: Error) => notify.error(e.message))}>Download</Button> : undefined}>
              {c.receipt ? <ReceiptPreview receiptId={c.receipt.id} mimeType={c.receipt.mimeType} height={isMobile ? 300 : 380} /> : <Typography variant="body2" color="text.secondary">{c.type === 'MILEAGE' ? 'Mileage claims don’t need a receipt. Attach fuel or toll proof if your policy asks for it.' : 'No receipt attached.'}</Typography>}
            </SectionCard>
            <SectionCard
              title="Supporting documents"
              action={c.isOwner && !['REIMBURSED', 'CANCELLED', 'REJECTED'].includes(c.status) ? <Button size="small" startIcon={<AttachFileRounded />} disabled={attaching} onClick={() => fileInput.current?.click()}>{attaching ? 'Uploading…' : 'Add'}</Button> : undefined}
            >
              {c.attachments.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  None yet.
                </Typography>
              ) : (
                <Stack spacing={1}>
                  {c.attachments.map((a) => (
                    <Stack key={a.id} direction="row" justifyContent="space-between" alignItems="center">
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" noWrap>{a.originalName}</Typography>
                        <Typography variant="caption">{bytes(a.sizeBytes)} · {date(a.createdAt)}</Typography>
                      </Box>
                      <Button size="small" onClick={() => downloadFile(`/api/claims/${c.id}/attachments/${a.id}?download=1`, a.originalName).catch((e: Error) => notify.error(e.message))}>
                        Open
                      </Button>
                    </Stack>
                  ))}
                </Stack>
              )}
            </SectionCard>
            {c.payments.length > 0 && (
              <SectionCard title="Payments">
                <Stack spacing={1.25}>
                  {c.payments.map((p) => (
                    <Box key={p.id}>
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>{money(p.amount)} via {p.method}</Typography>
                        <Typography variant="caption" sx={{ color: p.status === 'SUCCEEDED' ? color.success : p.status === 'FAILED' ? color.error : color.warning, fontWeight: 600 }}>{p.status.toLowerCase()}</Typography>
                      </Stack>
                      <Typography variant="caption" component="div">
                        UTR / ref <Box component="span" sx={{ fontFamily: 'ui-monospace, Consolas, monospace' }}>{p.reference}</Box> · {date(p.paidOn)}
                      </Typography>
                      {p.failureReason && <Typography variant="caption" sx={{ color: color.error }}>{p.failureReason}</Typography>}
                    </Box>
                  ))}
                </Stack>
              </SectionCard>
            )}
          </Stack>
        </Grid>
      </Grid>

      <input ref={fileInput} type="file" hidden multiple accept="image/*,application/pdf" onChange={(e) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = '';
        if (files.length) run(() => attach({ id: c.id, files }).unwrap(), `${files.length} document${files.length > 1 ? 's' : ''} attached`);
      }} />

      <ConfirmDialog open={dialog === 'cancel'} title="Withdraw this claim?" body="It will be removed from your approver’s queue. You can create a new claim later." confirmLabel="Withdraw claim" tone="error" loading={cancelling} onClose={() => setDialog(null)} onConfirm={() => run(async () => { await cancel({ id: c.id }).unwrap(); setDialog(null); }, 'Claim withdrawn')} />
      <ConfirmDialog open={dialog === 'delete'} title="Delete this draft?" body="The draft will be deleted. The receipt stays in your vault." confirmLabel="Delete draft" tone="error" loading={deleting} onClose={() => setDialog(null)} onConfirm={() => run(async () => { await remove(c.id).unwrap(); setDialog(null); navigate('/app/claims'); }, 'Draft deleted')} />
    </>
  );
}

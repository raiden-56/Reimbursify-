import { useEffect, useMemo, useState } from 'react';
import { Link as RouterLink, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Alert, Box, Button, Card, CardContent, Chip, Collapse, Grid, Stack, Typography } from '@mui/material';
import CheckRounded from '@mui/icons-material/CheckRounded';
import ReplayRounded from '@mui/icons-material/ReplayRounded';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { DEFAULT_CATEGORIES, isValidGstin, RECEIPT_STAGE_LABELS, type ReceiptExtraction, type ReceiptStatus } from '@reimbursify/shared';
import { ErrorState, KeyValue, PageHeader, PageLoader } from '@/components/common';
import { ReceiptPreview } from '@/components/receipt';
import { ClaimTimeline } from '@/components/claims';
import { useCreateClaimMutation, useReceiptQuery, useRetryReceiptMutation } from '@/features/claims/api';
import { useCategoriesQuery } from '@/features/workspace/api';
import { ClaimEditor, type ClaimFormValues } from '@/features/claims/components/ClaimEditor';
import { useIsMobile, useNotify } from '@/hooks';
import { color } from '@/theme/tokens';
import { date, money, todayISO } from '@/utils/format';
import type { ClaimDetail, Receipt } from '@/types/api';

const STAGES: ReceiptStatus[] = ['UPLOADED', 'RECOGNISING', 'OCR', 'ANALYSING', 'EXTRACTING', 'CHECKING', 'READY'];
const TERMINAL: ReceiptStatus[] = ['READY', 'NEEDS_MANUAL', 'FAILED'];

function stageIndex(s: ReceiptStatus) {
  return TERMINAL.includes(s) ? STAGES.length - 1 : Math.max(0, STAGES.indexOf(s));
}

/** Paces the display of real, completed stages so each is readable (~0.35s), without inventing any. */
function usePacedStage(actual: number) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (reduce) {
      setShown(actual);
      return;
    }
    if (shown >= actual) return;
    const t = setTimeout(() => setShown((s) => Math.min(actual, s + 1)), 340);
    return () => clearTimeout(t);
  }, [actual, shown, reduce]);
  return shown;
}

function StageList({ shown, status, mime }: { shown: number; status: ReceiptStatus; mime: string }) {
  const failed = status === 'FAILED';
  return (
    <Stack spacing={1.25}>
      {STAGES.map((s, i) => {
        const done = i < shown || (i === shown && TERMINAL.includes(status) && i === STAGES.length - 1);
        const current = i === shown && !done;
        const label = s === 'OCR' && mime === 'application/pdf' ? 'Reading the PDF text layer' : s === 'READY' && status === 'NEEDS_MANUAL' ? 'Needs your input' : s === 'READY' && failed ? 'Processing failed' : RECEIPT_STAGE_LABELS[s];
        return (
          <motion.div key={s} initial={{ opacity: 0, x: -6 }} animate={{ opacity: i <= shown ? 1 : 0.45, x: 0 }} transition={{ delay: i * 0.04 }}>
            <Stack direction="row" alignItems="center" spacing={1.5}>
              <Box sx={{ width: 20, height: 20, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: done ? (s === 'READY' && (failed || status === 'NEEDS_MANUAL') ? color.accent : color.primary) : 'transparent', border: done ? 'none' : `2px solid ${current ? color.primary : color.borderStrong}`, transition: 'background-color 200ms ease' }}>
                {done && <CheckRounded sx={{ fontSize: 14, color: '#fff' }} />}
                {current && <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: color.primary, '@keyframes blink': { '50%': { opacity: 0.3 } }, animation: 'blink 1s ease-in-out infinite' }} />}
              </Box>
              <Typography variant="body2" sx={{ fontWeight: current ? 600 : 500, color: i <= shown ? color.text : color.textMuted }}>
                {label}
              </Typography>
            </Stack>
          </motion.div>
        );
      })}
    </Stack>
  );
}

function confLabel(c: number) {
  return c >= 0.8 ? { t: 'High', c: color.success } : c >= 0.5 ? { t: 'Medium', c: color.warning } : { t: 'Low', c: color.error };
}

function ExtractedFacts({ r, x }: { r: Receipt; x: ReceiptExtraction }) {
  const [items, setItems] = useState(false);
  const reduce = useReducedMotion();
  const facts: [string, string | null][] = [
    ['Merchant', x.merchantName.value],
    ['Total', x.totalAmount.value !== null ? money(x.totalAmount.value, { decimals: true, currency: x.currency.value ?? 'INR' }) : null],
    ['Date', x.receiptDate.value ? date(x.receiptDate.value) : null],
    ['Time', x.purchaseTime.value],
    ['Invoice no.', x.invoiceNumber.value],
    ['Category', DEFAULT_CATEGORIES.find((c) => c.code === x.category.value)?.name ?? null],
    ['GSTIN', x.gstin.value ? `${x.gstin.value}${isValidGstin(x.gstin.value) ? ' · valid' : ' · check'}` : null],
    ['CGST / SGST', x.cgst.value || x.sgst.value ? `${money(x.cgst.value ?? 0, { decimals: true })} / ${money(x.sgst.value ?? 0, { decimals: true })}` : null],
    ['IGST', x.igst.value ? money(x.igst.value, { decimals: true }) : null],
    ['Paid by', x.paymentMethod.value?.replace('_', ' ').toLowerCase() ?? null],
    ['Document', x.invoiceType.value?.replace(/_/g, ' ').toLowerCase() ?? null],
    ['Address', x.merchantAddress.value],
  ];
  const cl = confLabel(r.overallConfidence ?? 0);
  return (
    <Card>
      <CardContent>
        <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mb: 1.5 }}>
          <Typography variant="h6" sx={{ whiteSpace: 'nowrap' }}>What we found</Typography>
          <Chip size="small" label={`${cl.t} confidence · ${r.ocrEngine === 'pdf-text' ? 'PDF text' : r.ocrEngine === 'gemini' || x.engine === 'gemini' ? 'AI' : 'OCR + rules'}`} sx={{ bgcolor: color.surfaceMuted, color: cl.c, border: `1px solid ${color.border}` }} />
        </Stack>
        <Grid container spacing={1.75}>
          {facts.map(([k, v], i) => (
            <Grid key={k} size={{ xs: 6 }}>
              <motion.div initial={reduce ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduce ? 0 : 0.06 * i }}>
                <KeyValue label={k} value={v ?? <Typography component="span" variant="body2" sx={{ color: color.textMuted }}>Not found</Typography>} />
              </motion.div>
            </Grid>
          ))}
        </Grid>
        {x.items.length > 0 && (
          <>
            <Button size="small" onClick={() => setItems((s) => !s)} sx={{ mt: 1.5, ml: -1 }}>
              {items ? 'Hide' : 'Show'} {x.items.length} line item{x.items.length > 1 ? 's' : ''}
            </Button>
            <Collapse in={items}>
              <Stack spacing={0.5} sx={{ mt: 1 }}>
                {x.items.map((it, i) => (
                  <Stack key={i} direction="row" justifyContent="space-between">
                    <Typography variant="body2" noWrap sx={{ pr: 2 }}>
                      {it.description}
                      {it.quantity ? ` × ${it.quantity}` : ''}
                    </Typography>
                    <Typography variant="body2" className="tabular">
                      {it.amount !== null ? money(it.amount, { decimals: true }) : '—'}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            </Collapse>
          </>
        )}
        {x.warnings.length > 0 && (
          <Alert severity="warning" sx={{ mt: 2 }}>
            {x.warnings.map((w) => (
              <Typography key={w} variant="body2">
                {w}
              </Typography>
            ))}
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}

function SubmittedCard({ claim }: { claim: ClaimDetail }) {
  const reduce = useReducedMotion();
  return (
    <motion.div initial={reduce ? false : { opacity: 0, scale: 0.98, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}>
      <Card sx={{ maxWidth: 720, mx: 'auto', textAlign: 'center' }}>
        <CardContent sx={{ py: { xs: 4, md: 6 }, px: { xs: 2.5, md: 6 } }}>
          <Box component="svg" viewBox="0 0 72 72" sx={{ width: 72, height: 72, mb: 2 }} aria-hidden>
            <motion.circle cx="36" cy="36" r="33" fill={color.primaryTint} stroke={color.primary} strokeWidth="3" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.5 }} />
            <motion.path d="M22 37 l9 9 l19 -20" fill="none" stroke={color.primary} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.35, duration: 0.35 }} />
          </Box>
          <Typography variant="h3">Claim submitted</Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {claim.number} · {money(claim.amount)} {claim.waitingOn ? `is now with ${claim.waitingOn}.` : 'is on its way.'} We’ll notify you at every step.
          </Typography>
          <Box sx={{ my: 4, textAlign: 'left' }}>
            <ClaimTimeline steps={claim.timeline} orientation="horizontal" />
          </Box>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} justifyContent="center">
            <Button variant="contained" size="large" component={RouterLink} to={`/app/claims/${claim.id}`}>
              Track this claim
            </Button>
            <Button variant="outlined" size="large" component={RouterLink} to="/app/capture">
              Capture another receipt
            </Button>
          </Stack>
        </CardContent>
      </Card>
    </motion.div>
  );
}

export default function ScanReviewPage() {
  const { receiptId = '' } = useParams();
  const navigate = useNavigate();
  const notify = useNotify();
  const isMobile = useIsMobile();
  const [processing, setProcessing] = useState(true);
  const { data: r, error, refetch } = useReceiptQuery(receiptId, { pollingInterval: processing ? 1000 : 0 });
  const { data: categories, isSuccess: catsReady } = useCategoriesQuery();
  const [createClaim, { isLoading: saving }] = useCreateClaimMutation();
  const [retry, { isLoading: retrying }] = useRetryReceiptMutation();
  const [submitted, setSubmitted] = useState<ClaimDetail | null>(null);

  const actual = r ? stageIndex(r.status) : 0;
  const shown = usePacedStage(actual);
  const terminal = !!r && TERMINAL.includes(r.status);
  const revealed = terminal && shown >= STAGES.length - 1;

  useEffect(() => {
    if (r) setProcessing(!TERMINAL.includes(r.status));
  }, [r]);

  const x = r?.extraction ?? null;
  const initial = useMemo<Partial<ClaimFormValues> | undefined>(() => {
    if (!r || !catsReady) return undefined;
    const code = x?.category.value ?? r.categoryCode;
    const cat = categories?.find((c) => c.code === code);
    const merchant = x?.merchantName.value ?? r.merchant ?? '';
    const purpose = x?.suggestedPurpose ?? DEFAULT_CATEGORIES.find((c) => c.code === code)?.suggestedPurpose ?? '';
    const currency = (x?.currency.value ?? 'INR') as ClaimFormValues['currency'];
    const supported = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'JPY', 'AUD'].includes(currency) ? currency : 'INR';
    const total = x?.totalAmount.value ?? r.totalAmount ?? null;
    return {
      title: merchant ? `${purpose || 'Expense'} — ${merchant}` : purpose || '',
      categoryId: cat?.id ?? '',
      merchant,
      currency: supported,
      amount: supported === 'INR' ? total : null,
      originalAmount: supported !== 'INR' ? total : null,
      expenseDate: x?.receiptDate.value && x.receiptDate.value <= todayISO() ? x.receiptDate.value : r.receiptDate ?? todayISO(),
      businessPurpose: purpose,
      invoiceNumber: x?.invoiceNumber.value ?? r.invoiceNumber ?? '',
      gstin: x?.gstin.value && isValidGstin(x.gstin.value) ? x.gstin.value : x?.gstin.value ?? '',
      taxAmount: x?.taxAmount.value ?? null,
    };
  }, [r, x, catsReady, categories]);

  if (error) return <ErrorState error={error} onRetry={refetch} title="We couldn’t load this receipt" />;
  if (!r) return <PageLoader />;
  if (r.claim && r.claim.status !== 'DRAFT' && r.claim.status !== 'CANCELLED' && !submitted) return <Navigate to={`/app/claims/${r.claim.id}`} replace />;
  if (r.claim && r.claim.status === 'DRAFT' && !submitted) return <Navigate to={`/app/claims/${r.claim.id}/edit`} replace />;

  if (submitted) return <SubmittedCard claim={submitted} />;

  const confidence = x
    ? { merchant: x.merchantName, amount: x.totalAmount, expenseDate: x.receiptDate, categoryId: x.category, invoiceNumber: x.invoiceNumber, gstin: x.gstin, taxAmount: x.taxAmount }
    : undefined;

  return (
    <>
      <PageHeader
        title={revealed ? 'Review and submit' : 'Reading your receipt'}
        subtitle={revealed ? 'Check the details we extracted. Anything highlighted needs a second look.' : 'This usually takes a few seconds. You can leave this page — we’ll notify you when it’s ready.'}
        crumbs={[{ label: 'Capture receipt', to: '/app/capture' }, { label: r.originalName }]}
      />
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: revealed ? 5 : 6, lg: revealed ? 4 : 6 }}>
          <Stack spacing={2} sx={{ position: { md: 'sticky' }, top: { md: 88 } }}>
            <ReceiptPreview receiptId={r.id} mimeType={r.mimeType} height={isMobile ? 280 : revealed ? 420 : 520} scanning={!revealed} />
            {revealed && x && <ExtractedFacts r={r} x={x} />}
          </Stack>
        </Grid>
        <Grid size={{ xs: 12, md: revealed ? 7 : 6, lg: revealed ? 8 : 6 }}>
          <AnimatePresence mode="wait">
            {!revealed ? (
              <motion.div key="progress" exit={{ opacity: 0, y: -8 }}>
                <Card>
                  <CardContent sx={{ p: { xs: 2.5, md: 3.5 } }}>
                    <Typography variant="h5" sx={{ mb: 0.5 }}>
                      {RECEIPT_STAGE_LABELS[STAGES[Math.min(shown, STAGES.length - 1)]]}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                      {r.statusDetail ?? 'Your receipt is stored privately. Only you, your approvers and finance can see it.'}
                    </Typography>
                    <StageList shown={shown} status={r.status} mime={r.mimeType} />
                  </CardContent>
                </Card>
              </motion.div>
            ) : (
              <motion.div key="review" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                {(r.status === 'NEEDS_MANUAL' || r.status === 'FAILED') && (
                  <Alert
                    severity={r.status === 'FAILED' ? 'error' : 'warning'}
                    sx={{ mb: 2 }}
                    action={
                      <Button color="inherit" size="small" startIcon={<ReplayRounded />} disabled={retrying} onClick={async () => {
                        await retry(r.id).unwrap().catch((e) => notify.error(e));
                        setProcessing(true);
                      }}>
                        Retry
                      </Button>
                    }
                  >
                    {r.statusDetail ?? 'We couldn’t read every detail. Fill in the fields below from your receipt.'}
                  </Alert>
                )}
                {initial && (
                  <ClaimEditor
                    initial={initial}
                    receiptId={r.id}
                    confidence={confidence}
                    duplicates={r.duplicateMatches}
                    submitting={saving}
                    onSubmit={async (input, { submit }) => {
                      try {
                        const claim = await createClaim({ ...input, submit }).unwrap();
                        if (submit) setSubmitted(claim);
                        else {
                          notify.success('Saved as draft');
                          navigate(`/app/claims/${claim.id}`);
                        }
                      } catch (e) {
                        notify.error(e);
                      }
                    }}
                  />
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </Grid>
      </Grid>
    </>
  );
}

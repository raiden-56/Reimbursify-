import { Alert, Box, Card, CardContent, LinearProgress, Skeleton, Stack, Typography } from '@mui/material';
import CheckCircleOutlineRounded from '@mui/icons-material/CheckCircleOutlineRounded';
import ErrorOutlineRounded from '@mui/icons-material/ErrorOutlineRounded';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import WarningAmberRounded from '@mui/icons-material/WarningAmberRounded';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ELIGIBILITY_DISCLAIMER, ELIGIBILITY_LABELS, type EligibilityResult } from '@reimbursify/shared';
import { color } from '@/theme/tokens';
import { ELIGIBILITY_STYLE } from '@/components/common';
import { money } from '@/utils/format';

const SEVERITY_ICON = {
  BLOCKING: <ErrorOutlineRounded sx={{ fontSize: 18, color: color.error }} />,
  LIMIT: <WarningAmberRounded sx={{ fontSize: 18, color: color.warning }} />,
  INFO_NEEDED: <InfoOutlined sx={{ fontSize: 18, color: color.accent }} />,
  REVIEW: <InfoOutlined sx={{ fontSize: 18, color: color.slate }} />,
  NOTE: <InfoOutlined sx={{ fontSize: 18, color: color.textMuted }} />,
} as const;

/** Advisory eligibility result. Animates when the status changes; never presents itself as a decision. */
export function EligibilityPanel({ result, loading, amount, compact }: { result: EligibilityResult | null | undefined; loading?: boolean; amount?: number; compact?: boolean }) {
  const reduce = useReducedMotion();
  if (loading && !result)
    return (
      <Card>
        <CardContent>
          <Skeleton width={180} height={28} />
          <Skeleton height={16} sx={{ mt: 1 }} />
          <Skeleton height={16} width="70%" />
        </CardContent>
      </Card>
    );
  if (!result) return null;
  const s = ELIGIBILITY_STYLE[result.status];
  const total = amount ?? result.eligibleAmount + result.nonReimbursableAmount;
  const pct = total > 0 ? (result.eligibleAmount / total) * 100 : 0;
  return (
    <Card sx={{ borderColor: s.dot, borderLeftWidth: 4, position: 'relative', overflow: 'hidden' }}>
      {loading && <LinearProgress sx={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2, borderRadius: 0 }} />}
      <CardContent>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
          <Box>
            <Typography variant="caption">Policy check · advisory</Typography>
            <AnimatePresence mode="wait">
              <motion.div key={result.status} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
                <Stack direction="row" alignItems="center" spacing={1} sx={{ mt: 0.25 }}>
                  {result.status === 'ELIGIBLE' ? <CheckCircleOutlineRounded sx={{ color: s.dot }} /> : result.status === 'LIKELY_NOT_ELIGIBLE' ? <ErrorOutlineRounded sx={{ color: s.dot }} /> : <WarningAmberRounded sx={{ color: s.dot }} />}
                  <Typography variant="h5" sx={{ color: s.fg }}>
                    {ELIGIBILITY_LABELS[result.status]}
                  </Typography>
                </Stack>
              </motion.div>
            </AnimatePresence>
          </Box>
          <Box textAlign="right">
            <Typography variant="caption">Likely reimbursable</Typography>
            <Typography className="tabular" sx={{ fontFamily: 'Manrope Variable, sans-serif', fontWeight: 700, fontSize: '1.25rem' }}>
              {money(result.eligibleAmount)}
            </Typography>
          </Box>
        </Stack>

        {total > 0 && (
          <Box sx={{ mt: 2 }}>
            <Box sx={{ height: 8, borderRadius: 4, bgcolor: color.errorSoft, overflow: 'hidden' }}>
              <motion.div initial={reduce ? false : { width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }} style={{ height: '100%', background: s.dot === color.error ? color.error : color.success, borderRadius: 4 }} />
            </Box>
            <Stack direction="row" justifyContent="space-between" sx={{ mt: 0.75 }}>
              <Typography variant="caption">Eligible {money(result.eligibleAmount)}</Typography>
              {result.nonReimbursableAmount > 0 && <Typography variant="caption" sx={{ color: color.error }}>Not reimbursable {money(result.nonReimbursableAmount)}</Typography>}
            </Stack>
          </Box>
        )}

        {!compact && result.findings.length > 0 && (
          <Stack spacing={1} sx={{ mt: 2 }}>
            {result.findings.map((f, i) => (
              <motion.div key={f.code + i} initial={reduce ? false : { opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: reduce ? 0 : 0.05 * i }}>
                <Stack direction="row" spacing={1} alignItems="flex-start">
                  {SEVERITY_ICON[f.severity]}
                  <Typography variant="body2">{f.message}</Typography>
                </Stack>
              </motion.div>
            ))}
          </Stack>
        )}

        {result.missingDocuments.length > 0 && (
          <Alert severity="warning" sx={{ mt: 2 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              Missing
            </Typography>
            <Typography variant="body2">{result.missingDocuments.join(' · ')}</Typography>
          </Alert>
        )}

        <Box sx={{ mt: 2, p: 1.5, borderRadius: 1.5, bgcolor: color.surfaceMuted, border: `1px solid ${color.border}` }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            Recommended next step
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {result.nextAction}
          </Typography>
        </Box>
        <Typography variant="caption" component="p" sx={{ mt: 1.5 }}>
          {ELIGIBILITY_DISCLAIMER}
        </Typography>
      </CardContent>
    </Card>
  );
}

import { Box, Card, CardActionArea, Stack, Typography } from '@mui/material';
import CheckRounded from '@mui/icons-material/CheckRounded';
import CloseRounded from '@mui/icons-material/CloseRounded';
import { motion, useReducedMotion } from 'motion/react';
import type { TimelineStep } from '@reimbursify/shared';
import { color } from '@/theme/tokens';
import { ago, date, dateTime, money } from '@/utils/format';
import { StatusChip, WaitingTag } from '@/components/common';
import type { ClaimSummary } from '@/types/api';

/** The 8-step reimbursement journey. Animated fill shows progress through the stages. */
export function ClaimTimeline({ steps, orientation = 'vertical' }: { steps: TimelineStep[]; orientation?: 'vertical' | 'horizontal' }) {
  const reduce = useReducedMotion();
  const visible = steps.filter((s) => s.state !== 'skipped');
  const doneCount = visible.filter((s) => s.state === 'done').length;

  const dot = (s: TimelineStep, i: number) => {
    const bg = s.state === 'done' ? color.primary : s.state === 'failed' ? color.error : s.state === 'current' ? '#fff' : '#fff';
    const border = s.state === 'done' ? color.primary : s.state === 'failed' ? color.error : s.state === 'current' ? color.primary : color.borderStrong;
    return (
      <motion.div
        initial={reduce ? false : { scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: reduce ? 0 : i * 0.06, duration: 0.25 }}
        style={{ width: 22, height: 22, borderRadius: '50%', background: bg, border: `2px solid ${border}`, display: 'grid', placeItems: 'center', flexShrink: 0, position: 'relative', zIndex: 1 }}
      >
        {s.state === 'done' && <CheckRounded sx={{ fontSize: 14, color: '#fff' }} />}
        {s.state === 'failed' && <CloseRounded sx={{ fontSize: 14, color: '#fff' }} />}
        {s.state === 'current' && (
          <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: color.primary, '@keyframes pulseDot': { '0%,100%': { opacity: 1 }, '50%': { opacity: 0.35 } }, animation: reduce ? 'none' : 'pulseDot 1.8s ease-in-out infinite' }} />
        )}
      </motion.div>
    );
  };

  if (orientation === 'horizontal') {
    return (
      <Box sx={{ overflowX: 'auto', pb: 1 }}>
        <Stack direction="row" sx={{ minWidth: visible.length * 96, position: 'relative' }}>
          <Box sx={{ position: 'absolute', top: 10, left: 11, right: 11, height: 2, bgcolor: color.border }} />
          <motion.div
            initial={reduce ? false : { width: 0 }}
            animate={{ width: `calc(${(Math.max(0, doneCount - 0.5) / Math.max(1, visible.length - 1)) * 100}% - 11px)` }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            style={{ position: 'absolute', top: 10, left: 11, height: 2, background: color.primary, maxWidth: 'calc(100% - 22px)' }}
          />
          {visible.map((s, i) => (
            <Stack key={s.key} alignItems="center" sx={{ flex: 1, minWidth: 96, px: 0.5 }}>
              {dot(s, i)}
              <Typography variant="caption" align="center" sx={{ mt: 1, fontWeight: s.state === 'current' || s.state === 'failed' ? 600 : 500, color: s.state === 'upcoming' ? color.textMuted : s.state === 'failed' ? color.error : color.text, lineHeight: 1.3 }}>
                {s.label}
              </Typography>
              {s.at && <Typography variant="caption" sx={{ fontSize: '0.6875rem' }}>{date(s.at)}</Typography>}
              {s.detail && <Typography variant="caption" align="center" sx={{ fontSize: '0.6875rem', color: s.state === 'failed' ? color.error : color.accent }}>{s.detail}</Typography>}
            </Stack>
          ))}
        </Stack>
      </Box>
    );
  }

  return (
    <Stack>
      {visible.map((s, i) => (
        <Stack key={s.key} direction="row" spacing={1.75} sx={{ position: 'relative', pb: i === visible.length - 1 ? 0 : 2.25 }}>
          {i < visible.length - 1 && <Box sx={{ position: 'absolute', left: 10, top: 22, bottom: 0, width: 2, bgcolor: s.state === 'done' ? color.primary : color.border }} />}
          {dot(s, i)}
          <Box sx={{ minWidth: 0, pt: 0.1 }}>
            <Typography variant="body2" sx={{ fontWeight: s.state === 'current' || s.state === 'failed' ? 700 : 500, color: s.state === 'upcoming' ? color.textMuted : s.state === 'failed' ? color.error : color.text }}>
              {s.label}
            </Typography>
            {(s.at || s.detail) && (
              <Typography variant="caption" component="div" sx={{ color: s.state === 'failed' ? color.error : s.state === 'current' ? color.accent : undefined }}>
                {s.detail ?? dateTime(s.at)}
              </Typography>
            )}
          </Box>
        </Stack>
      ))}
    </Stack>
  );
}

export function ActivityFeed({ events }: { events: { id: string; message: string; actorName: string | null; createdAt: string; type: string }[] }) {
  return (
    <Stack spacing={0}>
      {[...events].reverse().map((e, i) => (
        <Stack key={e.id} direction="row" spacing={1.5} sx={{ py: 1.25, borderTop: i ? `1px solid ${color.border}` : 'none' }}>
          <Box sx={{ width: 6, height: 6, borderRadius: '50%', mt: 0.9, flexShrink: 0, bgcolor: /FAILED|REJECTED|CANCELLED/.test(e.type) ? color.error : /INFO_REQUESTED|DUPLICATE/.test(e.type) ? color.accent : /PAYMENT_SUCCEEDED|VERIFIED|APPROVED/.test(e.type) ? color.success : color.borderStrong }} />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" sx={{ wordBreak: 'break-word' }}>
              {e.message}
            </Typography>
            <Typography variant="caption">
              {e.actorName ? `${e.actorName} · ` : ''}
              {dateTime(e.createdAt)}
            </Typography>
          </Box>
        </Stack>
      ))}
    </Stack>
  );
}

/** Compact claim card used on mobile lists and dashboards. */
export function ClaimCard({ claim, onClick, showOwner }: { claim: ClaimSummary; onClick?: () => void; showOwner?: boolean }) {
  const content = (
    <Box sx={{ p: 1.75 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1.5}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle2" noWrap sx={{ fontSize: '0.875rem' }}>
            {claim.title}
          </Typography>
          <Typography variant="caption" noWrap component="div">
            {showOwner ? `${claim.owner.name} · ` : ''}
            {claim.category.name} · {date(claim.expenseDate)}
          </Typography>
        </Box>
        <Typography className="tabular" sx={{ fontWeight: 700, fontSize: '0.9375rem', flexShrink: 0 }}>
          {money(claim.approvedAmount && claim.isPartial ? claim.approvedAmount : claim.amount)}
        </Typography>
      </Stack>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 1.25 }} spacing={1}>
        <StatusChip status={claim.status} partial={claim.isPartial} />
        <WaitingTag days={claim.waitingDays} level={claim.waitingLevel} on={claim.status === 'DRAFT' ? null : claim.waitingOn} />
      </Stack>
    </Box>
  );
  return <Card>{onClick ? <CardActionArea onClick={onClick}>{content}</CardActionArea> : content}</Card>;
}

export function ClaimRowTitle({ claim }: { claim: ClaimSummary }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
        {claim.title}
      </Typography>
      <Typography variant="caption" noWrap component="div">
        {claim.number}
        {claim.merchant ? ` · ${claim.merchant}` : ''}
        {claim.hasDuplicateWarning ? ' · possible duplicate' : ''}
      </Typography>
    </Box>
  );
}

export { ago };

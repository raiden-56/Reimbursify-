import { type ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  Card,
  CardContent,
  Chip,
  Link,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
  type ChipProps,
  type SxProps,
  type Theme,
} from '@mui/material';
import { motion, useReducedMotion } from 'motion/react';
import {
  CLAIM_STATUS_LABELS,
  ELIGIBILITY_LABELS,
  type ClaimStatus,
  type EligibilityStatus,
} from '@reimbursify/shared';
import { color } from '@/theme/tokens';
import { useCountUp } from '@/hooks';
import { money } from '@/utils/format';

/* ------------------------------ brand ------------------------------ */

export function Logo({ inverted = false, compact = false, size = 28 }: { inverted?: boolean; compact?: boolean; size?: number }) {
  return (
    <Stack direction="row" alignItems="center" spacing={1.25} sx={{ userSelect: 'none' }}>
      <Box
        component="svg"
        viewBox="0 0 32 32"
        sx={{ width: size, height: size, flexShrink: 0 }}
        aria-hidden
      >
        <rect width="32" height="32" rx="7" fill={inverted ? color.ivory : color.primary} />
        <path d="M10 8h8.5a5.5 5.5 0 0 1 1.6 10.76L23 24h-4l-2.6-5H14v5h-4V8Zm4 3.5V15h4.2a1.75 1.75 0 0 0 0-3.5H14Z" fill={inverted ? color.primary : color.ivory} />
      </Box>
      {!compact && (
        <Typography sx={{ fontFamily: 'Manrope Variable, Manrope, sans-serif', fontWeight: 800, fontSize: size * 0.68, letterSpacing: '-0.02em', color: inverted ? color.ivory : color.text }}>
          Reimbursify
        </Typography>
      )}
    </Stack>
  );
}

/* ------------------------------ page scaffolding ------------------------------ */

export interface Crumb {
  label: string;
  to?: string;
}

export function PageHeader({ title, subtitle, crumbs, actions, children }: { title: ReactNode; subtitle?: ReactNode; crumbs?: Crumb[]; actions?: ReactNode; children?: ReactNode }) {
  return (
    <Box sx={{ mb: { xs: 2.5, md: 3 } }}>
      {crumbs && crumbs.length > 0 && (
        <Breadcrumbs sx={{ mb: 1, fontSize: '0.8125rem', '& .MuiBreadcrumbs-separator': { mx: 0.75 } }}>
          {crumbs.map((c, i) =>
            c.to && i < crumbs.length - 1 ? (
              <Link key={c.label} component={RouterLink} to={c.to} underline="hover" color="text.secondary">
                {c.label}
              </Link>
            ) : (
              <Typography key={c.label} variant="body2" color="text.primary" sx={{ fontWeight: 500 }}>
                {c.label}
              </Typography>
            ),
          )}
        </Breadcrumbs>
      )}
      <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ xs: 'stretch', sm: 'flex-end' }} justifyContent="space-between" spacing={2}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h3" component="h1" sx={{ fontSize: { xs: '1.375rem', md: '1.625rem' } }}>
            {title}
          </Typography>
          {subtitle && (
            <Typography color="text.secondary" sx={{ mt: 0.5, maxWidth: 720 }}>
              {subtitle}
            </Typography>
          )}
        </Box>
        {actions && (
          <Stack direction="row" spacing={1} sx={{ flexShrink: 0, flexWrap: 'wrap', rowGap: 1 }}>
            {actions}
          </Stack>
        )}
      </Stack>
      {children}
    </Box>
  );
}

export function SectionCard({ title, subtitle, action, children, sx, padded = true }: { title?: ReactNode; subtitle?: ReactNode; action?: ReactNode; children: ReactNode; sx?: SxProps<Theme>; padded?: boolean }) {
  return (
    <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column', ...sx } as SxProps<Theme>}>
      {(title || action) && (
        <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={2} sx={{ px: 2.5, pt: 2.25, pb: padded ? 0 : 1.75 }}>
          <Box sx={{ minWidth: 0 }}>
            {title && <Typography variant="h6">{title}</Typography>}
            {subtitle && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
                {subtitle}
              </Typography>
            )}
          </Box>
          {action}
        </Stack>
      )}
      {padded ? <CardContent sx={{ flex: 1, pt: title ? 1.75 : 2.5 }}>{children}</CardContent> : <Box sx={{ flex: 1 }}>{children}</Box>}
    </Card>
  );
}

/* ------------------------------ numbers ------------------------------ */

export function Money({ value, compact, animate, sx, currency }: { value: number | null | undefined; compact?: boolean; animate?: boolean; sx?: SxProps<Theme>; currency?: string }) {
  const n = useCountUp(animate ? value ?? 0 : 0);
  const shown = animate ? n : value;
  return (
    <Box component="span" className="tabular" sx={sx}>
      {money(shown, { compact, currency })}
    </Box>
  );
}

export function StatCard({ label, value, hint, tone = 'default', loading, to, isMoney = true, icon }: { label: string; value: number | null | undefined; hint?: ReactNode; tone?: 'default' | 'success' | 'warning' | 'error' | 'accent'; loading?: boolean; to?: string; isMoney?: boolean; icon?: ReactNode }) {
  const n = useCountUp(value ?? 0);
  const dot = { default: color.primary, success: color.success, warning: color.warning, error: color.error, accent: color.accent }[tone];
  const body = (
    <CardContent sx={{ p: 2.25, '&:last-child': { pb: 2.25 } }}>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1.25 }}>
        <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: dot, flexShrink: 0 }} />
        <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500, flex: 1 }} noWrap>
          {label}
        </Typography>
        {icon}
      </Stack>
      {loading ? (
        <Skeleton width="60%" height={36} />
      ) : (
        <Typography className="tabular" sx={{ fontFamily: 'Manrope Variable, Manrope, sans-serif', fontWeight: 700, fontSize: { xs: '1.375rem', md: '1.625rem' }, lineHeight: 1.2, letterSpacing: '-0.01em' }}>
          {isMoney ? money(n, { decimals: n === value && !Number.isInteger((value ?? 0) / 100) }) : n.toLocaleString('en-IN')}
        </Typography>
      )}
      {hint && (
        <Typography variant="caption" component="div" sx={{ mt: 0.75 }}>
          {hint}
        </Typography>
      )}
    </CardContent>
  );
  return (
    <Card
      component={to ? RouterLink : 'div'}
      {...(to ? { to } : {})}
      sx={{ display: 'block', height: '100%', textDecoration: 'none', color: 'inherit', transition: 'border-color 140ms ease, transform 140ms ease', ...(to ? { '&:hover': { borderColor: color.borderStrong, transform: 'translateY(-1px)' } } : {}) }}
    >
      {body}
    </Card>
  );
}

/* ------------------------------ status ------------------------------ */

const STATUS_STYLE: Record<ClaimStatus, { bg: string; fg: string }> = {
  DRAFT: { bg: '#EEEFEA', fg: '#5F655E' },
  PENDING_APPROVAL: { bg: color.warningSoft, fg: '#9A6A1C' },
  INFO_REQUESTED: { bg: color.accentSoft, fg: '#9C5640' },
  PENDING_FINANCE: { bg: color.slateSoft, fg: '#46545B' },
  APPROVED: { bg: color.primarySoft, fg: color.primary },
  PAYMENT_PROCESSING: { bg: color.slateSoft, fg: '#46545B' },
  PAYMENT_FAILED: { bg: color.errorSoft, fg: '#A2453D' },
  REIMBURSED: { bg: color.successSoft, fg: '#1D6B48' },
  REJECTED: { bg: color.errorSoft, fg: '#A2453D' },
  CANCELLED: { bg: '#EEEFEA', fg: '#80867F' },
};

export function StatusChip({ status, partial, size = 'small' }: { status: ClaimStatus; partial?: boolean; size?: ChipProps['size'] }) {
  const s = STATUS_STYLE[status];
  const label = partial && ['APPROVED', 'REIMBURSED', 'PENDING_FINANCE', 'PAYMENT_PROCESSING'].includes(status) ? `${CLAIM_STATUS_LABELS[status]} · partial` : CLAIM_STATUS_LABELS[status];
  return <Chip size={size} label={label} sx={{ bgcolor: s.bg, color: s.fg, maxWidth: '100%' }} />;
}

export const ELIGIBILITY_STYLE: Record<EligibilityStatus, { bg: string; fg: string; dot: string }> = {
  ELIGIBLE: { bg: color.successSoft, fg: '#1D6B48', dot: color.success },
  ELIGIBLE_WITH_LIMITATIONS: { bg: color.warningSoft, fg: '#9A6A1C', dot: color.warning },
  NEEDS_INFO: { bg: color.accentSoft, fg: '#9C5640', dot: color.accent },
  REQUIRES_MANAGER_APPROVAL: { bg: color.slateSoft, fg: '#46545B', dot: color.slate },
  LIKELY_NOT_ELIGIBLE: { bg: color.errorSoft, fg: '#A2453D', dot: color.error },
};

export function EligibilityBadge({ status, size = 'small' }: { status: EligibilityStatus | null | undefined; size?: ChipProps['size'] }) {
  if (!status) return null;
  const s = ELIGIBILITY_STYLE[status];
  return (
    <Tooltip title="Advisory policy check — your approver makes the final decision">
      <Chip
        size={size}
        label={ELIGIBILITY_LABELS[status]}
        icon={<Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: s.dot, ml: '8px !important' }} />}
        sx={{ bgcolor: s.bg, color: s.fg }}
      />
    </Tooltip>
  );
}

export function WaitingTag({ days, level, on }: { days: number | null; level: 'ok' | 'attention' | 'overdue' | null; on?: string | null }) {
  if (days === null || level === null) return null;
  const c = level === 'overdue' ? color.error : level === 'attention' ? color.warning : color.textSecondary;
  return (
    <Typography variant="caption" sx={{ color: c, fontWeight: level === 'ok' ? 400 : 600 }}>
      {on ? `With ${on} · ` : ''}
      {days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'}`}
    </Typography>
  );
}

/* ------------------------------ states ------------------------------ */

function EmptyIllustration() {
  return (
    <Box component="svg" viewBox="0 0 160 110" sx={{ width: 132, height: 'auto', mb: 2 }} aria-hidden>
      <rect x="44" y="10" width="72" height="92" rx="6" fill="#FFFFFF" stroke={color.borderStrong} />
      <path d="M44 96 l6-5 6 5 6-5 6 5 6-5 6 5 6-5 6 5 6-5 6 5 6-5 6 5" fill="none" stroke={color.borderStrong} />
      <rect x="54" y="24" width="34" height="6" rx="3" fill={color.primarySoft} />
      <rect x="54" y="38" width="52" height="4" rx="2" fill="#EEEFEA" />
      <rect x="54" y="48" width="44" height="4" rx="2" fill="#EEEFEA" />
      <rect x="54" y="58" width="48" height="4" rx="2" fill="#EEEFEA" />
      <rect x="54" y="74" width="24" height="6" rx="3" fill={color.accentSoft} />
      <rect x="86" y="74" width="20" height="6" rx="3" fill={color.primary} opacity="0.8" />
      <circle cx="122" cy="22" r="10" fill={color.ivory} stroke={color.borderStrong} />
      <path d="M118 22l3 3 5-6" stroke={color.success} strokeWidth="2" fill="none" strokeLinecap="round" />
    </Box>
  );
}

export function EmptyState({ title, body, action, compact }: { title: string; body?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <Stack alignItems="center" textAlign="center" sx={{ py: compact ? 3 : 6, px: 2 }}>
      {!compact && <EmptyIllustration />}
      <Typography variant="h6">{title}</Typography>
      {body && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, maxWidth: 380 }}>
          {body}
        </Typography>
      )}
      {action && <Box sx={{ mt: 2 }}>{action}</Box>}
    </Stack>
  );
}

export function ErrorState({ error, onRetry, title = 'This didn’t load' }: { error?: unknown; onRetry?: () => void; title?: string }) {
  const msg = (error as { data?: { error?: { message?: string } } })?.data?.error?.message ?? 'Please check your connection and try again.';
  return (
    <Alert severity="error" action={onRetry ? <Button color="inherit" size="small" onClick={onRetry}>Retry</Button> : undefined} sx={{ my: 2 }}>
      <Typography variant="subtitle2">{title}</Typography>
      <Typography variant="body2">{msg}</Typography>
    </Alert>
  );
}

export function LoadingRows({ rows = 5, height = 44 }: { rows?: number; height?: number }) {
  return (
    <Stack spacing={1}>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} variant="rounded" height={height} />
      ))}
    </Stack>
  );
}

export function PageLoader() {
  return (
    <Box sx={{ p: { xs: 2, md: 4 } }}>
      <Skeleton width={220} height={36} />
      <Skeleton width={360} height={20} sx={{ mb: 3 }} />
      <Stack direction="row" spacing={2} sx={{ mb: 3 }}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} variant="rounded" height={104} sx={{ flex: 1 }} />
        ))}
      </Stack>
      <Skeleton variant="rounded" height={280} />
    </Box>
  );
}

/* ------------------------------ motion helpers ------------------------------ */

export function FadeIn({ children, delay = 0, y = 8 }: { children: ReactNode; delay?: number; y?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div initial={reduce ? false : { opacity: 0, y }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, delay, ease: [0.22, 1, 0.36, 1] }} style={{ height: '100%' }}>
      {children}
    </motion.div>
  );
}

export function KeyValue({ label, value, mono }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="caption" component="div" sx={{ mb: 0.25 }}>
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: 500, wordBreak: 'break-word', ...(mono ? { fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: '0.8rem' } : {}) }} className="tabular">
        {value === null || value === undefined || value === '' ? '—' : value}
      </Typography>
    </Box>
  );
}

export function DemoNotice() {
  return (
    <Alert severity="info" icon={false} sx={{ mb: 2, py: 0.5, alignItems: 'center' }}>
      <Typography variant="body2">
        <strong>Demo organization.</strong> All people, claims and payments here are sample data — nothing is paid or sent to a bank.
      </Typography>
    </Alert>
  );
}

export function UserAvatar({ name, size = 32 }: { name: string; size?: number }) {
  const hues = [color.primary, color.accent, color.slate, '#4F7A66', '#9A6A1C', '#A35E48'];
  const h = hues[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % hues.length];
  return (
    <Box sx={{ width: size, height: size, borderRadius: '50%', bgcolor: h, color: '#fff', display: 'grid', placeItems: 'center', fontSize: size * 0.38, fontWeight: 700, flexShrink: 0 }} aria-hidden>
      {name
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0])
        .join('')
        .toUpperCase()}
    </Box>
  );
}

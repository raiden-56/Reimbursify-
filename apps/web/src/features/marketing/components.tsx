import { useEffect, useState, type ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Card, Container, Grid, Stack, Typography } from '@mui/material';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { ClaimStatus, TimelineStep } from '@reimbursify/shared';
import { EligibilityBadge, StatusChip } from '@/components/common';
import { ScanLine } from '@/components/receipt';
import { ClaimTimeline } from '@/components/claims';
import { useCountUp } from '@/hooks';
import { color } from '@/theme/tokens';
import { money } from '@/utils/format';

/* ------------------------------ layout helpers ------------------------------ */

export function Reveal({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={{ duration: 0.4, delay, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  );
}

export function Section({ children, tone = 'plain', id, py }: { children: ReactNode; tone?: 'plain' | 'ivory' | 'white' | 'dark'; id?: string; py?: object }) {
  const bg = { plain: 'transparent', ivory: color.ivory, white: '#fff', dark: color.primary }[tone];
  return (
    <Box id={id} component="section" sx={{ bgcolor: bg, py: py ?? { xs: 7, md: 11 }, borderTop: tone === 'white' || tone === 'ivory' ? `1px solid ${color.border}` : 'none', borderBottom: tone === 'white' || tone === 'ivory' ? `1px solid ${color.border}` : 'none' }}>
      <Container maxWidth="lg">{children}</Container>
    </Box>
  );
}

export function SectionHeading({ kicker, title, body, align = 'left', inverted }: { kicker?: string; title: ReactNode; body?: ReactNode; align?: 'left' | 'center'; inverted?: boolean }) {
  return (
    <Box sx={{ textAlign: align, maxWidth: align === 'center' ? 680 : 620, mx: align === 'center' ? 'auto' : 0, mb: { xs: 4, md: 6 } }}>
      {kicker && (
        <Typography variant="subtitle2" sx={{ color: inverted ? color.sidebarText : color.accent, mb: 1.5 }}>
          {kicker}
        </Typography>
      )}
      <Typography variant="h2" sx={{ fontSize: { xs: '1.75rem', md: '2.25rem' }, color: inverted ? color.ivory : color.text }}>
        {title}
      </Typography>
      {body && <Typography sx={{ mt: 1.75, color: inverted ? color.sidebarText : color.textSecondary, fontSize: '1.0625rem' }}>{body}</Typography>}
    </Box>
  );
}

export function FinalCta({ title = 'Stop chasing reimbursements.', body = 'Set up your organization in minutes. Employees can submit their first claim the same day.' }: { title?: string; body?: string }) {
  return (
    <Section py={{ xs: 6, md: 8 }}>
      <Card sx={{ bgcolor: color.primary, borderColor: color.primary, p: { xs: 3.5, md: 6 } }}>
        <Grid container spacing={3} alignItems="center">
          <Grid size={{ xs: 12, md: 8 }}>
            <Typography variant="h2" sx={{ color: color.ivory, fontSize: { xs: '1.625rem', md: '2.125rem' } }}>
              {title}
            </Typography>
            <Typography sx={{ color: color.sidebarText, mt: 1.5, fontSize: '1.0625rem' }}>{body}</Typography>
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <Stack direction={{ xs: 'column', sm: 'row', md: 'column', lg: 'row' }} spacing={1.25} justifyContent="flex-end">
              <Button size="large" component={RouterLink} to="/register" sx={{ bgcolor: color.ivory, color: color.primary, '&:hover': { bgcolor: '#fff' } }}>
                Get started free
              </Button>
              <Button size="large" component={RouterLink} to="/contact" sx={{ color: color.ivory, border: `1px solid rgba(247,246,240,0.35)`, '&:hover': { bgcolor: 'rgba(255,255,255,0.06)' } }}>
                Book a demo
              </Button>
            </Stack>
          </Grid>
        </Grid>
      </Card>
    </Section>
  );
}

/* ------------------------------ animated product preview ------------------------------ */

const FIELDS = [
  { label: 'Merchant', value: 'Truffles Cafe' },
  { label: 'Date', value: '05 Dec 2026' },
  { label: 'Total', value: '₹1,050.00' },
  { label: 'GSTIN', value: '29AACFT4521K1Z0' },
  { label: 'CGST + SGST', value: '₹25.00 + ₹25.00' },
  { label: 'Category', value: 'Food and meals' },
];

function steps(stage: number): TimelineStep[] {
  const keys = [
    { key: 'UPLOADED', label: 'Uploaded' },
    { key: 'SUBMITTED', label: 'Submitted' },
    { key: 'MANAGER_REVIEW', label: 'Approved' },
    { key: 'PAYMENT', label: 'Payment' },
    { key: 'REIMBURSED', label: 'Reimbursed' },
  ];
  return keys.map((k, i) => ({ ...k, state: i < stage ? 'done' : i === stage ? 'current' : 'upcoming' }));
}

function MiniKpi({ label, value, start }: { label: string; value: number; start: boolean }) {
  const n = useCountUp(start ? value : 0, 1100);
  return (
    <Box sx={{ border: `1px solid ${color.border}`, borderRadius: 2, p: 1.5, bgcolor: '#fff', minWidth: 0 }}>
      <Typography variant="caption" noWrap component="div">
        {label}
      </Typography>
      <Typography className="tabular" sx={{ fontFamily: 'Manrope Variable, sans-serif', fontWeight: 700, fontSize: { xs: '0.95rem', sm: '1.125rem' }, mt: 0.25 }} noWrap>
        {money(n)}
      </Typography>
    </Box>
  );
}

/** Illustrative product preview that loops through capture → extract → eligibility → reimbursed. Uses sample data only. */
export function ProductPreview() {
  const reduce = useReducedMotion();
  // phase: 0 scanning, 1 fields, 2 eligibility, 3 claim progressing
  const [phase, setPhase] = useState(reduce ? 3 : 0);
  const [fieldCount, setFieldCount] = useState(reduce ? FIELDS.length : 0);
  const [stage, setStage] = useState(reduce ? 4 : 1);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    setStarted(true);
    if (reduce) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const run = () => {
      setPhase(0);
      setFieldCount(0);
      setStage(1);
      timers.push(setTimeout(() => setPhase(1), 1800));
      FIELDS.forEach((_, i) => timers.push(setTimeout(() => setFieldCount(i + 1), 1900 + i * 260)));
      timers.push(setTimeout(() => setPhase(2), 1900 + FIELDS.length * 260 + 200));
      timers.push(setTimeout(() => setPhase(3), 1900 + FIELDS.length * 260 + 1200));
      [2, 3, 4].forEach((s, i) => timers.push(setTimeout(() => setStage(s), 1900 + FIELDS.length * 260 + 1700 + i * 900)));
      timers.push(setTimeout(run, 1900 + FIELDS.length * 260 + 1700 + 3 * 900 + 2400));
    };
    run();
    return () => timers.forEach(clearTimeout);
  }, [reduce]);

  const status: ClaimStatus = stage >= 4 ? 'REIMBURSED' : stage === 3 ? 'PAYMENT_PROCESSING' : stage === 2 ? 'PENDING_FINANCE' : 'PENDING_APPROVAL';

  return (
    <Box>
      <Card sx={{ borderColor: color.borderStrong, boxShadow: '0 40px 80px -40px rgba(31,63,51,0.45)', overflow: 'hidden' }}>
        {/* window chrome */}
        <Stack direction="row" alignItems="center" spacing={0.75} sx={{ px: 2, height: 36, borderBottom: `1px solid ${color.border}`, bgcolor: color.surfaceMuted }}>
          {[0, 1, 2].map((i) => (
            <Box key={i} sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: color.borderStrong }} />
          ))}
          <Typography variant="caption" sx={{ pl: 1.5 }}>
            app.reimbursify · Dashboard
          </Typography>
        </Stack>
        <Box sx={{ p: { xs: 1.5, sm: 2.25 }, bgcolor: color.bg }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(3, 1fr)' }, gap: 1.25, mb: 1.5 }}>
            <MiniKpi label="This month" value={1845000} start={started} />
            <MiniKpi label="Pending" value={658000} start={started} />
            <Box sx={{ display: { xs: 'none', sm: 'block' } }}>
              <MiniKpi label="Reimbursed" value={2312500} start={started} />
            </Box>
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '0.9fr 1.1fr' }, gap: 1.5 }}>
            {/* receipt */}
            <Box sx={{ position: 'relative', bgcolor: '#FBFAF6', border: `1px solid ${color.border}`, borderRadius: 2, p: 2, height: { xs: 190, sm: 262 }, overflow: 'hidden', fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 11, color: '#3b3f3c' }}>
              <Box sx={{ fontWeight: 700, mb: 0.5 }}>TRUFFLES CAFE</Box>
              <Box>22 St Marks Road, Bengaluru</Box>
              <Box>GSTIN 29AACFT4521K1Z0</Box>
              <Box sx={{ my: 0.75, borderTop: '1px dashed #c9c9c0' }} />
              <Stack direction="row" justifyContent="space-between"><span>Classic Burger x2</span><span>640.00</span></Stack>
              <Stack direction="row" justifyContent="space-between"><span>Cold Coffee x2</span><span>360.00</span></Stack>
              <Stack direction="row" justifyContent="space-between"><span>CGST 2.5%</span><span>25.00</span></Stack>
              <Stack direction="row" justifyContent="space-between"><span>SGST 2.5%</span><span>25.00</span></Stack>
              <Box sx={{ my: 0.75, borderTop: '1px dashed #c9c9c0' }} />
              <Stack direction="row" justifyContent="space-between" sx={{ fontWeight: 700 }}><span>Grand Total</span><span>Rs. 1,050.00</span></Stack>
              <Box sx={{ mt: 0.5 }}>Paid via UPI</Box>
              {phase === 0 && <ScanLine />}
            </Box>
            {/* extraction + claim */}
            <Stack spacing={1.25} sx={{ minWidth: 0 }}>
              <Box sx={{ bgcolor: '#fff', border: `1px solid ${color.border}`, borderRadius: 2, p: 1.5, minHeight: { sm: 150 } }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                  <Typography variant="subtitle2">{phase === 0 ? 'Reading receipt…' : 'Extracted details'}</Typography>
                  <AnimatePresence>
                    {phase >= 2 && (
                      <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}>
                        <EligibilityBadge status="ELIGIBLE" />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </Stack>
                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0.75 }}>
                  {FIELDS.map((f, i) => (
                    <motion.div key={f.label} initial={false} animate={{ opacity: i < fieldCount ? 1 : 0.15, y: i < fieldCount ? 0 : 4 }} transition={{ duration: 0.25 }} style={{ minWidth: 0 }}>
                      <Typography variant="caption" component="div" sx={{ fontSize: 10.5 }}>
                        {f.label}
                      </Typography>
                      <Typography sx={{ fontSize: 12, fontWeight: 600 }} noWrap>
                        {i < fieldCount ? f.value : '—'}
                      </Typography>
                    </motion.div>
                  ))}
                </Box>
              </Box>
              <motion.div initial={false} animate={{ opacity: phase >= 3 ? 1 : 0.35 }} transition={{ duration: 0.3 }}>
                <Box sx={{ bgcolor: '#fff', border: `1px solid ${color.border}`, borderRadius: 2, p: 1.5 }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                    <Typography variant="subtitle2" noWrap>
                      Lunch with design partners
                    </Typography>
                    <StatusChip status={status} />
                  </Stack>
                  <Box sx={{ mt: 1.25, display: { xs: 'none', sm: 'block' } }}>
                    <ClaimTimeline orientation="horizontal" steps={steps(phase >= 3 ? stage : 0)} />
                  </Box>
                </Box>
              </motion.div>
            </Stack>
          </Box>
        </Box>
      </Card>
      <Typography variant="caption" sx={{ display: 'block', textAlign: 'center', mt: 1.5 }}>
        Product preview with sample data
      </Typography>
    </Box>
  );
}

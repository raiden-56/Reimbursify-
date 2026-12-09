import { Link as RouterLink, Outlet } from 'react-router-dom';
import { Box, Card, Stack, Typography } from '@mui/material';
import type { TimelineStep } from '@reimbursify/shared';
import { EligibilityBadge, Logo, StatusChip } from '@/components/common';
import { ClaimTimeline } from '@/components/claims';
import { color } from '@/theme/tokens';
import { money } from '@/utils/format';

const STEPS: TimelineStep[] = [
  { key: 'UPLOADED', label: 'Receipt uploaded', state: 'done', detail: 'Scanned in 4 seconds' },
  { key: 'SUBMITTED', label: 'Claim submitted', state: 'done', detail: 'Policy check passed' },
  { key: 'MANAGER_REVIEW', label: 'Manager review', state: 'done', detail: 'Approved' },
  { key: 'PAYMENT', label: 'Payment processing', state: 'current', detail: 'NEFT scheduled' },
  { key: 'REIMBURSED', label: 'Reimbursed', state: 'upcoming' },
];

export default function AuthLayout() {
  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, bgcolor: color.bg }}>
      <Stack sx={{ px: { xs: 2.5, sm: 6 }, py: { xs: 3, sm: 4 } }}>
        <Box component={RouterLink} to="/" aria-label="Reimbursify home" sx={{ textDecoration: 'none', alignSelf: 'flex-start' }}>
          <Logo size={28} />
        </Box>
        <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', py: 5 }}>
          <Box sx={{ width: '100%', maxWidth: 420 }}>
            <Outlet />
          </Box>
        </Box>
        <Typography variant="caption">© {new Date().getFullYear()} Reimbursify</Typography>
      </Stack>

      <Box sx={{ display: { xs: 'none', md: 'flex' }, bgcolor: color.primary, color: color.ivory, p: 6, flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
        <Box sx={{ width: '100%', maxWidth: 420 }}>
          <Typography variant="h3" sx={{ color: color.ivory, mb: 1.5 }}>
            Know where your money is, at every step.
          </Typography>
          <Typography sx={{ color: color.sidebarText, mb: 4 }}>
            From the moment you capture a receipt to the UTR on your bank credit.
          </Typography>
          <Card sx={{ borderColor: 'transparent', boxShadow: '0 24px 60px -24px rgba(0,0,0,0.45)' }}>
            <Box sx={{ p: 2.5, borderBottom: `1px solid ${color.border}` }}>
              <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                <Box>
                  <Typography variant="subtitle2">Client workshop — travel</Typography>
                  <Typography variant="caption">Local transport · 04 Dec</Typography>
                </Box>
                <Typography className="tabular" sx={{ fontWeight: 700 }}>
                  {money(124000)}
                </Typography>
              </Stack>
              <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
                <StatusChip status="PAYMENT_PROCESSING" />
                <EligibilityBadge status="ELIGIBLE" />
              </Stack>
            </Box>
            <Box sx={{ p: 2.5 }}>
              <ClaimTimeline steps={STEPS} />
            </Box>
          </Card>
          <Typography variant="caption" sx={{ color: color.sidebarMuted, display: 'block', mt: 1.5 }}>
            Illustration with sample data
          </Typography>
        </Box>
      </Box>
    </Box>
  );
}

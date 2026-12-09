import { Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Link, Stack, Typography } from '@mui/material';
import { CLAIM_STATUS_LABELS } from '@reimbursify/shared';
import { date, money } from '@/utils/format';
import type { DuplicateMatchView } from '@/types/api';

/** Shows possible duplicates with links to the existing claims. Never blocks on its own — the user explains. */
export function DuplicateWarning({ matches }: { matches: DuplicateMatchView[] }) {
  if (!matches.length) return null;
  return (
    <Alert severity="warning">
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {matches[0].level === 'EXACT' ? 'This exact file was uploaded before' : 'This looks like a receipt that was already claimed'}
      </Typography>
      <Stack spacing={1} sx={{ mt: 1 }}>
        {matches.slice(0, 3).map((m) => (
          <Box key={m.id}>
            <Typography variant="body2">
              {m.claimId ? (
                <Link component={RouterLink} to={`/app/claims/${m.claimId}`} underline="always" color="inherit">
                  {m.claimNumber ?? 'Existing claim'}
                  {m.claimTitle ? ` · ${m.claimTitle}` : ''}
                </Link>
              ) : (
                'An unclaimed receipt in your vault'
              )}
              {m.claimStatus ? ` — ${CLAIM_STATUS_LABELS[m.claimStatus]}` : ''}
            </Typography>
            <Typography variant="caption" component="div">
              {[m.merchant, m.date ? date(m.date) : null, m.total ? money(m.total) : null].filter(Boolean).join(' · ')}
              {m.reasons.length ? ` — ${m.reasons.join(', ').toLowerCase()}` : ''}
            </Typography>
          </Box>
        ))}
      </Stack>
      <Typography variant="body2" sx={{ mt: 1 }}>
        Repeated purchases are fine — just explain why this one is separate.
      </Typography>
    </Alert>
  );
}

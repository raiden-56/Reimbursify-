import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Card, CardContent, FormControlLabel, Grid, MenuItem, Stack, Switch, TextField, Typography } from '@mui/material';
import { PageHeader, SectionCard } from '@/components/common';
import { MoneyField } from '@/components/forms/MoneyField';
import { useCategoriesQuery, usePolicyQuery } from '@/features/workspace/api';
import { useCheckEligibilityMutation } from './api';
import { EligibilityPanel } from './components/EligibilityPanel';
import { useDebounced } from '@/hooks';
import { money, todayISO } from '@/utils/format';
import { color } from '@/theme/tokens';

/** "Check before you spend" — runs the same advisory engine against a planned expense. */
export default function EligibilityCheckerPage() {
  const { data: categories = [] } = useCategoriesQuery();
  const { data: policy } = usePolicyQuery();
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState<number | null>(null);
  const [day, setDay] = useState(todayISO());
  const [hasReceipt, setHasReceipt] = useState(true);
  const [hasGstin, setHasGstin] = useState(false);
  const [purpose, setPurpose] = useState('');
  const [check, { data, isLoading, reset }] = useCheckEligibilityMutation();
  const key = useDebounced(JSON.stringify([categoryId, amount, day, hasReceipt, hasGstin, purpose]), 350);

  useEffect(() => {
    if (!categoryId || !amount) {
      reset();
      return;
    }
    check({ categoryId, amount, expenseDate: day, hasReceipt, hasGstin, businessPurpose: purpose || null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const rules = policy?.categories.find((c) => c.id === categoryId)?.rules ?? [];

  return (
    <>
      <PageHeader title="Check before you spend" subtitle="Find out what your policy covers before you pay out of pocket. Nothing is saved or submitted." crumbs={[{ label: 'Dashboard', to: '/app' }, { label: 'Check eligibility' }]} />
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 6 }}>
          <Card>
            <CardContent>
              <Stack spacing={2.25}>
                <TextField select label="What are you planning to buy?" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  {categories.map((c) => (
                    <MenuItem key={c.id} value={c.id}>
                      {c.name}
                      {c.description ? <Typography component="span" variant="caption" sx={{ ml: 1 }}>{c.description}</Typography> : null}
                    </MenuItem>
                  ))}
                </TextField>
                <MoneyField label="Expected amount" value={amount} onChange={setAmount} />
                <TextField type="date" label="When" value={day} onChange={(e) => setDay(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} helperText="Planned or actual date — limits are counted per month and financial year" />
                <TextField label="Business purpose (optional)" value={purpose} onChange={(e) => setPurpose(e.target.value)} />
                <Stack>
                  <FormControlLabel control={<Switch checked={hasReceipt} onChange={(e) => setHasReceipt(e.target.checked)} />} label="I will have a receipt or invoice" />
                  <FormControlLabel control={<Switch checked={hasGstin} onChange={(e) => setHasGstin(e.target.checked)} />} label="The invoice will show the supplier’s GSTIN" />
                </Stack>
              </Stack>
            </CardContent>
          </Card>
          {rules.length > 0 && (
            <SectionCard title="Rules for this category" sx={{ mt: 2.5, height: 'auto' }}>
              <Stack spacing={0.75}>
                {rules.map((r) => (
                  <Typography key={r.id} variant="body2">
                    {r.label}
                    {r.unit === 'money' ? `: ${money(r.value)}` : r.unit === 'days' ? `: ${r.value} days` : ''}
                  </Typography>
                ))}
              </Stack>
            </SectionCard>
          )}
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          {categoryId && amount ? (
            <Stack spacing={2}>
              <EligibilityPanel result={data} loading={isLoading} amount={amount} />
              {data && (
                <Button variant="outlined" component={RouterLink} to="/app/capture">
                  Already spent? Capture the receipt
                </Button>
              )}
            </Stack>
          ) : (
            <Box sx={{ p: 3, borderRadius: 3, border: `1px dashed ${color.borderStrong}`, textAlign: 'center' }}>
              <Typography variant="subtitle1">Pick a category and amount</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                We’ll check per-claim caps, what’s left of your monthly and annual limits, receipt rules and approval thresholds.
              </Typography>
            </Box>
          )}
        </Grid>
      </Grid>
    </>
  );
}

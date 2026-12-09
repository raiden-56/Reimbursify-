import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Button, Card, Grid, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import EditOutlined from '@mui/icons-material/EditOutlined';
import CheckRounded from '@mui/icons-material/CheckRounded';
import CloseRounded from '@mui/icons-material/CloseRounded';
import { EmptyState, ErrorState, LoadingRows, PageHeader, StatCard } from '@/components/common';
import { UsageMeter } from '@/components/charts';
import { MoneyField } from '@/components/forms/MoneyField';
import { useNotify } from '@/hooks';
import { color } from '@/theme/tokens';
import { money, pct } from '@/utils/format';
import { useDepartmentsQuery, useUpdateDepartmentMutation, type Department } from './api';

function BudgetRow({ d }: { d: Department }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState<number | null>(d.monthlyBudget);
  const [update, { isLoading }] = useUpdateDepartmentMutation();
  const notify = useNotify();
  const save = async () => {
    try {
      await update({ id: d.id, body: { monthlyBudget: value && value > 0 ? value : null } }).unwrap();
      notify.success(`${d.name} budget updated`);
      setEditing(false);
    } catch (e) {
      notify.error(e);
    }
  };
  const over = d.monthlyBudget !== null && d.spentThisMonth > d.monthlyBudget;
  return (
    <Card sx={{ p: 2 }}>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }}>
        <Box sx={{ width: { md: 220 }, flexShrink: 0 }}>
          <Typography variant="subtitle2">{d.name}</Typography>
          <Typography variant="caption">
            {d.memberCount} people{d.headName ? ` · head: ${d.headName}` : ''}
          </Typography>
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <UsageMeter
            label={`${money(d.spentThisMonth)} spent`}
            used={d.spentThisMonth}
            limit={d.monthlyBudget}
            sub={d.monthlyBudget ? `${pct(d.spentThisMonth, d.monthlyBudget)}% of ${money(d.monthlyBudget)}${over ? ' · over budget' : ''}` : 'No budget set'}
          />
        </Box>
        <Box sx={{ width: { md: 280 }, flexShrink: 0 }}>
          {editing ? (
            <Stack direction="row" spacing={0.5} alignItems="center">
              <MoneyField label="Monthly budget" value={value} onChange={setValue} autoFocus onKeyDown={(e) => e.key === 'Enter' && save()} />
              <Tooltip title="Save">
                <IconButton onClick={save} disabled={isLoading} aria-label="Save budget">
                  <CheckRounded />
                </IconButton>
              </Tooltip>
              <Tooltip title="Cancel">
                <IconButton
                  onClick={() => {
                    setValue(d.monthlyBudget);
                    setEditing(false);
                  }}
                  aria-label="Cancel editing"
                >
                  <CloseRounded />
                </IconButton>
              </Tooltip>
            </Stack>
          ) : (
            <Stack direction="row" justifyContent={{ md: 'flex-end' }} alignItems="center" spacing={1}>
              <Typography variant="body2" className="tabular" sx={{ fontWeight: 600 }}>
                {d.monthlyBudget ? `${money(d.monthlyBudget)} / month` : 'No budget'}
              </Typography>
              <Button size="small" startIcon={<EditOutlined fontSize="small" />} onClick={() => setEditing(true)}>
                {d.monthlyBudget ? 'Edit' : 'Set budget'}
              </Button>
            </Stack>
          )}
        </Box>
      </Stack>
    </Card>
  );
}

export default function BudgetsPage() {
  const { data, isLoading, error, refetch } = useDepartmentsQuery();
  const budgeted = (data ?? []).filter((d) => d.monthlyBudget);
  const totalBudget = budgeted.reduce((s, d) => s + (d.monthlyBudget ?? 0), 0);
  const totalSpent = (data ?? []).reduce((s, d) => s + d.spentThisMonth, 0);
  const overCount = budgeted.filter((d) => d.spentThisMonth > (d.monthlyBudget ?? 0)).length;

  return (
    <Box>
      <PageHeader title="Budgets" subtitle="Monthly reimbursement budgets by department." crumbs={[{ label: 'Organization', to: '/app/org' }, { label: 'Budgets' }]} />
      <Alert severity="info" sx={{ mb: 2 }}>
        Budgets are for visibility only. They never block or reject a claim — approvers and finance still decide.
      </Alert>
      {error && <ErrorState error={error} onRetry={refetch} />}
      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard label="Budgeted this month" value={totalBudget} loading={isLoading} hint={`${budgeted.length} of ${data?.length ?? 0} departments have a budget`} />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard label="Spent this month" value={totalSpent} loading={isLoading} tone="accent" hint={totalBudget ? `${pct(totalSpent, totalBudget)}% of budget` : 'Across all departments'} />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard label="Over budget" value={overCount} isMoney={false} loading={isLoading} tone={overCount ? 'error' : 'success'} hint={overCount ? 'Departments above their budget' : 'All departments within budget'} />
        </Grid>
      </Grid>
      {isLoading ? (
        <LoadingRows rows={4} height={80} />
      ) : !data?.length ? (
        <Card>
          <EmptyState title="No departments yet" body="Budgets are set per department." action={<Button variant="contained" component={RouterLink} to="/app/org/departments">Add a department</Button>} />
        </Card>
      ) : (
        <Stack spacing={1.5}>
          {[...data].sort((a, b) => b.spentThisMonth - a.spentThisMonth).map((d) => <BudgetRow key={d.id} d={d} />)}
        </Stack>
      )}
      <Typography variant="caption" component="div" sx={{ mt: 2, color: color.textSecondary }}>
        Spend counts submitted, approved and paid claims with an expense date this month (drafts, rejected and cancelled claims are excluded).
      </Typography>
    </Box>
  );
}

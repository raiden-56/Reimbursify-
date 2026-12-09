import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  IconButton,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddRounded from '@mui/icons-material/AddRounded';
import EditOutlined from '@mui/icons-material/EditOutlined';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import { ELIGIBILITY_DISCLAIMER, POLICY_RULE_LABELS, POLICY_RULE_TYPES, type EligibilityResult, type PolicyRuleType } from '@reimbursify/shared';
import { EligibilityBadge, EmptyState, ErrorState, KeyValue, PageHeader, PageLoader, SectionCard } from '@/components/common';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { MoneyField } from '@/components/forms/MoneyField';
import { useCheckEligibilityMutation } from '@/features/claims/api';
import { useNotify } from '@/hooks';
import { color } from '@/theme/tokens';
import { date, money, todayISO } from '@/utils/format';
import {
  useAdminCategoriesQuery,
  useCreatePolicyMutation,
  useCreateRuleMutation,
  useDeleteRuleMutation,
  usePoliciesQuery,
  useUpdatePolicyMutation,
  useUpdateRuleMutation,
  type Policy,
  type PolicyRule,
} from './api';

function ruleValue(r: { type: PolicyRuleType; value: number | null }) {
  const unit = POLICY_RULE_LABELS[r.type].unit;
  if (unit === 'money') return money(r.value);
  if (unit === 'days') return `${r.value} days`;
  return 'Applies';
}

/* ------------------------------ rule dialog ------------------------------ */

const ruleSchema = z
  .object({
    type: z.enum(POLICY_RULE_TYPES),
    categoryId: z.string(),
    value: z.number().int().nonnegative().nullable(),
    message: z.string().trim().max(300),
  })
  .superRefine((v, ctx) => {
    const unit = POLICY_RULE_LABELS[v.type].unit;
    if (unit !== 'none' && (v.value === null || v.value === undefined)) ctx.addIssue({ code: 'custom', path: ['value'], message: 'Enter a value' });
    if (v.type === 'NOT_REIMBURSABLE' && !v.categoryId) ctx.addIssue({ code: 'custom', path: ['categoryId'], message: 'Choose the category that is not reimbursable' });
  });
type RuleForm = z.infer<typeof ruleSchema>;

function RuleDialog({ policyId, rule, open, onClose }: { policyId: string; rule: PolicyRule | null; open: boolean; onClose: () => void }) {
  const notify = useNotify();
  const { data: categories } = useAdminCategoriesQuery();
  const [create, c] = useCreateRuleMutation();
  const [update, u] = useUpdateRuleMutation();
  const { control, register, handleSubmit, reset, watch, formState } = useForm<RuleForm>({ resolver: zodResolver(ruleSchema) });
  useEffect(() => {
    if (open) reset({ type: rule?.type ?? 'MAX_PER_CLAIM', categoryId: rule?.categoryId ?? '', value: rule?.value ?? null, message: rule?.message ?? '' });
  }, [open, rule, reset]);
  const type = watch('type');
  const unit = type ? POLICY_RULE_LABELS[type].unit : 'money';

  const submit = handleSubmit(async (v) => {
    const body = { type: v.type, categoryId: v.categoryId || null, value: POLICY_RULE_LABELS[v.type].unit === 'none' ? null : v.value, message: v.message || null };
    try {
      if (rule) await update({ policyId, ruleId: rule.id, body }).unwrap();
      else await create({ policyId, body }).unwrap();
      notify.success(rule ? 'Rule updated' : 'Rule added');
      onClose();
    } catch (e) {
      notify.error(e);
    }
  });

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <form onSubmit={submit} noValidate>
        <DialogTitle>{rule ? 'Edit rule' : 'Add rule'}</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ pt: 1 }}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Controller
                name="type"
                control={control}
                render={({ field }) => (
                  <TextField select label="Rule" {...field} value={field.value ?? ''}>
                    {POLICY_RULE_TYPES.map((t) => (
                      <MenuItem key={t} value={t}>
                        {POLICY_RULE_LABELS[t].label}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Controller
                name="categoryId"
                control={control}
                render={({ field }) => (
                  <TextField select label="Applies to" {...field} value={field.value ?? ''} error={!!formState.errors.categoryId} helperText={formState.errors.categoryId?.message}>
                    <MenuItem value="">All categories</MenuItem>
                    {categories?.map((cat) => (
                      <MenuItem key={cat.id} value={cat.id}>
                        {cat.name}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              {unit === 'money' && (
                <Controller
                  name="value"
                  control={control}
                  render={({ field }) => <MoneyField label="Amount" value={field.value} onChange={field.onChange} error={!!formState.errors.value} helperText={formState.errors.value?.message} />}
                />
              )}
              {unit === 'days' && (
                <Controller
                  name="value"
                  control={control}
                  render={({ field }) => (
                    <TextField
                      label="Days"
                      type="number"
                      value={field.value ?? ''}
                      onChange={(e) => field.onChange(e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value))))}
                      error={!!formState.errors.value}
                      helperText={formState.errors.value?.message ?? 'Days after the expense date'}
                    />
                  )}
                />
              )}
              {unit === 'none' && <Typography variant="body2" color="text.secondary">This rule has no value — it applies whenever the category matches.</Typography>}
            </Grid>
            <Grid size={{ xs: 12 }}>
              <TextField label="Message shown to employees (optional)" multiline minRows={2} {...register('message')} helperText="Leave empty to use the default explanation." />
            </Grid>
          </Grid>
          <Typography variant="caption" component="div" sx={{ mt: 1.5 }}>
            A category-specific rule overrides an all-categories rule of the same kind.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={c.isLoading || u.isLoading}>
            {rule ? 'Save rule' : 'Add rule'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

/* ------------------------------ policy card ------------------------------ */

function RuleRow({ rule, onEdit, onDelete }: { rule: PolicyRule; onEdit: () => void; onDelete: () => void }) {
  return (
    <Stack direction="row" alignItems="center" spacing={1} sx={{ py: 1, borderTop: `1px solid ${color.border}` }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 500 }}>
          {POLICY_RULE_LABELS[rule.type].label}
        </Typography>
        {rule.message && (
          <Typography variant="caption" component="div" noWrap>
            “{rule.message}”
          </Typography>
        )}
      </Box>
      <Typography variant="body2" className="tabular" sx={{ fontWeight: 600, flexShrink: 0 }}>
        {ruleValue(rule)}
      </Typography>
      <Tooltip title="Edit rule">
        <IconButton size="small" onClick={onEdit} aria-label="Edit rule">
          <EditOutlined fontSize="small" />
        </IconButton>
      </Tooltip>
      <Tooltip title="Delete rule">
        <IconButton size="small" onClick={onDelete} aria-label="Delete rule">
          <DeleteOutlineRounded fontSize="small" />
        </IconButton>
      </Tooltip>
    </Stack>
  );
}

function PolicyCard({ policy }: { policy: Policy }) {
  const notify = useNotify();
  const [updatePolicy, up] = useUpdatePolicyMutation();
  const [deleteRule, del] = useDeleteRuleMutation();
  const [dialog, setDialog] = useState<{ open: boolean; rule: PolicyRule | null }>({ open: false, rule: null });
  const [deleting, setDeleting] = useState<PolicyRule | null>(null);

  const general = policy.rules.filter((r) => !r.categoryId);
  const byCategory = new Map<string, PolicyRule[]>();
  for (const r of policy.rules.filter((x) => x.category)) byCategory.set(r.category!.name, [...(byCategory.get(r.category!.name) ?? []), r]);

  return (
    <SectionCard
      title={
        <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap' }}>
          <span>{policy.name}</span>
          <Chip size="small" label={`Version ${policy.version}`} />
          {!policy.isActive && <Chip size="small" label="Inactive" sx={{ bgcolor: color.errorSoft, color: '#A2453D' }} />}
        </Stack>
      }
      subtitle={`${policy.description ?? 'No description'} · updated ${date(policy.updatedAt)}`}
      action={
        <FormControlLabel
          sx={{ mr: 0, flexShrink: 0 }}
          control={
            <Switch
              checked={policy.isActive}
              disabled={up.isLoading}
              onChange={async (e) => {
                try {
                  await updatePolicy({ id: policy.id, body: { isActive: e.target.checked } }).unwrap();
                  notify.success(e.target.checked ? 'Policy activated' : 'Policy deactivated — its rules no longer apply');
                } catch (err) {
                  notify.error(err);
                }
              }}
            />
          }
          label="Active"
        />
      }
    >
      <Box sx={{ mb: 2 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.5 }}>
          <Typography variant="subtitle2">All categories</Typography>
        </Stack>
        {general.length === 0 ? (
          <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>
            No organization-wide rules.
          </Typography>
        ) : (
          general.map((r) => <RuleRow key={r.id} rule={r} onEdit={() => setDialog({ open: true, rule: r })} onDelete={() => setDeleting(r)} />)
        )}
      </Box>
      {[...byCategory.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, rules]) => (
          <Box key={name} sx={{ mb: 2 }}>
            <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
              {name}
            </Typography>
            {rules.map((r) => (
              <RuleRow key={r.id} rule={r} onEdit={() => setDialog({ open: true, rule: r })} onDelete={() => setDeleting(r)} />
            ))}
          </Box>
        ))}
      <Button startIcon={<AddRounded />} onClick={() => setDialog({ open: true, rule: null })}>
        Add rule
      </Button>
      <RuleDialog policyId={policy.id} rule={dialog.rule} open={dialog.open} onClose={() => setDialog({ open: false, rule: null })} />
      <ConfirmDialog
        open={!!deleting}
        title="Delete this rule?"
        body={deleting ? `${POLICY_RULE_LABELS[deleting.type].label}${deleting.category ? ` for ${deleting.category.name}` : ''} will stop applying to new eligibility checks. Existing claims keep their recorded check.` : ''}
        confirmLabel="Delete rule"
        tone="error"
        loading={del.isLoading}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await deleteRule({ policyId: policy.id, ruleId: deleting.id }).unwrap();
            notify.success('Rule deleted');
            setDeleting(null);
          } catch (e) {
            notify.error(e);
          }
        }}
      />
    </SectionCard>
  );
}

/* ------------------------------ test panel ------------------------------ */

function PolicyTester() {
  const { data: categories } = useAdminCategoriesQuery();
  const [check, { isLoading }] = useCheckEligibilityMutation();
  const notify = useNotify();
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState<number | null>(250000);
  const [expenseDate, setExpenseDate] = useState(todayISO());
  const [hasReceipt, setHasReceipt] = useState(true);
  const [hasGstin, setHasGstin] = useState(false);
  const [purpose, setPurpose] = useState('');
  const [result, setResult] = useState<EligibilityResult | null>(null);

  useEffect(() => {
    if (!categoryId && categories?.length) setCategoryId(categories.find((c) => c.code === 'FOOD')?.id ?? categories[0].id);
  }, [categories, categoryId]);

  const run = async () => {
    if (!categoryId || amount === null) return;
    try {
      setResult(await check({ categoryId, amount, expenseDate, hasReceipt, hasGstin, businessPurpose: purpose || null }).unwrap());
    } catch (e) {
      notify.error(e);
    }
  };

  return (
    <SectionCard title="Test this policy" subtitle="Runs the same advisory check employees see, using your own claim history for limits.">
      <Stack spacing={1.5}>
        <TextField select label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          {categories
            ?.filter((c) => c.isActive)
            .map((c) => (
              <MenuItem key={c.id} value={c.id}>
                {c.name}
              </MenuItem>
            ))}
        </TextField>
        <MoneyField label="Amount" value={amount} onChange={setAmount} />
        <TextField label="Expense date" type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
        <TextField label="Business purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)} />
        <Stack direction="row" sx={{ flexWrap: 'wrap' }}>
          <FormControlLabel control={<Switch size="small" checked={hasReceipt} onChange={(e) => setHasReceipt(e.target.checked)} />} label="Has receipt" />
          <FormControlLabel control={<Switch size="small" checked={hasGstin} onChange={(e) => setHasGstin(e.target.checked)} />} label="GST invoice" />
        </Stack>
        <Button variant="contained" onClick={run} disabled={isLoading || !categoryId || amount === null}>
          {isLoading ? 'Checking…' : 'Run check'}
        </Button>
        {result && (
          <Box sx={{ pt: 1, borderTop: `1px solid ${color.border}` }}>
            <EligibilityBadge status={result.status} size="medium" />
            <Grid container spacing={1.5} sx={{ mt: 1 }}>
              <Grid size={6}>
                <KeyValue label="Likely reimbursable" value={money(result.eligibleAmount)} />
              </Grid>
              <Grid size={6}>
                <KeyValue label="Above policy" value={money(result.nonReimbursableAmount)} />
              </Grid>
            </Grid>
            {result.findings.length > 0 && (
              <Stack spacing={0.75} sx={{ mt: 1.5 }}>
                {result.findings.map((f) => (
                  <Typography key={f.code} variant="body2">
                    · {f.message}
                  </Typography>
                ))}
              </Stack>
            )}
            <Typography variant="caption" component="div" sx={{ mt: 1.5 }}>
              {ELIGIBILITY_DISCLAIMER}
            </Typography>
          </Box>
        )}
      </Stack>
    </SectionCard>
  );
}

/* ------------------------------ page ------------------------------ */

const policySchema = z.object({ name: z.string().trim().min(3, 'At least 3 characters').max(100), description: z.string().trim().max(500) });

export default function PoliciesPage() {
  const { data, isLoading, error, refetch } = usePoliciesQuery();
  const [creating, setCreating] = useState(false);
  const [createPolicy, cp] = useCreatePolicyMutation();
  const notify = useNotify();
  const { register, handleSubmit, reset, formState } = useForm<z.infer<typeof policySchema>>({ resolver: zodResolver(policySchema), defaultValues: { name: '', description: '' } });

  if (isLoading) return <PageLoader />;

  return (
    <Box>
      <PageHeader
        title="Reimbursement policies"
        subtitle="Rules drive the advisory eligibility check shown to employees and approvers. They never approve or reject anything on their own."
        crumbs={[{ label: 'Organization', to: '/app/org' }, { label: 'Policies' }]}
        actions={
          <Button variant="contained" startIcon={<AddRounded />} onClick={() => setCreating(true)}>
            New policy
          </Button>
        }
      />
      {error && <ErrorState error={error} onRetry={refetch} />}
      {data && data.length > 1 && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Rules from all active policies are combined. When two rules of the same kind apply, the stricter one is used.
        </Alert>
      )}
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, lg: 8 }}>
          <Stack spacing={2}>
            {data?.length === 0 && <EmptyState title="No policies yet" body="Create a policy, then add limits and document rules." />}
            {data?.map((p) => <PolicyCard key={p.id} policy={p} />)}
          </Stack>
        </Grid>
        <Grid size={{ xs: 12, lg: 4 }}>
          <Box sx={{ position: { lg: 'sticky' }, top: { lg: 88 } }}>
            <PolicyTester />
          </Box>
        </Grid>
      </Grid>
      <Dialog open={creating} onClose={() => setCreating(false)} maxWidth="xs" fullWidth>
        <form
          noValidate
          onSubmit={handleSubmit(async (v) => {
            try {
              await createPolicy({ name: v.name, description: v.description || undefined }).unwrap();
              notify.success('Policy created');
              reset();
              setCreating(false);
            } catch (e) {
              notify.error(e);
            }
          })}
        >
          <DialogTitle>New policy</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              <TextField label="Policy name" autoFocus {...register('name')} error={!!formState.errors.name} helperText={formState.errors.name?.message} />
              <TextField label="Description" multiline minRows={2} {...register('description')} />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button variant="outlined" onClick={() => setCreating(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="contained" disabled={cp.isLoading}>
              Create policy
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </Box>
  );
}

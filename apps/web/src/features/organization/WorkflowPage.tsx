import { useEffect } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Alert, Box, Button, Card, Checkbox, Grid, IconButton, ListItemText, MenuItem, Stack, TextField, Tooltip, Typography } from '@mui/material';
import AddRounded from '@mui/icons-material/AddRounded';
import ArrowUpwardRounded from '@mui/icons-material/ArrowUpwardRounded';
import ArrowDownwardRounded from '@mui/icons-material/ArrowDownwardRounded';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import { ORG_ROLES, ROLE_LABELS } from '@reimbursify/shared';
import { ErrorState, PageHeader, PageLoader, SectionCard } from '@/components/common';
import { MoneyField } from '@/components/forms/MoneyField';
import { useNotify } from '@/hooks';
import { color } from '@/theme/tokens';
import { money } from '@/utils/format';
import { useAdminCategoriesQuery, useAllMembers, useSaveWorkflowMutation, useWorkflowQuery, type ApproverType } from './api';

const APPROVER_LABELS: Record<ApproverType, string> = {
  REPORTING_MANAGER: 'Reporting manager',
  DEPARTMENT_HEAD: 'Department head',
  SPECIFIC_USER: 'Specific person',
  ROLE: 'Anyone with a role',
};

const stepSchema = z
  .object({
    name: z.string().trim().min(2, 'Name the step').max(60),
    approverType: z.enum(['REPORTING_MANAGER', 'DEPARTMENT_HEAD', 'SPECIFIC_USER', 'ROLE']),
    approverMemberId: z.string(),
    approverRole: z.string(),
    minAmount: z.number().int().nonnegative().nullable(),
    categoryCodes: z.array(z.string()),
  })
  .superRefine((s, ctx) => {
    if (s.approverType === 'SPECIFIC_USER' && !s.approverMemberId) ctx.addIssue({ code: 'custom', path: ['approverMemberId'], message: 'Choose the approver' });
    if (s.approverType === 'ROLE' && !s.approverRole) ctx.addIssue({ code: 'custom', path: ['approverRole'], message: 'Choose a role' });
  });

const schema = z.object({
  name: z.string().trim().min(3, 'At least 3 characters').max(80),
  slaDays: z.number().int().min(1, 'At least 1 day').max(30, 'At most 30 days'),
  steps: z.array(stepSchema).max(6, 'Up to 6 steps'),
});
type Form = z.infer<typeof schema>;

const blankStep = (): Form['steps'][number] => ({ name: 'Approval', approverType: 'REPORTING_MANAGER', approverMemberId: '', approverRole: '', minAmount: null, categoryCodes: [] });

function FlowPreview({ steps, memberName }: { steps: Form['steps']; memberName: (id: string) => string }) {
  const node = (title: string, sub?: string, tone: 'muted' | 'primary' = 'primary') => (
    <Box sx={{ px: 1.5, py: 1, borderRadius: 1.5, border: `1px solid ${tone === 'primary' ? color.primary : color.borderStrong}`, bgcolor: tone === 'primary' ? color.primaryTint : color.surfaceMuted, minWidth: 120 }}>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {title}
      </Typography>
      {sub && <Typography variant="caption" component="div">{sub}</Typography>}
    </Box>
  );
  const arrow = <ChevronRightRounded sx={{ color: color.textMuted, flexShrink: 0 }} />;
  return (
    <Stack direction="row" alignItems="center" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1.5 }}>
      {node('Employee submits', 'Advisory policy check runs', 'muted')}
      {steps.map((s, i) => {
        const who = s.approverType === 'SPECIFIC_USER' ? memberName(s.approverMemberId) : s.approverType === 'ROLE' ? (s.approverRole ? `Any ${ROLE_LABELS[s.approverRole as keyof typeof ROLE_LABELS].toLowerCase()}` : 'Role not set') : APPROVER_LABELS[s.approverType];
        const conds = [s.minAmount ? `from ${money(s.minAmount)}` : null, s.categoryCodes.length ? `${s.categoryCodes.length} categor${s.categoryCodes.length === 1 ? 'y' : 'ies'}` : null].filter(Boolean).join(' · ');
        return (
          <Stack key={i} direction="row" alignItems="center" spacing={1}>
            {arrow}
            {node(s.name || `Step ${i + 1}`, `${who}${conds ? ` · ${conds}` : ' · always'}`)}
          </Stack>
        );
      })}
      {arrow}
      {node('Finance verification', 'Any finance member')}
      {arrow}
      {node('Payment', 'Recorded with UTR', 'muted')}
    </Stack>
  );
}

export default function WorkflowPage() {
  const { data: wf, isLoading, error, refetch } = useWorkflowQuery();
  const { data: members } = useAllMembers();
  const { data: categories } = useAdminCategoriesQuery();
  const [save, { isLoading: saving }] = useSaveWorkflowMutation();
  const notify = useNotify();
  const { control, register, handleSubmit, reset, watch, formState } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { name: 'Default approval', slaDays: 3, steps: [] } });
  const { fields, append, remove, move } = useFieldArray({ control, name: 'steps' });

  useEffect(() => {
    if (wf)
      reset({
        name: wf.name,
        slaDays: wf.slaDays,
        steps: wf.steps.map((s) => ({ name: s.name, approverType: s.approverType, approverMemberId: s.approverMemberId ?? '', approverRole: s.approverRole ?? '', minAmount: s.minAmount, categoryCodes: s.categoryCodes ?? [] })),
      });
  }, [wf, reset]);

  const steps = watch('steps');
  const memberName = (id: string) => members?.items.find((m) => m.id === id)?.user.name ?? 'Person not set';

  if (isLoading) return <PageLoader />;

  const submit = handleSubmit(async (v) => {
    try {
      await save({
        name: v.name,
        slaDays: v.slaDays,
        steps: v.steps.map((s) => ({
          name: s.name,
          approverType: s.approverType,
          approverMemberId: s.approverType === 'SPECIFIC_USER' ? s.approverMemberId : null,
          approverRole: s.approverType === 'ROLE' ? (s.approverRole as (typeof ORG_ROLES)[number]) : null,
          minAmount: s.minAmount,
          categoryCodes: s.categoryCodes,
        })),
      }).unwrap();
      notify.success('Approval workflow saved. New submissions use it immediately.');
    } catch (e) {
      notify.error(e);
    }
  });

  return (
    <Box component="form" onSubmit={submit} noValidate>
      <PageHeader
        title="Approval workflow"
        subtitle="Decide who approves a claim before it reaches finance. Steps that don’t apply to a claim are skipped automatically."
        crumbs={[{ label: 'Organization', to: '/app/org' }, { label: 'Approval workflow' }]}
        actions={
          <>
            <Button variant="outlined" onClick={() => wf && reset()} disabled={!formState.isDirty || saving}>
              Discard changes
            </Button>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? 'Saving…' : 'Save workflow'}
            </Button>
          </>
        }
      />
      {error && <ErrorState error={error} onRetry={refetch} />}
      <SectionCard title="Flow" subtitle="Claims already in review keep the route they were submitted with." sx={{ mb: 2 }}>
        <FlowPreview steps={steps ?? []} memberName={memberName} />
      </SectionCard>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, lg: 4 }}>
          <SectionCard title="Settings">
            <Stack spacing={2}>
              <TextField label="Workflow name" {...register('name')} error={!!formState.errors.name} helperText={formState.errors.name?.message} />
              <Controller
                name="slaDays"
                control={control}
                render={({ field }) => (
                  <TextField
                    label="Approval target (days)"
                    type="number"
                    value={field.value}
                    onChange={(e) => field.onChange(Number(e.target.value))}
                    error={!!formState.errors.slaDays}
                    helperText={formState.errors.slaDays?.message ?? 'Approvers get reminders and claims show as overdue after this.'}
                  />
                )}
              />
              <Alert severity="info">
                A claim is never routed to the person who submitted it — it goes to their manager instead. Approvers with an approval limit escalate larger claims to their own manager.
              </Alert>
            </Stack>
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, lg: 8 }}>
          <Stack spacing={1.5}>
            {fields.length === 0 && (
              <Alert severity="warning">With no approval steps, submitted claims go straight to finance verification.</Alert>
            )}
            {fields.map((f, i) => {
              const s = steps?.[i];
              const errs = formState.errors.steps?.[i];
              return (
                <Card key={f.id} sx={{ p: 2 }}>
                  <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
                    <Typography variant="subtitle2">Step {i + 1}</Typography>
                    <Stack direction="row">
                      <Tooltip title="Move up">
                        <span>
                          <IconButton size="small" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label="Move step up">
                            <ArrowUpwardRounded fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title="Move down">
                        <span>
                          <IconButton size="small" disabled={i === fields.length - 1} onClick={() => move(i, i + 1)} aria-label="Move step down">
                            <ArrowDownwardRounded fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title="Remove step">
                        <IconButton size="small" onClick={() => remove(i)} aria-label="Remove step">
                          <DeleteOutlineRounded fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </Stack>
                  <Grid container spacing={1.5}>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <TextField label="Step name" {...register(`steps.${i}.name`)} error={!!errs?.name} helperText={errs?.name?.message} />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Controller
                        name={`steps.${i}.approverType`}
                        control={control}
                        render={({ field }) => (
                          <TextField select label="Approver" {...field}>
                            {(Object.keys(APPROVER_LABELS) as ApproverType[]).map((t) => (
                              <MenuItem key={t} value={t}>
                                {APPROVER_LABELS[t]}
                              </MenuItem>
                            ))}
                          </TextField>
                        )}
                      />
                    </Grid>
                    {s?.approverType === 'SPECIFIC_USER' && (
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Controller
                          name={`steps.${i}.approverMemberId`}
                          control={control}
                          render={({ field }) => (
                            <TextField select label="Person" {...field} error={!!errs?.approverMemberId} helperText={errs?.approverMemberId?.message}>
                              {members?.items.map((m) => (
                                <MenuItem key={m.id} value={m.id}>
                                  {m.user.name}
                                  {m.title ? ` · ${m.title}` : ''}
                                </MenuItem>
                              ))}
                            </TextField>
                          )}
                        />
                      </Grid>
                    )}
                    {s?.approverType === 'ROLE' && (
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Controller
                          name={`steps.${i}.approverRole`}
                          control={control}
                          render={({ field }) => (
                            <TextField select label="Role" {...field} error={!!errs?.approverRole} helperText={errs?.approverRole?.message}>
                              {ORG_ROLES.filter((r) => r !== 'EMPLOYEE').map((r) => (
                                <MenuItem key={r} value={r}>
                                  {ROLE_LABELS[r]}
                                </MenuItem>
                              ))}
                            </TextField>
                          )}
                        />
                      </Grid>
                    )}
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Controller
                        name={`steps.${i}.minAmount`}
                        control={control}
                        render={({ field }) => <MoneyField label="Only for claims from (optional)" value={field.value} onChange={(v) => field.onChange(v && v > 0 ? v : null)} helperText="Leave empty to apply to every amount" />}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Controller
                        name={`steps.${i}.categoryCodes`}
                        control={control}
                        render={({ field }) => (
                          <TextField
                            select
                            label="Only for categories (optional)"
                            value={field.value}
                            onChange={(e) => field.onChange(typeof e.target.value === 'string' ? e.target.value.split(',') : e.target.value)}
                            slotProps={{
                              select: {
                                multiple: true,
                                renderValue: (v) => ((v as string[]).length ? (v as string[]).map((c) => categories?.find((x) => x.code === c)?.name ?? c).join(', ') : 'All categories'),
                                displayEmpty: true,
                              },
                              inputLabel: { shrink: true },
                            }}
                          >
                            {categories?.map((c) => (
                              <MenuItem key={c.code} value={c.code}>
                                <Checkbox size="small" checked={field.value.includes(c.code)} />
                                <ListItemText primary={c.name} />
                              </MenuItem>
                            ))}
                          </TextField>
                        )}
                      />
                    </Grid>
                  </Grid>
                </Card>
              );
            })}
            <Button startIcon={<AddRounded />} variant="outlined" onClick={() => append(blankStep())} disabled={fields.length >= 6} sx={{ alignSelf: 'flex-start' }}>
              Add step
            </Button>
            {formState.errors.steps?.message && <Typography color="error" variant="body2">{formState.errors.steps.message}</Typography>}
          </Stack>
        </Grid>
      </Grid>
    </Box>
  );
}

import { useEffect, useState } from 'react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Alert, Box, Button, Card, CardContent, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Grid, IconButton, MenuItem, Skeleton, Stack, Switch, TextField, Typography } from '@mui/material';
import AddRounded from '@mui/icons-material/AddRounded';
import EditOutlined from '@mui/icons-material/EditOutlined';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import { EmptyState, ErrorState, PageHeader } from '@/components/common';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { MoneyField } from '@/components/forms/MoneyField';
import { useNotify } from '@/hooks';
import { useCategoriesQuery, useDeleteRecurringMutation, useRecurringQuery, useSaveRecurringMutation, type RecurringExpense } from '@/features/workspace/api';
import { color } from '@/theme/tokens';
import { date, money } from '@/utils/format';

const schema = z.object({
  title: z.string().trim().min(3, 'At least 3 characters').max(120),
  categoryId: z.string().min(1, 'Choose a category'),
  merchant: z.string().trim().max(120).optional(),
  expectedAmount: z.number({ invalid_type_error: 'Enter the usual amount' }).int().nullable().refine((v) => (v ?? 0) > 0, 'Enter the usual amount'),
  frequency: z.enum(['MONTHLY', 'QUARTERLY', 'YEARLY']),
  dayOfMonth: z.number().int().min(1).max(28),
  isActive: z.boolean(),
});
type Values = z.infer<typeof schema>;

export default function RecurringPage() {
  const [params, setParams] = useSearchParams();
  const { data, isLoading, error, refetch } = useRecurringQuery();
  const { data: categories = [] } = useCategoriesQuery();
  const [save, { isLoading: saving }] = useSaveRecurringMutation();
  const [del, { isLoading: deleting }] = useDeleteRecurringMutation();
  const notify = useNotify();
  const [editing, setEditing] = useState<RecurringExpense | 'new' | null>(null);
  const [toDelete, setToDelete] = useState<RecurringExpense | null>(null);
  const prepareId = params.get('prepare');
  const preparing = data?.find((r) => r.id === prepareId);

  const { control, handleSubmit, reset, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { title: '', categoryId: '', merchant: '', expectedAmount: null, frequency: 'MONTHLY', dayOfMonth: 1, isActive: true } });

  useEffect(() => {
    if (editing === 'new') reset({ title: '', categoryId: categories.find((c) => c.code === 'INTERNET')?.id ?? '', merchant: '', expectedAmount: null, frequency: 'MONTHLY', dayOfMonth: 1, isActive: true });
    else if (editing) reset({ title: editing.title, categoryId: editing.categoryId, merchant: editing.merchant ?? '', expectedAmount: editing.expectedAmount, frequency: editing.frequency, dayOfMonth: editing.dayOfMonth, isActive: editing.isActive });
  }, [editing, reset, categories]);

  return (
    <>
      <PageHeader
        title="Recurring expenses"
        subtitle="Register bills you claim every period — internet, mobile, software. We’ll remind you when each period starts. Nothing is ever submitted without you."
        crumbs={[{ label: 'Dashboard', to: '/app' }, { label: 'Recurring expenses' }]}
        actions={<Button variant="contained" startIcon={<AddRounded />} onClick={() => setEditing('new')}>Add recurring expense</Button>}
      />
      {preparing && (
        <Alert severity="info" sx={{ mb: 2 }} onClose={() => { params.delete('prepare'); setParams(params, { replace: true }); }} action={
          <Stack direction="row" spacing={1}>
            <Button size="small" variant="contained" component={RouterLink} to="/app/capture">Upload bill</Button>
            <Button size="small" variant="outlined" component={RouterLink} to={`/app/claims/new?recurring=${preparing.id}`}>Enter manually</Button>
          </Stack>
        }>
          <strong>{preparing.title}</strong> is due. Upload this period’s bill, or prepare the claim manually and review it before submitting.
        </Alert>
      )}
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isLoading ? (
        <Stack spacing={1.5}>{[0, 1].map((i) => <Skeleton key={i} variant="rounded" height={88} />)}</Stack>
      ) : !data?.length ? (
        <Card><EmptyState title="No recurring expenses" body="Add a bill you claim regularly and we’ll remind you each period." action={<Button variant="contained" onClick={() => setEditing('new')}>Add one</Button>} /></Card>
      ) : (
        <Grid container spacing={2}>
          {data.map((r) => (
            <Grid key={r.id} size={{ xs: 12, md: 6 }}>
              <Card sx={{ opacity: r.isActive ? 1 : 0.6, borderColor: r.isDue && r.isActive ? color.accent : undefined }}>
                <CardContent>
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                    <Box sx={{ minWidth: 0 }}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography variant="h6" noWrap>{r.title}</Typography>
                        {r.isDue && r.isActive && <Chip size="small" label="Due now" sx={{ bgcolor: color.accentSoft, color: '#9C5640' }} />}
                        {!r.isActive && <Chip size="small" label="Paused" />}
                      </Stack>
                      <Typography variant="body2" color="text.secondary">
                        {r.category.name}{r.merchant ? ` · ${r.merchant}` : ''} · {r.frequency.toLowerCase()} on day {r.dayOfMonth}
                      </Typography>
                    </Box>
                    <Stack direction="row">
                      <IconButton size="small" aria-label="Edit" onClick={() => setEditing(r)}><EditOutlined fontSize="small" /></IconButton>
                      <IconButton size="small" aria-label="Delete" onClick={() => setToDelete(r)}><DeleteOutlineRounded fontSize="small" /></IconButton>
                    </Stack>
                  </Stack>
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-end" sx={{ mt: 2 }}>
                    <Box>
                      <Typography variant="caption">Usually</Typography>
                      <Typography variant="h5" className="tabular">{money(r.expectedAmount)}</Typography>
                    </Box>
                    <Box textAlign="right">
                      <Typography variant="caption">Next period</Typography>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>{date(r.nextDueDate)}</Typography>
                    </Box>
                  </Stack>
                  {r.isDue && r.isActive && (
                    <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
                      <Button size="small" variant="contained" component={RouterLink} to="/app/capture">Upload bill</Button>
                      <Button size="small" variant="outlined" component={RouterLink} to={`/app/claims/new?recurring=${r.id}`}>Prepare claim</Button>
                    </Stack>
                  )}
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      <Dialog open={!!editing} onClose={() => setEditing(null)} maxWidth="sm" fullWidth component="form" onSubmit={handleSubmit(async (v) => {
        try {
          await save({ id: editing && editing !== 'new' ? editing.id : undefined, body: { ...v, merchant: v.merchant || null, expectedAmount: v.expectedAmount! } }).unwrap();
          notify.success(editing === 'new' ? 'Recurring expense added' : 'Saved');
          setEditing(null);
        } catch (e) {
          notify.error(e);
        }
      })}>
        <DialogTitle>{editing === 'new' ? 'Add recurring expense' : 'Edit recurring expense'}</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 0.5 }}>
            <Grid size={12}><Controller control={control} name="title" render={({ field }) => <TextField {...field} label="Name" placeholder="Home broadband" error={!!errors.title} helperText={errors.title?.message} />} /></Grid>
            <Grid size={{ xs: 12, sm: 6 }}><Controller control={control} name="categoryId" render={({ field }) => <TextField {...field} select label="Category" error={!!errors.categoryId} helperText={errors.categoryId?.message}>{categories.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}</TextField>} /></Grid>
            <Grid size={{ xs: 12, sm: 6 }}><Controller control={control} name="merchant" render={({ field }) => <TextField {...field} label="Provider (optional)" />} /></Grid>
            <Grid size={{ xs: 12, sm: 6 }}><Controller control={control} name="expectedAmount" render={({ field }) => <MoneyField label="Usual amount" value={field.value} onChange={field.onChange} error={!!errors.expectedAmount} helperText={errors.expectedAmount?.message} />} /></Grid>
            <Grid size={{ xs: 6, sm: 3 }}><Controller control={control} name="frequency" render={({ field }) => <TextField {...field} select label="Every"><MenuItem value="MONTHLY">Month</MenuItem><MenuItem value="QUARTERLY">Quarter</MenuItem><MenuItem value="YEARLY">Year</MenuItem></TextField>} /></Grid>
            <Grid size={{ xs: 6, sm: 3 }}><Controller control={control} name="dayOfMonth" render={({ field }) => <TextField label="On day" type="number" value={field.value} onChange={(e) => field.onChange(Math.min(28, Math.max(1, Number(e.target.value) || 1)))} slotProps={{ htmlInput: { min: 1, max: 28 } }} />} /></Grid>
            <Grid size={12}><Controller control={control} name="isActive" render={({ field }) => <FormControlLabel control={<Switch checked={field.value} onChange={(e) => field.onChange(e.target.checked)} />} label="Remind me each period" />} /></Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={() => setEditing(null)}>Cancel</Button>
          <Button variant="contained" type="submit" disabled={saving}>Save</Button>
        </DialogActions>
      </Dialog>
      <ConfirmDialog open={!!toDelete} title="Delete this recurring expense?" body="Reminders stop. Claims you already made are not affected." confirmLabel="Delete" tone="error" loading={deleting} onClose={() => setToDelete(null)} onConfirm={() => del(toDelete!.id).unwrap().then(() => { notify.success('Deleted'); setToDelete(null); }).catch((e) => notify.error(e))} />
    </>
  );
}

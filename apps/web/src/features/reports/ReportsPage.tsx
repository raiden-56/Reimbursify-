import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button, Card, CardActionArea, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, Grid, Skeleton, Stack, TextField, Typography } from '@mui/material';
import AddRounded from '@mui/icons-material/AddRounded';
import { CLAIM_STATUS_LABELS, type ClaimStatus } from '@reimbursify/shared';
import { EmptyState, ErrorState, PageHeader } from '@/components/common';
import { useNotify } from '@/hooks';
import { useCreateReportMutation, useReportsQuery } from '@/features/workspace/api';
import { color } from '@/theme/tokens';
import { ago, money } from '@/utils/format';

const schema = z.object({ title: z.string().trim().min(3, 'At least 3 characters').max(120), description: z.string().trim().max(500).optional() });

export default function ReportsPage() {
  const { data, isLoading, error, refetch } = useReportsQuery();
  const [open, setOpen] = useState(false);
  const [create, { isLoading: creating }] = useCreateReportMutation();
  const notify = useNotify();
  const { register, handleSubmit, reset, formState: { errors } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { title: '', description: '' } });

  return (
    <>
      <PageHeader
        title="Expense reports"
        subtitle="Group related claims — a business trip, a conference, a client project — and submit them together."
        crumbs={[{ label: 'Dashboard', to: '/app' }, { label: 'Expense reports' }]}
        actions={<Button variant="contained" startIcon={<AddRounded />} onClick={() => setOpen(true)}>New report</Button>}
      />
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isLoading ? (
        <Grid container spacing={2}>{[0, 1, 2].map((i) => <Grid key={i} size={{ xs: 12, md: 4 }}><Skeleton variant="rounded" height={150} /></Grid>)}</Grid>
      ) : !data?.length ? (
        <Card><EmptyState title="No expense reports yet" body="Create a report for a trip or project, then add claims to it from the claim form." action={<Button variant="contained" onClick={() => setOpen(true)}>Create a report</Button>} /></Card>
      ) : (
        <Grid container spacing={2}>
          {data.map((r) => (
            <Grid key={r.id} size={{ xs: 12, sm: 6, lg: 4 }}>
              <Card sx={{ height: '100%' }}>
                <CardActionArea component={RouterLink} to={`/app/reports/${r.id}`} sx={{ height: '100%' }}>
                  <CardContent>
                    <Typography variant="h6" noWrap>{r.title}</Typography>
                    <Typography variant="caption">Updated {ago(r.updatedAt)}</Typography>
                    <Typography variant="h4" className="tabular" sx={{ mt: 2 }}>{money(r.total)}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {r.claimCount} claim{r.claimCount === 1 ? '' : 's'} · {money(r.reimbursed)} reimbursed
                    </Typography>
                    <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 1.5 }}>
                      {r.draftCount > 0 && <Typography variant="caption" sx={{ color: color.accent, fontWeight: 600 }}>{r.draftCount} draft{r.draftCount > 1 ? 's' : ''} to submit</Typography>}
                      {r.statuses.filter((s) => s !== 'DRAFT').slice(0, 3).map((s) => <Typography key={s} variant="caption">· {CLAIM_STATUS_LABELS[s as ClaimStatus]}</Typography>)}
                    </Stack>
                  </CardContent>
                </CardActionArea>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="xs" fullWidth component="form" onSubmit={handleSubmit(async (v) => {
        try {
          await create(v).unwrap();
          notify.success('Report created');
          reset();
          setOpen(false);
        } catch (e) {
          notify.error(e);
        }
      })}>
        <DialogTitle>New expense report</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Title" placeholder="e.g. Mumbai client visit — December" {...register('title')} error={!!errors.title} helperText={errors.title?.message} autoFocus />
            <TextField label="Description (optional)" multiline minRows={2} {...register('description')} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="contained" type="submit" disabled={creating}>Create</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

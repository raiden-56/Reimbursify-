import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import { Box, Button, Card, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Stack, TextField, Tooltip, Typography } from '@mui/material';
import AddRounded from '@mui/icons-material/AddRounded';
import EditOutlined from '@mui/icons-material/EditOutlined';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import { EmptyState, ErrorState, PageHeader } from '@/components/common';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable } from '@/components/tables/DataTable';
import { useNotify } from '@/hooks';
import { useCreateTeamMutation, useDeleteTeamMutation, useDepartmentsQuery, useTeamsQuery, useUpdateTeamMutation, type Team } from './api';

const schema = z.object({ name: z.string().trim().min(2, 'Enter a name').max(80), departmentId: z.string() });
type Form = z.infer<typeof schema>;

function TeamDialog({ open, team, onClose }: { open: boolean; team: Team | null; onClose: () => void }) {
  const notify = useNotify();
  const { data: departments } = useDepartmentsQuery();
  const [create, c] = useCreateTeamMutation();
  const [update, u] = useUpdateTeamMutation();
  const { register, control, handleSubmit, reset, formState } = useForm<Form>({ resolver: zodResolver(schema) });
  useEffect(() => {
    if (open) reset({ name: team?.name ?? '', departmentId: team?.department?.id ?? '' });
  }, [open, team, reset]);
  const submit = handleSubmit(async (v) => {
    try {
      const body = { name: v.name, departmentId: v.departmentId || null };
      if (team) await update({ id: team.id, body }).unwrap();
      else await create(body).unwrap();
      notify.success(team ? 'Team updated' : 'Team created');
      onClose();
    } catch (e) {
      notify.error(e);
    }
  });
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <form onSubmit={submit} noValidate>
        <DialogTitle>{team ? `Edit ${team.name}` : 'New team'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField label="Team name" autoFocus {...register('name')} error={!!formState.errors.name} helperText={formState.errors.name?.message} />
            <Controller
              name="departmentId"
              control={control}
              render={({ field }) => (
                <TextField select label="Department" {...field} value={field.value ?? ''}>
                  <MenuItem value="">No department</MenuItem>
                  {departments?.map((d) => (
                    <MenuItem key={d.id} value={d.id}>
                      {d.name}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={c.isLoading || u.isLoading}>
            {team ? 'Save' : 'Create team'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export default function TeamsPage() {
  const { data, isLoading, error, refetch } = useTeamsQuery();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Team | null>(null);
  const [deleting, setDeleting] = useState<Team | null>(null);
  const [remove, { isLoading: removing }] = useDeleteTeamMutation();
  const notify = useNotify();
  const edit = (t: Team | null) => {
    setEditing(t);
    setOpen(true);
  };

  const columns = useMemo<ColumnDef<Team, unknown>[]>(
    () => [
      { id: 'name', header: 'Team', cell: ({ row }) => <Typography variant="body2" sx={{ fontWeight: 600 }}>{row.original.name}</Typography> },
      { id: 'dept', header: 'Department', cell: ({ row }) => row.original.department?.name ?? '—' },
      { id: 'members', header: 'Members', meta: { align: 'right' }, cell: ({ row }) => row.original.memberCount },
      {
        id: 'actions',
        header: '',
        meta: { align: 'right', width: 96 },
        cell: ({ row }) => (
          <Stack direction="row" spacing={0.5} justifyContent="flex-end" onClick={(e) => e.stopPropagation()}>
            <Tooltip title="Edit">
              <IconButton size="small" aria-label={`Edit ${row.original.name}`} onClick={() => edit(row.original)}>
                <EditOutlined fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Delete">
              <IconButton size="small" aria-label={`Delete ${row.original.name}`} onClick={() => setDeleting(row.original)}>
                <DeleteOutlineRounded fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        ),
      },
    ],
    [],
  );

  return (
    <Box>
      <PageHeader
        title="Teams"
        subtitle="Teams are smaller groups inside departments. Assign people to teams on the Employees page."
        crumbs={[{ label: 'Organization', to: '/app/org' }, { label: 'Teams' }]}
        actions={
          <Button variant="contained" startIcon={<AddRounded />} onClick={() => edit(null)}>
            New team
          </Button>
        }
      />
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          data={data ?? []}
          loading={isLoading}
          getRowId={(t) => t.id}
          onRowClick={edit}
          empty={<EmptyState compact title="No teams yet" body="Create a team to group people within a department." />}
          mobileCard={(t) => (
            <Card sx={{ p: 1.75 }}>
              <Typography variant="subtitle2">{t.name}</Typography>
              <Typography variant="caption">
                {t.department?.name ?? 'No department'} · {t.memberCount} members
              </Typography>
            </Card>
          )}
        />
      )}
      <TeamDialog open={open} team={editing} onClose={() => setOpen(false)} />
      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.name ?? 'team'}?`}
        body={deleting?.memberCount ? `${deleting.memberCount} members will be removed from this team. They stay in the organization.` : 'This team has no members.'}
        confirmLabel="Delete"
        tone="error"
        loading={removing}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await remove(deleting.id).unwrap();
            notify.success('Team deleted');
            setDeleting(null);
          } catch (e) {
            notify.error(e);
          }
        }}
      />
    </Box>
  );
}

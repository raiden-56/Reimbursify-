import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import { Box, Button, Card, Dialog, DialogActions, DialogContent, DialogTitle, Grid, IconButton, MenuItem, Stack, TextField, Tooltip, Typography } from '@mui/material';
import AddRounded from '@mui/icons-material/AddRounded';
import EditOutlined from '@mui/icons-material/EditOutlined';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import { EmptyState, ErrorState, PageHeader } from '@/components/common';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable } from '@/components/tables/DataTable';
import { MoneyField } from '@/components/forms/MoneyField';
import { UsageMeter } from '@/components/charts';
import { useNotify } from '@/hooks';
import { money } from '@/utils/format';
import { useAllMembers, useCreateDepartmentMutation, useDeleteDepartmentMutation, useDepartmentsQuery, useUpdateDepartmentMutation, type Department } from './api';

const schema = z.object({
  name: z.string().trim().min(2, 'Enter a name').max(80),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,12}$/, '2–12 letters or numbers'),
  costCenter: z.string().trim().max(40),
  monthlyBudget: z.number().int().nonnegative().nullable(),
  headMemberId: z.string(),
});
type Form = z.infer<typeof schema>;

export function DepartmentDialog({ open, department, onClose }: { open: boolean; department: Department | null; onClose: () => void }) {
  const notify = useNotify();
  const { data: members } = useAllMembers();
  const [create, c] = useCreateDepartmentMutation();
  const [update, u] = useUpdateDepartmentMutation();
  const { register, control, handleSubmit, reset, formState } = useForm<Form>({ resolver: zodResolver(schema) });
  useEffect(() => {
    if (open)
      reset({
        name: department?.name ?? '',
        code: department?.code ?? '',
        costCenter: department?.costCenter ?? '',
        monthlyBudget: department?.monthlyBudget ?? null,
        headMemberId: department?.headMemberId ?? '',
      });
  }, [open, department, reset]);

  const submit = handleSubmit(async (v) => {
    const body = { name: v.name, code: v.code, costCenter: v.costCenter || null, monthlyBudget: v.monthlyBudget, headMemberId: v.headMemberId || null };
    try {
      if (department) await update({ id: department.id, body }).unwrap();
      else await create(body).unwrap();
      notify.success(department ? 'Department updated' : 'Department created');
      onClose();
    } catch (e) {
      notify.error(e);
    }
  });

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <form onSubmit={submit} noValidate>
        <DialogTitle>{department ? `Edit ${department.name}` : 'New department'}</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ pt: 1 }}>
            <Grid size={{ xs: 12, sm: 8 }}>
              <TextField label="Name" autoFocus {...register('name')} error={!!formState.errors.name} helperText={formState.errors.name?.message} />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField label="Code" {...register('code')} error={!!formState.errors.code} helperText={formState.errors.code?.message ?? 'e.g. ENG'} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField label="Cost centre" {...register('costCenter')} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Controller name="monthlyBudget" control={control} render={({ field }) => <MoneyField label="Monthly budget" value={field.value} onChange={field.onChange} helperText="Optional · informational only" />} />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <Controller
                name="headMemberId"
                control={control}
                render={({ field }) => (
                  <TextField select label="Department head" {...field} value={field.value ?? ''} helperText="Approves claims that reach the department-head step of the workflow">
                    <MenuItem value="">Not set</MenuItem>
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
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={c.isLoading || u.isLoading}>
            {department ? 'Save changes' : 'Create department'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export default function DepartmentsPage() {
  const { data, isLoading, error, refetch } = useDepartmentsQuery();
  const [editing, setEditing] = useState<Department | null>(null);
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState<Department | null>(null);
  const [remove, { isLoading: removing }] = useDeleteDepartmentMutation();
  const notify = useNotify();

  const columns = useMemo<ColumnDef<Department, unknown>[]>(
    () => [
      {
        id: 'name',
        header: 'Department',
        cell: ({ row }) => (
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {row.original.name}
            </Typography>
            <Typography variant="caption">
              {row.original.code}
              {row.original.costCenter ? ` · ${row.original.costCenter}` : ''}
            </Typography>
          </Box>
        ),
      },
      { id: 'head', header: 'Head', cell: ({ row }) => row.original.headName ?? '—' },
      { id: 'people', header: 'People', meta: { align: 'right' }, cell: ({ row }) => `${row.original.memberCount} · ${row.original.teamCount} team${row.original.teamCount === 1 ? '' : 's'}` },
      {
        id: 'budget',
        header: 'Spent this month',
        meta: { width: 260 },
        cell: ({ row }) => <UsageMeter label={money(row.original.spentThisMonth)} used={row.original.spentThisMonth} limit={row.original.monthlyBudget} />,
      },
      {
        id: 'actions',
        header: '',
        meta: { align: 'right', width: 96 },
        cell: ({ row }) => (
          <Stack direction="row" spacing={0.5} justifyContent="flex-end" onClick={(e) => e.stopPropagation()}>
            <Tooltip title="Edit">
              <IconButton
                size="small"
                aria-label={`Edit ${row.original.name}`}
                onClick={() => {
                  setEditing(row.original);
                  setOpen(true);
                }}
              >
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
        title="Departments"
        subtitle="Departments group people for reporting, budgets and the department-head approval step."
        crumbs={[{ label: 'Organization', to: '/app/org' }, { label: 'Departments' }]}
        actions={
          <Button
            variant="contained"
            startIcon={<AddRounded />}
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
          >
            New department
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
          getRowId={(d) => d.id}
          onRowClick={(d) => {
            setEditing(d);
            setOpen(true);
          }}
          empty={<EmptyState compact title="No departments yet" body="Create departments to organise budgets and approvals." />}
          mobileCard={(d) => (
            <Card sx={{ p: 1.75 }}>
              <Stack direction="row" justifyContent="space-between" sx={{ mb: 1 }}>
                <Typography variant="subtitle2">{d.name}</Typography>
                <Typography variant="caption">{d.memberCount} people</Typography>
              </Stack>
              <UsageMeter label={`${money(d.spentThisMonth)} this month`} used={d.spentThisMonth} limit={d.monthlyBudget} />
            </Card>
          )}
        />
      )}
      <DepartmentDialog open={open} department={editing} onClose={() => setOpen(false)} />
      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.name ?? 'department'}?`}
        body={
          deleting && deleting.memberCount > 0
            ? `${deleting.memberCount} people still belong to this department. Move them to another department on the Employees page first.`
            : 'Past claims keep their department for reporting.'
        }
        confirmLabel="Delete"
        tone="error"
        loading={removing}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await remove(deleting.id).unwrap();
            notify.success('Department deleted');
            setDeleting(null);
          } catch (e) {
            notify.error(e);
          }
        }}
      />
    </Box>
  );
}

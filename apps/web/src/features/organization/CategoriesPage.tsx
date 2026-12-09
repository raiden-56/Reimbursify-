import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import { Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Stack, Switch, TextField, Tooltip, Typography } from '@mui/material';
import AddRounded from '@mui/icons-material/AddRounded';
import EditOutlined from '@mui/icons-material/EditOutlined';
import { EmptyState, ErrorState, PageHeader } from '@/components/common';
import { DataTable } from '@/components/tables/DataTable';
import { useNotify } from '@/hooks';
import { color } from '@/theme/tokens';
import { useAdminCategoriesQuery, useCreateCategoryMutation, useUpdateCategoryMutation, type AdminCategory } from './api';

const schema = z.object({
  name: z.string().trim().min(2, 'Enter a name').max(60),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_]{2,30}$/, 'Use 2–30 capital letters, numbers or underscores'),
  description: z.string().trim().max(200),
});
type Form = z.infer<typeof schema>;

function CategoryDialog({ open, category, onClose }: { open: boolean; category: AdminCategory | null; onClose: () => void }) {
  const notify = useNotify();
  const [create, c] = useCreateCategoryMutation();
  const [update, u] = useUpdateCategoryMutation();
  const { register, handleSubmit, reset, formState, setValue, watch } = useForm<Form>({ resolver: zodResolver(schema) });
  useEffect(() => {
    if (open) reset({ name: category?.name ?? '', code: category?.code ?? '', description: category?.description ?? '' });
  }, [open, category, reset]);
  const name = watch('name');
  useEffect(() => {
    if (!category && open && name) setValue('code', name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30), { shouldValidate: false });
  }, [name, category, open, setValue]);

  const submit = handleSubmit(async (v) => {
    try {
      if (category) await update({ id: category.id, body: { name: v.name, description: v.description || null } }).unwrap();
      else await create({ name: v.name, code: v.code, description: v.description || undefined }).unwrap();
      notify.success(category ? 'Category updated' : 'Category added');
      onClose();
    } catch (e) {
      notify.error(e);
    }
  });
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <form onSubmit={submit} noValidate>
        <DialogTitle>{category ? `Edit ${category.name}` : 'New custom category'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField label="Name" autoFocus {...register('name')} error={!!formState.errors.name} helperText={formState.errors.name?.message} />
            <TextField label="Code" {...register('code')} disabled={!!category} error={!!formState.errors.code} helperText={formState.errors.code?.message ?? (category ? 'Codes can’t change once created' : 'Used in exports and policy rules')} />
            <TextField label="Description" multiline minRows={2} {...register('description')} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={c.isLoading || u.isLoading}>
            {category ? 'Save' : 'Add category'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export default function CategoriesPage() {
  const { data, isLoading, error, refetch } = useAdminCategoriesQuery();
  const [update] = useUpdateCategoryMutation();
  const notify = useNotify();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AdminCategory | null>(null);
  const edit = (c: AdminCategory | null) => {
    setEditing(c);
    setOpen(true);
  };
  const toggle = async (c: AdminCategory, isActive: boolean) => {
    try {
      await update({ id: c.id, body: { isActive } }).unwrap();
      notify.success(isActive ? `${c.name} is available for new claims` : `${c.name} hidden from new claims`);
    } catch (e) {
      notify.error(e);
    }
  };

  const columns = useMemo<ColumnDef<AdminCategory, unknown>[]>(
    () => [
      {
        id: 'name',
        header: 'Category',
        cell: ({ row }) => (
          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {row.original.name}
              </Typography>
              {row.original.isCustom && <Chip size="small" label="Custom" sx={{ bgcolor: color.accentSoft, color: '#9C5640' }} />}
            </Stack>
            <Typography variant="caption">{row.original.description ?? row.original.code}</Typography>
          </Box>
        ),
      },
      { id: 'code', header: 'Code', cell: ({ row }) => <Typography variant="body2" sx={{ fontFamily: 'ui-monospace, Consolas, monospace', fontSize: '0.78rem' }}>{row.original.code}</Typography> },
      { id: 'claims', header: 'Claims', meta: { align: 'right' }, cell: ({ row }) => row.original.claimCount },
      {
        id: 'active',
        header: 'Available',
        meta: { align: 'center' },
        cell: ({ row }) => (
          <Box onClick={(e) => e.stopPropagation()}>
            <Switch size="small" checked={row.original.isActive} onChange={(e) => toggle(row.original, e.target.checked)} inputProps={{ 'aria-label': `${row.original.name} available` }} />
          </Box>
        ),
      },
      {
        id: 'edit',
        header: '',
        meta: { align: 'right', width: 56 },
        cell: ({ row }) => (
          <Tooltip title="Edit">
            <IconButton size="small" aria-label={`Edit ${row.original.name}`} onClick={(e) => {
              e.stopPropagation();
              edit(row.original);
            }}>
              <EditOutlined fontSize="small" />
            </IconButton>
          </Tooltip>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <Box>
      <PageHeader
        title="Expense categories"
        subtitle="Categories appear when employees create claims. Hidden categories stay on existing claims and reports."
        crumbs={[{ label: 'Organization', to: '/app/org' }, { label: 'Categories' }]}
        actions={
          <Button variant="contained" startIcon={<AddRounded />} onClick={() => edit(null)}>
            Add category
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
          getRowId={(c) => c.id}
          onRowClick={edit}
          empty={<EmptyState compact title="No categories" />}
          mobileCard={(c) => (
            <Card sx={{ p: 1.75 }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between">
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle2" noWrap>
                    {c.name}
                  </Typography>
                  <Typography variant="caption">
                    {c.code} · {c.claimCount} claims
                  </Typography>
                </Box>
                <Box onClick={(e) => e.stopPropagation()}>
                  <Switch size="small" checked={c.isActive} onChange={(e) => toggle(c, e.target.checked)} inputProps={{ 'aria-label': `${c.name} available` }} />
                </Box>
              </Stack>
            </Card>
          )}
        />
      )}
      <CategoryDialog open={open} category={editing} onClose={() => setOpen(false)} />
    </Box>
  );
}

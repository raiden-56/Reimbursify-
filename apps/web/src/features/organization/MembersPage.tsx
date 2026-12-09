import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Alert,
  Box,
  Button,
  Card,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  FormGroup,
  FormHelperText,
  Grid,
  IconButton,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import SearchRounded from '@mui/icons-material/SearchRounded';
import PersonAddAltOutlined from '@mui/icons-material/PersonAddAltOutlined';
import ContentCopyOutlined from '@mui/icons-material/ContentCopyOutlined';
import CloseRounded from '@mui/icons-material/CloseRounded';
import { ORG_ROLES, ROLE_LABELS, type OrgRole } from '@reimbursify/shared';
import { EmptyState, ErrorState, PageHeader, SectionCard, UserAvatar } from '@/components/common';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable } from '@/components/tables/DataTable';
import { MoneyField } from '@/components/forms/MoneyField';
import { useDebounced, useNotify, useSession } from '@/hooks';
import { color } from '@/theme/tokens';
import { ago, date, money } from '@/utils/format';
import {
  useAllMembers,
  useDepartmentsQuery,
  useInvitationsQuery,
  useInviteMutation,
  useMembersQuery,
  useRevokeInvitationMutation,
  useTeamsQuery,
  useUpdateMemberMutation,
  type Member,
} from './api';

const EXTRA_ROLES = ORG_ROLES.filter((r) => r !== 'EMPLOYEE');

function RoleChips({ roles }: { roles: OrgRole[] }) {
  const extra = roles.filter((r) => r !== 'EMPLOYEE');
  return (
    <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
      {extra.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          Employee
        </Typography>
      ) : (
        extra.map((r) => <Chip key={r} size="small" label={ROLE_LABELS[r]} sx={{ bgcolor: r === 'ORG_ADMIN' ? color.accentSoft : r === 'FINANCE' ? color.slateSoft : color.primarySoft, color: color.text }} />)
      )}
    </Stack>
  );
}

function RolePicker({ value, onChange, error }: { value: OrgRole[]; onChange: (r: OrgRole[]) => void; error?: string }) {
  return (
    <Box>
      <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
        Roles
      </Typography>
      <FormGroup row>
        <FormControlLabel control={<Checkbox size="small" checked disabled />} label="Employee" />
        {EXTRA_ROLES.map((r) => (
          <FormControlLabel
            key={r}
            control={<Checkbox size="small" checked={value.includes(r)} onChange={(e) => onChange(e.target.checked ? [...value, r] : value.filter((x) => x !== r))} />}
            label={ROLE_LABELS[r]}
          />
        ))}
      </FormGroup>
      {error && <FormHelperText error>{error}</FormHelperText>}
    </Box>
  );
}

/* ------------------------------ edit member ------------------------------ */

const editSchema = z.object({
  roles: z.array(z.enum(ORG_ROLES)),
  title: z.string().trim().max(80),
  employeeCode: z.string().trim().max(30),
  costCenter: z.string().trim().max(40),
  departmentId: z.string(),
  teamId: z.string(),
  managerId: z.string(),
  approvalLimit: z.number().int().positive().nullable(),
});
type EditForm = z.infer<typeof editSchema>;

function EditMemberDialog({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const { org } = useSession();
  const notify = useNotify();
  const { data: departments } = useDepartmentsQuery();
  const { data: teams } = useTeamsQuery();
  const { data: all } = useAllMembers();
  const [update, { isLoading }] = useUpdateMemberMutation();
  const [confirmStatus, setConfirmStatus] = useState(false);
  const isSelf = member?.id === org?.memberId;
  const { control, register, handleSubmit, reset, watch } = useForm<EditForm>({ resolver: zodResolver(editSchema) });

  useEffect(() => {
    if (member)
      reset({
        roles: member.roles,
        title: member.title ?? '',
        employeeCode: member.employeeCode ?? '',
        costCenter: member.costCenter ?? '',
        departmentId: member.department?.id ?? '',
        teamId: member.team?.id ?? '',
        managerId: member.managerId ?? '',
        approvalLimit: member.approvalLimit,
      });
  }, [member, reset]);

  const roles = watch('roles') ?? [];
  const departmentId = watch('departmentId');

  const save = handleSubmit(async (v) => {
    if (!member) return;
    try {
      await update({
        id: member.id,
        body: {
          roles: Array.from(new Set<OrgRole>(['EMPLOYEE', ...v.roles])),
          title: v.title || null,
          employeeCode: v.employeeCode || null,
          costCenter: v.costCenter || null,
          departmentId: v.departmentId || null,
          teamId: v.teamId || null,
          managerId: v.managerId || null,
          approvalLimit: v.approvalLimit,
        },
      }).unwrap();
      notify.success(`${member.user.name} updated`);
      onClose();
    } catch (e) {
      notify.error(e);
    }
  });

  const toggleStatus = async () => {
    if (!member) return;
    try {
      await update({ id: member.id, body: { status: member.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED' } }).unwrap();
      notify.success(member.status === 'SUSPENDED' ? `${member.user.name} reactivated` : `${member.user.name} suspended`);
      setConfirmStatus(false);
      onClose();
    } catch (e) {
      notify.error(e);
    }
  };

  const filteredTeams = (teams ?? []).filter((t) => !departmentId || !t.department || t.department.id === departmentId);

  return (
    <>
      <Dialog open={!!member} onClose={onClose} maxWidth="sm" fullWidth>
        {member && (
          <form onSubmit={save} noValidate>
            <DialogTitle>
              <Stack direction="row" spacing={1.5} alignItems="center">
                <UserAvatar name={member.user.name} size={36} />
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="h6" noWrap>
                    {member.user.name}
                  </Typography>
                  <Typography variant="caption" noWrap component="div">
                    {member.user.email}
                  </Typography>
                </Box>
              </Stack>
            </DialogTitle>
            <DialogContent>
              <Stack spacing={2} sx={{ pt: 1 }}>
                <Controller name="roles" control={control} render={({ field }) => <RolePicker value={field.value ?? []} onChange={field.onChange} />} />
                {isSelf && !roles.includes('ORG_ADMIN') && <Alert severity="warning">You can’t remove your own admin access.</Alert>}
                <Grid container spacing={2}>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField label="Job title" {...register('title')} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField label="Employee code" {...register('employeeCode')} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Controller
                      name="departmentId"
                      control={control}
                      render={({ field }) => (
                        <TextField select label="Department" {...field} value={field.value ?? ''}>
                          <MenuItem value="">None</MenuItem>
                          {departments?.map((d) => (
                            <MenuItem key={d.id} value={d.id}>
                              {d.name}
                            </MenuItem>
                          ))}
                        </TextField>
                      )}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Controller
                      name="teamId"
                      control={control}
                      render={({ field }) => (
                        <TextField select label="Team" {...field} value={field.value ?? ''}>
                          <MenuItem value="">None</MenuItem>
                          {filteredTeams.map((t) => (
                            <MenuItem key={t.id} value={t.id}>
                              {t.name}
                            </MenuItem>
                          ))}
                        </TextField>
                      )}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Controller
                      name="managerId"
                      control={control}
                      render={({ field }) => (
                        <TextField select label="Reports to" {...field} value={field.value ?? ''} helperText="Claims route to this person first">
                          <MenuItem value="">No manager</MenuItem>
                          {all?.items
                            .filter((m) => m.id !== member.id)
                            .map((m) => (
                              <MenuItem key={m.id} value={m.id}>
                                {m.user.name}
                                {m.title ? ` · ${m.title}` : ''}
                              </MenuItem>
                            ))}
                        </TextField>
                      )}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField label="Cost centre" {...register('costCenter')} />
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <Controller
                      name="approvalLimit"
                      control={control}
                      render={({ field }) => (
                        <MoneyField
                          label="Approval limit (optional)"
                          value={field.value}
                          onChange={(v) => field.onChange(v && v > 0 ? v : null)}
                          helperText="Claims above this amount are escalated to this person's own manager after they approve."
                        />
                      )}
                    />
                  </Grid>
                </Grid>
              </Stack>
            </DialogContent>
            <DialogActions sx={{ justifyContent: 'space-between' }}>
              <Button color={member.status === 'SUSPENDED' ? 'primary' : 'error'} onClick={() => setConfirmStatus(true)} disabled={isSelf}>
                {member.status === 'SUSPENDED' ? 'Reactivate' : 'Suspend access'}
              </Button>
              <Stack direction="row" spacing={1}>
                <Button variant="outlined" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" variant="contained" disabled={isLoading || (isSelf && !roles.includes('ORG_ADMIN'))}>
                  {isLoading ? 'Saving…' : 'Save changes'}
                </Button>
              </Stack>
            </DialogActions>
          </form>
        )}
      </Dialog>
      <ConfirmDialog
        open={confirmStatus}
        title={member?.status === 'SUSPENDED' ? 'Reactivate this member?' : 'Suspend this member?'}
        body={
          member?.status === 'SUSPENDED'
            ? `${member?.user.name} will be able to sign in and submit claims again.`
            : `${member?.user.name} will lose access to this organization immediately. Their claims and history are kept.`
        }
        confirmLabel={member?.status === 'SUSPENDED' ? 'Reactivate' : 'Suspend'}
        tone={member?.status === 'SUSPENDED' ? 'primary' : 'error'}
        loading={isLoading}
        onConfirm={toggleStatus}
        onClose={() => setConfirmStatus(false)}
      />
    </>
  );
}

/* ------------------------------ invite ------------------------------ */

const inviteFormSchema = z.object({
  email: z.string().trim().email('Enter a valid email'),
  name: z.string().trim().max(80),
  roles: z.array(z.enum(ORG_ROLES)),
  departmentId: z.string(),
  managerId: z.string(),
});
type InviteForm = z.infer<typeof inviteFormSchema>;

function InviteDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const notify = useNotify();
  const { data: departments } = useDepartmentsQuery();
  const { data: all } = useAllMembers();
  const [invite, { isLoading }] = useInviteMutation();
  const [link, setLink] = useState<string | null>(null);
  const { control, register, handleSubmit, reset, formState } = useForm<InviteForm>({
    resolver: zodResolver(inviteFormSchema),
    defaultValues: { email: '', name: '', roles: [], departmentId: '', managerId: '' },
  });

  const close = () => {
    reset();
    setLink(null);
    onClose();
  };

  const submit = handleSubmit(async (v) => {
    try {
      const r = await invite({
        email: v.email,
        name: v.name || undefined,
        roles: Array.from(new Set<OrgRole>(['EMPLOYEE', ...v.roles])),
        departmentId: v.departmentId || null,
        managerId: v.managerId || null,
      }).unwrap();
      notify.success(`Invitation sent to ${v.email}`);
      if (r.devInviteLink) setLink(r.devInviteLink);
      else close();
    } catch (e) {
      notify.error(e);
    }
  });

  return (
    <Dialog open={open} onClose={close} maxWidth="sm" fullWidth>
      <DialogTitle>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          Invite an employee
          <IconButton onClick={close} aria-label="Close" size="small">
            <CloseRounded fontSize="small" />
          </IconButton>
        </Stack>
      </DialogTitle>
      {link ? (
        <>
          <DialogContent>
            <Alert severity="info" sx={{ mb: 2 }}>
              Development mode: email delivery is logged; share this link.
            </Alert>
            <TextField
              value={link}
              label="Invitation link"
              slotProps={{
                input: {
                  readOnly: true,
                  endAdornment: (
                    <InputAdornment position="end">
                      <Tooltip title="Copy link">
                        <IconButton
                          onClick={() => {
                            void navigator.clipboard.writeText(link).then(() => notify.success('Link copied'));
                          }}
                          aria-label="Copy invitation link"
                        >
                          <ContentCopyOutlined fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </InputAdornment>
                  ),
                },
              }}
            />
            <Typography variant="caption" component="div" sx={{ mt: 1 }}>
              The link expires in 7 days.
            </Typography>
          </DialogContent>
          <DialogActions>
            <Button
              variant="outlined"
              onClick={() => {
                reset();
                setLink(null);
              }}
            >
              Invite someone else
            </Button>
            <Button variant="contained" onClick={close}>
              Done
            </Button>
          </DialogActions>
        </>
      ) : (
        <form onSubmit={submit} noValidate>
          <DialogContent>
            <Grid container spacing={2} sx={{ pt: 1 }}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="Work email" type="email" autoFocus {...register('email')} error={!!formState.errors.email} helperText={formState.errors.email?.message} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="Name (optional)" {...register('name')} />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <Controller name="roles" control={control} render={({ field }) => <RolePicker value={field.value} onChange={field.onChange} />} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Controller
                  name="departmentId"
                  control={control}
                  render={({ field }) => (
                    <TextField select label="Department" {...field}>
                      <MenuItem value="">None</MenuItem>
                      {departments?.map((d) => (
                        <MenuItem key={d.id} value={d.id}>
                          {d.name}
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Controller
                  name="managerId"
                  control={control}
                  render={({ field }) => (
                    <TextField select label="Reports to" {...field}>
                      <MenuItem value="">No manager</MenuItem>
                      {all?.items.map((m) => (
                        <MenuItem key={m.id} value={m.id}>
                          {m.user.name}
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions>
            <Button variant="outlined" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" variant="contained" disabled={isLoading}>
              {isLoading ? 'Sending…' : 'Send invitation'}
            </Button>
          </DialogActions>
        </form>
      )}
    </Dialog>
  );
}

function PendingInvitations() {
  const { data, isLoading } = useInvitationsQuery();
  const [revoke, { isLoading: revoking }] = useRevokeInvitationMutation();
  const [target, setTarget] = useState<{ id: string; email: string } | null>(null);
  const notify = useNotify();
  if (isLoading || !data?.length) return null;
  return (
    <SectionCard title="Pending invitations" subtitle={`${data.length} awaiting acceptance`} sx={{ mb: 2 }}>
      <Stack divider={<Box sx={{ borderTop: `1px solid ${color.border}` }} />}>
        {data.map((i) => (
          <Stack key={i.id} direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} spacing={1} sx={{ py: 1.25 }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                {i.name ? `${i.name} · ` : ''}
                {i.email}
              </Typography>
              <Typography variant="caption">
                Invited {ago(i.createdAt)} · {i.expired ? 'expired' : `expires ${date(i.expiresAt)}`}
              </Typography>
            </Box>
            <RoleChips roles={i.roles} />
            <Button size="small" color="error" onClick={() => setTarget({ id: i.id, email: i.email })}>
              Revoke
            </Button>
          </Stack>
        ))}
      </Stack>
      <ConfirmDialog
        open={!!target}
        title="Revoke this invitation?"
        body={`The link sent to ${target?.email} will stop working.`}
        confirmLabel="Revoke"
        tone="error"
        loading={revoking}
        onClose={() => setTarget(null)}
        onConfirm={async () => {
          if (!target) return;
          try {
            await revoke(target.id).unwrap();
            notify.success('Invitation revoked');
            setTarget(null);
          } catch (e) {
            notify.error(e);
          }
        }}
      />
    </SectionCard>
  );
}

/* ------------------------------ page ------------------------------ */

export default function MembersPage() {
  const [q, setQ] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [editing, setEditing] = useState<Member | null>(null);
  const [inviting, setInviting] = useState(false);
  const dq = useDebounced(q);
  const { data: departments } = useDepartmentsQuery();
  const { data, isFetching, error, refetch } = useMembersQuery({ page, pageSize, q: dq, departmentId, role, status });

  useEffect(() => setPage(1), [dq, departmentId, role, status]);

  const columns = useMemo<ColumnDef<Member, unknown>[]>(
    () => [
      {
        id: 'name',
        header: 'Name',
        cell: ({ row }) => (
          <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0 }}>
            <UserAvatar name={row.original.user.name} size={30} />
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                {row.original.user.name}
              </Typography>
              <Typography variant="caption" noWrap component="div">
                {row.original.user.email}
              </Typography>
            </Box>
          </Stack>
        ),
      },
      { id: 'title', header: 'Title', cell: ({ row }) => row.original.title ?? '—' },
      { id: 'dept', header: 'Department', cell: ({ row }) => row.original.department?.name ?? '—' },
      { id: 'manager', header: 'Reports to', cell: ({ row }) => row.original.managerName ?? '—' },
      { id: 'roles', header: 'Roles', cell: ({ row }) => <RoleChips roles={row.original.roles} /> },
      { id: 'limit', header: 'Approval limit', meta: { align: 'right' }, cell: ({ row }) => (row.original.approvalLimit ? money(row.original.approvalLimit) : '—') },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) =>
          row.original.status === 'SUSPENDED' ? (
            <Chip size="small" label="Suspended" sx={{ bgcolor: color.errorSoft, color: '#A2453D' }} />
          ) : (
            <Typography variant="caption">{row.original.user.lastLoginAt ? `Active ${ago(row.original.user.lastLoginAt)}` : 'Never signed in'}</Typography>
          ),
      },
    ],
    [],
  );

  return (
    <Box>
      <PageHeader
        title="Employees"
        subtitle="Invite people, assign roles and set who approves their claims."
        crumbs={[{ label: 'Organization', to: '/app/org' }, { label: 'Employees' }]}
        actions={
          <Button variant="contained" startIcon={<PersonAddAltOutlined />} onClick={() => setInviting(true)}>
            Invite employee
          </Button>
        }
      />
      <PendingInvitations />
      <Card sx={{ p: 1.5, mb: 2 }}>
        <Grid container spacing={1.5}>
          <Grid size={{ xs: 12, md: 4 }}>
            <TextField
              placeholder="Search name, email or code"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> } }}
              inputProps={{ 'aria-label': 'Search employees' }}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 4, md: 3 }}>
            <TextField select label="Department" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
              <MenuItem value="">All departments</MenuItem>
              {departments?.map((d) => (
                <MenuItem key={d.id} value={d.id}>
                  {d.name}
                </MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid size={{ xs: 6, sm: 4, md: 2.5 }}>
            <TextField select label="Role" value={role} onChange={(e) => setRole(e.target.value)}>
              <MenuItem value="">All roles</MenuItem>
              {ORG_ROLES.map((r) => (
                <MenuItem key={r} value={r}>
                  {ROLE_LABELS[r]}
                </MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid size={{ xs: 6, sm: 4, md: 2.5 }}>
            <TextField select label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <MenuItem value="">Any status</MenuItem>
              <MenuItem value="ACTIVE">Active</MenuItem>
              <MenuItem value="SUSPENDED">Suspended</MenuItem>
            </TextField>
          </Grid>
        </Grid>
      </Card>
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          data={data?.items ?? []}
          loading={isFetching && !data}
          total={data?.total}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(s) => {
            setPageSize(s);
            setPage(1);
          }}
          onRowClick={setEditing}
          getRowId={(m) => m.id}
          empty={<EmptyState compact title="No employees match these filters" body="Try clearing a filter or invite someone new." />}
          mobileCard={(m) => (
            <Card sx={{ p: 1.75 }}>
              <Stack direction="row" spacing={1.25} alignItems="center">
                <UserAvatar name={m.user.name} size={36} />
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography variant="subtitle2" noWrap>
                    {m.user.name}
                  </Typography>
                  <Typography variant="caption" noWrap component="div">
                    {[m.title, m.department?.name].filter(Boolean).join(' · ') || m.user.email}
                  </Typography>
                </Box>
                {m.status === 'SUSPENDED' && <Chip size="small" label="Suspended" sx={{ bgcolor: color.errorSoft, color: '#A2453D' }} />}
              </Stack>
              <Box sx={{ mt: 1 }}>
                <RoleChips roles={m.roles} />
              </Box>
            </Card>
          )}
        />
      )}
      <EditMemberDialog member={editing} onClose={() => setEditing(null)} />
      <InviteDialog open={inviting} onClose={() => setInviting(false)} />
    </Box>
  );
}

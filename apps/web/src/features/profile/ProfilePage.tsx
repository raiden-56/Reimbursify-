import { useEffect } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Alert, Box, Button, Card, CardContent, Chip, Grid, Stack, TextField, Typography } from '@mui/material';
import { indianMobileSchema, ROLE_LABELS } from '@reimbursify/shared';
import { KeyValue, PageHeader, PageLoader, SectionCard, UserAvatar } from '@/components/common';
import { useNotify, useSession } from '@/hooks';
import { useUpdateProfileMutation } from '@/features/workspace/api';
import { useResendVerificationMutation } from '@/features/auth/api';
import { date, money } from '@/utils/format';

const schema = z.object({ name: z.string().trim().min(2, 'Enter your full name').max(80), phone: indianMobileSchema.or(z.literal('')) });

export default function ProfilePage() {
  const { me, org, isLoading } = useSession();
  const [update, { isLoading: saving }] = useUpdateProfileMutation();
  const [resend, { isLoading: resending, data: resent }] = useResendVerificationMutation();
  const notify = useNotify();
  const { control, handleSubmit, reset, formState: { errors, isDirty } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { name: '', phone: '' } });
  useEffect(() => {
    if (me) reset({ name: me.user.name, phone: me.user.phone ?? '' });
  }, [me, reset]);
  if (isLoading || !me) return <PageLoader />;

  return (
    <>
      <PageHeader title="Profile" crumbs={[{ label: 'Dashboard', to: '/app' }, { label: 'Profile' }]} />
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 7 }}>
          <Card>
            <CardContent>
              <Stack direction="row" spacing={2} alignItems="center" sx={{ mb: 3 }}>
                <UserAvatar name={me.user.name} size={56} />
                <Box>
                  <Typography variant="h5">{me.user.name}</Typography>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Typography variant="body2" color="text.secondary">{me.user.email}</Typography>
                    <Chip size="small" label={me.user.emailVerified ? 'Verified' : 'Not verified'} color={me.user.emailVerified ? 'success' : 'warning'} variant="outlined" />
                  </Stack>
                </Box>
              </Stack>
              {!me.user.emailVerified && (
                <Alert severity="warning" sx={{ mb: 2 }} action={<Button color="inherit" size="small" disabled={resending} onClick={() => resend().unwrap().then(() => notify.success('Verification email sent')).catch((e) => notify.error(e))}>Resend</Button>}>
                  Verify your email to receive notifications.
                  {resent?.devVerificationLink && (
                    <Typography variant="body2" sx={{ mt: 0.5 }}>
                      Development mode — emails are logged, not sent: <a href={resent.devVerificationLink}>open verification link</a>
                    </Typography>
                  )}
                </Alert>
              )}
              <Stack component="form" spacing={2} onSubmit={handleSubmit(async (v) => {
                try {
                  await update(v).unwrap();
                  notify.success('Profile updated');
                } catch (e) {
                  notify.error(e);
                }
              })}>
                <Controller control={control} name="name" render={({ field }) => <TextField {...field} label="Full name" error={!!errors.name} helperText={errors.name?.message} />} />
                <Controller control={control} name="phone" render={({ field }) => <TextField {...field} label="Mobile number" placeholder="+91 98XXX XXXXX" error={!!errors.phone} helperText={errors.phone?.message ?? 'Used only by your finance team if a payment needs follow-up'} />} />
                <Box>
                  <Button type="submit" variant="contained" disabled={!isDirty || saving}>Save changes</Button>
                </Box>
              </Stack>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 12, md: 5 }}>
          <Stack spacing={2.5}>
            {org && (
              <SectionCard title={org.name} subtitle="Your role in this organization">
                <Grid container spacing={2}>
                  <Grid size={6}><KeyValue label="Title" value={org.title} /></Grid>
                  <Grid size={6}><KeyValue label="Employee code" value={org.employeeCode} /></Grid>
                  <Grid size={6}><KeyValue label="Department" value={org.department?.name} /></Grid>
                  <Grid size={6}><KeyValue label="Reports to" value={org.managerName} /></Grid>
                  <Grid size={6}><KeyValue label="Cost centre" value={org.costCenter} /></Grid>
                  {org.approvalLimit && <Grid size={6}><KeyValue label="Approval limit" value={money(org.approvalLimit)} /></Grid>}
                  <Grid size={12}>
                    <Typography variant="caption">Roles</Typography>
                    <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 0.5 }}>
                      {org.roles.map((r) => <Chip key={r} size="small" label={ROLE_LABELS[r]} />)}
                    </Stack>
                  </Grid>
                </Grid>
                <Typography variant="caption" component="p" sx={{ mt: 2 }}>To change your department, manager or roles, contact your organization admin.</Typography>
              </SectionCard>
            )}
            <SectionCard title="Reimbursement account" action={<Button size="small" component={RouterLink} to="/app/settings#bank">Manage</Button>}>
              {me.user.bank?.accountLast4 ? (
                <Typography variant="body2">
                  {me.user.bank.accountHolder} · account ending {me.user.bank.accountLast4} · {me.user.bank.ifsc}
                  {me.user.bank.upiId ? ` · UPI ${me.user.bank.upiId}` : ''}
                </Typography>
              ) : (
                <Typography variant="body2" color="text.secondary">Add your bank account so finance can pay you.</Typography>
              )}
            </SectionCard>
            <Typography variant="caption">Member since {date(me.user.createdAt)}</Typography>
          </Stack>
        </Grid>
      </Grid>
    </>
  );
}

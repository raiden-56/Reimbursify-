import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Alert, Box, Button, Card, CardContent, Grid, Skeleton, Stack, Switch, Tab, Tabs, TextField, Typography } from '@mui/material';
import { bankDetailsSchema, passwordSchema } from '@reimbursify/shared';
import { PageHeader } from '@/components/common';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useNotify, useSession } from '@/hooks';
import { useDeleteAccountMutation, useNotificationPrefsQuery, useSaveNotificationPrefsMutation, useUpdateBankMutation, type NotificationPref } from '@/features/workspace/api';
import { useChangePasswordMutation } from '@/features/auth/api';
import { useAppDispatch } from '@/store';
import { loggedOut } from '@/store/authSlice';
import { api } from '@/services/api';
import { downloadFile } from '@/utils/files';
import { color } from '@/theme/tokens';

function NotificationSettings() {
  const { data, isLoading } = useNotificationPrefsQuery();
  const [save, { isLoading: saving }] = useSaveNotificationPrefsMutation();
  const [prefs, setPrefs] = useState<NotificationPref[]>([]);
  const notify = useNotify();
  useEffect(() => {
    if (data) setPrefs(data);
  }, [data]);
  if (isLoading) return <Skeleton variant="rounded" height={320} />;
  const toggle = (type: string, key: 'inApp' | 'email') => setPrefs((p) => p.map((x) => (x.type === type ? { ...x, [key]: !x[key] } : x)));
  return (
    <Card>
      <CardContent>
        <Typography variant="h6">Notifications</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Choose how you hear about each kind of update.</Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 72px 72px', alignItems: 'center', rowGap: 0.5 }}>
          <Typography variant="caption">Update</Typography>
          <Typography variant="caption" align="center">In app</Typography>
          <Typography variant="caption" align="center">Email</Typography>
          {prefs.map((p) => (
            <Box key={p.type} sx={{ display: 'contents' }}>
              <Typography variant="body2" sx={{ py: 0.75, borderTop: `1px solid ${color.border}` }}>{p.label}</Typography>
              <Box sx={{ textAlign: 'center', borderTop: `1px solid ${color.border}` }}><Switch size="small" checked={p.inApp} onChange={() => toggle(p.type, 'inApp')} inputProps={{ 'aria-label': `${p.label} in app` }} /></Box>
              <Box sx={{ textAlign: 'center', borderTop: `1px solid ${color.border}` }}><Switch size="small" checked={p.email} onChange={() => toggle(p.type, 'email')} inputProps={{ 'aria-label': `${p.label} by email` }} /></Box>
            </Box>
          ))}
        </Box>
        <Button variant="contained" sx={{ mt: 2 }} disabled={saving} onClick={() => save(prefs).unwrap().then(() => notify.success('Preferences saved')).catch((e) => notify.error(e))}>Save preferences</Button>
      </CardContent>
    </Card>
  );
}

function BankSettings() {
  const { me } = useSession();
  const [save, { isLoading }] = useUpdateBankMutation();
  const notify = useNotify();
  const { control, handleSubmit, reset, formState: { errors } } = useForm<z.infer<typeof bankDetailsSchema>>({ resolver: zodResolver(bankDetailsSchema), defaultValues: { accountHolder: me?.user.bank?.accountHolder ?? me?.user.name ?? '', accountNumber: '', ifsc: me?.user.bank?.ifsc ?? '', upiId: me?.user.bank?.upiId ?? '' } });
  return (
    <Card>
      <CardContent>
        <Typography variant="h6">Bank account for reimbursements</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {me?.user.bank?.accountLast4 ? `Currently: account ending ${me.user.bank.accountLast4} (${me.user.bank.ifsc}). Enter new details to replace it.` : 'Finance uses this to pay you by NEFT, IMPS or UPI.'} Your account number is encrypted and only the last four digits are shown to finance.
        </Typography>
        <Grid container spacing={2} component="form" onSubmit={handleSubmit(async (v) => {
          try {
            await save(v).unwrap();
            notify.success('Bank details saved');
            reset({ ...v, accountNumber: '' });
          } catch (e) {
            notify.error(e);
          }
        })}>
          <Grid size={{ xs: 12, sm: 6 }}><Controller control={control} name="accountHolder" render={({ field }) => <TextField {...field} label="Account holder name" error={!!errors.accountHolder} helperText={errors.accountHolder?.message} />} /></Grid>
          <Grid size={{ xs: 12, sm: 6 }}><Controller control={control} name="accountNumber" render={({ field }) => <TextField {...field} label="Account number" inputMode="numeric" autoComplete="off" error={!!errors.accountNumber} helperText={errors.accountNumber?.message} />} /></Grid>
          <Grid size={{ xs: 12, sm: 6 }}><Controller control={control} name="ifsc" render={({ field }) => <TextField {...field} onChange={(e) => field.onChange(e.target.value.toUpperCase())} label="IFSC" error={!!errors.ifsc} helperText={errors.ifsc?.message} />} /></Grid>
          <Grid size={{ xs: 12, sm: 6 }}><Controller control={control} name="upiId" render={({ field }) => <TextField {...field} label="UPI ID (optional)" placeholder="name@bank" error={!!errors.upiId} helperText={errors.upiId?.message} />} /></Grid>
          <Grid size={12}><Button type="submit" variant="contained" disabled={isLoading}>Save bank details</Button></Grid>
        </Grid>
      </CardContent>
    </Card>
  );
}

const pwSchema = z.object({ currentPassword: z.string().min(1, 'Enter your current password'), newPassword: passwordSchema, confirm: z.string() }).refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'Passwords don’t match' });

function SecuritySettings() {
  const [change, { isLoading }] = useChangePasswordMutation();
  const notify = useNotify();
  const { control, handleSubmit, reset, formState: { errors } } = useForm<z.infer<typeof pwSchema>>({ resolver: zodResolver(pwSchema), defaultValues: { currentPassword: '', newPassword: '', confirm: '' } });
  return (
    <Card>
      <CardContent>
        <Typography variant="h6" sx={{ mb: 2 }}>Change password</Typography>
        <Stack spacing={2} component="form" sx={{ maxWidth: 420 }} onSubmit={handleSubmit(async (v) => {
          try {
            await change({ currentPassword: v.currentPassword, newPassword: v.newPassword }).unwrap();
            notify.success('Password changed');
            reset();
          } catch (e) {
            notify.error(e);
          }
        })}>
          <Controller control={control} name="currentPassword" render={({ field }) => <TextField {...field} type="password" label="Current password" autoComplete="current-password" error={!!errors.currentPassword} helperText={errors.currentPassword?.message} />} />
          <Controller control={control} name="newPassword" render={({ field }) => <TextField {...field} type="password" label="New password" autoComplete="new-password" error={!!errors.newPassword} helperText={errors.newPassword?.message ?? 'At least 10 characters with a letter and a number'} />} />
          <Controller control={control} name="confirm" render={({ field }) => <TextField {...field} type="password" label="Confirm new password" autoComplete="new-password" error={!!errors.confirm} helperText={errors.confirm?.message} />} />
          <Box><Button type="submit" variant="contained" disabled={isLoading}>Update password</Button></Box>
        </Stack>
      </CardContent>
    </Card>
  );
}

function DataSettings() {
  const [del, { isLoading }] = useDeleteAccountMutation();
  const [confirm, setConfirm] = useState(false);
  const notify = useNotify();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  return (
    <Stack spacing={2.5}>
      <Card>
        <CardContent>
          <Typography variant="h6">Download your data</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>A JSON file with your profile, claims, receipt index and notifications.</Typography>
          <Button variant="outlined" onClick={() => downloadFile('/api/me/export', 'my-data.json').catch((e: Error) => notify.error(e.message))}>Download my data</Button>
        </CardContent>
      </Card>
      <Card sx={{ borderColor: color.errorSoft }}>
        <CardContent>
          <Typography variant="h6">Delete account</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Deactivates your sign-in and removes your bank details and phone number. Submitted claims are kept by your organization for its record-retention period, as required for audits.
          </Typography>
          <Button variant="outlined" color="error" onClick={() => setConfirm(true)}>Delete my account</Button>
        </CardContent>
      </Card>
      <ConfirmDialog
        open={confirm}
        title="Delete your account?"
        body={<Alert severity="error">You’ll be signed out immediately and won’t be able to sign in again. This can’t be undone from the app.</Alert>}
        confirmLabel="Delete account"
        tone="error"
        loading={isLoading}
        onClose={() => setConfirm(false)}
        onConfirm={async () => {
          try {
            await del().unwrap();
            dispatch(loggedOut());
            dispatch(api.util.resetApiState());
            navigate('/');
          } catch (e) {
            notify.error(e);
          }
        }}
      />
    </Stack>
  );
}

const TABS = ['notifications', 'bank', 'security', 'data'] as const;

export default function SettingsPage() {
  const { hash } = useLocation();
  const [tab, setTab] = useState<(typeof TABS)[number]>(TABS.includes(hash.slice(1) as never) ? (hash.slice(1) as (typeof TABS)[number]) : 'notifications');
  return (
    <>
      <PageHeader title="Settings" crumbs={[{ label: 'Dashboard', to: '/app' }, { label: 'Settings' }]} />
      <Tabs value={tab} onChange={(_e, v) => { setTab(v); window.history.replaceState(null, '', `#${v}`); }} sx={{ mb: 2.5, borderBottom: 1, borderColor: 'divider' }} variant="scrollable" allowScrollButtonsMobile>
        <Tab value="notifications" label="Notifications" />
        <Tab value="bank" label="Bank account" />
        <Tab value="security" label="Security" />
        <Tab value="data" label="Your data" />
      </Tabs>
      <Box sx={{ maxWidth: 820 }}>
        {tab === 'notifications' && <NotificationSettings />}
        {tab === 'bank' && <BankSettings />}
        {tab === 'security' && <SecuritySettings />}
        {tab === 'data' && <DataSettings />}
      </Box>
    </>
  );
}

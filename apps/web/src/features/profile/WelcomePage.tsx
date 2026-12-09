import { Navigate, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Box, Button, Card, CardContent, Stack, TextField, Typography } from '@mui/material';
import { PageLoader } from '@/components/common';
import { useNotify, useSession } from '@/hooks';
import { useCreateOrganizationMutation } from '@/features/auth/api';
import { useAppDispatch } from '@/store';
import { tokenReceived } from '@/store/authSlice';
import { api } from '@/services/api';

const schema = z.object({ name: z.string().trim().min(2, 'Enter a name').max(120) });

/** Shown to signed-in users who don't belong to an organization yet. */
export default function WelcomePage() {
  const { me, isLoading, isPlatformAdmin } = useSession();
  const [create, { isLoading: creating }] = useCreateOrganizationMutation();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const notify = useNotify();
  const { register, handleSubmit, formState: { errors } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  if (isLoading || !me) return <PageLoader />;
  if (me.activeOrg) return <Navigate to="/app" replace />;
  return (
    <Box sx={{ maxWidth: 560, mx: 'auto', mt: { xs: 2, md: 6 } }}>
      <Typography variant="h3">Welcome, {me.user.name.split(' ')[0]}</Typography>
      <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
        You’re not part of an organization yet. If your company uses Reimbursify, ask your admin for an invitation link. Or set up a workspace for yourself or your team.
      </Typography>
      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 2 }}>Create a workspace</Typography>
          <Stack component="form" spacing={2} onSubmit={handleSubmit(async (v) => {
            try {
              const r = await create(v).unwrap();
              dispatch(tokenReceived(r.accessToken));
              dispatch(api.util.resetApiState());
              notify.success('Workspace created with a starter policy you can edit');
              navigate('/app');
            } catch (e) {
              notify.error(e);
            }
          })}>
            <TextField label="Organization or team name" {...register('name')} error={!!errors.name} helperText={errors.name?.message ?? 'You’ll be its admin. A default policy and categories are added for you.'} />
            <Box><Button type="submit" variant="contained" disabled={creating}>Create workspace</Button></Box>
          </Stack>
        </CardContent>
      </Card>
      {isPlatformAdmin && (
        <Button sx={{ mt: 2 }} onClick={() => navigate('/app/platform')}>Go to the platform console</Button>
      )}
    </Box>
  );
}

import { Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Button, Card, Grid, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import CheckRounded from '@mui/icons-material/CheckRounded';
import { ORG_ROLES, PERMISSIONS, ROLE_LABELS, ROLE_PERMISSIONS, type OrgRole, type Permission } from '@reimbursify/shared';
import { ErrorState, LoadingRows, PageHeader, SectionCard } from '@/components/common';
import { color } from '@/theme/tokens';
import { useMembersQuery } from './api';

const PERMISSION_INFO: Record<Permission, { label: string; description: string }> = {
  'claims:own': { label: 'Own claims', description: 'Create, submit and track their own reimbursement claims.' },
  'receipts:own': { label: 'Receipt vault', description: 'Upload receipts and manage their own receipt vault.' },
  'approvals:act': { label: 'Approve claims', description: 'Approve, partially approve, reject or request information on claims routed to them.' },
  'team:view': { label: 'Team visibility', description: 'See claims and analytics for people in their reporting line.' },
  'finance:process': { label: 'Process payments', description: 'Verify approved claims, record payments with UTR references and reconcile.' },
  'finance:reports': { label: 'Financial reports', description: 'Export organization-wide claim, department and reconciliation reports.' },
  'org:manage': { label: 'Manage organization', description: 'Invite people, edit departments, teams, workflows, budgets and settings.' },
  'policies:manage': { label: 'Manage policies', description: 'Define reimbursement rules, limits and expense categories.' },
  'audit:view': { label: 'Audit log', description: 'View and export the audit trail of important actions.' },
};

const ROLE_SUMMARY: Record<OrgRole, string> = {
  EMPLOYEE: 'Everyone in the organization. Submits and tracks their own claims.',
  MANAGER: 'Approves claims from their reporting line and can delegate while away.',
  FINANCE: 'Verifies approved claims, records payouts and reconciles payments.',
  ORG_ADMIN: 'Configures the organization, policies and approval workflow.',
};

export default function RolesPage() {
  const { data, isLoading, error, refetch } = useMembersQuery({ pageSize: 100 });
  const counts = Object.fromEntries(ORG_ROLES.map((r) => [r, data?.items.filter((m) => m.roles.includes(r) && m.status === 'ACTIVE').length ?? 0])) as Record<OrgRole, number>;

  return (
    <Box>
      <PageHeader
        title="Roles and permissions"
        subtitle="Each role grants a fixed set of permissions. The API enforces them on every request."
        crumbs={[{ label: 'Organization', to: '/app/org' }, { label: 'Roles and permissions' }]}
        actions={
          <Button variant="outlined" component={RouterLink} to="/app/org/members">
            Assign roles
          </Button>
        }
      />
      <Alert severity="info" sx={{ mb: 2 }}>
        Roles are assigned per person on the Employees page. A person can hold several roles — for example a finance manager can be both Manager and Finance. Nobody can approve or pay their own claim.
      </Alert>
      {error && <ErrorState error={error} onRetry={refetch} />}
      <Grid container spacing={2} sx={{ mb: 2 }}>
        {ORG_ROLES.map((r) => (
          <Grid key={r} size={{ xs: 12, sm: 6, lg: 3 }}>
            <Card sx={{ p: 2, height: '100%' }}>
              <Stack direction="row" justifyContent="space-between" alignItems="baseline">
                <Typography variant="h6">{ROLE_LABELS[r]}</Typography>
                <Typography variant="body2" className="tabular" color="text.secondary">
                  {isLoading ? '…' : `${counts[r]} ${counts[r] === 1 ? 'person' : 'people'}`}
                </Typography>
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
                {ROLE_SUMMARY[r]}
              </Typography>
            </Card>
          </Grid>
        ))}
      </Grid>
      <SectionCard title="Permission matrix" padded={false}>
        {isLoading ? (
          <Box sx={{ p: 2 }}>
            <LoadingRows rows={6} />
          </Box>
        ) : (
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table size="small" sx={{ minWidth: 640 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Permission</TableCell>
                  {ORG_ROLES.map((r) => (
                    <TableCell key={r} align="center">
                      {ROLE_LABELS[r]}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {PERMISSIONS.map((p) => (
                  <TableRow key={p}>
                    <TableCell sx={{ maxWidth: 420 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {PERMISSION_INFO[p].label}
                      </Typography>
                      <Typography variant="caption">{PERMISSION_INFO[p].description}</Typography>
                    </TableCell>
                    {ORG_ROLES.map((r) => (
                      <TableCell key={r} align="center">
                        {ROLE_PERMISSIONS[r].includes(p) ? (
                          <CheckRounded sx={{ fontSize: 18, color: color.success }} aria-label="Granted" />
                        ) : (
                          <Box component="span" sx={{ color: color.textMuted }} aria-label="Not granted">
                            —
                          </Box>
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </SectionCard>
    </Box>
  );
}

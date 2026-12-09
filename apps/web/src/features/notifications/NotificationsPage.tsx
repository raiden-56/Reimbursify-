import { useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Box, Button, Card, Pagination, Skeleton, Stack, Tab, Tabs, Typography } from '@mui/material';
import { AnimatePresence, motion } from 'motion/react';
import { EmptyState, ErrorState, PageHeader } from '@/components/common';
import { useMarkNotificationsReadMutation, useNotificationsQuery } from '@/features/workspace/api';
import { color } from '@/theme/tokens';
import { ago, dateTime } from '@/utils/format';

export default function NotificationsPage() {
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const [page, setPage] = useState(1);
  const navigate = useNavigate();
  const { data, isLoading, error, refetch } = useNotificationsQuery({ page, pageSize: 20, unread: tab === 'unread' });
  const [markRead] = useMarkNotificationsReadMutation();
  return (
    <>
      <PageHeader
        title="Notifications"
        subtitle="Updates on your receipts, claims and payments."
        crumbs={[{ label: 'Dashboard', to: '/app' }, { label: 'Notifications' }]}
        actions={
          <>
            <Button variant="outlined" component={RouterLink} to="/app/settings#notifications">Preferences</Button>
            <Button variant="contained" disabled={!data?.unread} onClick={() => markRead({})}>Mark all read</Button>
          </>
        }
      />
      <Tabs value={tab} onChange={(_e, v) => { setTab(v); setPage(1); }} sx={{ mb: 2, borderBottom: 1, borderColor: 'divider' }}>
        <Tab value="all" label="All" />
        <Tab value="unread" label={`Unread${data?.unread ? ` (${data.unread})` : ''}`} />
      </Tabs>
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <Card>
          {isLoading ? (
            <Stack spacing={1} sx={{ p: 2 }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={56} />)}</Stack>
          ) : !data?.items.length ? (
            <EmptyState title={tab === 'unread' ? 'No unread notifications' : 'No notifications yet'} body="We’ll let you know when something happens with your claims." />
          ) : (
            <AnimatePresence initial={false}>
              {data.items.map((n, i) => (
                <motion.div key={n.id} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.02 }}>
                  <Box
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (!n.readAt) markRead({ ids: [n.id] });
                      if (n.link) navigate(n.link);
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLElement).click()}
                    sx={{ px: 2.5, py: 1.75, borderTop: i ? `1px solid ${color.border}` : 'none', cursor: 'pointer', bgcolor: n.readAt ? 'transparent' : color.primaryTint, '&:hover': { bgcolor: color.surfaceMuted } }}
                  >
                    <Stack direction="row" spacing={1.5}>
                      <Box sx={{ width: 7, height: 7, borderRadius: '50%', mt: 0.9, bgcolor: n.readAt ? 'transparent' : color.primary, flexShrink: 0 }} />
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Stack direction="row" justifyContent="space-between" spacing={2}>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>{n.title}</Typography>
                          <Typography variant="caption" title={dateTime(n.createdAt)} sx={{ flexShrink: 0 }}>{ago(n.createdAt)}</Typography>
                        </Stack>
                        <Typography variant="body2" color="text.secondary">{n.body}</Typography>
                      </Box>
                    </Stack>
                  </Box>
                </motion.div>
              ))}
            </AnimatePresence>
          )}
        </Card>
      )}
      {data && data.total > data.pageSize && (
        <Stack alignItems="center" sx={{ mt: 2 }}>
          <Pagination count={Math.ceil(data.total / data.pageSize)} page={page} onChange={(_e, p) => setPage(p)} shape="rounded" />
        </Stack>
      )}
    </>
  );
}

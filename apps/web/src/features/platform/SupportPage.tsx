import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import { Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Grid, MenuItem, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { EmptyState, ErrorState, PageHeader } from '@/components/common';
import { DataTable } from '@/components/tables/DataTable';
import { useNotify } from '@/hooks';
import { color } from '@/theme/tokens';
import { ago, dateTime } from '@/utils/format';
import { usePlatformTicketsQuery, useUpdateTicketMutation, type PlatformTicket, type TicketPriority, type TicketStatus } from './api';

const STATUSES: TicketStatus[] = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
const PRIORITIES: TicketPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const label = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace('_', ' ');
const STATUS_STYLE: Record<TicketStatus, { bg: string; fg: string }> = {
  OPEN: { bg: color.warningSoft, fg: '#9A6A1C' },
  IN_PROGRESS: { bg: color.slateSoft, fg: '#46545B' },
  RESOLVED: { bg: color.successSoft, fg: '#1D6B48' },
  CLOSED: { bg: '#EEEFEA', fg: '#5F655E' },
};
const PRIORITY_COLOR: Record<TicketPriority, string> = { LOW: color.textSecondary, MEDIUM: color.text, HIGH: color.warning, URGENT: color.error };

function StatusChip({ s }: { s: TicketStatus }) {
  return <Chip size="small" label={label(s)} sx={{ bgcolor: STATUS_STYLE[s].bg, color: STATUS_STYLE[s].fg }} />;
}

const replySchema = z.object({ reply: z.string().trim().min(2, 'Write a reply').max(4000) });

function TicketDialog({ ticket, onClose }: { ticket: PlatformTicket | null; onClose: () => void }) {
  const [update, { isLoading }] = useUpdateTicketMutation();
  const notify = useNotify();
  const { register, handleSubmit, reset, formState } = useForm<z.infer<typeof replySchema>>({ resolver: zodResolver(replySchema), defaultValues: { reply: '' } });
  useEffect(() => reset({ reply: '' }), [ticket?.id, reset]);
  if (!ticket) return <Dialog open={false} />;

  const change = async (body: { status?: TicketStatus; priority?: TicketPriority }) => {
    try {
      await update({ id: ticket.id, body }).unwrap();
      notify.success('Ticket updated');
    } catch (e) {
      notify.error(e);
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{ticket.subject}</DialogTitle>
      <DialogContent>
        <Typography variant="caption" component="div" sx={{ mb: 1.5 }}>
          {ticket.requester.name} ({ticket.requester.email}){ticket.org ? ` · ${ticket.org.name}` : ''} · {dateTime(ticket.createdAt)}
        </Typography>
        <Grid container spacing={1.5} sx={{ mb: 2 }}>
          <Grid size={6}>
            <TextField select label="Status" value={ticket.status} onChange={(e) => change({ status: e.target.value as TicketStatus })} disabled={isLoading}>
              {STATUSES.map((s) => (
                <MenuItem key={s} value={s}>
                  {label(s)}
                </MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid size={6}>
            <TextField select label="Priority" value={ticket.priority} onChange={(e) => change({ priority: e.target.value as TicketPriority })} disabled={isLoading}>
              {PRIORITIES.map((p) => (
                <MenuItem key={p} value={p}>
                  {label(p)}
                </MenuItem>
              ))}
            </TextField>
          </Grid>
        </Grid>
        <Box sx={{ p: 1.5, bgcolor: color.surfaceMuted, borderRadius: 1.5, border: `1px solid ${color.border}` }}>
          <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
            {ticket.body}
          </Typography>
        </Box>
        {ticket.replies.length > 0 && (
          <Stack spacing={1.25} sx={{ mt: 2 }}>
            {ticket.replies.map((r, i) => (
              <Box key={i} sx={{ pl: 1.5, borderLeft: `2px solid ${color.primary}` }}>
                <Typography variant="caption">
                  {r.author} · {dateTime(r.at)}
                </Typography>
                <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                  {r.body}
                </Typography>
              </Box>
            ))}
          </Stack>
        )}
        <Box
          component="form"
          id="reply-form"
          noValidate
          sx={{ mt: 2 }}
          onSubmit={handleSubmit(async (v) => {
            try {
              await update({ id: ticket.id, body: { reply: v.reply, status: ticket.status === 'OPEN' ? 'IN_PROGRESS' : undefined } }).unwrap();
              notify.success('Reply sent — the requester is notified');
              reset({ reply: '' });
            } catch (e) {
              notify.error(e);
            }
          })}
        >
          <TextField label="Reply to requester" multiline minRows={3} {...register('reply')} error={!!formState.errors.reply} helperText={formState.errors.reply?.message ?? 'They receive an in-app notification.'} />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={onClose}>
          Close
        </Button>
        <Button type="submit" form="reply-form" variant="contained" disabled={isLoading}>
          Send reply
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default function SupportPage() {
  const [status, setStatus] = useState<string>('');
  const { data, isLoading, error, refetch } = usePlatformTicketsQuery({ status });
  const [openId, setOpenId] = useState<string | null>(null);
  const open = data?.find((t) => t.id === openId) ?? null;

  const columns = useMemo<ColumnDef<PlatformTicket, unknown>[]>(
    () => [
      {
        id: 'subject',
        header: 'Ticket',
        cell: ({ row }) => (
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
              {row.original.subject}
            </Typography>
            <Typography variant="caption" noWrap component="div">
              {row.original.requester.name}
              {row.original.org ? ` · ${row.original.org.name}` : ''}
            </Typography>
          </Box>
        ),
      },
      { id: 'priority', header: 'Priority', cell: ({ row }) => <Typography variant="body2" sx={{ color: PRIORITY_COLOR[row.original.priority], fontWeight: 600 }}>{label(row.original.priority)}</Typography> },
      { id: 'status', header: 'Status', cell: ({ row }) => <StatusChip s={row.original.status} /> },
      { id: 'replies', header: 'Replies', meta: { align: 'right' }, cell: ({ row }) => row.original.replies.length },
      { id: 'updated', header: 'Updated', cell: ({ row }) => ago(row.original.updatedAt) },
    ],
    [],
  );

  return (
    <Box>
      <PageHeader title="Support" subtitle="Requests from users across all organizations." crumbs={[{ label: 'Platform', to: '/app/platform' }, { label: 'Support' }]} />
      <Tabs value={status} onChange={(_e, v) => setStatus(v)} sx={{ mb: 2 }} variant="scrollable" allowScrollButtonsMobile>
        <Tab value="" label="All" />
        {STATUSES.map((s) => (
          <Tab key={s} value={s} label={label(s)} />
        ))}
      </Tabs>
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          data={data ?? []}
          loading={isLoading}
          getRowId={(t) => t.id}
          onRowClick={(t) => setOpenId(t.id)}
          empty={<EmptyState compact title="No tickets here" body={status ? 'Try another status.' : 'Support requests from users will appear here.'} />}
          mobileCard={(t) => (
            <Card sx={{ p: 1.75 }}>
              <Stack direction="row" justifyContent="space-between" spacing={1}>
                <Typography variant="subtitle2" noWrap>
                  {t.subject}
                </Typography>
                <StatusChip s={t.status} />
              </Stack>
              <Typography variant="caption">
                {t.requester.name} · {label(t.priority)} · {ago(t.updatedAt)}
              </Typography>
            </Card>
          )}
        />
      )}
      <TicketDialog ticket={open} onClose={() => setOpenId(null)} />
    </Box>
  );
}

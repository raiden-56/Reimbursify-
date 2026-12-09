import { useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { Box, Button, Card, Chip, IconButton, Stack, TextField, Typography } from '@mui/material';
import SendRounded from '@mui/icons-material/SendRounded';
import { AnimatePresence, motion } from 'motion/react';
import { PageHeader, UserAvatar } from '@/components/common';
import { useSession } from '@/hooks';
import { errorMessage } from '@/services/api';
import { useAskMutation, type AssistantAnswer } from '@/features/workspace/api';
import { color } from '@/theme/tokens';

interface Msg {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  answer?: AssistantAnswer;
  error?: boolean;
}

const STARTERS = ['How much can I claim this month?', 'Can I claim my internet bill?', 'Is my laptop purchase eligible?', 'Why was my previous claim rejected?', 'Which documents are missing?', 'When will my pending claims be paid?'];

function Typing() {
  return (
    <Stack direction="row" spacing={0.5} sx={{ py: 1 }} aria-label="Assistant is thinking">
      {[0, 1, 2].map((i) => (
        <motion.span key={i} animate={{ opacity: [0.25, 1, 0.25] }} transition={{ duration: 1, repeat: Infinity, delay: i * 0.15 }} style={{ width: 6, height: 6, borderRadius: 3, background: color.textSecondary, display: 'inline-block' }} />
      ))}
    </Stack>
  );
}

export default function AssistantPage() {
  const { me } = useSession();
  const [params, setParams] = useSearchParams();
  const [ask, { isLoading }] = useAskMutation();
  const [input, setInput] = useState('');
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const end = useRef<HTMLDivElement>(null);
  const counter = useRef(0);

  const send = async (q: string) => {
    const question = q.trim();
    if (!question || isLoading) return;
    setInput('');
    setMsgs((m) => [...m, { id: ++counter.current, role: 'user', text: question }]);
    try {
      const a = await ask({ question }).unwrap();
      setMsgs((m) => [...m, { id: ++counter.current, role: 'assistant', text: a.answer, answer: a }]);
    } catch (e) {
      setMsgs((m) => [...m, { id: ++counter.current, role: 'assistant', text: errorMessage(e, 'I couldn’t answer that right now. Please try again.'), error: true }]);
    }
  };

  useEffect(() => {
    const q = params.get('q');
    if (q) {
      params.delete('q');
      setParams(params, { replace: true });
      void send(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [msgs, isLoading]);

  const last = [...msgs].reverse().find((m) => m.answer)?.answer;

  return (
    <>
      <PageHeader title="Policy assistant" subtitle="Ask about limits, eligibility, missing documents or payment timing. Answers use your organization’s actual policy and your own claims only." crumbs={[{ label: 'Dashboard', to: '/app' }, { label: 'Policy assistant' }]} />
      <Card sx={{ display: 'flex', flexDirection: 'column', height: { xs: 'calc(100vh - 260px)', md: 'calc(100vh - 250px)' }, minHeight: 420 }}>
        <Box sx={{ flex: 1, overflowY: 'auto', p: { xs: 2, md: 3 } }} aria-live="polite">
          {msgs.length === 0 && (
            <Stack alignItems="center" textAlign="center" sx={{ py: { xs: 2, md: 6 } }}>
              <Typography variant="h5">What would you like to know?</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 3, maxWidth: 460 }}>
                I can explain your policy and the status of your claims. I can’t approve anything — your manager and finance team decide.
              </Typography>
              <Stack direction="row" flexWrap="wrap" justifyContent="center" gap={1} sx={{ maxWidth: 640 }}>
                {STARTERS.map((s) => (
                  <Button key={s} variant="outlined" size="small" onClick={() => send(s)} sx={{ fontWeight: 500 }}>
                    {s}
                  </Button>
                ))}
              </Stack>
            </Stack>
          )}
          <Stack spacing={2.5}>
            <AnimatePresence initial={false}>
              {msgs.map((m) => (
                <motion.div key={m.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>
                  <Stack direction={m.role === 'user' ? 'row-reverse' : 'row'} spacing={1.25} alignItems="flex-start">
                    {m.role === 'user' ? (
                      <UserAvatar name={me?.user.name ?? 'You'} size={30} />
                    ) : (
                      <Box sx={{ width: 30, height: 30, borderRadius: '50%', bgcolor: color.primary, color: '#fff', display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 700, flexShrink: 0 }} aria-hidden>
                        R
                      </Box>
                    )}
                    <Box sx={{ maxWidth: { xs: '86%', md: '72%' } }}>
                      <Box sx={{ px: 1.75, py: 1.25, borderRadius: 2.5, bgcolor: m.role === 'user' ? color.primary : m.error ? color.errorSoft : color.surfaceMuted, color: m.role === 'user' ? '#fff' : color.text, border: m.role === 'user' ? 'none' : `1px solid ${color.border}` }}>
                        <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                          {m.text}
                        </Typography>
                      </Box>
                      {m.answer && (
                        <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 0.75 }}>
                          {m.answer.sources.map((s) => (
                            <Chip key={s.link + s.label} size="small" label={s.label} component={RouterLink} to={s.link} clickable variant="outlined" />
                          ))}
                          <Typography variant="caption">
                            {m.answer.grounded ? 'Based on your policy and claims' : 'Not enough information to be sure'}
                            {m.answer.engine === 'gemini' ? ' · AI-written' : ''}
                          </Typography>
                        </Stack>
                      )}
                    </Box>
                  </Stack>
                </motion.div>
              ))}
            </AnimatePresence>
            {isLoading && (
              <Stack direction="row" spacing={1.25}>
                <Box sx={{ width: 30, height: 30, borderRadius: '50%', bgcolor: color.primary }} />
                <Typography component="div"><Typing /></Typography>
              </Stack>
            )}
            <div ref={end} />
          </Stack>
        </Box>
        {last?.suggestions && msgs.length > 0 && (
          <Stack direction="row" spacing={1} sx={{ px: 2, pb: 1, overflowX: 'auto' }}>
            {last.suggestions.slice(0, 3).map((s) => (
              <Button key={s} size="small" variant="outlined" onClick={() => send(s)} sx={{ flexShrink: 0, fontWeight: 500 }}>
                {s}
              </Button>
            ))}
          </Stack>
        )}
        <Box component="form" onSubmit={(e) => { e.preventDefault(); void send(input); }} sx={{ p: 1.5, borderTop: `1px solid ${color.border}` }}>
          <TextField
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question about reimbursements"
            autoFocus
            slotProps={{ htmlInput: { maxLength: 500, 'aria-label': 'Your question' }, input: { endAdornment: <IconButton type="submit" disabled={!input.trim() || isLoading} aria-label="Send"><SendRounded /></IconButton> } }}
          />
        </Box>
      </Card>
    </>
  );
}

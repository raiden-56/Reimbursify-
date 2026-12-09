import { useEffect, useState } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, Card, CardActionArea, CardContent, Grid, LinearProgress, Stack, Typography } from '@mui/material';
import PhotoCameraOutlined from '@mui/icons-material/PhotoCameraOutlined';
import EditNoteOutlined from '@mui/icons-material/EditNoteOutlined';
import DirectionsCarOutlined from '@mui/icons-material/DirectionsCarOutlined';
import MarkEmailReadOutlined from '@mui/icons-material/MarkEmailReadOutlined';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import { AnimatePresence, motion } from 'motion/react';
import { RECEIPT_STAGE_LABELS } from '@reimbursify/shared';
import { PageHeader, SectionCard } from '@/components/common';
import { UploadDropzone } from '@/components/receipt';
import { useNotify, useSession } from '@/hooks';
import { useReceiptsQuery } from '@/features/claims/api';
import { color } from '@/theme/tokens';
import { ago, bytes, money } from '@/utils/format';
import type { Receipt } from '@/types/api';
import { CameraCapture } from './CameraCapture';
import { uploadReceipts } from './upload';

const PROCESSING = ['UPLOADED', 'RECOGNISING', 'OCR', 'ANALYSING', 'EXTRACTING', 'CHECKING'];

export default function CapturePage() {
  const [params, setParams] = useSearchParams();
  const [camera, setCamera] = useState(params.get('camera') === '1');
  const [progress, setProgress] = useState<number | null>(null);
  const [batch, setBatch] = useState<Receipt[]>([]);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const notify = useNotify();
  const { feature } = useSession();

  useEffect(() => {
    if (params.get('camera') === '1') {
      setCamera(true);
      params.delete('camera');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const recent = useReceiptsQuery({ pageSize: 6, sort: 'createdAt', dir: 'desc' }, { pollingInterval: batch.length ? 1500 : 0 });
  const liveBatch = batch.map((b) => recent.data?.items.find((r) => r.id === b.id) ?? b);

  const start = async (files: File[], source: 'UPLOAD' | 'CAMERA') => {
    setError(null);
    setProgress(0);
    try {
      const created = await uploadReceipts(files, source, setProgress);
      setProgress(null);
      if (created.length === 1) navigate(`/app/capture/${created[0].id}`);
      else {
        setBatch(created);
        notify.success(`${created.length} receipts uploaded. We’re reading them now.`);
      }
    } catch (e) {
      setProgress(null);
      setError((e as Error).message);
    }
  };

  return (
    <>
      <PageHeader title="Capture a receipt" subtitle="Snap or upload a receipt. We’ll read it, check it against your policy and prepare the claim — you just review and submit." crumbs={[{ label: 'Dashboard', to: '/app' }, { label: 'Capture receipt' }]} />
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 8 }}>
          <Stack spacing={2}>
            <Card sx={{ bgcolor: color.primary, color: '#fff', borderColor: color.primary }}>
              <CardActionArea onClick={() => setCamera(true)} sx={{ p: { xs: 2.5, md: 3 } }} disabled={progress !== null}>
                <Stack direction="row" alignItems="center" spacing={2}>
                  <Box sx={{ width: 52, height: 52, borderRadius: 2, bgcolor: 'rgba(247,246,240,0.14)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                    <PhotoCameraOutlined />
                  </Box>
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="h5" sx={{ color: '#fff' }}>
                      Take a photo
                    </Typography>
                    <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.75)' }}>
                      Fastest on your phone. Lay the receipt flat in good light.
                    </Typography>
                  </Box>
                  <ChevronRightRounded />
                </Stack>
              </CardActionArea>
            </Card>

            <UploadDropzone onFiles={(f) => start(f, 'UPLOAD')} disabled={progress !== null} />

            <AnimatePresence>
              {progress !== null && (
                <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                  <Card>
                    <CardContent>
                      <Stack direction="row" justifyContent="space-between" sx={{ mb: 1 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                          {progress < 100 ? 'Uploading securely…' : 'Upload complete — starting to read your receipt'}
                        </Typography>
                        <Typography variant="body2" className="tabular">
                          {progress}%
                        </Typography>
                      </Stack>
                      <LinearProgress variant="determinate" value={progress} />
                    </CardContent>
                  </Card>
                </motion.div>
              )}
            </AnimatePresence>
            {error && <Alert severity="error">{error}</Alert>}

            {liveBatch.length > 0 && (
              <SectionCard title="This upload" subtitle="Each receipt is processed in the background. Review any of them when ready.">
                <Stack spacing={1}>
                  {liveBatch.map((r) => (
                    <Stack key={r.id} direction="row" alignItems="center" spacing={1.5} sx={{ py: 1, borderBottom: `1px solid ${color.border}`, '&:last-child': { borderBottom: 0 } }}>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                          {r.merchant ?? r.originalName}
                        </Typography>
                        <Typography variant="caption">
                          {RECEIPT_STAGE_LABELS[r.status]}
                          {r.totalAmount ? ` · ${money(r.totalAmount)}` : ''}
                        </Typography>
                      </Box>
                      {PROCESSING.includes(r.status) ? <LinearProgress sx={{ width: 80 }} /> : (
                        <Button size="small" variant="outlined" component={RouterLink} to={`/app/capture/${r.id}`}>
                          Review
                        </Button>
                      )}
                    </Stack>
                  ))}
                </Stack>
              </SectionCard>
            )}
          </Stack>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Stack spacing={2}>
            <SectionCard title="Other ways to claim" padded={false}>
              {[
                { icon: <EditNoteOutlined />, title: 'Enter manually', body: 'No receipt, or a quick small expense', to: '/app/claims/new' },
                { icon: <DirectionsCarOutlined />, title: 'Mileage claim', body: 'Personal vehicle used for work, per km', to: '/app/claims/new?type=MILEAGE' },
              ].filter((o) => feature('mileageClaims') || !o.to.includes('MILEAGE')).map((o) => (
                <CardActionArea key={o.title} component={RouterLink} to={o.to} sx={{ px: 2.5, py: 1.75, borderTop: `1px solid ${color.border}` }}>
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Box sx={{ color: color.primary, display: 'flex' }}>{o.icon}</Box>
                    <Box sx={{ flex: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {o.title}
                      </Typography>
                      <Typography variant="caption">{o.body}</Typography>
                    </Box>
                    <ChevronRightRounded sx={{ color: color.textMuted }} />
                  </Stack>
                </CardActionArea>
              ))}
              <Box sx={{ px: 2.5, py: 1.75, borderTop: `1px solid ${color.border}` }}>
                <Stack direction="row" spacing={1.5} alignItems="flex-start">
                  <Box sx={{ color: color.textMuted, display: 'flex', mt: 0.25 }}>
                    <MarkEmailReadOutlined />
                  </Box>
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      Forward by email
                    </Typography>
                    <Typography variant="caption" component="div">
                      Available once your admin connects Gmail or Outlook under Integrations. Until then, download the invoice PDF and upload it here — digital PDFs are read exactly.
                    </Typography>
                  </Box>
                </Stack>
              </Box>
            </SectionCard>
            <SectionCard title="Recently uploaded">
              {recent.data?.items.length ? (
                <Stack spacing={1.25}>
                  {recent.data.items.slice(0, 5).map((r) => (
                    <Stack key={r.id} component={RouterLink} to={r.claim && r.claim.status !== 'DRAFT' ? `/app/claims/${r.claim.id}` : `/app/capture/${r.id}`} direction="row" justifyContent="space-between" sx={{ textDecoration: 'none', color: 'inherit', '&:hover .t': { textDecoration: 'underline' } }}>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography className="t" variant="body2" noWrap sx={{ fontWeight: 500 }}>
                          {r.merchant ?? r.originalName}
                        </Typography>
                        <Typography variant="caption">
                          {ago(r.createdAt)} · {bytes(r.sizeBytes)}
                        </Typography>
                      </Box>
                      <Typography variant="body2" className="tabular" sx={{ fontWeight: 600 }}>
                        {r.totalAmount ? money(r.totalAmount) : '—'}
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  Nothing uploaded yet.
                </Typography>
              )}
            </SectionCard>
          </Stack>
        </Grid>
      </Grid>
      <CameraCapture open={camera} onClose={() => setCamera(false)} onCaptured={(f) => start([f], 'CAMERA')} />
    </>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Dialog, IconButton, Stack, Typography } from '@mui/material';
import CloseRounded from '@mui/icons-material/CloseRounded';
import FlipCameraAndroidOutlined from '@mui/icons-material/FlipCameraAndroidOutlined';
import ReplayRounded from '@mui/icons-material/ReplayRounded';
import { color } from '@/theme/tokens';
import { useIsMobile } from '@/hooks';

/**
 * Camera-first capture. Uses getUserMedia (rear camera by default) with a receipt framing guide.
 * Falls back to the OS camera via <input capture> where live camera access is unavailable.
 */
export function CameraCapture({ open, onClose, onCaptured }: { open: boolean; onClose: () => void; onCaptured: (file: File) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const fallbackInput = useRef<HTMLInputElement>(null);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [error, setError] = useState<string | null>(null);
  const [shot, setShot] = useState<{ url: string; file: File } | null>(null);
  const isMobile = useIsMobile();

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);

  useEffect(() => {
    if (!open || shot) return;
    let cancelled = false;
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Live camera isn’t available in this browser. Use your phone’s camera instead.');
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play();
        }
      })
      .catch((e: DOMException) => setError(e.name === 'NotAllowedError' ? 'Camera permission was denied. Allow camera access in your browser settings, or use the phone camera button below.' : 'We couldn’t start the camera. Use your phone’s camera instead.'));
    return () => {
      cancelled = true;
      stop();
    };
  }, [open, facing, shot, stop]);

  useEffect(() => () => stop(), [stop]);

  const capture = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext('2d')!.drawImage(v, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `receipt-${new Date().toISOString().replace(/[:.]/g, '-')}.jpg`, { type: 'image/jpeg' });
        setShot({ url: URL.createObjectURL(blob), file });
        stop();
      },
      'image/jpeg',
      0.92,
    );
  };

  const close = () => {
    stop();
    if (shot) URL.revokeObjectURL(shot.url);
    setShot(null);
    onClose();
  };

  return (
    <Dialog open={open} onClose={close} fullScreen={isMobile} maxWidth="sm" fullWidth slotProps={{ paper: { sx: { bgcolor: '#111613', color: '#fff', borderRadius: isMobile ? 0 : 3 } } }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2, py: 1.5 }}>
        <Typography variant="subtitle1">{shot ? 'Use this photo?' : 'Capture receipt'}</Typography>
        <IconButton onClick={close} aria-label="Close camera" sx={{ color: '#fff' }}>
          <CloseRounded />
        </IconButton>
      </Stack>
      <Box sx={{ position: 'relative', flex: 1, minHeight: { xs: 0, sm: 480 }, bgcolor: '#000', display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
        {shot ? (
          <Box component="img" src={shot.url} alt="Captured receipt" sx={{ maxWidth: '100%', maxHeight: '70vh', objectFit: 'contain' }} />
        ) : error ? (
          <Alert severity="warning" sx={{ m: 2 }}>
            {error}
          </Alert>
        ) : (
          <>
            <Box component="video" ref={video} playsInline muted sx={{ width: '100%', height: '100%', objectFit: 'cover', position: 'absolute', inset: 0 }} />
            <Box sx={{ position: 'absolute', inset: { xs: '8% 12%', sm: '8% 22%' }, border: '2px solid rgba(247,246,240,0.85)', borderRadius: 2, boxShadow: '0 0 0 9999px rgba(0,0,0,0.38)' }} />
            <Typography variant="body2" sx={{ position: 'absolute', bottom: 16, left: 0, right: 0, textAlign: 'center', color: 'rgba(255,255,255,0.85)' }}>
              Fit the whole receipt inside the frame, on a flat surface with good light
            </Typography>
          </>
        )}
      </Box>
      <Stack direction="row" alignItems="center" justifyContent="center" spacing={3} sx={{ py: 2.5, px: 2 }}>
        {shot ? (
          <>
            <Button variant="outlined" startIcon={<ReplayRounded />} onClick={() => { URL.revokeObjectURL(shot.url); setShot(null); }} sx={{ color: '#fff', borderColor: 'rgba(255,255,255,0.4)', bgcolor: 'transparent', '&:hover': { bgcolor: 'rgba(255,255,255,0.08)', borderColor: '#fff' } }}>
              Retake
            </Button>
            <Button variant="contained" onClick={() => { onCaptured(shot.file); setShot(null); onClose(); }} sx={{ bgcolor: color.ivory, color: color.primary, '&:hover': { bgcolor: '#fff' } }}>
              Use photo
            </Button>
          </>
        ) : error ? (
          <>
            <input ref={fallbackInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                onCaptured(f);
                onClose();
              }
            }} />
            <Button variant="contained" onClick={() => fallbackInput.current?.click()} sx={{ bgcolor: color.ivory, color: color.primary, '&:hover': { bgcolor: '#fff' } }}>
              Open phone camera
            </Button>
          </>
        ) : (
          <>
            <IconButton onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))} aria-label="Switch camera" sx={{ color: '#fff' }}>
              <FlipCameraAndroidOutlined />
            </IconButton>
            <Box component="button" onClick={capture} aria-label="Take photo" sx={{ width: 68, height: 68, borderRadius: '50%', border: '4px solid #fff', bgcolor: 'transparent', p: 0.5, cursor: 'pointer', '&:active': { transform: 'scale(0.95)' } }}>
              <Box sx={{ width: '100%', height: '100%', borderRadius: '50%', bgcolor: '#fff' }} />
            </Box>
            <Box sx={{ width: 40 }} />
          </>
        )}
      </Stack>
    </Dialog>
  );
}

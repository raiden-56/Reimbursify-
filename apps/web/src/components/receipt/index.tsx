import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Box, Button, Skeleton, Stack, Typography } from '@mui/material';
import CloudUploadOutlined from '@mui/icons-material/CloudUploadOutlined';
import PictureAsPdfOutlined from '@mui/icons-material/PictureAsPdfOutlined';
import ImageNotSupportedOutlined from '@mui/icons-material/ImageNotSupportedOutlined';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { color } from '@/theme/tokens';
import { useAuthedObjectUrl } from '@/hooks';
import { ACCEPTED_RECEIPT_TYPES, validateReceiptFile } from '@/utils/files';

/** Authenticated preview of a stored receipt (image or PDF). */
export function ReceiptPreview({ receiptId, url, mimeType, height = 420, scanning }: { receiptId?: string; url?: string; mimeType?: string; height?: number | string; scanning?: boolean }) {
  const src = url ?? (receiptId ? `/api/receipts/${receiptId}/file` : null);
  const { src: objectUrl, loading, error, type } = useAuthedObjectUrl(src);
  const isPdf = (mimeType ?? type ?? '').includes('pdf');
  const isHeic = (mimeType ?? type ?? '').includes('heic');
  return (
    <Box sx={{ position: 'relative', height, bgcolor: '#EFEFEA', borderRadius: 2, overflow: 'hidden', border: `1px solid ${color.border}` }}>
      {loading && <Skeleton variant="rectangular" height="100%" />}
      {error && (
        <Stack alignItems="center" justifyContent="center" sx={{ height: '100%', p: 2 }}>
          <ImageNotSupportedOutlined sx={{ color: color.textMuted, mb: 1 }} />
          <Typography variant="body2" color="text.secondary" align="center">
            {error}
          </Typography>
        </Stack>
      )}
      {objectUrl && isPdf && <Box component="iframe" title="Receipt PDF" src={`${objectUrl}#toolbar=0&view=FitH`} sx={{ width: '100%', height: '100%', border: 0, bgcolor: '#fff' }} />}
      {objectUrl && isHeic && (
        <Stack alignItems="center" justifyContent="center" sx={{ height: '100%', p: 2 }}>
          <Typography variant="body2" color="text.secondary" align="center">
            HEIC photos can’t be previewed in most browsers. The original is stored securely and can be downloaded.
          </Typography>
        </Stack>
      )}
      {objectUrl && !isPdf && !isHeic && <Box component="img" src={objectUrl} alt="Receipt" sx={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />}
      {scanning && <ScanLine />}
    </Box>
  );
}

/** The signature scanner sweep. */
export function ScanLine() {
  const reduce = useReducedMotion();
  if (reduce) return <Box sx={{ position: 'absolute', inset: 0, bgcolor: 'rgba(36,74,60,0.06)' }} />;
  return (
    <>
      <Box sx={{ position: 'absolute', inset: 0, bgcolor: 'rgba(36,74,60,0.05)', pointerEvents: 'none' }} />
      <motion.div
        initial={{ top: '0%' }}
        animate={{ top: ['0%', '100%', '0%'] }}
        transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
        style={{ position: 'absolute', left: 0, right: 0, height: 64, marginTop: -32, pointerEvents: 'none', background: `linear-gradient(180deg, rgba(36,74,60,0) 0%, rgba(36,74,60,0.16) 48%, ${color.primary} 50%, rgba(36,74,60,0.16) 52%, rgba(36,74,60,0) 100%)` }}
      />
      {['0 0', '100% 0', '0 100%', '100% 100%'].map((pos) => (
        <Box
          key={pos}
          sx={{
            position: 'absolute',
            width: 22,
            height: 22,
            borderColor: color.primary,
            borderStyle: 'solid',
            borderWidth: 0,
            ...(pos === '0 0' && { top: 10, left: 10, borderTopWidth: 3, borderLeftWidth: 3 }),
            ...(pos === '100% 0' && { top: 10, right: 10, borderTopWidth: 3, borderRightWidth: 3 }),
            ...(pos === '0 100%' && { bottom: 10, left: 10, borderBottomWidth: 3, borderLeftWidth: 3 }),
            ...(pos === '100% 100%' && { bottom: 10, right: 10, borderBottomWidth: 3, borderRightWidth: 3 }),
          }}
        />
      ))}
    </>
  );
}

/** Drag-and-drop + click-to-browse file picker with client-side validation and visual drag feedback. */
export function UploadDropzone({ onFiles, disabled, multiple = true, children, compact }: { onFiles: (files: File[]) => void; disabled?: boolean; multiple?: boolean; children?: ReactNode; compact?: boolean }) {
  const [drag, setDrag] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const reduce = useReducedMotion();

  const accept = useCallback(
    (list: FileList | null) => {
      if (!list?.length) return;
      const files = Array.from(list).slice(0, 10);
      const errs = files.map(validateReceiptFile).filter(Boolean) as string[];
      setErrors(errs);
      const ok = files.filter((f) => !validateReceiptFile(f));
      if (ok.length) onFiles(multiple ? ok : ok.slice(0, 1));
    },
    [onFiles, multiple],
  );

  return (
    <Box>
      <Box
        role="button"
        tabIndex={0}
        aria-label="Upload receipts: drop files here or press Enter to browse"
        onClick={() => !disabled && input.current?.click()}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !disabled && input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          if (!disabled) accept(e.dataTransfer.files);
        }}
        sx={{
          position: 'relative',
          border: `1.5px dashed ${drag ? color.primary : color.borderStrong}`,
          bgcolor: drag ? color.primaryTint : color.surface,
          borderRadius: 3,
          px: 3,
          py: compact ? 3 : { xs: 4, md: 6 },
          textAlign: 'center',
          cursor: disabled ? 'not-allowed' : 'pointer',
          transition: 'background-color 150ms ease, border-color 150ms ease, transform 150ms ease',
          transform: drag && !reduce ? 'scale(1.01)' : 'none',
          outline: 'none',
          '&:focus-visible': { borderColor: color.primary, boxShadow: `0 0 0 3px ${color.primarySoft}` },
          '&:hover': disabled ? {} : { borderColor: color.textMuted },
        }}
      >
        <input ref={input} type="file" hidden multiple={multiple} accept={ACCEPTED_RECEIPT_TYPES} onChange={(e) => {
          accept(e.target.files);
          e.target.value = '';
        }} />
        {children ?? (
          <Stack alignItems="center" spacing={1.25}>
            <Box sx={{ width: 48, height: 48, borderRadius: 2, bgcolor: color.primaryTint, display: 'grid', placeItems: 'center' }}>
              <CloudUploadOutlined sx={{ color: color.primary }} />
            </Box>
            <Typography variant="subtitle1">{drag ? 'Drop to upload' : 'Drag receipts here, or click to browse'}</Typography>
            <Typography variant="body2" color="text.secondary">
              JPG, PNG, WEBP, HEIC or PDF · up to 15 MB each · up to 10 at once
            </Typography>
            <Button variant="outlined" size="small" tabIndex={-1} sx={{ mt: 0.5 }} startIcon={<PictureAsPdfOutlined fontSize="small" />}>
              Choose files
            </Button>
          </Stack>
        )}
      </Box>
      <AnimatePresence>
        {errors.map((e) => (
          <motion.div key={e} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <Typography variant="body2" color="error" sx={{ mt: 1 }}>
              {e}
            </Typography>
          </motion.div>
        ))}
      </AnimatePresence>
    </Box>
  );
}

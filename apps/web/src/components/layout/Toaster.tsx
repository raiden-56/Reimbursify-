import { Alert, Snackbar } from '@mui/material';
import { useAppDispatch, useAppSelector } from '@/store';
import { dismissToast } from '@/store/uiSlice';

export function Toaster() {
  const toasts = useAppSelector((s) => s.ui.toasts);
  const dispatch = useAppDispatch();
  const t = toasts[0];
  return (
    <Snackbar
      key={t?.id}
      open={!!t}
      autoHideDuration={t?.severity === 'error' ? 7000 : 4000}
      onClose={(_e, reason) => reason !== 'clickaway' && t && dispatch(dismissToast(t.id))}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      sx={{ bottom: { xs: 84, md: 24 } }}
    >
      {t ? (
        <Alert severity={t.severity} variant="filled" onClose={() => dispatch(dismissToast(t.id))} sx={{ minWidth: 280, alignItems: 'center', bgcolor: t.severity === 'success' ? '#244A3C' : undefined }}>
          {t.message}
        </Alert>
      ) : undefined}
    </Snackbar>
  );
}

import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Provider } from 'react-redux';
import { CssBaseline, ThemeProvider } from '@mui/material';
import { MotionConfig } from 'motion/react';
import '@fontsource-variable/inter';
import '@fontsource-variable/manrope';
import { theme } from '@/theme/theme';
import { store, useAppDispatch } from '@/store';
import { loggedOut } from '@/store/authSlice';
import { refreshAccessToken } from '@/services/api';
import { AppRoutes } from '@/routes/AppRoutes';
import { Toaster } from '@/components/layout/Toaster';
import { IS_DEMO } from '@/config';

/** On load, exchange the httpOnly refresh cookie for an in-memory access token. */
function Boot() {
  const dispatch = useAppDispatch();
  useEffect(() => {
    refreshAccessToken(dispatch).then((ok) => {
      if (!ok) dispatch(loggedOut());
    });
  }, [dispatch]);
  return null;
}

async function start() {
  if (IS_DEMO) (await import('@/demo/backend')).installDemoBackend();
  render();
}

const render = () =>
  createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Provider store={store}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <MotionConfig reducedMotion="user">
          <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
            <Boot />
            <AppRoutes />
            <Toaster />
          </BrowserRouter>
        </MotionConfig>
      </ThemeProvider>
    </Provider>
  </StrictMode>,
);

void start();

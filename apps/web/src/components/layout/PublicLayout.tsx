import { useEffect, useState } from 'react';
import { Link as RouterLink, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Box, Button, Container, Divider, Drawer, Grid, IconButton, Link, Stack, Typography } from '@mui/material';
import MenuRounded from '@mui/icons-material/MenuRounded';
import CloseRounded from '@mui/icons-material/CloseRounded';
import { Logo } from '@/components/common';
import { useAppSelector } from '@/store';
import { color } from '@/theme/tokens';

const NAV = [
  { label: 'Features', to: '/features' },
  { label: 'How it works', to: '/how-it-works' },
  { label: 'Pricing', to: '/pricing' },
  { label: 'Contact', to: '/contact' },
];

function HeaderActions({ authed, stacked }: { authed: boolean; stacked?: boolean }) {
  if (authed)
    return (
      <Button variant="contained" component={RouterLink} to="/app" fullWidth={stacked}>
        Open app
      </Button>
    );
  return (
    <Stack direction={stacked ? 'column' : 'row'} spacing={1} sx={{ width: stacked ? '100%' : 'auto' }}>
      <Button component={RouterLink} to="/login" sx={{ color: color.text }} fullWidth={stacked} variant={stacked ? 'outlined' : 'text'}>
        Sign in
      </Button>
      <Button variant="contained" component={RouterLink} to="/register" fullWidth={stacked}>
        Get started
      </Button>
    </Stack>
  );
}

export default function PublicLayout() {
  const authed = useAppSelector((s) => s.auth.status) === 'authenticated';
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
    window.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: color.bg, display: 'flex', flexDirection: 'column', overflowX: 'hidden' }}>
      <Box
        component="header"
        sx={{
          position: 'sticky',
          top: 0,
          zIndex: 1100,
          bgcolor: scrolled ? 'rgba(245,245,241,0.92)' : color.bg,
          backdropFilter: scrolled ? 'saturate(140%) blur(8px)' : 'none',
          borderBottom: `1px solid ${scrolled ? color.border : 'transparent'}`,
          transition: 'border-color 160ms ease, background-color 160ms ease',
        }}
      >
        <Container maxWidth="lg">
          <Stack direction="row" alignItems="center" sx={{ height: 68 }}>
            <Box component={RouterLink} to="/" aria-label="Reimbursify home" sx={{ textDecoration: 'none', mr: 5 }}>
              <Logo size={28} />
            </Box>
            <Stack component="nav" aria-label="Site" direction="row" spacing={3.5} sx={{ display: { xs: 'none', md: 'flex' }, flex: 1 }}>
              {NAV.map((n) => (
                <Box
                  key={n.to}
                  component={NavLink}
                  to={n.to}
                  sx={{ color: color.textSecondary, textDecoration: 'none', fontSize: '0.9rem', fontWeight: 500, '&:hover': { color: color.text }, '&.active': { color: color.text, fontWeight: 600 } }}
                >
                  {n.label}
                </Box>
              ))}
            </Stack>
            <Box sx={{ flex: { xs: 1, md: 0 } }} />
            <Box sx={{ display: { xs: 'none', md: 'block' } }}>
              <HeaderActions authed={authed} />
            </Box>
            <IconButton sx={{ display: { md: 'none' } }} onClick={() => setOpen(true)} aria-label="Open menu">
              <MenuRounded />
            </IconButton>
          </Stack>
        </Container>
      </Box>

      <Drawer anchor="right" open={open} onClose={() => setOpen(false)} slotProps={{ paper: { sx: { width: 300, maxWidth: '86vw', p: 2.5 } } }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 3 }}>
          <Logo size={24} />
          <IconButton onClick={() => setOpen(false)} aria-label="Close menu">
            <CloseRounded />
          </IconButton>
        </Stack>
        <Stack spacing={0.5} sx={{ mb: 3 }}>
          {NAV.map((n) => (
            <Button key={n.to} component={RouterLink} to={n.to} sx={{ justifyContent: 'flex-start', color: color.text, fontSize: '1rem', py: 1.25 }}>
              {n.label}
            </Button>
          ))}
        </Stack>
        <HeaderActions authed={authed} stacked />
      </Drawer>

      <Box component="main" sx={{ flex: 1 }}>
        <Outlet />
      </Box>

      <Box component="footer" sx={{ borderTop: `1px solid ${color.border}`, bgcolor: color.ivory, mt: 8 }}>
        <Container maxWidth="lg" sx={{ py: { xs: 5, md: 7 } }}>
          <Grid container spacing={4}>
            <Grid size={{ xs: 12, md: 5 }}>
              <Logo size={26} />
              <Typography color="text.secondary" sx={{ mt: 2, maxWidth: 360 }}>
                Capture receipts, submit claims in seconds and track every rupee until it reaches your account.
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                Built for Indian organizations — INR, GST, UPI and NEFT ready.
              </Typography>
            </Grid>
            {[
              { title: 'Product', links: [{ l: 'Features', to: '/features' }, { l: 'How it works', to: '/how-it-works' }, { l: 'Pricing', to: '/pricing' }] },
              { title: 'Company', links: [{ l: 'Contact', to: '/contact' }, { l: 'Book a demo', to: '/contact' }] },
              { title: 'Account', links: [{ l: 'Sign in', to: '/login' }, { l: 'Create account', to: '/register' }, { l: 'Reset password', to: '/forgot-password' }] },
            ].map((col) => (
              <Grid key={col.title} size={{ xs: 6, sm: 4, md: 2.33 }}>
                <Typography variant="subtitle2" sx={{ mb: 1.5 }}>
                  {col.title}
                </Typography>
                <Stack spacing={1}>
                  {col.links.map((l) => (
                    <Link key={l.l} component={RouterLink} to={l.to} underline="hover" color="text.secondary" variant="body2">
                      {l.l}
                    </Link>
                  ))}
                </Stack>
              </Grid>
            ))}
          </Grid>
          <Divider sx={{ my: 4 }} />
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1}>
            <Typography variant="body2" color="text.secondary">
              © {new Date().getFullYear()} Reimbursify
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Eligibility checks are advisory. Approvers make the final decision.
            </Typography>
          </Stack>
        </Container>
      </Box>
    </Box>
  );
}

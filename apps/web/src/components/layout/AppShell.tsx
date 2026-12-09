import { useEffect, useMemo, useState } from 'react';
import { Link as RouterLink, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Badge,
  Box,
  Button,
  Divider,
  Drawer,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Popover,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import MenuRounded from '@mui/icons-material/MenuRounded';
import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import NotificationsNoneOutlined from '@mui/icons-material/NotificationsNoneOutlined';
import AddRounded from '@mui/icons-material/AddRounded';
import PhotoCameraOutlined from '@mui/icons-material/PhotoCameraOutlined';
import HomeOutlined from '@mui/icons-material/HomeOutlined';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import Inventory2Outlined from '@mui/icons-material/Inventory2Outlined';
import MoreHorizRounded from '@mui/icons-material/MoreHorizRounded';
import UnfoldMoreRounded from '@mui/icons-material/UnfoldMoreRounded';
import CheckRounded from '@mui/icons-material/CheckRounded';
import PersonOutlineRounded from '@mui/icons-material/PersonOutlineRounded';
import SettingsOutlined from '@mui/icons-material/SettingsOutlined';
import HelpOutlineRounded from '@mui/icons-material/HelpOutlineRounded';
import LogoutRounded from '@mui/icons-material/LogoutRounded';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ROLE_LABELS } from '@reimbursify/shared';
import { color } from '@/theme/tokens';
import { Logo, UserAvatar } from '@/components/common';
import { useIsMobile, useNotify, useSession } from '@/hooks';
import { useAppDispatch, useAppSelector } from '@/store';
import { toggleSidebar } from '@/store/uiSlice';
import { loggedOut, tokenReceived } from '@/store/authSlice';
import { api } from '@/services/api';
import { useLogoutMutation, useSwitchOrgMutation } from '@/features/auth/api';
import { useMarkNotificationsReadMutation, useNotificationsQuery } from '@/features/workspace/api';
import { ago } from '@/utils/format';
import { visibleSections } from './navConfig';

const EXPANDED = 256;
const COLLAPSED = 72;

function SidebarContent({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { roles, isPlatformAdmin, org, me } = useSession();
  const sections = visibleSections(roles, isPlatformAdmin, !!org, me?.features);
  return (
    <Box component="nav" aria-label="Main" sx={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', px: collapsed ? 1 : 1.5, pb: 2, '&::-webkit-scrollbar': { width: 6 }, '&::-webkit-scrollbar-thumb': { bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 3 } }}>
      {sections.map((s, si) => (
        <Box key={s.id} sx={{ mt: si ? 2 : 0.5 }}>
          {!collapsed && sections.length > 1 && (
            <Typography sx={{ px: 1.25, mb: 0.75, fontSize: '0.6875rem', fontWeight: 600, color: color.sidebarMuted, letterSpacing: '0.02em' }}>{s.label}</Typography>
          )}
          {collapsed && si > 0 && <Divider sx={{ borderColor: 'rgba(255,255,255,0.08)', my: 1 }} />}
          <Stack spacing={0.25}>
            {s.items.map((it) => (
              <Tooltip key={it.to} title={collapsed ? it.label : ''} placement="right">
                <Box
                  component={NavLink}
                  to={it.to}
                  end={it.end}
                  onClick={onNavigate}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.5,
                    px: collapsed ? 0 : 1.25,
                    justifyContent: collapsed ? 'center' : 'flex-start',
                    height: 36,
                    borderRadius: 1.5,
                    color: color.sidebarText,
                    textDecoration: 'none',
                    fontSize: '0.84rem',
                    fontWeight: 500,
                    transition: 'background-color 120ms ease, color 120ms ease',
                    '& svg': { color: color.sidebarMuted, transition: 'color 120ms ease' },
                    '&:hover': { bgcolor: 'rgba(255,255,255,0.06)', color: '#fff' },
                    '&.active': { bgcolor: 'rgba(247,246,240,0.12)', color: '#fff', fontWeight: 600, '& svg': { color: '#fff' } },
                    '&:focus-visible': { outline: `2px solid ${color.ivory}`, outlineOffset: -2 },
                  }}
                >
                  {it.icon}
                  {!collapsed && <Box component="span" sx={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.label}</Box>}
                </Box>
              </Tooltip>
            ))}
          </Stack>
        </Box>
      ))}
    </Box>
  );
}

function Sidebar() {
  const collapsed = useAppSelector((s) => s.ui.sidebarCollapsed);
  const dispatch = useAppDispatch();
  const reduce = useReducedMotion();
  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? COLLAPSED : EXPANDED }}
      transition={{ duration: reduce ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
      style={{ position: 'fixed', top: 0, bottom: 0, left: 0, background: color.sidebar, display: 'flex', flexDirection: 'column', zIndex: 1200 }}
    >
      <Stack direction="row" alignItems="center" justifyContent={collapsed ? 'center' : 'space-between'} sx={{ height: 64, px: collapsed ? 0 : 2.25, flexShrink: 0 }}>
        <RouterLink to="/app" style={{ textDecoration: 'none' }} aria-label="Reimbursify home">
          <Logo inverted compact={collapsed} size={26} />
        </RouterLink>
      </Stack>
      <SidebarContent collapsed={collapsed} />
      <Box sx={{ p: 1, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
        <Button
          fullWidth
          onClick={() => dispatch(toggleSidebar())}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          sx={{ color: color.sidebarMuted, justifyContent: collapsed ? 'center' : 'flex-start', minWidth: 0, '&:hover': { bgcolor: 'rgba(255,255,255,0.06)', color: '#fff' } }}
          startIcon={collapsed ? undefined : <ChevronLeftRounded />}
        >
          {collapsed ? <ChevronRightRounded /> : 'Collapse'}
        </Button>
      </Box>
    </motion.aside>
  );
}

function OrgSwitcher() {
  const { me, org } = useSession();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [switchOrg, { isLoading }] = useSwitchOrgMutation();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const notify = useNotify();
  if (!org || !me) return null;
  const many = me.organizations.length > 1;
  return (
    <>
      <Button
        onClick={(e) => many && setAnchor(e.currentTarget)}
        endIcon={many ? <UnfoldMoreRounded sx={{ fontSize: 18 }} /> : undefined}
        sx={{ color: color.text, fontWeight: 600, maxWidth: { xs: 160, sm: 280 }, px: 1.25, cursor: many ? 'pointer' : 'default', '&:hover': many ? undefined : { bgcolor: 'transparent' } }}
        aria-label={many ? 'Switch organization' : undefined}
        disableRipple
      >
        <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {org.name}
        </Box>
      </Button>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        <Typography variant="caption" sx={{ px: 2, py: 0.5, display: 'block' }}>
          Your organizations
        </Typography>
        {me.organizations.map((o) => (
          <MenuItem
            key={o.id}
            disabled={isLoading}
            onClick={async () => {
              setAnchor(null);
              if (o.id === org.id) return;
              try {
                const r = await switchOrg({ orgId: o.id }).unwrap();
                dispatch(tokenReceived(r.accessToken));
                dispatch(api.util.resetApiState());
                navigate('/app');
                notify.success(`Switched to ${o.name}`);
              } catch (e) {
                notify.error(e);
              }
            }}
          >
            <ListItemIcon>{o.id === org.id ? <CheckRounded fontSize="small" /> : null}</ListItemIcon>
            <ListItemText primary={o.name} secondary={o.roles.filter((r) => r !== 'EMPLOYEE').map((r) => ROLE_LABELS[r]).join(', ') || 'Employee'} />
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

function NotificationsBell() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const { data } = useNotificationsQuery({ pageSize: 8 }, { pollingInterval: 60_000 });
  const [markRead] = useMarkNotificationsReadMutation();
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const unread = data?.unread ?? 0;
  return (
    <>
      <Tooltip title="Notifications">
        <IconButton onClick={(e) => setAnchor(e.currentTarget)} aria-label={`Notifications, ${unread} unread`}>
          <Badge badgeContent={unread} color="error" max={9} sx={{ '& .MuiBadge-badge': { fontSize: 10, height: 16, minWidth: 16 } }}>
            <NotificationsNoneOutlined />
          </Badge>
        </IconButton>
      </Tooltip>
      <Popover open={!!anchor} anchorEl={anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }} slotProps={{ paper: { sx: { width: 380, maxWidth: 'calc(100vw - 24px)', mt: 1 } } }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2, py: 1.5, borderBottom: `1px solid ${color.border}` }}>
          <Typography variant="h6">Notifications</Typography>
          {unread > 0 && (
            <Button size="small" onClick={() => markRead({})}>
              Mark all read
            </Button>
          )}
        </Stack>
        <Box sx={{ maxHeight: 420, overflowY: 'auto' }}>
          {!data?.items.length && (
            <Typography variant="body2" color="text.secondary" sx={{ p: 3, textAlign: 'center' }}>
              You’re all caught up.
            </Typography>
          )}
          <AnimatePresence initial={false}>
            {data?.items.map((n, i) => (
              <motion.div key={n.id} initial={reduce ? false : { opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: reduce ? 0 : i * 0.03 }}>
                <Box
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (!n.readAt) markRead({ ids: [n.id] });
                    setAnchor(null);
                    if (n.link) navigate(n.link);
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLElement).click()}
                  sx={{ px: 2, py: 1.5, cursor: 'pointer', borderBottom: `1px solid ${color.border}`, bgcolor: n.readAt ? 'transparent' : color.primaryTint, '&:hover': { bgcolor: color.surfaceMuted } }}
                >
                  <Stack direction="row" spacing={1.25}>
                    <Box sx={{ width: 6, height: 6, borderRadius: '50%', mt: 0.9, bgcolor: n.readAt ? 'transparent' : color.primary, flexShrink: 0 }} />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {n.title}
                      </Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {n.body}
                      </Typography>
                      <Typography variant="caption">{ago(n.createdAt)}</Typography>
                    </Box>
                  </Stack>
                </Box>
              </motion.div>
            ))}
          </AnimatePresence>
        </Box>
        <Box sx={{ p: 1, textAlign: 'center' }}>
          <Button size="small" component={RouterLink} to="/app/notifications" onClick={() => setAnchor(null)}>
            View all notifications
          </Button>
        </Box>
      </Popover>
    </>
  );
}

function UserMenu() {
  const { me, org } = useSession();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [logout] = useLogoutMutation();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  if (!me) return null;
  const go = (to: string) => {
    setAnchor(null);
    navigate(to);
  };
  return (
    <>
      <IconButton onClick={(e) => setAnchor(e.currentTarget)} aria-label="Account menu" sx={{ p: 0.5 }}>
        <UserAvatar name={me.user.name} size={32} />
      </IconButton>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }} slotProps={{ paper: { sx: { minWidth: 240, mt: 1 } } }}>
        <Box sx={{ px: 2, py: 1.25 }}>
          <Typography variant="subtitle2">{me.user.name}</Typography>
          <Typography variant="caption">{me.user.email}</Typography>
          {org && (
            <Typography variant="caption" component="div" sx={{ mt: 0.5 }}>
              {org.roles.map((r) => ROLE_LABELS[r]).join(' · ')}
            </Typography>
          )}
        </Box>
        <Divider />
        {org && (
          <MenuItem onClick={() => go('/app/profile')}>
            <ListItemIcon>
              <PersonOutlineRounded fontSize="small" />
            </ListItemIcon>
            Profile
          </MenuItem>
        )}
        {org && (
          <MenuItem onClick={() => go('/app/settings')}>
            <ListItemIcon>
              <SettingsOutlined fontSize="small" />
            </ListItemIcon>
            Settings
          </MenuItem>
        )}
        <MenuItem onClick={() => go('/app/help')}>
          <ListItemIcon>
            <HelpOutlineRounded fontSize="small" />
          </ListItemIcon>
          Help and support
        </MenuItem>
        <Divider />
        <MenuItem
          onClick={async () => {
            setAnchor(null);
            await logout().unwrap().catch(() => undefined);
            dispatch(loggedOut());
            dispatch(api.util.resetApiState());
            navigate('/login');
          }}
        >
          <ListItemIcon>
            <LogoutRounded fontSize="small" />
          </ListItemIcon>
          Sign out
        </MenuItem>
      </Menu>
    </>
  );
}

function MobileBottomNav({ onMore }: { onMore: () => void }) {
  const { pathname } = useLocation();
  const items = [
    { to: '/app', label: 'Home', icon: <HomeOutlined />, match: (p: string) => p === '/app' },
    { to: '/app/claims', label: 'Claims', icon: <ReceiptLongOutlined />, match: (p: string) => p.startsWith('/app/claims') },
    null,
    { to: '/app/vault', label: 'Vault', icon: <Inventory2Outlined />, match: (p: string) => p.startsWith('/app/vault') },
  ];
  return (
    <Box component="nav" aria-label="Quick navigation" sx={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 1100, bgcolor: '#fff', borderTop: `1px solid ${color.border}`, pb: 'env(safe-area-inset-bottom)' }}>
      <Stack direction="row" sx={{ height: 62 }}>
        {items.map((it, i) =>
          it === null ? (
            <Box key="capture" sx={{ flex: 1, display: 'grid', placeItems: 'center' }}>
              <Box
                component={RouterLink}
                to="/app/capture?camera=1"
                aria-label="Capture a receipt"
                sx={{ width: 54, height: 54, mt: -3, borderRadius: '50%', bgcolor: color.primary, color: '#fff', display: 'grid', placeItems: 'center', boxShadow: '0 10px 24px -8px rgba(36,74,60,0.6)', border: '4px solid #fff', '&:active': { transform: 'scale(0.96)' } }}
              >
                <PhotoCameraOutlined />
              </Box>
            </Box>
          ) : (
            <Box
              key={i}
              component={RouterLink}
              to={it.to}
              sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 0.25, textDecoration: 'none', color: it.match(pathname) ? color.primary : color.textSecondary, fontSize: '0.6875rem', fontWeight: 600 }}
            >
              {it.icon}
              {it.label}
            </Box>
          ),
        )}
        <Box component="button" onClick={onMore} sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 0.25, border: 0, bgcolor: 'transparent', color: color.textSecondary, fontSize: '0.6875rem', fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer' }}>
          <MoreHorizRounded />
          More
        </Box>
      </Stack>
    </Box>
  );
}

export function AppShell() {
  const isMobile = useIsMobile();
  const collapsed = useAppSelector((s) => s.ui.sidebarCollapsed);
  const [drawer, setDrawer] = useState(false);
  const location = useLocation();
  const reduce = useReducedMotion();
  const { org } = useSession();
  const left = isMobile ? 0 : collapsed ? COLLAPSED : EXPANDED;

  useEffect(() => {
    setDrawer(false);
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  const transitionKey = useMemo(() => location.pathname.split('/').slice(0, 4).join('/'), [location.pathname]);

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      <Box component="a" href="#main" sx={{ position: 'absolute', left: -9999, '&:focus': { left: 16, top: 16, zIndex: 2000, bgcolor: '#fff', p: 1, borderRadius: 1 } }}>
        Skip to content
      </Box>
      {!isMobile && <Sidebar />}
      {isMobile && (
        <Drawer open={drawer} onClose={() => setDrawer(false)} slotProps={{ paper: { sx: { width: 284, bgcolor: color.sidebar, display: 'flex', flexDirection: 'column' } } }}>
          <Box sx={{ height: 64, px: 2.25, display: 'flex', alignItems: 'center' }}>
            <Logo inverted size={26} />
          </Box>
          <SidebarContent collapsed={false} onNavigate={() => setDrawer(false)} />
        </Drawer>
      )}
      <motion.div initial={false} animate={{ paddingLeft: left }} transition={{ duration: reduce ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}>
        <Box component="header" sx={{ position: 'sticky', top: 0, zIndex: 1100, height: 64, bgcolor: 'rgba(245,245,241,0.86)', backdropFilter: 'saturate(140%) blur(8px)', borderBottom: `1px solid ${color.border}` }}>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ height: '100%', px: { xs: 1.5, md: 3 }, maxWidth: 1480, mx: 'auto' }}>
            {isMobile && (
              <IconButton onClick={() => setDrawer(true)} aria-label="Open navigation" edge="start">
                <MenuRounded />
              </IconButton>
            )}
            {isMobile && !org && <Logo size={24} />}
            <OrgSwitcher />
            {org?.isDemo && (
              <Tooltip title="Sample data. Nothing here is paid or sent to a bank.">
                <Box sx={{ px: 1, py: 0.25, borderRadius: 1, bgcolor: color.accentSoft, color: '#9C5640', fontSize: '0.6875rem', fontWeight: 700, display: { xs: 'none', sm: 'block' } }}>DEMO DATA</Box>
              </Tooltip>
            )}
            <Box sx={{ flex: 1 }} />
            {org && !isMobile && (
              <Button variant="contained" startIcon={<AddRounded />} component={RouterLink} to="/app/capture" sx={{ mr: 1 }}>
                Upload receipt
              </Button>
            )}
            {org && <NotificationsBell />}
            <UserMenu />
          </Stack>
        </Box>
        <Box component="main" id="main" sx={{ px: { xs: 2, md: 3 }, pt: { xs: 2.5, md: 3.5 }, pb: { xs: 12, md: 6 }, maxWidth: 1480, mx: 'auto' }}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={transitionKey} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? undefined : { opacity: 0, y: -4 }} transition={{ duration: 0.18, ease: 'easeOut' }}>
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </Box>
      </motion.div>
      {isMobile && org && <MobileBottomNav onMore={() => setDrawer(true)} />}
    </Box>
  );
}

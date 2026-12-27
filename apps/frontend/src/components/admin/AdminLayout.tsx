import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AppBar,
  Box,
  Button,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  Activity,
  Bell,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  Menu as MenuIcon,
  MessageSquare,
  Radio,
  ScrollText,
  Shield,
  Sparkles,
  Target,
  Trophy,
  Users,
} from 'lucide-react';
import { UserMenu } from '../auth/UserMenu';
import { AdminToastProvider } from './AdminToastContext';

const SIDEBAR_WIDTH = 240;
const SIDEBAR_COLLAPSED = 72;

const ADMIN_NAV_ITEMS = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/matches', label: 'Matches & Sim', icon: Trophy, end: false },
  { to: '/admin/users', label: 'Users', icon: Users, end: false },
  { to: '/admin/chat', label: 'Chat Moderation', icon: MessageSquare, end: false },
  { to: '/admin/predictions', label: 'Predictions', icon: Target, end: false },
  { to: '/admin/realtime', label: 'WebSockets', icon: Activity, end: false },
  { to: '/admin/ai', label: 'AI Services', icon: Sparkles, end: false },
  { to: '/admin/notifications', label: 'Push Alerts', icon: Bell, end: false },
  { to: '/admin/logs', label: 'Audit Logs', icon: ScrollText, end: false },
] as const;

export function AdminLayout() {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'));
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const activeNav =
    ADMIN_NAV_ITEMS.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
    ) ?? ADMIN_NAV_ITEMS[0];

  const drawerWidth = collapsed && isDesktop ? SIDEBAR_COLLAPSED : SIDEBAR_WIDTH;

  const sidebarContent = (
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: '#081222',
        borderRight: '1px solid',
        borderColor: 'divider',
      }}
    >
      <Toolbar
        sx={{
          px: collapsed && isDesktop ? 1.5 : 2,
          minHeight: 64,
          justifyContent: collapsed && isDesktop ? 'center' : 'space-between',
        }}
      >
        <Stack direction="row" spacing={1.25} alignItems="center">
          <Box
            sx={{
              width: 32,
              height: 32,
              borderRadius: 1,
              bgcolor: 'rgba(34, 197, 94, 0.16)',
              border: '1px solid rgba(34, 197, 94, 0.4)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'primary.main',
              flexShrink: 0,
            }}
          >
            <Shield size={17} />
          </Box>
          {(!collapsed || !isDesktop) && (
            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 800, lineHeight: 1.15 }}>
                Krikbuzz Admin
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.68rem' }}>
                Operations Console
              </Typography>
            </Box>
          )}
        </Stack>
        {isDesktop && (
          <IconButton
            size="small"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            sx={{ color: 'text.secondary', ml: collapsed ? 0 : 0.5 }}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </IconButton>
        )}
      </Toolbar>

      <Divider />

      <List sx={{ px: 1, py: 1.5, flexGrow: 1 }} aria-label="Admin navigation">
        {ADMIN_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isSelected = item.end
            ? location.pathname === item.to
            : location.pathname.startsWith(item.to);

          const button = (
            <ListItemButton
              key={item.to}
              component={NavLink}
              to={item.to}
              end={item.end}
              selected={isSelected}
              onClick={() => setMobileOpen(false)}
              sx={{
                borderRadius: 1,
                mb: 0.5,
                minHeight: 42,
                px: collapsed && isDesktop ? 1.5 : 1.75,
                justifyContent: collapsed && isDesktop ? 'center' : 'flex-start',
                '&.Mui-selected': {
                  bgcolor: 'rgba(34, 197, 94, 0.14)',
                  color: 'primary.light',
                  border: '1px solid rgba(34, 197, 94, 0.3)',
                  '& .MuiListItemIcon-root': {
                    color: 'primary.main',
                  },
                },
              }}
            >
              <ListItemIcon
                sx={{
                  minWidth: collapsed && isDesktop ? 0 : 34,
                  color: isSelected ? 'primary.main' : 'text.secondary',
                }}
              >
                <Icon size={18} />
              </ListItemIcon>
              {(!collapsed || !isDesktop) && (
                <ListItemText
                  primary={item.label}
                  primaryTypographyProps={{
                    fontSize: '0.86rem',
                    fontWeight: isSelected ? 700 : 500,
                  }}
                />
              )}
            </ListItemButton>
          );

          return collapsed && isDesktop ? (
            <Tooltip key={item.to} title={item.label} placement="right">
              {button}
            </Tooltip>
          ) : (
            button
          );
        })}
      </List>

      <Divider />
      <Box sx={{ p: 1.5 }}>
        <Button
          fullWidth
          variant="outlined"
          color="secondary"
          size="small"
          onClick={() => navigate('/')}
          startIcon={<Radio size={15} />}
          sx={{
            justifyContent: collapsed && isDesktop ? 'center' : 'flex-start',
            minWidth: 0,
            px: collapsed && isDesktop ? 1 : 1.5,
          }}
        >
          {(!collapsed || !isDesktop) && 'Fan Match Centre'}
        </Button>
      </Box>
    </Box>
  );

  return (
    <AdminToastProvider>
      <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
        {isDesktop ? (
          <Box
            component="nav"
            sx={{
              width: drawerWidth,
              flexShrink: 0,
              transition: 'width 180ms ease',
            }}
          >
            <Box
              sx={{
                position: 'fixed',
                top: 0,
                left: 0,
                bottom: 0,
                width: drawerWidth,
                transition: 'width 180ms ease',
                zIndex: 1200,
              }}
            >
              {sidebarContent}
            </Box>
          </Box>
        ) : (
          <Drawer
            variant="temporary"
            open={mobileOpen}
            onClose={() => setMobileOpen(false)}
            ModalProps={{ keepMounted: true }}
            PaperProps={{ sx: { width: SIDEBAR_WIDTH } }}
          >
            {sidebarContent}
          </Drawer>
        )}

        <Box sx={{ flexGrow: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <AppBar
            position="sticky"
            elevation={0}
            sx={{
              bgcolor: 'rgba(8, 18, 34, 0.9)',
              backdropFilter: 'blur(10px)',
              borderBottom: '1px solid',
              borderColor: 'divider',
            }}
          >
            <Toolbar
              sx={{ minHeight: 64, justifyContent: 'space-between', px: { xs: 1.5, sm: 3 } }}
            >
              <Stack direction="row" spacing={1.5} alignItems="center">
                {!isDesktop && (
                  <IconButton
                    edge="start"
                    color="inherit"
                    onClick={() => setMobileOpen(true)}
                    aria-label="Open admin navigation"
                  >
                    <MenuIcon size={20} />
                  </IconButton>
                )}
                <Box>
                  <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
                    {activeNav.label}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Krikbuzz Live Administrator Dashboard
                  </Typography>
                </Box>
              </Stack>

              <Stack direction="row" spacing={1.5} alignItems="center">
                <Button
                  size="small"
                  variant="text"
                  color="secondary"
                  startIcon={<Radio size={15} />}
                  onClick={() => navigate('/')}
                  sx={{ display: { xs: 'none', sm: 'inline-flex' } }}
                >
                  Match Centre
                </Button>
                <UserMenu />
              </Stack>
            </Toolbar>
          </AppBar>

          <Box
            component="main"
            sx={{
              flexGrow: 1,
              p: { xs: 1.5, sm: 2.5, md: 3 },
              maxWidth: 1600,
              width: '100%',
              mx: 'auto',
            }}
          >
            <Outlet />
          </Box>
        </Box>
      </Box>
    </AdminToastProvider>
  );
}

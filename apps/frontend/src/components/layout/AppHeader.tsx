import { useState } from 'react';
import { Link as RouterLink, useLocation, useParams } from 'react-router-dom';
import {
  AppBar,
  Box,
  Button,
  Container,
  Divider,
  IconButton,
  Link,
  Skeleton,
  Stack,
  Toolbar,
  Tooltip,
  Typography,
} from '@mui/material';
import { Bell, BellRing } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useBackendHealth } from '../../hooks/useBackendHealth';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useWicketNotifications } from '../../pwa/notificationManager';
import { useMatchStore } from '../../stores/matchStore';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { UserMenu } from '../auth/UserMenu';
import { BackendStatusBadge } from '../common/BackendStatusBadge';
import { CricketLogo } from '../common/CricketLogo';
import { ConnectionIndicator } from '../connection/ConnectionIndicator';
import { InstallAppButton } from '../pwa/InstallAppButton';
import { SettingsDialog } from '../pwa/SettingsDialog';

export function AppHeader() {
  const { pathname } = useLocation();
  const { matchId = 'demo' } = useParams();
  const { data, isLoading, isError, isFetching, latencyMs, refetch } = useBackendHealth();
  const { user, status } = useAuth();
  const wsStatus = useMatchStore((s) => s.connectionStatus);
  const wsRecovering = useMatchStore((s) => s.isRecovering);
  const isOnline = useOnlineStatus();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { flowState: pushFlowState } = useWicketNotifications(matchId);

  const isConnected = data?.status === 'ok';
  const isAuthenticated = status === 'authenticated' && Boolean(user);

  const navLinks = [
    { label: 'Live Match', to: `/match/${matchId}`, matchExact: true },
    { label: 'Scorecard', to: `/match/${matchId}/scorecard` },
    { label: 'Commentary', to: `/match/${matchId}/commentary` },
    { label: 'Stats', to: `/match/${matchId}/analytics` },
    { label: 'Leaderboard', to: `/match/${matchId}/leaderboard` },
  ];

  const isRootLive = pathname === '/' || pathname === `/match/${matchId}`;

  return (
    <AppBar
      position="sticky"
      elevation={0}
      sx={{
        backgroundColor: 'rgba(8, 18, 34, 0.94)',
        backdropFilter: 'blur(12px)',
        borderBottom: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
        zIndex: DESIGN_TOKENS.zIndex.header,
      }}
    >
      <Container maxWidth="xl">
        <Toolbar
          disableGutters
          sx={{ justifyContent: 'space-between', gap: { xs: 1, md: 2 }, minHeight: 62 }}
        >
          <Stack direction="row" spacing={{ xs: 1.5, md: 2.5 }} alignItems="center" minWidth={0}>
            <Link
              component={RouterLink}
              to="/"
              underline="none"
              sx={{ display: 'flex', alignItems: 'center', gap: 1.15, minWidth: 0, flexShrink: 0 }}
            >
              <CricketLogo size={32} />
              <Typography
                variant="h6"
                component="span"
                noWrap
                sx={{
                  color: DESIGN_TOKENS.colors.textPrimary,
                  fontWeight: 800,
                  fontSize: { xs: '1.05rem', sm: '1.22rem' },
                  letterSpacing: '-0.02em',
                  lineHeight: 1.1,
                }}
              >
                Krikbuzz{' '}
                <Box
                  component="span"
                  sx={{
                    color: DESIGN_TOKENS.colors.primaryMain,
                    fontStyle: 'italic',
                    fontWeight: 800,
                  }}
                >
                  Live
                </Box>
              </Typography>
            </Link>

            <Divider
              orientation="vertical"
              flexItem
              sx={{
                display: { xs: 'none', md: 'block' },
                my: 2,
                borderColor: DESIGN_TOKENS.colors.borderDefault,
              }}
            />

            <Box
              component="nav"
              aria-label="Primary match navigation"
              sx={{
                display: { xs: 'none', md: 'flex' },
                alignItems: 'center',
                gap: { md: 1, lg: 2.25 },
                height: 62,
              }}
            >
              {navLinks.map((item) => {
                const active = item.matchExact ? isRootLive : pathname === item.to;
                return (
                  <Box
                    key={item.label}
                    component={RouterLink}
                    to={item.to}
                    aria-current={active ? 'page' : undefined}
                    sx={{
                      position: 'relative',
                      height: '100%',
                      display: 'inline-flex',
                      alignItems: 'center',
                      px: 0.75,
                      textDecoration: 'none',
                      fontSize: '0.9rem',
                      fontWeight: active ? 600 : 500,
                      whiteSpace: 'nowrap',
                      color: active
                        ? DESIGN_TOKENS.colors.textPrimary
                        : DESIGN_TOKENS.colors.textSecondary,
                      transition: 'color 150ms ease',
                      '&:hover': {
                        color: DESIGN_TOKENS.colors.textPrimary,
                      },
                      '&::after': active
                        ? {
                            content: '""',
                            position: 'absolute',
                            left: 0,
                            right: 0,
                            bottom: 0,
                            height: '2.5px',
                            borderRadius: '2px 2px 0 0',
                            backgroundColor: DESIGN_TOKENS.colors.primaryMain,
                          }
                        : undefined,
                    }}
                  >
                    {item.label}
                  </Box>
                );
              })}
            </Box>
          </Stack>

          <Stack
            direction="row"
            spacing={{ xs: 0.75, sm: 1.1 }}
            alignItems="center"
            sx={{ minWidth: 0 }}
          >
            {/* Network WiFi signal & disconnected strike indicator */}
            <Box sx={{ display: 'flex', alignItems: 'center' }}>
              <BackendStatusBadge
                isLoading={isLoading}
                isError={isError}
                isConnected={isConnected}
                isFetching={isFetching}
                isOnline={isOnline}
                latencyMs={latencyMs}
                onRetry={() => {
                  void refetch();
                }}
              />
            </Box>

            {wsStatus !== 'IDLE' && wsStatus !== 'CONNECTED' && (
              <ConnectionIndicator status={wsStatus} isRecovering={wsRecovering} />
            )}

            <Box sx={{ display: { xs: 'none', sm: 'flex' }, alignItems: 'center' }}>
              <InstallAppButton variant="header" />
            </Box>

            <Tooltip
              title={
                pushFlowState === 'SUBSCRIBED'
                  ? 'Wicket push alerts active'
                  : 'Alerts, voice & app settings'
              }
            >
              <IconButton
                size="small"
                onClick={() => setSettingsOpen(true)}
                aria-label="Wicket alerts and preferences"
                sx={{
                  width: 36,
                  height: 36,
                  borderRadius: '50%',
                  color:
                    pushFlowState === 'SUBSCRIBED'
                      ? DESIGN_TOKENS.colors.primaryLight
                      : DESIGN_TOKENS.colors.textSecondary,
                  '&:hover': {
                    backgroundColor: DESIGN_TOKENS.colors.bgHover,
                    color: DESIGN_TOKENS.colors.textPrimary,
                  },
                }}
              >
                {pushFlowState === 'SUBSCRIBED' ? <BellRing size={19} /> : <Bell size={19} />}
              </IconButton>
            </Tooltip>

            {status === 'initializing' ? (
              <Skeleton variant="rounded" width={92} height={34} />
            ) : isAuthenticated ? (
              <UserMenu />
            ) : (
              <Stack direction="row" spacing={0.75} alignItems="center" sx={{ flexShrink: 0 }}>
                <Button
                  component={RouterLink}
                  to="/login"
                  variant="outlined"
                  color="secondary"
                  size="small"
                  sx={{ minHeight: 34, px: { xs: 1.1, sm: 1.6 }, whiteSpace: 'nowrap' }}
                >
                  Login
                </Button>
                <Button
                  component={RouterLink}
                  to="/signup"
                  variant="contained"
                  color="primary"
                  size="small"
                  sx={{
                    minHeight: 34,
                    px: { xs: 1.1, sm: 1.6 },
                    whiteSpace: 'nowrap',
                    display: { xs: 'none', sm: 'inline-flex' },
                  }}
                >
                  Sign up
                </Button>
              </Stack>
            )}
          </Stack>
        </Toolbar>
      </Container>
      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        matchId={matchId}
        isOffline={!isOnline}
      />
    </AppBar>
  );
}

import { useState, type MouseEvent } from 'react';
import { Box, Menu, MenuItem, Paper, Stack, Typography } from '@mui/material';
import { MessageCircle, MoreHorizontal, Radio, Settings, Target, Trophy } from 'lucide-react';
import { Link as RouterLink, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { InstallAppButton } from '../pwa/InstallAppButton';
import { SettingsDialog } from '../pwa/SettingsDialog';

export function MobileBottomNav() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { matchId = 'demo' } = useParams();
  const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const isOnline = useOnlineStatus();

  const navItems = [
    { label: 'Live', to: `/match/${matchId}`, icon: Radio, matchExact: true },
    { label: 'Predict', to: `/match/${matchId}/predictions`, icon: Target },
    { label: 'Chat', to: `/match/${matchId}/chat`, icon: MessageCircle },
    { label: 'Rankings', to: `/match/${matchId}/leaderboard`, icon: Trophy },
  ];

  const isRootLive = pathname === '/' || pathname === `/match/${matchId}`;
  const isMoreActive =
    pathname === `/match/${matchId}/ask` ||
    pathname === `/match/${matchId}/scorecard` ||
    pathname === `/match/${matchId}/commentary` ||
    pathname === `/match/${matchId}/analytics` ||
    pathname === `/match/${matchId}/info`;

  const handleOpenMore = (event: MouseEvent<HTMLButtonElement>) => {
    setMoreAnchor(event.currentTarget);
  };

  return (
    <Paper
      component="nav"
      aria-label="Mobile match navigation"
      elevation={0}
      sx={{
        display: { xs: 'block', md: 'none' },
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: DESIGN_TOKENS.zIndex.bottomNav,
        backgroundColor: 'rgba(10, 21, 37, 0.96)',
        backdropFilter: 'blur(12px)',
        borderTop: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
        pb: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
          minHeight: 60,
        }}
      >
        {navItems.map((item) => {
          const IconComponent = item.icon;
          const active = item.matchExact ? isRootLive : pathname === item.to;

          return (
            <Box
              key={item.label}
              component={RouterLink}
              to={item.to}
              aria-current={active ? 'page' : undefined}
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                textDecoration: 'none',
                minHeight: 48,
                py: 0.75,
                color: active
                  ? DESIGN_TOKENS.colors.primaryMain
                  : DESIGN_TOKENS.colors.textSecondary,
                borderTop: active
                  ? `2px solid ${DESIGN_TOKENS.colors.primaryMain}`
                  : '2px solid transparent',
                transition: 'color 160ms ease',
              }}
            >
              <Stack alignItems="center" spacing={0.25}>
                <IconComponent size={18} aria-hidden="true" />
                <Typography
                  sx={{
                    fontSize: '0.68rem',
                    fontWeight: active ? 700 : 500,
                    lineHeight: 1.1,
                  }}
                >
                  {item.label}
                </Typography>
              </Stack>
            </Box>
          );
        })}

        <Box
          component="button"
          type="button"
          aria-label="More match views"
          aria-haspopup="true"
          aria-expanded={Boolean(moreAnchor)}
          onClick={handleOpenMore}
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 48,
            py: 0.75,
            border: 0,
            background: 'transparent',
            cursor: 'pointer',
            color: isMoreActive
              ? DESIGN_TOKENS.colors.primaryMain
              : DESIGN_TOKENS.colors.textSecondary,
            borderTop: isMoreActive
              ? `2px solid ${DESIGN_TOKENS.colors.primaryMain}`
              : '2px solid transparent',
          }}
        >
          <Stack alignItems="center" spacing={0.25}>
            <MoreHorizontal size={18} aria-hidden="true" />
            <Typography
              sx={{ fontSize: '0.68rem', fontWeight: isMoreActive ? 700 : 500, lineHeight: 1.1 }}
            >
              More
            </Typography>
          </Stack>
        </Box>
      </Box>

      <Menu
        anchorEl={moreAnchor}
        open={Boolean(moreAnchor)}
        onClose={() => setMoreAnchor(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <MenuItem
          onClick={() => {
            setMoreAnchor(null);
            navigate(`/match/${matchId}/ask`);
          }}
        >
          Ask the Match (AI)
        </MenuItem>
        <MenuItem
          onClick={() => {
            setMoreAnchor(null);
            navigate(`/match/${matchId}/scorecard`);
          }}
        >
          Scorecard
        </MenuItem>
        <MenuItem
          onClick={() => {
            setMoreAnchor(null);
            navigate(`/match/${matchId}/commentary`);
          }}
        >
          Commentary
        </MenuItem>
        <MenuItem
          onClick={() => {
            setMoreAnchor(null);
            navigate(`/match/${matchId}/analytics`);
          }}
        >
          Analytics
        </MenuItem>
        <MenuItem
          onClick={() => {
            setMoreAnchor(null);
            navigate(`/match/${matchId}/info`);
          }}
        >
          Match Info &amp; Playing XI
        </MenuItem>
        <MenuItem
          onClick={() => {
            setMoreAnchor(null);
            setSettingsOpen(true);
          }}
        >
          <Stack direction="row" spacing={1} alignItems="center">
            <Settings size={16} />
            <span>Alerts, Voice &amp; Offline Settings</span>
          </Stack>
        </MenuItem>
        <InstallAppButton variant="menu-item" onActionComplete={() => setMoreAnchor(null)} />
      </Menu>

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        matchId={matchId}
        isOffline={!isOnline}
      />
    </Paper>
  );
}

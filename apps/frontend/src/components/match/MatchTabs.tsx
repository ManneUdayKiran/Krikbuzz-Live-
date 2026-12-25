import { Box, Button, Stack } from '@mui/material';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface MatchTabsProps {
  matchId: string;
}

export function MatchTabs({ matchId }: MatchTabsProps) {
  const { pathname } = useLocation();
  const base = `/match/${matchId}`;

  const tabs = [
    { label: 'Live', to: base, exact: true },
    { label: 'Predict', to: `${base}/predictions` },
    { label: 'Chat', to: `${base}/chat` },
    { label: 'Rankings', to: `${base}/leaderboard` },
    { label: 'Ask AI', to: `${base}/ask` },
    { label: 'Scorecard', to: `${base}/scorecard` },
    { label: 'Commentary', to: `${base}/commentary` },
    { label: 'Analytics', to: `${base}/analytics` },
    { label: 'Match Info', to: `${base}/info` },
  ];

  return (
    <Box
      component="nav"
      aria-label="Match sections"
      sx={{
        display: { xs: 'flex', md: 'none' },
        overflowX: 'auto',
        pb: 0.5,
      }}
    >
      <Stack direction="row" spacing={0.75}>
        {tabs.map((tab) => {
          const active = tab.exact ? pathname === '/' || pathname === base : pathname === tab.to;
          return (
            <Button
              key={tab.label}
              component={RouterLink}
              to={tab.to}
              size="small"
              aria-current={active ? 'page' : undefined}
              sx={{
                whiteSpace: 'nowrap',
                flexShrink: 0,
                px: 1.5,
                py: 0.5,
                borderRadius: '6px',
                backgroundColor: active
                  ? DESIGN_TOKENS.colors.primaryMain
                  : DESIGN_TOKENS.colors.bgPaper,
                color: active ? '#04120A' : DESIGN_TOKENS.colors.textSecondary,
                border: `1px solid ${active ? DESIGN_TOKENS.colors.primaryMain : DESIGN_TOKENS.colors.borderDefault}`,
              }}
            >
              {tab.label}
            </Button>
          );
        })}
      </Stack>
    </Box>
  );
}

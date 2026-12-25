import type { ReactNode } from 'react';
import { Box, Container, Link } from '@mui/material';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { AppHeader } from './AppHeader';
import { InAppPushToast } from '../pwa/InAppPushToast';
import { MobileBottomNav } from './MobileBottomNav';

interface AppLayoutProps {
  children: ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: 'background.default',
        overflowX: 'hidden',
      }}
    >
      <Link
        href="#main-content"
        sx={{
          position: 'absolute',
          left: '-9999px',
          top: 8,
          zIndex: DESIGN_TOKENS.zIndex.skipLink,
          px: 2,
          py: 1,
          borderRadius: 1,
          backgroundColor: 'primary.main',
          color: 'primary.contrastText',
          fontWeight: 700,
          '&:focus': {
            left: 16,
          },
        }}
      >
        Skip to main content
      </Link>

      <AppHeader />
      <InAppPushToast />

      <Container
        id="main-content"
        maxWidth="xl"
        component="main"
        sx={{
          flexGrow: 1,
          py: { xs: 2, md: 3 },
          pb: { xs: 'calc(76px + env(safe-area-inset-bottom, 0px))', md: 4 },
          px: { xs: 1.5, sm: 2.5, md: 3 },
        }}
      >
        {children}
      </Container>

      <MobileBottomNav />
    </Box>
  );
}

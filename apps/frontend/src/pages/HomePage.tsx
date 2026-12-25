import { Alert, Box, Card, CardContent, Chip, Grid2, Stack, Typography } from '@mui/material';
import { Bot, MessageSquare, Radio, Trophy } from 'lucide-react';
import { BackendStatusBadge } from '../components/common/BackendStatusBadge';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingState } from '../components/common/LoadingState';
import { LiveMatchPreviewCard } from '../components/scoreboard/LiveMatchPreviewCard';
import { useAuth } from '../hooks/useAuth';
import { useBackendHealth } from '../hooks/useBackendHealth';

const PLANNED_MODULES = [
  {
    title: 'Live Scoreboard & Ball Stream',
    description:
      'Real-time WebSocket delivery stream with sequence replay and automatic missed-ball recovery.',
    icon: Radio,
    accentColor: '#22C55E',
  },
  {
    title: 'Over Predictions & Leaderboard',
    description:
      'Predict runs per over across 0-5, 6-10, and 11+ buckets to climb the live match leaderboard.',
    icon: Trophy,
    accentColor: '#38BDF8',
  },
  {
    title: 'Moderated Fan Chat',
    description:
      'Rate-limited real-time supporter rooms protected by automated AI content moderation.',
    icon: MessageSquare,
    accentColor: '#A855F7',
  },
  {
    title: 'Grounded Match AI',
    description:
      'AI-generated ball commentary, innings summaries, and grounded Q&A anchored to match state.',
    icon: Bot,
    accentColor: '#EF4444',
  },
] as const;

export function HomePage() {
  const { data, isLoading, isError, error, isFetching, refetch } = useBackendHealth();
  const { sessionNotice, clearNotice } = useAuth();
  const isConnected = data?.status === 'ok';

  return (
    <Stack spacing={4}>
      {sessionNotice && (
        <Alert severity="info" onClose={clearNotice}>
          {sessionNotice}
        </Alert>
      )}

      <Card>
        <CardContent sx={{ p: { xs: 3, md: 4 } }}>
          <Stack spacing={2.5}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              justifyContent="space-between"
              alignItems={{ xs: 'flex-start', sm: 'center' }}
              spacing={1.5}
            >
              <Chip
                label="Module 5 · Realtime WebSocket Ready"
                size="small"
                sx={{
                  backgroundColor: 'rgba(34, 197, 94, 0.14)',
                  color: 'primary.main',
                  fontWeight: 600,
                }}
              />
              <BackendStatusBadge
                isLoading={isLoading}
                isError={isError}
                isConnected={isConnected}
                isFetching={isFetching}
                onRetry={() => {
                  void refetch();
                }}
              />
            </Stack>

            <Typography
              variant="h4"
              component="h1"
              sx={{ fontSize: { xs: '1.75rem', md: '2.25rem' } }}
            >
              Krikbuzz Live Match Centre
            </Typography>

            <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 720 }}>
              Real-time cricket match centre engineered for ball-by-ball WebSocket broadcasting,
              live over predictions, moderated fan chat, and grounded AI commentary.
            </Typography>

            {isLoading && <LoadingState message="Checking backend health (/api/health)..." />}

            {isError && (
              <ErrorState
                title="Backend unavailable"
                message={
                  error instanceof Error
                    ? `Could not reach backend health endpoint: ${error.message}`
                    : 'Could not reach backend health endpoint.'
                }
                onRetry={() => {
                  void refetch();
                }}
              />
            )}

            {isConnected && (
              <Box
                sx={{
                  p: 2,
                  borderRadius: 0.75,
                  border: '1px solid rgba(34, 197, 94, 0.3)',
                  backgroundColor: 'rgba(34, 197, 94, 0.08)',
                }}
              >
                <Typography variant="body2" sx={{ color: 'primary.main', fontWeight: 600 }}>
                  Backend API connected (/api/health returned status: &quot;ok&quot;)
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Live match telemetry and scoreboard views are active below via native WebSocket
                  replay and streaming.
                </Typography>
              </Box>
            )}
          </Stack>
        </CardContent>
      </Card>

      <LiveMatchPreviewCard matchId="demo" />

      <Box>
        <Typography variant="h6" sx={{ mb: 2 }}>
          Match Centre Architecture Roadmap
        </Typography>
        <Grid2 container spacing={2.5}>
          {PLANNED_MODULES.map((item) => {
            const IconComponent = item.icon;
            return (
              <Grid2 key={item.title} size={{ xs: 12, sm: 6 }}>
                <Card sx={{ height: '100%' }}>
                  <CardContent sx={{ p: 3 }}>
                    <Stack spacing={1.5}>
                      <Box
                        sx={{
                          width: 40,
                          height: 40,
                          borderRadius: 0.75,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: `${item.accentColor}1A`,
                          color: item.accentColor,
                        }}
                      >
                        <IconComponent size={20} />
                      </Box>
                      <Typography variant="subtitle1" fontWeight={600}>
                        {item.title}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {item.description}
                      </Typography>
                    </Stack>
                  </CardContent>
                </Card>
              </Grid2>
            );
          })}
        </Grid2>
      </Box>
    </Stack>
  );
}

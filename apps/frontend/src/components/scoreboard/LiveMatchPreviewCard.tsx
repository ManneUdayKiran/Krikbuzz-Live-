import { Box, Button, Card, CardContent, Chip, Stack, Typography } from '@mui/material';
import { RefreshCw } from 'lucide-react';
import { useMatchSocket } from '../../hooks/useMatchSocket';
import { useMatchStore } from '../../stores/matchStore';

interface ConnectionBadgeStyle {
  label: string;
  color: string;
  backgroundColor: string;
}

function getBadgeStyle(status: string, isRecovering: boolean): ConnectionBadgeStyle {
  if (isRecovering) {
    return {
      label: 'SYNCING',
      color: '#38BDF8',
      backgroundColor: 'rgba(56, 189, 248, 0.14)',
    };
  }

  switch (status) {
    case 'CONNECTED':
      return {
        label: 'LIVE',
        color: '#22C55E',
        backgroundColor: 'rgba(34, 197, 94, 0.14)',
      };
    case 'RECONNECTING':
    case 'CONNECTING':
      return {
        label: 'RECONNECTING',
        color: '#F59E0B',
        backgroundColor: 'rgba(245, 158, 11, 0.14)',
      };
    case 'OFFLINE':
      return {
        label: 'OFFLINE',
        color: '#94A3B8',
        backgroundColor: 'rgba(148, 163, 184, 0.16)',
      };
    default:
      return {
        label: 'CONNECTION ERROR',
        color: '#EF4444',
        backgroundColor: 'rgba(239, 68, 68, 0.14)',
      };
  }
}

export function LiveMatchPreviewCard({ matchId = 'demo' }: { matchId?: string }) {
  const { connectionStatus, isRecovering, lastProcessedSeq, error, retryConnection } =
    useMatchSocket(matchId);

  const matchTitle = useMatchStore((s) => s.matchTitle);
  const battingTeam = useMatchStore((s) => s.battingTeam);
  const score = useMatchStore((s) => s.score);
  const wickets = useMatchStore((s) => s.wickets);
  const overs = useMatchStore((s) => s.overs);
  const runRate = useMatchStore((s) => s.runRate);
  const recentDeliveries = useMatchStore((s) => s.recentDeliveries);
  const connectionMessage = useMatchStore((s) => s.connectionMessage);
  const lastUpdatedAt = useMatchStore((s) => s.lastUpdatedAt);

  const badge = getBadgeStyle(connectionStatus, isRecovering);
  const lastSix = recentDeliveries.slice(-6);
  const showRetry =
    connectionStatus === 'ERROR' || connectionStatus === 'CLOSED' || connectionStatus === 'OFFLINE';

  return (
    <Card>
      <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
        <Stack spacing={2}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1}
          >
            <Box>
              <Typography variant="overline" color="text.secondary">
                Realtime WebSocket Match Stream
              </Typography>
              <Typography variant="h6" fontWeight={700}>
                {matchTitle || `Match (${matchId})`}
              </Typography>
            </Box>

            <Stack direction="row" spacing={1} alignItems="center">
              <Chip
                label={badge.label}
                size="small"
                sx={{
                  color: badge.color,
                  backgroundColor: badge.backgroundColor,
                  fontWeight: 700,
                }}
              />
              {showRetry && (
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<RefreshCw size={14} />}
                  onClick={() => {
                    void retryConnection();
                  }}
                >
                  Retry Stream
                </Button>
              )}
            </Stack>
          </Stack>

          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'baseline' }}
            spacing={1}
          >
            <Stack direction="row" spacing={1.5} alignItems="baseline">
              {battingTeam && (
                <Typography variant="subtitle1" color="text.secondary" fontWeight={600}>
                  {battingTeam.shortName}
                </Typography>
              )}
              <Typography variant="h4" fontWeight={800}>
                {score}/{wickets}
              </Typography>
              <Typography variant="subtitle1" color="text.secondary">
                ({overs} ov)
              </Typography>
            </Stack>

            <Stack direction="row" spacing={2}>
              <Typography variant="body2" color="text.secondary">
                CRR: <strong>{runRate.toFixed(2)}</strong>
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Seq: <strong>{lastProcessedSeq}</strong>
              </Typography>
            </Stack>
          </Stack>

          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
            <Typography variant="caption" color="text.secondary" sx={{ mr: 0.5 }}>
              Last 6 deliveries:
            </Typography>
            {lastSix.length === 0 ? (
              <Typography variant="caption" color="text.secondary">
                Awaiting deliveries
              </Typography>
            ) : (
              lastSix.map((ball) => (
                <Chip
                  key={ball.seq}
                  size="small"
                  label={
                    ball.isWicket
                      ? 'W'
                      : ball.extraType === 'WIDE'
                        ? `${ball.runs}Wd`
                        : ball.extraType === 'NO_BALL'
                          ? `${ball.runs}Nb`
                          : String(ball.runs)
                  }
                  sx={{
                    fontWeight: 700,
                    backgroundColor: ball.isWicket
                      ? 'rgba(239, 68, 68, 0.2)'
                      : ball.runsOffBat >= 4
                        ? 'rgba(168, 85, 247, 0.2)'
                        : 'rgba(148, 163, 184, 0.14)',
                    color: ball.isWicket
                      ? '#EF4444'
                      : ball.runsOffBat >= 4
                        ? '#A855F7'
                        : 'text.primary',
                  }}
                />
              ))
            )}
          </Stack>

          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            spacing={0.5}
          >
            <Typography variant="caption" color={error ? 'error.main' : 'text.secondary'}>
              {error ?? connectionMessage ?? 'Streaming live deliveries over /ws'}
            </Typography>
            {lastUpdatedAt && (
              <Typography variant="caption" color="text.secondary">
                Updated: {new Date(lastUpdatedAt).toLocaleTimeString()}
              </Typography>
            )}
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

import { Grid2, Stack } from '@mui/material';
import { useParams } from 'react-router-dom';
import { DEMO_MATCH_ID } from '@krikbuzz/shared';
import { FanChatPanel } from '../components/chat/FanChatPanel';
import { LeaderboardPanel } from '../components/leaderboard/LeaderboardPanel';
import { PredictionCard } from '../components/predictions/PredictionCard';
import { LiveScoreboard } from '../components/scoreboard/LiveScoreboard';

export function FanChatPage() {
  const { matchId = DEMO_MATCH_ID } = useParams();

  return (
    <Stack spacing={2.5}>
      <LiveScoreboard matchId={matchId} />

      <Grid2 container spacing={2}>
        <Grid2 size={{ xs: 12, lg: 8 }}>
          <FanChatPanel matchId={matchId} listHeight="min(60vh, 540px)" />
        </Grid2>
        <Grid2 size={{ xs: 12, lg: 4 }}>
          <Stack spacing={2}>
            <PredictionCard matchId={matchId} compact />
            <LeaderboardPanel matchId={matchId} compact />
          </Stack>
        </Grid2>
      </Grid2>
    </Stack>
  );
}

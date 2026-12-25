import { useParams } from 'react-router-dom';
import { Stack } from '@mui/material';
import { DEMO_MATCH_ID } from '@krikbuzz/shared';
import { LeaderboardPanel } from '../components/leaderboard/LeaderboardPanel';

export function LeaderboardPage() {
  const { matchId = DEMO_MATCH_ID } = useParams();

  return (
    <Stack spacing={2.5}>
      <LeaderboardPanel matchId={matchId} />
    </Stack>
  );
}

import { Stack } from '@mui/material';
import { DEMO_MATCH_ID } from '@krikbuzz/shared';
import { useParams } from 'react-router-dom';
import { AskMatchPanel } from '../components/ask/AskMatchPanel';
import { LiveScoreboard } from '../components/scoreboard/LiveScoreboard';

export function AskMatchPage() {
  const { matchId = DEMO_MATCH_ID } = useParams();

  return (
    <Stack spacing={2}>
      <LiveScoreboard matchId={matchId} />
      <AskMatchPanel matchId={matchId} />
    </Stack>
  );
}

import { useState } from 'react';
import { Button, Collapse, Stack } from '@mui/material';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useHistoricalSummaries } from '../../hooks/useInningsSummary';
import { InningsSummaryCard } from './InningsSummaryCard';

interface PreviousMatchSummaryProps {
  matchId: string;
  currentCycle: number | null;
}

export function PreviousMatchSummary({ matchId, currentCycle }: PreviousMatchSummaryProps) {
  const [expanded, setExpanded] = useState(false);
  const historyQuery = useHistoricalSummaries(matchId, 4);

  const previousItems = (historyQuery.data?.summaries ?? []).filter(
    (item) => currentCycle === null || item.cycle < currentCycle,
  );

  if (previousItems.length === 0) {
    return null;
  }

  return (
    <Stack spacing={1}>
      <Button
        size="small"
        variant="outlined"
        color="secondary"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        endIcon={expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        sx={{ alignSelf: 'flex-start' }}
      >
        Previous Match Summaries ({previousItems.length})
      </Button>

      <Collapse in={expanded}>
        <Stack spacing={1.5}>
          {previousItems.map((item) => (
            <InningsSummaryCard key={item.inningsId} summary={item} compact />
          ))}
        </Stack>
      </Collapse>
    </Stack>
  );
}

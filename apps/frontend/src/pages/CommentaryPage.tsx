import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Stack } from '@mui/material';
import { DEMO_MATCH_ID, type BallEvent } from '@krikbuzz/shared';
import { ErrorState } from '../components/common/ErrorState';
import { CommentaryFeed } from '../components/commentary/CommentaryFeed';
import { useCommentaryHistory } from '../hooks/useMatchQueries';
import type { CommentaryFilterType } from '../services/matchApi';
import { useMatchStore } from '../stores/matchStore';
import { matchesCommentaryFilter } from '../utils/deliveryPresentation';

export function CommentaryPage() {
  const { matchId = DEMO_MATCH_ID } = useParams();
  const [filter, setFilter] = useState<CommentaryFilterType>('all');

  const liveBalls = useMatchStore((s) => s.recentDeliveries);
  const commentaryBySeq = useMatchStore((s) => s.commentaryBySeq);
  const historyQuery = useCommentaryHistory(matchId, { filter });

  const mergedBalls = useMemo(() => {
    const bySeq = new Map<number, BallEvent>();
    for (const page of historyQuery.data?.pages ?? []) {
      for (const ball of page.balls) {
        bySeq.set(ball.seq, ball);
      }
    }
    for (const ball of liveBalls) {
      if (matchesCommentaryFilter(ball, filter)) {
        bySeq.set(ball.seq, ball);
      }
    }
    // Apply any fresher WebSocket / recovered commentary revisions cleanly over stale REST pages
    for (const [seq, ball] of bySeq.entries()) {
      const rev = commentaryBySeq[seq];
      if (rev && rev.version >= (ball.commentaryVersion ?? 0)) {
        bySeq.set(seq, {
          ...ball,
          commentary: rev.text,
          commentaryStatus: rev.status,
          commentarySource: rev.source,
          commentaryVersion: rev.version,
          commentaryModel: rev.model,
          commentaryGeneratedAt: rev.generatedAt,
        });
      }
    }
    return Array.from(bySeq.values());
  }, [historyQuery.data, liveBalls, commentaryBySeq, filter]);

  return (
    <Stack spacing={2}>
      {historyQuery.isError && (
        <ErrorState
          title="Could not load commentary history"
          message={
            historyQuery.error instanceof Error
              ? historyQuery.error.message
              : 'Unable to fetch historical commentary.'
          }
          onRetry={() => {
            void historyQuery.refetch();
          }}
        />
      )}

      <CommentaryFeed
        title="Full Ball-by-Ball Commentary"
        balls={mergedBalls}
        filter={filter}
        onFilterChange={setFilter}
        isLoading={historyQuery.isLoading}
        hasMoreHistory={Boolean(historyQuery.hasNextPage)}
        isFetchingMore={historyQuery.isFetchingNextPage}
        onLoadMore={() => {
          void historyQuery.fetchNextPage();
        }}
        maxHeight={680}
        scopeNote={`Filtered server-side across committed deliveries (${filter})`}
      />
    </Stack>
  );
}

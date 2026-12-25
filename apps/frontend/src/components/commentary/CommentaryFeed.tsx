import { useEffect, useRef, useState } from 'react';
import { Box, Button, Chip, Stack, Typography } from '@mui/material';
import { ArrowUp, History, Sparkles } from 'lucide-react';
import type { BallEvent } from '@krikbuzz/shared';
import type { CommentaryFilterType } from '../../services/matchApi';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { matchesCommentaryFilter } from '../../utils/deliveryPresentation';
import { EmptyState } from '../common/EmptyState';
import { CommentarySkeleton } from '../common/LoadingSkeleton';
import { SectionCard } from '../common/SectionCard';
import { CommentaryItem } from './CommentaryItem';

const FILTER_OPTIONS: Array<{ value: CommentaryFilterType; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'boundaries', label: 'Boundaries' },
  { value: 'wickets', label: 'Wickets' },
  { value: 'fours', label: 'Fours' },
  { value: 'sixes', label: 'Sixes' },
  { value: 'extras', label: 'Extras' },
];

interface CommentaryFeedProps {
  title?: string;
  balls: BallEvent[];
  filter: CommentaryFilterType;
  onFilterChange: (nextFilter: CommentaryFilterType) => void;
  isLoading?: boolean;
  hasMoreHistory?: boolean;
  isFetchingMore?: boolean;
  onLoadMore?: () => void;
  maxHeight?: number | string;
  scopeNote?: string;
}

export function CommentaryFeed({
  title = 'Live commentary',
  balls,
  filter,
  onFilterChange,
  isLoading = false,
  hasMoreHistory = false,
  isFetchingMore = false,
  onLoadMore,
  maxHeight = 560,
  scopeNote,
}: CommentaryFeedProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [isScrolledAway, setIsScrolledAway] = useState(false);
  const [unseenCount, setUnseenCount] = useState(0);
  const prevTopSeqRef = useRef<number | null>(null);

  const newestFirst = [...balls]
    .filter((b) => matchesCommentaryFilter(b, filter))
    .sort((a, b) => b.seq - a.seq);

  const topSeq = newestFirst[0]?.seq ?? null;

  useEffect(() => {
    if (topSeq !== null && prevTopSeqRef.current !== null && topSeq > prevTopSeqRef.current) {
      if (isScrolledAway) {
        setUnseenCount((c) => c + 1);
      }
    }
    prevTopSeqRef.current = topSeq;
  }, [topSeq, isScrolledAway]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) {
      return;
    }
    const scrolledDown = el.scrollTop > 80;
    setIsScrolledAway(scrolledDown);
    if (!scrolledDown && unseenCount > 0) {
      setUnseenCount(0);
    }
  };

  const jumpToLatest = () => {
    const el = scrollContainerRef.current;
    if (el) {
      const reduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    }
    setIsScrolledAway(false);
    setUnseenCount(0);
  };

  return (
    <SectionCard contentSx={{ p: 0, '&:last-child': { pb: 0 } }}>
      <Stack sx={{ position: 'relative' }}>
        {/* Header strip matching screenshot: [Sparkles] Live commentary [AI] + subtle filters */}
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={1.25}
          sx={{
            px: { xs: 2, sm: 2.5 },
            py: 1.5,
            borderBottom: `1px solid ${DESIGN_TOKENS.colors.borderSubtle}`,
          }}
        >
          <Stack direction="row" spacing={1} alignItems="center">
            <Sparkles size={17} color={DESIGN_TOKENS.colors.primaryMain} aria-hidden="true" />
            <Typography
              variant="h6"
              component="h2"
              sx={{ fontSize: '1.05rem', fontWeight: 700, color: DESIGN_TOKENS.colors.textPrimary }}
            >
              {title}
            </Typography>
            <Chip
              size="small"
              label="AI"
              sx={{
                height: 20,
                px: 0.25,
                fontSize: '0.68rem',
                fontWeight: 700,
                borderRadius: '4px',
                backgroundColor: 'rgba(34, 197, 94, 0.1)',
                color: DESIGN_TOKENS.colors.primaryLight,
                border: `1px solid ${DESIGN_TOKENS.colors.primaryMain}66`,
              }}
            />
          </Stack>

          <Stack
            direction="row"
            spacing={0.5}
            flexWrap="wrap"
            useFlexGap
            role="group"
            aria-label="Commentary filters"
          >
            {FILTER_OPTIONS.map((opt) => {
              const selected = filter === opt.value;
              return (
                <Chip
                  key={opt.value}
                  label={opt.label}
                  size="small"
                  clickable
                  aria-pressed={selected}
                  onClick={() => {
                    onFilterChange(opt.value);
                    setUnseenCount(0);
                  }}
                  sx={{
                    height: 24,
                    fontSize: '0.72rem',
                    fontWeight: selected ? 700 : 500,
                    backgroundColor: selected
                      ? DESIGN_TOKENS.colors.primaryMain
                      : 'rgba(17, 32, 54, 0.7)',
                    color: selected ? '#04120A' : DESIGN_TOKENS.colors.textSecondary,
                    border: `1px solid ${
                      selected
                        ? DESIGN_TOKENS.colors.primaryMain
                        : DESIGN_TOKENS.colors.borderSubtle
                    }`,
                  }}
                />
              );
            })}
          </Stack>
        </Stack>

        {isScrolledAway && unseenCount > 0 && (
          <Box
            sx={{
              position: 'sticky',
              top: 8,
              zIndex: DESIGN_TOKENS.zIndex.floatingPill,
              display: 'flex',
              justifyContent: 'center',
              pt: 1,
            }}
          >
            <Button
              size="small"
              variant="contained"
              color="secondary"
              startIcon={<ArrowUp size={14} />}
              onClick={jumpToLatest}
              sx={{ borderRadius: '999px', px: 2 }}
            >
              {unseenCount} new {unseenCount === 1 ? 'ball' : 'balls'} • Jump to latest
            </Button>
          </Box>
        )}

        {isLoading ? (
          <Box sx={{ p: 2 }}>
            <CommentarySkeleton />
          </Box>
        ) : newestFirst.length === 0 ? (
          <Box sx={{ p: 2.5 }}>
            <EmptyState
              title="No matching deliveries"
              description="No deliveries match the selected commentary filter yet."
            />
          </Box>
        ) : (
          <Box
            ref={scrollContainerRef}
            onScroll={handleScroll}
            sx={{
              maxHeight,
              overflowY: 'auto',
              px: { xs: 2, sm: 2.5 },
              py: 1,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {newestFirst.map((ball) => {
              const overEnd = filter === 'all' && ball.isLegal && ball.ball === 6;
              return (
                <CommentaryItem
                  key={`${ball.matchId}-${ball.seq}`}
                  ball={ball}
                  showOverSeparator={overEnd}
                />
              );
            })}

            {hasMoreHistory && onLoadMore && (
              <Box sx={{ py: 1.5, textAlign: 'center' }}>
                <Button
                  size="small"
                  variant="outlined"
                  color="secondary"
                  startIcon={<History size={14} />}
                  disabled={isFetchingMore}
                  onClick={onLoadMore}
                >
                  {isFetchingMore ? 'Loading earlier deliveries...' : 'Load Earlier Deliveries'}
                </Button>
              </Box>
            )}

            {scopeNote && (
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ py: 1, display: 'block', textAlign: 'right' }}
              >
                {scopeNote}
              </Typography>
            )}
          </Box>
        )}
      </Stack>
    </SectionCard>
  );
}

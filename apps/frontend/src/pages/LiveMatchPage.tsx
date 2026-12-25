import { useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { Box, Button, Card, CardContent, Divider, Stack, Typography } from '@mui/material';
import { DEMO_MATCH_ID } from '@krikbuzz/shared';
import { ExtrasBreakdown } from '../components/analytics/ExtrasBreakdown';
import { FallOfWickets } from '../components/analytics/FallOfWickets';
import { PartnershipCard } from '../components/analytics/PartnershipCard';
import { AskMatchQuickWidget } from '../components/ask/AskMatchQuickWidget';
import { CurrentBatters } from '../components/batting/CurrentBatters';
import { CurrentBowler } from '../components/bowling/CurrentBowler';
import { CricketBallSymbol } from '../components/common/CricketRoleSymbols';
import { TableCardSkeleton } from '../components/common/LoadingSkeleton';
import { SectionCard } from '../components/common/SectionCard';
import { FanChatPanel } from '../components/chat/FanChatPanel';
import { CommentaryFeed } from '../components/commentary/CommentaryFeed';
import { MatchLayout } from '../components/layout/MatchLayout';
import { LeaderboardPanel } from '../components/leaderboard/LeaderboardPanel';
import { RecentOvers } from '../components/match/RecentOvers';
import { PredictionCard } from '../components/predictions/PredictionCard';
import { LastSixBalls } from '../components/scoreboard/LastSixBalls';
import { LiveScoreboard } from '../components/scoreboard/LiveScoreboard';
import { InningsSummaryCard } from '../components/summary/InningsSummaryCard';
import { PreviousMatchSummary } from '../components/summary/PreviousMatchSummary';
import { SummaryLoadingState } from '../components/summary/SummaryLoadingState';
import { useInningsSummary } from '../hooks/useInningsSummary';
import { useMatchOvers, useScorecard } from '../hooks/useMatchQueries';
import type { CommentaryFilterType } from '../services/matchApi';
import { useMatchStore } from '../stores/matchStore';
import { DESIGN_TOKENS } from '../theme/tokens';
import { calculateFormattedEconomy, formatOversDisplay } from '../utils/cricketFormatters';

export function LiveMatchPage() {
  const { matchId = DEMO_MATCH_ID } = useParams();
  const [commentaryFilter, setCommentaryFilter] = useState<CommentaryFilterType>('all');

  const striker = useMatchStore((s) => s.striker);
  const nonStriker = useMatchStore((s) => s.nonStriker);
  const bowler = useMatchStore((s) => s.bowler);
  const strikerStats = useMatchStore((s) => s.strikerStats);
  const nonStrikerStats = useMatchStore((s) => s.nonStrikerStats);
  const bowlerStats = useMatchStore((s) => s.bowlerStats);
  const ballsPerOver = useMatchStore((s) => s.ballsPerOver);
  const freeHitPending = useMatchStore((s) => s.freeHitPending);
  const partnership = useMatchStore((s) => s.partnership);
  const recentDeliveries = useMatchStore((s) => s.recentDeliveries);
  const currentOverDeliveries = useMatchStore((s) => s.currentOverDeliveries);
  const currentOverNumber = useMatchStore((s) => s.currentOverNumber);
  const currentCycle = useMatchStore((s) => s.currentCycle);
  const currentInnings = useMatchStore((s) => s.currentInnings);

  const scorecardQuery = useScorecard(matchId, currentCycle ?? undefined);
  const oversQuery = useMatchOvers(matchId, currentCycle ?? undefined, currentInnings ?? undefined);
  const firstInningsSummary = useInningsSummary({
    matchId,
    cycle: currentCycle ?? undefined,
    innings: 1,
    enabled: Boolean(matchId && currentCycle && currentInnings === 2),
  });
  const activeFirstInningsSummary =
    firstInningsSummary.cachedDto ??
    (firstInningsSummary.query.data?.kind === 'ready'
      ? firstInningsSummary.query.data.summary
      : null);
  const isFirstInningsSummaryPending =
    currentInnings === 2 &&
    !activeFirstInningsSummary &&
    (firstInningsSummary.query.isLoading || firstInningsSummary.query.data?.kind === 'pending');

  const activeInningsCard =
    scorecardQuery.data?.innings.find((i) => i.inningsNumber === (currentInnings ?? 1)) ??
    scorecardQuery.data?.innings[0] ??
    null;

  const bowlerFiguresText = bowlerStats
    ? `${formatOversDisplay(bowlerStats.legalBalls, ballsPerOver)}-${bowlerStats.maidens}-${bowlerStats.runsConceded}-${bowlerStats.wickets} (Econ ${calculateFormattedEconomy(bowlerStats.runsConceded, bowlerStats.legalBalls, ballsPerOver)})`
    : null;

  const center = (
    <Stack spacing={2}>
      {/* Hero Scoreboard */}
      <LiveScoreboard matchId={matchId} />

      {/* Mobile Predict CTA directly accessible above batters on smaller screens */}
      <Box sx={{ display: { xs: 'block', md: 'none' } }}>
        <PredictionCard matchId={matchId} compact />
      </Box>

      {/* Combined Last 6 Balls + Batters Card matching reference layout */}
      <Card
        sx={{
          backgroundColor: DESIGN_TOKENS.colors.bgPaper,
          border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
          borderRadius: `${DESIGN_TOKENS.radii.card}px`,
        }}
      >
        <Box sx={{ px: { xs: 2, sm: 2.5 }, py: 1.5 }}>
          <LastSixBalls
            recentDeliveries={recentDeliveries}
            currentOverDeliveries={currentOverDeliveries}
            currentOverNumber={currentOverNumber}
            ballsPerOver={ballsPerOver}
            freeHitPending={freeHitPending}
          />
        </Box>

        <Divider sx={{ borderColor: DESIGN_TOKENS.colors.borderSubtle }} />

        <CardContent
          sx={{
            px: { xs: 2, sm: 2.5 },
            py: 1.5,
            '&:last-child': { pb: 1.5 },
          }}
        >
          <CurrentBatters
            striker={striker}
            nonStriker={nonStriker}
            strikerStats={strikerStats}
            nonStrikerStats={nonStrikerStats}
            embedded
          />

          {(bowler || partnership) && (
            <>
              <Divider sx={{ my: 1.25, borderColor: DESIGN_TOKENS.colors.borderSubtle }} />
              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                flexWrap="wrap"
                gap={1}
              >
                {bowler && (
                  <Stack
                    direction="row"
                    spacing={0.5}
                    alignItems="center"
                    flexWrap="wrap"
                    sx={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    <Typography variant="caption" color="text.secondary">
                      Bowler:
                    </Typography>
                    <Typography
                      variant="caption"
                      fontWeight={700}
                      sx={{ color: DESIGN_TOKENS.colors.textPrimary }}
                    >
                      {bowler.name}
                    </Typography>
                    <CricketBallSymbol size={13} label="Bowling" />
                    {bowlerFiguresText && (
                      <Typography variant="caption" color="text.primary" fontWeight={600}>
                        {bowlerFiguresText}
                      </Typography>
                    )}
                  </Stack>
                )}
                {partnership && (
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    Partnership:{' '}
                    <Box component="strong" sx={{ color: DESIGN_TOKENS.colors.textPrimary }}>
                      {partnership.runs} ({partnership.balls}b)
                    </Box>
                  </Typography>
                )}
              </Stack>
            </>
          )}
        </CardContent>
      </Card>

      {/* AI Live Commentary */}
      <CommentaryFeed
        title="Live commentary"
        balls={recentDeliveries}
        filter={commentaryFilter}
        onFilterChange={setCommentaryFilter}
        maxHeight={380}
        scopeNote={`Showing latest ${recentDeliveries.length} live deliveries`}
      />

      {/* Supplementary Match Details cleanly placed below-the-fold */}
      {activeFirstInningsSummary ? (
        <InningsSummaryCard summary={activeFirstInningsSummary} compact />
      ) : isFirstInningsSummaryPending ? (
        <SummaryLoadingState label="Generating 1st innings summary..." />
      ) : null}

      <Box
        sx={{
          display: 'grid',
          gap: 2,
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' },
        }}
      >
        <CurrentBowler bowler={bowler} bowlerStats={bowlerStats} ballsPerOver={ballsPerOver} />
        <PartnershipCard partnership={partnership} />
      </Box>

      {scorecardQuery.isLoading ? (
        <TableCardSkeleton rows={3} />
      ) : activeInningsCard ? (
        <Box
          sx={{
            display: 'grid',
            gap: 2,
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' },
          }}
        >
          <FallOfWickets fallOfWickets={activeInningsCard.fallOfWickets} />
          <ExtrasBreakdown extras={activeInningsCard.extras} />
        </Box>
      ) : null}

      {oversQuery.isLoading ? (
        <TableCardSkeleton rows={3} />
      ) : oversQuery.data ? (
        <RecentOvers overs={oversQuery.data.overs} />
      ) : null}

      <LeaderboardPanel matchId={matchId} compact />
      <PreviousMatchSummary matchId={matchId} currentCycle={currentCycle} />

      <SectionCard title="Match Pages">
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Button
            component={RouterLink}
            to={`/match/${matchId}/scorecard`}
            variant="outlined"
            size="small"
            sx={{ borderColor: DESIGN_TOKENS.colors.borderDefault }}
          >
            Full Scorecard
          </Button>
          <Button
            component={RouterLink}
            to={`/match/${matchId}/analytics`}
            variant="outlined"
            size="small"
            color="secondary"
          >
            Charts & Stats
          </Button>
          <Button
            component={RouterLink}
            to={`/match/${matchId}/info`}
            variant="outlined"
            size="small"
            sx={{ borderColor: DESIGN_TOKENS.colors.borderDefault }}
          >
            Playing XI & Match Info
          </Button>
        </Stack>
      </SectionCard>
    </Stack>
  );

  const rightSidebar = (
    <Stack spacing={2}>
      <Box sx={{ display: { xs: 'none', md: 'block' } }}>
        <PredictionCard matchId={matchId} compact />
      </Box>

      <AskMatchQuickWidget matchId={matchId} />

      <FanChatPanel matchId={matchId} compact listHeight={245} />
    </Stack>
  );

  return <MatchLayout center={center} rightSidebar={rightSidebar} />;
}

import { useEffect, useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { Alert, Button, Chip, Collapse, Stack, Typography } from '@mui/material';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { DEMO_MATCH_ID } from '@krikbuzz/shared';
import { ExtrasBreakdown } from '../components/analytics/ExtrasBreakdown';
import { FallOfWickets } from '../components/analytics/FallOfWickets';
import { PartnershipCard } from '../components/analytics/PartnershipCard';
import { BattingScorecard } from '../components/batting/BattingScorecard';
import { BowlingScorecard } from '../components/bowling/BowlingScorecard';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { TableCardSkeleton } from '../components/common/LoadingSkeleton';
import { SectionCard } from '../components/common/SectionCard';
import { OfflineBanner, OfflineEmptyState } from '../components/pwa/OfflineBanner';
import { InningsSummaryCard } from '../components/summary/InningsSummaryCard';
import { SummaryLoadingState } from '../components/summary/SummaryLoadingState';
import { useInningsSummary } from '../hooks/useInningsSummary';
import { useMatchInfo, useScorecard } from '../hooks/useMatchQueries';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { getOfflineScorecard } from '../pwa/offlineDatabase';
import { useMatchStore } from '../stores/matchStore';

export function ScorecardPage() {
  const { matchId = DEMO_MATCH_ID } = useParams();
  const liveCycle = useMatchStore((s) => s.currentCycle);
  const liveInnings = useMatchStore((s) => s.currentInnings);
  const liveBowlerId = useMatchStore((s) => s.bowler?.id ?? null);
  const liveSeq = useMatchStore((s) => s.lastProcessedSeq);
  const isOnline = useOnlineStatus();

  const [selectedCycle, setSelectedCycle] = useState<number | undefined>(undefined);
  const [selectedInnings, setSelectedInnings] = useState<1 | 2>(liveInnings === 2 ? 2 : 1);
  const [summaryExpanded, setSummaryExpanded] = useState(true);
  const [offlineMeta, setOfflineMeta] = useState<{ savedAt: string; seq: number } | null>(null);

  const effectiveCycle = selectedCycle ?? liveCycle ?? undefined;
  const scorecardQuery = useScorecard(matchId, effectiveCycle);
  const infoQuery = useMatchInfo(matchId);

  useEffect(() => {
    let active = true;
    void getOfflineScorecard(matchId, scorecardQuery.data?.cycle ?? effectiveCycle).then((rec) => {
      if (active && rec) {
        setOfflineMeta({ savedAt: rec.savedAt, seq: rec.lastProcessedSeq });
      }
    });
    return () => {
      active = false;
    };
  }, [matchId, scorecardQuery.data?.cycle, effectiveCycle]);

  const isHistoricalView =
    selectedCycle !== undefined && liveCycle !== null && selectedCycle !== liveCycle;

  const inningsList = scorecardQuery.data?.innings ?? [];
  const activeCard =
    inningsList.find((i) => i.inningsNumber === selectedInnings) ?? inningsList[0] ?? null;

  const summaryState = useInningsSummary({
    matchId,
    cycle: scorecardQuery.data?.cycle ?? effectiveCycle,
    innings: (activeCard?.inningsNumber === 2 ? 2 : 1) as 1 | 2,
    enabled: Boolean(matchId && activeCard?.status === 'COMPLETED'),
  });
  const activeSummary =
    summaryState.query.data?.kind === 'ready'
      ? summaryState.query.data.summary
      : summaryState.cachedDto;
  const isSummaryPending =
    activeCard?.status === 'COMPLETED' &&
    !activeSummary &&
    (summaryState.query.isLoading || summaryState.query.data?.kind === 'pending');

  return (
    <Stack spacing={2.5}>
      {isHistoricalView && (
        <Alert
          severity="info"
          action={
            <Button size="small" color="inherit" onClick={() => setSelectedCycle(undefined)}>
              Return to Live
            </Button>
          }
        >
          Viewing Historical Scorecard · Match Cycle #{selectedCycle}
        </Alert>
      )}

      {!isOnline && scorecardQuery.data && (
        <OfflineBanner
          savedAt={offlineMeta?.savedAt ?? null}
          cycle={scorecardQuery.data.cycle}
          seq={offlineMeta?.seq ?? scorecardQuery.data.currentSeq}
          onRetry={() => {
            void scorecardQuery.refetch();
          }}
        />
      )}

      {!isOnline && scorecardQuery.data && liveSeq > scorecardQuery.data.currentSeq && (
        <Alert severity="info">
          Live scoreboard reached Seq #{liveSeq}; saved full batting/bowling card is verified
          through Seq #{scorecardQuery.data.currentSeq}. Reconnect to sync complete player figures.
        </Alert>
      )}

      {scorecardQuery.isError &&
        (!isOnline ? (
          <OfflineEmptyState
            onRetry={() => {
              void scorecardQuery.refetch();
            }}
          />
        ) : (
          <ErrorState
            title="Could not load scorecard"
            message={
              scorecardQuery.error instanceof Error
                ? scorecardQuery.error.message
                : 'Failed to retrieve scorecard data.'
            }
            onRetry={() => {
              void scorecardQuery.refetch();
            }}
          />
        ))}

      <SectionCard
        title="Full Match Scorecard"
        subtitle={
          scorecardQuery.data
            ? `Match Cycle #${scorecardQuery.data.cycle}`
            : 'Authoritative batting & bowling card'
        }
        action={
          <Button component={RouterLink} to={`/match/${matchId}`} size="small" color="secondary">
            Live View
          </Button>
        }
      >
        <Stack spacing={1.5}>
          {/* Innings Selector */}
          <Stack
            direction="row"
            spacing={1}
            flexWrap="wrap"
            useFlexGap
            role="group"
            aria-label="Select innings"
          >
            {[1, 2].map((num) => {
              const inn = inningsList.find((i) => i.inningsNumber === num);
              const label = inn ? `${inn.team} (${inn.runs}/${inn.wickets})` : `Innings ${num}`;
              const active = (activeCard?.inningsNumber ?? selectedInnings) === num;
              return (
                <Chip
                  key={num}
                  clickable
                  label={label}
                  aria-pressed={active}
                  color={active ? 'primary' : 'default'}
                  onClick={() => setSelectedInnings(num as 1 | 2)}
                />
              );
            })}
          </Stack>

          {/* Historical Cycle Selector */}
          {Array.isArray(infoQuery.data?.recentCycles) &&
            infoQuery.data.recentCycles.length > 1 && (
              <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                <Typography variant="caption" color="text.secondary" sx={{ mr: 0.5 }}>
                  Cycles:
                </Typography>
                {infoQuery.data.recentCycles.slice(0, 6).map((c) => {
                  const active = (selectedCycle ?? liveCycle) === c.cycleNumber;
                  return (
                    <Chip
                      key={c.cycleNumber}
                      size="small"
                      clickable
                      label={`#${c.cycleNumber}${c.cycleNumber === liveCycle ? ' (Live)' : ''}`}
                      aria-pressed={active}
                      color={active ? 'secondary' : 'default'}
                      onClick={() =>
                        setSelectedCycle(c.cycleNumber === liveCycle ? undefined : c.cycleNumber)
                      }
                    />
                  );
                })}
              </Stack>
            )}
        </Stack>
      </SectionCard>

      {scorecardQuery.isLoading ? (
        <Stack spacing={2}>
          <TableCardSkeleton rows={6} />
          <TableCardSkeleton rows={4} />
        </Stack>
      ) : !activeCard ? (
        <EmptyState
          title="Scorecard not started"
          description="Selected innings has not started yet."
        />
      ) : activeCard.status === 'NOT_STARTED' && activeCard.batting.length === 0 ? (
        <EmptyState
          title={`${activeCard.team} innings has not started yet`}
          description="Batting and bowling cards will appear once the first ball of this innings is bowled."
        />
      ) : (
        <Stack spacing={2}>
          {scorecardQuery.data?.result?.description && (
            <Alert severity="success">{scorecardQuery.data.result.description}</Alert>
          )}

          {(activeSummary || isSummaryPending) && (
            <Stack spacing={1}>
              <Button
                size="small"
                variant="text"
                color="secondary"
                onClick={() => setSummaryExpanded((prev) => !prev)}
                aria-expanded={summaryExpanded}
                endIcon={summaryExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                sx={{ alignSelf: 'flex-start' }}
              >
                Innings Summary
              </Button>
              <Collapse in={summaryExpanded}>
                {activeSummary ? (
                  <InningsSummaryCard summary={activeSummary} />
                ) : (
                  <SummaryLoadingState />
                )}
              </Collapse>
            </Stack>
          )}

          <BattingScorecard
            teamName={activeCard.team}
            batting={activeCard.batting}
            didNotBat={activeCard.didNotBat}
            extras={activeCard.extras}
            totalRuns={activeCard.runs}
            wickets={activeCard.wickets}
            overs={activeCard.overs}
            runRate={activeCard.runRate}
          />

          <BowlingScorecard
            title="Bowling Figures"
            bowling={activeCard.bowling}
            activeBowlerId={
              !isHistoricalView && activeCard.inningsNumber === liveInnings ? liveBowlerId : null
            }
          />

          {activeCard.partnership && (
            <PartnershipCard
              partnership={{
                batter1Name: activeCard.partnership.batter1Name,
                batter1Runs: activeCard.partnership.batter1Runs,
                batter2Name: activeCard.partnership.batter2Name,
                batter2Runs: activeCard.partnership.batter2Runs,
                runs: activeCard.partnership.runs,
                balls: activeCard.partnership.legalBalls,
                extras: activeCard.partnership.extras,
              }}
            />
          )}

          <FallOfWickets fallOfWickets={activeCard.fallOfWickets} />
          <ExtrasBreakdown extras={activeCard.extras} />
        </Stack>
      )}
    </Stack>
  );
}

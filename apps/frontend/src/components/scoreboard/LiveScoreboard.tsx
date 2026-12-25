import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { BallEvent } from '@krikbuzz/shared';
import heroMatchArtwork from '../../assets/hero-match.jpg';
import { useMatchStore } from '../../stores/matchStore';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { formatAriaScoreAnnouncement } from '../../utils/deliveryPresentation';
import { TeamBadge } from '../common/TeamBadge';

interface LiveScoreboardProps {
  matchId: string;
  onRetryConnection?: () => void;
}

function getLatestEventHighlight(ball: BallEvent | null): {
  label: string;
  color: string;
} | null {
  if (!ball) {
    return null;
  }

  if (ball.isWicket) {
    return { label: 'WICKET', color: DESIGN_TOKENS.colors.wicket };
  }
  if (ball.boundaryType === 'SIX') {
    return { label: 'SIX', color: DESIGN_TOKENS.colors.boundarySix };
  }
  if (ball.boundaryType === 'FOUR') {
    return { label: 'FOUR', color: DESIGN_TOKENS.colors.boundaryFour };
  }

  return null;
}

export function LiveScoreboard({ matchId }: LiveScoreboardProps) {
  const shouldReduceMotion = useReducedMotion();

  const matchTitle = useMatchStore((s) => s.matchTitle);
  const format = useMatchStore((s) => s.format);
  const currentInnings = useMatchStore((s) => s.currentInnings);
  const connectionStatus = useMatchStore((s) => s.connectionStatus);
  const battingTeam = useMatchStore((s) => s.battingTeam);
  const bowlingTeam = useMatchStore((s) => s.bowlingTeam);
  const firstInningsSummary = useMatchStore((s) => s.firstInningsSummary);
  const score = useMatchStore((s) => s.score);
  const wickets = useMatchStore((s) => s.wickets);
  const overs = useMatchStore((s) => s.overs);
  const runRate = useMatchStore((s) => s.runRate);
  const target = useMatchStore((s) => s.target);
  const requiredRunRate = useMatchStore((s) => s.requiredRunRate);
  const remainingRuns = useMatchStore((s) => s.remainingRuns);
  const remainingBalls = useMatchStore((s) => s.remainingBalls);
  const latestLiveBall = useMatchStore((s) => s.latestLiveBall);
  const latestLiveSeq = useMatchStore((s) => s.latestLiveSeq);
  const latestResultDescription = useMatchStore((s) => s.latestResultDescription);
  const cycleRolloverNotice = useMatchStore((s) => s.cycleRolloverNotice);
  const inningsTransitionNotice = useMatchStore((s) => s.inningsTransitionNotice);
  const dismissNotices = useMatchStore((s) => s.dismissNotices);

  const highlight = getLatestEventHighlight(latestLiveBall);
  const isChasing = currentInnings === 2 && target !== null;
  const isConnectedLive = connectionStatus === 'CONNECTED' || connectionStatus === 'IDLE';
  const politeAnnouncement = latestLiveBall
    ? formatAriaScoreAnnouncement(latestLiveBall, battingTeam?.name ?? 'Batting team')
    : '';

  const inningsLabel =
    currentInnings === 1 ? '1st innings' : currentInnings === 2 ? '2nd innings' : 'Match live';

  return (
    <Stack spacing={1.5}>
      {/* Concise polite live announcement for screen readers on genuinely live deliveries */}
      <Box
        component="div"
        aria-live="polite"
        aria-atomic="true"
        sx={{
          position: 'absolute',
          width: 1,
          height: 1,
          overflow: 'hidden',
          clip: 'rect(0 0 0 0)',
          whiteSpace: 'nowrap',
        }}
      >
        {politeAnnouncement}
      </Box>

      {cycleRolloverNotice !== null && (
        <Alert
          severity="info"
          onClose={dismissNotices}
          action={
            <Button
              component={RouterLink}
              to={`/match/${matchId}/info`}
              color="inherit"
              size="small"
            >
              Previous Result
            </Button>
          }
        >
          New T20 cycle started (Match Cycle #{cycleRolloverNotice}).
          {latestResultDescription ? ` Last result: ${latestResultDescription}` : ''}
        </Alert>
      )}

      {inningsTransitionNotice !== null && (
        <Alert severity="info" onClose={dismissNotices}>
          Innings {inningsTransitionNotice} underway.
          {target !== null ? ` Target set: ${target} runs.` : ''}
        </Alert>
      )}

      <Card
        sx={{
          position: 'relative',
          overflow: 'hidden',
          backgroundColor: DESIGN_TOKENS.colors.bgPaper,
          border: `1px solid ${
            highlight ? `${highlight.color}99` : DESIGN_TOKENS.colors.borderDefault
          }`,
          borderRadius: `${DESIGN_TOKENS.radii.card}px`,
          transition: 'border-color 240ms ease',
        }}
      >
        {/* Right-aligned stadium batter artwork fading cleanly into deep midnight navy */}
        <Box
          aria-hidden="true"
          sx={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `url(${heroMatchArtwork})`,
            backgroundSize: 'cover',
            backgroundPosition: { xs: '72% center', sm: 'right center' },
            backgroundRepeat: 'no-repeat',
            pointerEvents: 'none',
          }}
        />
        <Box
          aria-hidden="true"
          sx={{
            position: 'absolute',
            inset: 0,
            background: {
              xs: 'linear-gradient(90deg, #091324 0%, rgba(9,19,36,0.92) 48%, rgba(9,19,36,0.52) 100%)',
              sm: 'linear-gradient(90deg, #091324 0%, #091324 38%, rgba(9,19,36,0.86) 54%, rgba(9,19,36,0.22) 82%, rgba(9,19,36,0.08) 100%)',
            },
            pointerEvents: 'none',
          }}
        />

        <CardContent
          sx={{
            p: { xs: 2.25, sm: 3 },
            '&:last-child': { pb: { xs: 2.25, sm: 3 } },
            position: 'relative',
            zIndex: 1,
          }}
        >
          <Stack spacing={1.75} sx={{ maxWidth: { xs: '100%', sm: '68%', md: '62%' } }}>
            {/* Top status strip: LIVE pill + format • innings + hidden/sr accessible title */}
            <Stack direction="row" spacing={1.25} alignItems="center" flexWrap="wrap" useFlexGap>
              <Chip
                size="small"
                label={
                  <Stack direction="row" spacing={0.7} alignItems="center">
                    <Box
                      component="span"
                      sx={{
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        backgroundColor: isConnectedLive
                          ? DESIGN_TOKENS.colors.primaryMain
                          : DESIGN_TOKENS.colors.warning,
                        boxShadow: isConnectedLive
                          ? `0 0 8px ${DESIGN_TOKENS.colors.primaryMain}`
                          : 'none',
                      }}
                    />
                    <Box component="span" sx={{ fontWeight: 800, letterSpacing: '0.06em' }}>
                      {connectionStatus === 'OFFLINE'
                        ? 'OFFLINE'
                        : connectionStatus === 'RECONNECTING'
                          ? 'SYNCING'
                          : 'LIVE'}
                    </Box>
                  </Stack>
                }
                sx={{
                  height: 26,
                  px: 0.35,
                  backgroundColor: isConnectedLive
                    ? 'rgba(13, 56, 36, 0.92)'
                    : 'rgba(69, 43, 12, 0.9)',
                  color: DESIGN_TOKENS.colors.textPrimary,
                  border: `1px solid ${
                    isConnectedLive ? 'rgba(34, 197, 94, 0.55)' : 'rgba(245, 158, 11, 0.55)'
                  }`,
                }}
              />

              <Typography
                variant="body2"
                sx={{ color: DESIGN_TOKENS.colors.textSecondary, fontWeight: 500 }}
              >
                {format} • {inningsLabel}
              </Typography>

              <AnimatePresence mode="wait">
                {highlight && latestLiveSeq > 0 && (
                  <motion.div
                    key={`badge-${latestLiveSeq}`}
                    initial={shouldReduceMotion ? false : { scale: 0.9, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }}
                  >
                    <Chip
                      size="small"
                      label={highlight.label}
                      sx={{
                        height: 22,
                        fontSize: '0.7rem',
                        fontWeight: 800,
                        backgroundColor: highlight.color,
                        color: '#FFFFFF',
                      }}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Accessible match heading preserving fixture title cleanly for screen readers and tests */}
              <Typography
                component="h1"
                sx={{
                  position: 'absolute',
                  width: 1,
                  height: 1,
                  overflow: 'hidden',
                  clip: 'rect(0 0 0 0)',
                  whiteSpace: 'nowrap',
                }}
              >
                {matchTitle || 'Krikbuzz Live Match Centre'}
              </Typography>
            </Stack>

            {/* Primary batting side & huge bold condensed score */}
            <Stack spacing={0.6}>
              <TeamBadge
                shortName={battingTeam?.shortName ?? 'TBD'}
                name={battingTeam?.name ?? 'Innings Pending'}
                primaryColor={battingTeam?.primaryColor}
                size="md"
              />

              <Stack direction="row" spacing={1.5} alignItems="baseline" flexWrap="wrap">
                <motion.div
                  key={`score-${matchId}-${latestLiveSeq || 'init'}`}
                  initial={shouldReduceMotion || !latestLiveSeq ? false : { y: -4, opacity: 0.85 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ duration: 0.2 }}
                >
                  <Typography
                    component="div"
                    sx={{
                      fontFamily: DESIGN_TOKENS.fonts.score,
                      fontSize: { xs: '3rem', sm: '3.9rem' },
                      fontWeight: 800,
                      lineHeight: 0.94,
                      letterSpacing: '-0.02em',
                      fontVariantNumeric: 'tabular-nums',
                      color: DESIGN_TOKENS.colors.textPrimary,
                    }}
                  >
                    {score}/{wickets}
                  </Typography>
                </motion.div>

                <Typography
                  sx={{
                    fontFamily: DESIGN_TOKENS.fonts.ui,
                    fontSize: { xs: '1.1rem', sm: '1.3rem' },
                    fontWeight: 500,
                    color: '#CBD5E1',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  ({overs} ov)
                </Typography>
              </Stack>
            </Stack>

            {/* Second team summary row */}
            {isChasing && firstInningsSummary ? (
              <Stack direction="row" spacing={1.25} alignItems="center" flexWrap="wrap">
                <TeamBadge
                  shortName={firstInningsSummary.teamShortName}
                  name={firstInningsSummary.teamName}
                  primaryColor={firstInningsSummary.primaryColor}
                  size="sm"
                />
                <Typography
                  variant="h6"
                  component="span"
                  sx={{
                    fontSize: { xs: '1.05rem', sm: '1.15rem' },
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                    color: DESIGN_TOKENS.colors.textPrimary,
                  }}
                >
                  {firstInningsSummary.runs}/{firstInningsSummary.wickets}
                </Typography>
                <Typography
                  variant="body2"
                  sx={{
                    color: DESIGN_TOKENS.colors.textSecondary,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  ({firstInningsSummary.overs})
                </Typography>
              </Stack>
            ) : (
              bowlingTeam && (
                <Stack direction="row" spacing={1.25} alignItems="center">
                  <TeamBadge
                    shortName={bowlingTeam.shortName}
                    name={bowlingTeam.name}
                    primaryColor={bowlingTeam.primaryColor}
                    size="sm"
                  />
                  <Typography variant="caption" color="text.secondary">
                    Yet to bat
                  </Typography>
                </Stack>
              )
            )}

            {/* Prominent emerald chase equation */}
            {isChasing && remainingRuns !== null && remainingBalls !== null && (
              <Typography
                sx={{
                  fontSize: { xs: '1.08rem', sm: '1.28rem' },
                  fontWeight: 800,
                  lineHeight: 1.25,
                  color: DESIGN_TOKENS.colors.primaryMain,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {remainingRuns === 0
                  ? `${battingTeam?.name ?? 'Batting side'} reached the target`
                  : `${battingTeam?.name ?? 'Batting side'} need ${remainingRuns} runs from ${remainingBalls} balls`}
              </Typography>
            )}

            {/* Bottom CRR / RRR / Target strip */}
            <Stack
              direction="row"
              spacing={2}
              alignItems="center"
              flexWrap="wrap"
              useFlexGap
              divider={
                <Divider
                  orientation="vertical"
                  flexItem
                  sx={{ borderColor: DESIGN_TOKENS.colors.borderDefault, my: 0.35 }}
                />
              }
            >
              <Typography
                variant="body2"
                sx={{
                  color: DESIGN_TOKENS.colors.textSecondary,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                CRR{' '}
                <Box component="strong" sx={{ color: DESIGN_TOKENS.colors.textPrimary, ml: 0.5 }}>
                  {runRate.toFixed(2)}
                </Box>
              </Typography>

              {isChasing && requiredRunRate !== null && (
                <Typography
                  variant="body2"
                  sx={{
                    color: DESIGN_TOKENS.colors.textSecondary,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  RRR{' '}
                  <Box
                    component="strong"
                    sx={{
                      color:
                        requiredRunRate > runRate + 2
                          ? DESIGN_TOKENS.colors.warning
                          : DESIGN_TOKENS.colors.textPrimary,
                      ml: 0.5,
                    }}
                  >
                    {requiredRunRate.toFixed(2)}
                  </Box>
                </Typography>
              )}

              {isChasing && target !== null && (
                <Typography
                  variant="body2"
                  sx={{
                    color: DESIGN_TOKENS.colors.textSecondary,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <Box component="strong" sx={{ color: DESIGN_TOKENS.colors.textPrimary }}>
                    TARGET {target}
                  </Box>
                </Typography>
              )}
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}

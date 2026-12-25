import { useEffect, useState } from 'react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { Alert, Box, Button, Chip, Stack, Typography } from '@mui/material';
import type { PredictionBucket, PredictionRecordView } from '@krikbuzz/shared';
import { Lock, Target } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import {
  useMyPredictions,
  usePredictionAvailability,
  usePredictionStats,
  useSubmitPrediction,
} from '../../hooks/usePredictions';
import { useMatchStore } from '../../stores/matchStore';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { BUCKET_OPTIONS, formatPredictionBucketLabel } from '../../utils/predictionFormatters';
import { SectionCard } from '../common/SectionCard';
import { PredictionBucketOption } from './PredictionBucketOption';
import { PredictionResult } from './PredictionResult';

interface PredictionCardProps {
  matchId: string;
  compact?: boolean;
}

export function PredictionCard({ matchId, compact = false }: PredictionCardProps) {
  const location = useLocation();
  const { user, status: authStatus } = useAuth();
  const isAuthenticated = authStatus === 'authenticated' && Boolean(user);

  const connectionStatus = useMatchStore((s) => s.connectionStatus);
  const availabilityQuery = usePredictionAvailability(matchId);
  const historyQuery = useMyPredictions(matchId, { limit: 15 });
  const statsQuery = usePredictionStats(matchId);

  const availability = availabilityQuery.data;
  const submitMutation = useSubmitPrediction(matchId, availability?.cycle);

  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const targetKey = `${availability?.cycle ?? 'none'}:${availability?.innings ?? 'none'}:${availability?.availableOver ?? 'none'}`;

  useEffect(() => {
    setSelectedBucket(null);
    setSubmitError(null);
  }, [targetKey]);

  const allUserPredictions: PredictionRecordView[] =
    historyQuery.data?.pages.flatMap((p) => p.predictions) ?? [];

  const targetOverPrediction =
    availability?.isOpen && availability.availableOver !== null
      ? (allUserPredictions.find(
          (p) =>
            p.cycle === availability.cycle &&
            p.innings === availability.innings &&
            p.over === availability.availableOver,
        ) ?? null)
      : null;

  const activeLockedPrediction =
    allUserPredictions.find((p) => p.status === 'locked' && p.cycle === availability?.cycle) ??
    null;

  const latestCompletedPrediction =
    allUserPredictions.find(
      (p) =>
        (p.status === 'scored' || p.status === 'void') &&
        (availability?.cycle === null || p.cycle === availability?.cycle),
    ) ?? null;

  const isOffline = connectionStatus === 'OFFLINE';

  const handleSubmit = async () => {
    if (
      !availability?.isOpen ||
      !availability.availableOver ||
      !availability.innings ||
      !selectedBucket
    ) {
      return;
    }
    if (submitMutation.isPending) {
      return;
    }

    setSubmitError(null);
    try {
      await submitMutation.mutateAsync({
        innings: availability.innings,
        over: availability.availableOver,
        bucket: selectedBucket,
      });
    } catch (err) {
      const apiErr = err as Error & { code?: string; status?: number };
      if (apiErr.code === 'PREDICTION_LOCKED' || apiErr.status === 409) {
        setSubmitError(
          apiErr.code === 'PREDICTION_ALREADY_EXISTS'
            ? 'You have already submitted a prediction for this over.'
            : 'This over has started. Try the next available over.',
        );
      } else {
        setSubmitError(apiErr.message || 'Unable to submit prediction.');
      }
      setSelectedBucket(null);
    }
  };

  const titleLabel =
    availability?.isOpen && availability.availableOver !== null
      ? `Predict over ${availability.availableOver}`
      : 'Predict next over';

  return (
    <SectionCard
      contentSx={{ p: { xs: 2, sm: 2.25 }, '&:last-child': { pb: { xs: 2, sm: 2.25 } } }}
    >
      <Stack spacing={1.5}>
        {/* Clean card header matching screenshot: [Target icon] Predict over N + pts pill if non-zero */}
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
          <Stack direction="row" spacing={1} alignItems="center" minWidth={0}>
            <Target size={20} color={DESIGN_TOKENS.colors.textPrimary} aria-hidden="true" />
            <Typography
              variant="h6"
              component="h2"
              noWrap
              sx={{ fontSize: '1.12rem', fontWeight: 800, color: DESIGN_TOKENS.colors.textPrimary }}
            >
              {titleLabel}
            </Typography>
          </Stack>

          {isAuthenticated && statsQuery.data && statsQuery.data.totalPoints > 0 && (
            <Chip
              size="small"
              label={`${statsQuery.data.totalPoints} pts`}
              sx={{
                height: 22,
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                backgroundColor: 'rgba(34, 197, 94, 0.14)',
                color: DESIGN_TOKENS.colors.primaryLight,
              }}
            />
          )}
        </Stack>

        {isOffline && (
          <Alert severity="warning">Predictions temporarily unavailable while offline.</Alert>
        )}

        {submitError && (
          <Alert severity="warning" onClose={() => setSubmitError(null)}>
            {submitError}
          </Alert>
        )}

        {latestCompletedPrediction && <PredictionResult prediction={latestCompletedPrediction} />}

        {activeLockedPrediction && (
          <Box
            sx={{
              p: 1.15,
              borderRadius: '6px',
              backgroundColor: DESIGN_TOKENS.colors.bgElevated,
              border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
            }}
          >
            <Stack direction="row" spacing={1} alignItems="center">
              <Lock size={14} color={DESIGN_TOKENS.colors.warning} aria-hidden="true" />
              <Typography variant="caption" fontWeight={700} color="text.primary">
                Prediction locked · Over {activeLockedPrediction.over} (
                {formatPredictionBucketLabel(activeLockedPrediction.bucket)})
              </Typography>
            </Stack>
          </Box>
        )}

        {availabilityQuery.isLoading ? (
          <Typography variant="body2" color="text.secondary">
            Checking upcoming over window...
          </Typography>
        ) : !availability?.isOpen || availability.availableOver === null ? (
          <Box
            sx={{
              p: 1.5,
              borderRadius: '6px',
              backgroundColor: DESIGN_TOKENS.colors.bgElevated,
              border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
            }}
          >
            <Typography variant="subtitle2" fontWeight={700}>
              No upcoming over available
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {availability?.innings === 1
                ? 'Innings 1 final over in progress — next window opens in Innings 2.'
                : 'No further upcoming over in this innings.'}
            </Typography>
          </Box>
        ) : (
          <Stack spacing={1.5}>
            <Box>
              <Typography variant="body2" color="text.secondary">
                How many runs will {availability.battingTeam ?? 'the batting team'} score?
              </Typography>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: 'block', opacity: 0.72, fontSize: '0.72rem', mt: 0.2 }}
              >
                {availability.battingTeam ?? 'Batting Team'} · Over {availability.availableOver}
              </Typography>
            </Box>

            {targetOverPrediction ? (
              <Box
                role="status"
                sx={{
                  p: 1.5,
                  borderRadius: '6px',
                  backgroundColor: 'rgba(13, 56, 36, 0.55)',
                  border: `1px solid ${DESIGN_TOKENS.colors.primaryMain}66`,
                }}
              >
                <Typography variant="subtitle2" fontWeight={700} color="primary.light">
                  Prediction saved · Over {targetOverPrediction.over}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Selected{' '}
                  <strong style={{ color: DESIGN_TOKENS.colors.textPrimary }}>
                    {formatPredictionBucketLabel(targetOverPrediction.bucket)}
                  </strong>
                  . Locks on Over {targetOverPrediction.over} ball 1.
                </Typography>
              </Box>
            ) : (
              <>
                <Stack
                  direction="row"
                  spacing={1}
                  role="radiogroup"
                  aria-label={`Prediction run bucket for Over ${availability.availableOver}`}
                >
                  {BUCKET_OPTIONS.map((opt) => (
                    <PredictionBucketOption
                      key={opt.bucket}
                      bucket={opt.bucket}
                      label={opt.label}
                      hint={opt.hint}
                      accentColor={opt.accentColor}
                      selected={selectedBucket === opt.bucket}
                      disabled={isOffline || submitMutation.isPending}
                      onSelect={(b) => setSelectedBucket(b)}
                    />
                  ))}
                </Stack>

                {isAuthenticated ? (
                  <Button
                    variant="contained"
                    color="primary"
                    fullWidth
                    disabled={!selectedBucket || isOffline || submitMutation.isPending}
                    onClick={() => {
                      void handleSubmit();
                    }}
                    sx={{
                      minHeight: 44,
                      fontWeight: 700,
                      fontSize: '0.96rem',
                      borderRadius: '6px',
                      color: '#04120A',
                    }}
                  >
                    {submitMutation.isPending ? 'Submitting Prediction...' : 'Submit prediction'}
                  </Button>
                ) : (
                  <Button
                    component={RouterLink}
                    to="/login"
                    state={{ from: location }}
                    variant="outlined"
                    color="secondary"
                    fullWidth
                    sx={{ minHeight: 44, fontWeight: 700, borderRadius: '6px' }}
                  >
                    Sign in to predict
                  </Button>
                )}
              </>
            )}
          </Stack>
        )}

        {!compact && (
          <Button
            component={RouterLink}
            to={`/match/${matchId}/predictions`}
            size="small"
            variant="text"
            color="secondary"
            sx={{ alignSelf: 'flex-start', px: 0 }}
          >
            View My Predictions & Stats →
          </Button>
        )}
      </Stack>
    </SectionCard>
  );
}

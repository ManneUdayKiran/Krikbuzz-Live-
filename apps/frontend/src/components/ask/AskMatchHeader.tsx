import { Box, Button, Chip, Stack, Typography } from '@mui/material';
import { RotateCcw, Sparkles } from 'lucide-react';
import { useMatchStore } from '../../stores/matchStore';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface AskMatchHeaderProps {
  compact?: boolean;
  hasMessages: boolean;
  onClear: () => void;
}

export function AskMatchHeader({ compact = false, hasMessages, onClear }: AskMatchHeaderProps) {
  const battingTeam = useMatchStore((s) => s.battingTeam);
  const bowlingTeam = useMatchStore((s) => s.bowlingTeam);
  const score = useMatchStore((s) => s.score);
  const wickets = useMatchStore((s) => s.wickets);
  const overs = useMatchStore((s) => s.overs);
  const currentInnings = useMatchStore((s) => s.currentInnings);

  const liveSummary = battingTeam
    ? `${battingTeam.shortName} ${score}/${wickets} (${overs} ov)${bowlingTeam ? ` vs ${bowlingTeam.shortName}` : ''}`
    : 'Live match state';

  return (
    <Box
      sx={{
        px: compact ? 1.5 : 2,
        py: compact ? 1.25 : 1.5,
        borderBottom: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
        backgroundColor: DESIGN_TOKENS.colors.bgElevated,
        borderTopLeftRadius: compact ? '8px' : 0,
        borderTopRightRadius: compact ? '8px' : 0,
      }}
    >
      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
        <Stack direction="row" alignItems="center" spacing={1.25} minWidth={0}>
          <Box
            aria-hidden="true"
            sx={{
              width: 32,
              height: 32,
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(34, 197, 94, 0.14)',
              border: `1px solid ${DESIGN_TOKENS.colors.primaryMain}44`,
              color: DESIGN_TOKENS.colors.primaryLight,
              flexShrink: 0,
            }}
          >
            <Sparkles size={16} />
          </Box>
          <Box minWidth={0}>
            <Typography
              variant={compact ? 'subtitle1' : 'h6'}
              noWrap
              sx={{ fontWeight: 700, color: 'text.primary', lineHeight: 1.2 }}
            >
              Ask the Match
            </Typography>
            <Stack direction="row" alignItems="center" spacing={0.75} flexWrap="wrap">
              <Typography variant="caption" color="text.secondary" noWrap>
                {liveSummary}
              </Typography>
              {currentInnings !== null && (
                <Chip
                  size="small"
                  label={`Inn ${currentInnings}`}
                  sx={{
                    height: 18,
                    fontSize: '0.68rem',
                    fontWeight: 600,
                    backgroundColor: 'rgba(56, 189, 248, 0.14)',
                    color: DESIGN_TOKENS.colors.secondaryMain,
                  }}
                />
              )}
            </Stack>
          </Box>
        </Stack>

        {hasMessages && (
          <Button
            size="small"
            variant="text"
            onClick={onClear}
            startIcon={<RotateCcw size={14} />}
            aria-label="Clear conversation"
            sx={{
              color: 'text.secondary',
              minWidth: 'auto',
              px: 1,
              '&:hover': { color: 'text.primary' },
            }}
          >
            {compact ? 'Clear' : 'Clear conversation'}
          </Button>
        )}
      </Stack>
    </Box>
  );
}

import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Collapse, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import { Maximize2, Mic, Sparkles, X } from 'lucide-react';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { AskMatchPanel } from './AskMatchPanel';

interface AskMatchQuickWidgetProps {
  matchId: string;
}

export function AskMatchQuickWidget({ matchId }: AskMatchQuickWidgetProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <Box
      sx={{
        borderRadius: '8px',
        backgroundColor: '#0A1628',
        border: `1.5px solid ${DESIGN_TOKENS.colors.primaryMain}`,
        boxShadow: '0 0 0 1px rgba(34, 197, 94, 0.14), 0 0 20px rgba(34, 197, 94, 0.1)',
        overflow: 'hidden',
        transition: 'box-shadow 180ms ease',
        '&:hover': {
          boxShadow: '0 0 0 1px rgba(34, 197, 94, 0.28), 0 0 24px rgba(34, 197, 94, 0.16)',
        },
      }}
    >
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        onClick={() => setExpanded((prev) => !prev)}
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        aria-label="Ask the match"
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setExpanded((prev) => !prev);
          }
        }}
        sx={{
          px: 2,
          py: 1.25,
          cursor: 'pointer',
          minHeight: 48,
        }}
      >
        <Stack direction="row" spacing={1.25} alignItems="center" minWidth={0}>
          <Sparkles size={18} color={DESIGN_TOKENS.colors.primaryMain} aria-hidden="true" />
          <Typography
            variant="subtitle1"
            sx={{
              fontWeight: 600,
              fontSize: '0.96rem',
              color: DESIGN_TOKENS.colors.textPrimary,
            }}
          >
            Ask the match
          </Typography>
        </Stack>

        <Stack direction="row" spacing={0.5} alignItems="center">
          <Tooltip title="Open full Ask the Match workspace">
            <IconButton
              component={RouterLink}
              to={`/match/${encodeURIComponent(matchId)}/ask`}
              size="small"
              aria-label="Open full Ask the Match page"
              onClick={(e) => e.stopPropagation()}
              sx={{
                color: DESIGN_TOKENS.colors.textSecondary,
                p: 0.5,
                '&:hover': { color: DESIGN_TOKENS.colors.textPrimary },
              }}
            >
              <Maximize2 size={15} />
            </IconButton>
          </Tooltip>

          <Tooltip title={expanded ? 'Collapse Ask the Match' : 'Ask by voice or text'}>
            <IconButton
              size="small"
              aria-label={expanded ? 'Collapse Ask the Match' : 'Ask with voice'}
              onClick={(e) => {
                e.stopPropagation();
                setExpanded((prev) => !prev);
              }}
              sx={{
                color: expanded
                  ? DESIGN_TOKENS.colors.primaryMain
                  : DESIGN_TOKENS.colors.textPrimary,
                p: 0.5,
              }}
            >
              {expanded ? <X size={18} /> : <Mic size={19} />}
            </IconButton>
          </Tooltip>
        </Stack>
      </Stack>

      <Collapse in={expanded} unmountOnExit>
        <Box sx={{ borderTop: `1px solid ${DESIGN_TOKENS.colors.borderSubtle}` }}>
          <AskMatchPanel matchId={matchId} compact />
        </Box>
      </Collapse>
    </Box>
  );
}

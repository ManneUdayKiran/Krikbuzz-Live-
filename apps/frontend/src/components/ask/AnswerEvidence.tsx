import { useState } from 'react';
import { Box, Button, Collapse, Stack, Typography } from '@mui/material';
import type { AskEvidence } from '@krikbuzz/shared';
import { ChevronDown, ChevronUp, ShieldCheck } from 'lucide-react';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface AnswerEvidenceProps {
  evidence: AskEvidence;
}

export function AnswerEvidence({ evidence }: AnswerEvidenceProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <Box sx={{ mt: 0.75 }}>
      <Button
        size="small"
        variant="text"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        endIcon={expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        sx={{
          px: 0.5,
          py: 0.25,
          fontSize: '0.74rem',
          color: DESIGN_TOKENS.colors.textSecondary,
          minHeight: 24,
          '&:hover': { color: DESIGN_TOKENS.colors.primaryLight },
        }}
      >
        Show details
      </Button>

      <Collapse in={expanded}>
        <Box
          sx={{
            mt: 0.75,
            p: 1.25,
            borderRadius: '6px',
            backgroundColor: DESIGN_TOKENS.colors.bgDefault,
            border: `1px solid ${DESIGN_TOKENS.colors.borderSubtle}`,
          }}
        >
          <Stack spacing={0.5}>
            <Stack direction="row" alignItems="center" spacing={0.75}>
              <ShieldCheck size={14} color={DESIGN_TOKENS.colors.primaryMain} aria-hidden="true" />
              <Typography variant="caption" fontWeight={600} color="text.primary">
                {evidence.source}
              </Typography>
            </Stack>
            <Typography variant="caption" color="text.secondary">
              Scope: {evidence.scope}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Statistic: {evidence.statistic} • Delivery #{evidence.snapshotSeq} • Cycle #
              {evidence.cycle}
            </Typography>
          </Stack>
        </Box>
      </Collapse>
    </Box>
  );
}

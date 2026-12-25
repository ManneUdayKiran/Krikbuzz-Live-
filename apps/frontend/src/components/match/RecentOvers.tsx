import { useState } from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Chip,
  Stack,
  Typography,
} from '@mui/material';
import { ChevronDown } from 'lucide-react';
import type { MatchOverSummary } from '../../services/matchApi';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { EmptyState } from '../common/EmptyState';
import { SectionCard } from '../common/SectionCard';
import { DeliveryBadge } from '../scoreboard/DeliveryBadge';

interface RecentOversProps {
  overs: MatchOverSummary[];
}

export function RecentOvers({ overs }: RecentOversProps) {
  const [expandedOver, setExpandedOver] = useState<number | false>(false);

  const startedOvers = [...overs]
    .filter((o) => o.status !== 'UPCOMING')
    .sort((a, b) => b.overNumber - a.overNumber)
    .slice(0, 8);

  return (
    <SectionCard title="Recent Overs" subtitle="Latest overs with physical deliveries">
      {startedOvers.length === 0 ? (
        <EmptyState
          title="No completed overs yet"
          description="Over summaries will appear as overs progress."
        />
      ) : (
        <Stack spacing={1}>
          {startedOvers.map((over) => {
            const isExpanded = expandedOver === over.overNumber;
            return (
              <Accordion
                key={over.id}
                expanded={isExpanded}
                onChange={(_e, open) => setExpandedOver(open ? over.overNumber : false)}
                disableGutters
                elevation={0}
                sx={{
                  backgroundColor: DESIGN_TOKENS.colors.bgElevated,
                  border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
                  borderRadius: '6px !important',
                  '&:before': { display: 'none' },
                }}
              >
                <AccordionSummary expandIcon={<ChevronDown size={16} />} sx={{ minHeight: 44 }}>
                  <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                    sx={{ width: '100%', pr: 1 }}
                    spacing={1}
                  >
                    <Typography
                      variant="body2"
                      fontWeight={700}
                      sx={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      Over {over.overNumber}
                      {over.bowler ? ` · ${over.bowler.shortName}` : ''}
                    </Typography>
                    <Chip
                      size="small"
                      label={`${over.runs} runs${over.wickets > 0 ? ` · ${over.wickets}W` : ''}`}
                      sx={{
                        height: 22,
                        fontSize: '0.72rem',
                        fontVariantNumeric: 'tabular-nums',
                        backgroundColor: DESIGN_TOKENS.colors.bgPaper,
                      }}
                    />
                  </Stack>
                </AccordionSummary>
                <AccordionDetails sx={{ pt: 0, pb: 1.5 }}>
                  {over.balls && over.balls.length > 0 ? (
                    <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                      {over.balls.map((ball) => (
                        <DeliveryBadge key={ball.seq} delivery={ball} size="sm" />
                      ))}
                    </Stack>
                  ) : (
                    <Typography variant="caption" color="text.secondary">
                      {over.legalDeliveries} legal / {over.physicalDeliveries} total deliveries
                    </Typography>
                  )}
                </AccordionDetails>
              </Accordion>
            );
          })}
        </Stack>
      )}
    </SectionCard>
  );
}

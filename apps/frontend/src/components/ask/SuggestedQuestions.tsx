import { Chip, Stack } from '@mui/material';
import { useMemo } from 'react';
import { useMatchStore } from '../../stores/matchStore';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface SuggestedQuestionsProps {
  onSelect: (question: string) => void;
  disabled?: boolean;
  compact?: boolean;
}

export function SuggestedQuestions({
  onSelect,
  disabled = false,
  compact = false,
}: SuggestedQuestionsProps) {
  const currentInnings = useMatchStore((s) => s.currentInnings);
  const wickets = useMatchStore((s) => s.wickets);
  const striker = useMatchStore((s) => s.striker);
  const target = useMatchStore((s) => s.target);

  const suggestions = useMemo(() => {
    const isChase = currentInnings === 2 || target !== null;
    const base = isChase
      ? [
          'How many runs are required?',
          'What is the required run rate?',
          'How many balls are remaining?',
          'Compare both innings.',
          'Who is the top scorer?',
          'What happened in the last over?',
        ]
      : [
          'Who is the top scorer?',
          'What is the current run rate?',
          'How many sixes have been hit?',
          'Who has taken the most wickets?',
          'What happened in the last over?',
          'What is the current partnership?',
        ];

    const dynamic: string[] = [...base];
    if (striker?.name) {
      dynamic.splice(2, 0, `How many runs has ${striker.name} scored?`);
    }
    if (wickets > 0) {
      dynamic.splice(3, 0, 'Who took the last wicket?');
    }
    return compact ? dynamic.slice(0, 4) : dynamic.slice(0, 6);
  }, [compact, currentInnings, striker?.name, target, wickets]);

  return (
    <Stack
      direction="row"
      spacing={0.75}
      flexWrap="wrap"
      useFlexGap
      aria-label="Suggested match questions"
    >
      {suggestions.map((q) => (
        <Chip
          key={q}
          label={q}
          size="small"
          clickable
          disabled={disabled}
          onClick={() => onSelect(q)}
          sx={{
            borderRadius: '6px',
            backgroundColor: DESIGN_TOKENS.colors.bgPaper,
            border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
            color: DESIGN_TOKENS.colors.textSecondary,
            fontSize: '0.78rem',
            height: 30,
            '&:hover': {
              backgroundColor: DESIGN_TOKENS.colors.bgHover,
              color: DESIGN_TOKENS.colors.textPrimary,
              borderColor: `${DESIGN_TOKENS.colors.primaryMain}66`,
            },
          }}
        />
      ))}
    </Stack>
  );
}

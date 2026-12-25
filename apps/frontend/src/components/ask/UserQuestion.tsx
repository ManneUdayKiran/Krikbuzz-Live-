import { Box, Typography } from '@mui/material';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface UserQuestionProps {
  text: string;
}

export function UserQuestion({ text }: UserQuestionProps) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
      <Box
        sx={{
          maxWidth: '85%',
          px: 1.75,
          py: 1.1,
          borderRadius: '8px',
          borderBottomRightRadius: '2px',
          backgroundColor: 'rgba(34, 197, 94, 0.16)',
          border: `1px solid ${DESIGN_TOKENS.colors.primaryMain}44`,
        }}
      >
        <Typography
          variant="body2"
          sx={{
            color: DESIGN_TOKENS.colors.textPrimary,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}
        >
          {text}
        </Typography>
      </Box>
    </Box>
  );
}

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItem,
  ListItemText,
  Typography,
} from '@mui/material';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface ChatGuidelinesProps {
  open: boolean;
  onClose: () => void;
}

const RULES = [
  'Celebrate big moments and support your team respectfully.',
  'Friendly cricket banter and match opinions are welcome.',
  'Avoid harassment, personal attacks, threats, or discriminatory language.',
  'Do not post spam links or repetitive message floods.',
  'You can send up to 5 messages every 10 seconds.',
];

export function ChatGuidelines({ open, onClose }: ChatGuidelinesProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      aria-labelledby="chat-guidelines-title"
      PaperProps={{
        sx: {
          backgroundColor: DESIGN_TOKENS.colors.bgPaper,
          border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
          maxWidth: 440,
        },
      }}
    >
      <DialogTitle id="chat-guidelines-title" sx={{ pb: 1 }}>
        Fan Chat Guidelines
      </DialogTitle>
      <DialogContent dividers sx={{ borderColor: DESIGN_TOKENS.colors.borderSubtle }}>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Keep the conversation welcoming for everyone watching the match. Messages are
          automatically reviewed before appearing publicly.
        </Typography>
        <List dense disablePadding>
          {RULES.map((rule) => (
            <ListItem key={rule} disableGutters sx={{ py: 0.4 }}>
              <ListItemText
                primary={`• ${rule}`}
                primaryTypographyProps={{
                  variant: 'body2',
                  color: 'text.primary',
                }}
              />
            </ListItem>
          ))}
        </List>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 1.5 }}>
        <Button onClick={onClose} variant="contained" size="small">
          Got it
        </Button>
      </DialogActions>
    </Dialog>
  );
}

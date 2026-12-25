import { Alert } from '@mui/material';
import type { ChatSubmitFeedback } from '../../hooks/useChatController';

interface ChatRateLimitNoticeProps {
  feedback: ChatSubmitFeedback;
  onDismiss: () => void;
}

export function ChatRateLimitNotice({ feedback, onDismiss }: ChatRateLimitNoticeProps) {
  if (!feedback) {
    return null;
  }

  const severity =
    feedback.type === 'blocked' || feedback.type === 'rate_limit' ? 'warning' : 'error';

  return (
    <Alert
      severity={severity}
      onClose={onDismiss}
      role="status"
      aria-live="polite"
      sx={{
        py: 0.25,
        px: 1.25,
        fontSize: '0.8rem',
        alignItems: 'center',
      }}
    >
      {feedback.message}
    </Alert>
  );
}

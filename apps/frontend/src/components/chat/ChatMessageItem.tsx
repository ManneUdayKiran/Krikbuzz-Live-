import { memo } from 'react';
import { Avatar, Box, Chip, IconButton, Stack, Typography } from '@mui/material';
import type { ChatMessageDto, ChatReplySummary } from '@krikbuzz/shared';
import { Reply } from 'lucide-react';
import { DESIGN_TOKENS } from '../../theme/tokens';
import {
  formatChatTimestamp,
  getDeterministicAvatarColor,
  getUserInitials,
} from '../../utils/chatFormatters';

interface ChatMessageItemProps {
  message: ChatMessageDto;
  isOwnMessage: boolean;
  onReply?: (replyTo: ChatReplySummary) => void;
}

export const ChatMessageItem = memo(function ChatMessageItem({
  message,
  isOwnMessage,
  onReply,
}: ChatMessageItemProps) {
  const avatarBg = getDeterministicAvatarColor(message.user.id);
  const initials = getUserInitials(message.user.name);
  const timestamp = formatChatTimestamp(message.createdAt);

  return (
    <Box
      sx={{
        px: 1.5,
        py: 0.85,
        borderRadius: 0.75,
        backgroundColor: isOwnMessage ? 'rgba(34, 197, 94, 0.06)' : 'transparent',
        borderLeft: isOwnMessage
          ? `2px solid ${DESIGN_TOKENS.colors.primaryMain}`
          : '2px solid transparent',
        '&:hover': {
          backgroundColor: isOwnMessage ? 'rgba(34, 197, 94, 0.1)' : 'rgba(23, 42, 69, 0.45)',
        },
        '&:hover .chat-reply-btn, &:focus-within .chat-reply-btn': {
          opacity: 1,
        },
      }}
    >
      <Stack direction="row" spacing={1.25} alignItems="flex-start">
        <Avatar
          aria-hidden="true"
          sx={{
            width: 30,
            height: 30,
            fontSize: '0.72rem',
            fontWeight: 700,
            bgcolor: avatarBg,
            color: '#060E1B',
            mt: 0.25,
            flexShrink: 0,
          }}
        >
          {initials}
        </Avatar>

        <Stack spacing={0.2} minWidth={0} flex={1}>
          <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
            <Stack direction="row" alignItems="center" spacing={0.75} minWidth={0}>
              <Typography
                variant="body2"
                fontWeight={700}
                noWrap
                sx={{
                  color: DESIGN_TOKENS.colors.textPrimary,
                  maxWidth: { xs: 140, sm: 200 },
                }}
              >
                {message.user.name}
              </Typography>
              {isOwnMessage ? (
                <Chip
                  label="You"
                  size="small"
                  sx={{
                    height: 16,
                    fontSize: '0.62rem',
                    fontWeight: 700,
                    bgcolor: 'rgba(34, 197, 94, 0.16)',
                    color: DESIGN_TOKENS.colors.primaryLight,
                  }}
                />
              ) : null}
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ flexShrink: 0, fontSize: '0.7rem', opacity: 0.72 }}
              >
                {timestamp}
              </Typography>
            </Stack>

            {onReply ? (
              <IconButton
                size="small"
                className="chat-reply-btn"
                aria-label={`Reply to ${message.user.name}`}
                onClick={() =>
                  onReply({
                    id: message.id,
                    name: message.user.name,
                    text: message.text,
                  })
                }
                sx={{
                  opacity: { xs: 0.85, md: 0.4 },
                  color: DESIGN_TOKENS.colors.textSecondary,
                  p: 0.35,
                  transition: 'opacity 140ms ease',
                }}
              >
                <Reply size={14} aria-hidden="true" />
              </IconButton>
            ) : null}
          </Stack>

          {message.replyTo ? (
            <Box
              sx={{
                px: 1,
                py: 0.4,
                borderLeft: `2px solid ${DESIGN_TOKENS.colors.borderDefault}`,
                backgroundColor: 'rgba(16, 30, 48, 0.8)',
                borderRadius: 0.75,
              }}
            >
              <Typography variant="caption" fontWeight={700} color="text.secondary" display="block">
                {message.replyTo.name}
              </Typography>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{
                  display: 'block',
                  overflowWrap: 'anywhere',
                }}
              >
                {message.replyTo.text}
              </Typography>
            </Box>
          ) : null}

          <Typography
            variant="body2"
            color="text.primary"
            sx={{
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
              wordBreak: 'break-word',
              lineHeight: 1.45,
            }}
          >
            {message.text}
          </Typography>
        </Stack>
      </Stack>
    </Box>
  );
});

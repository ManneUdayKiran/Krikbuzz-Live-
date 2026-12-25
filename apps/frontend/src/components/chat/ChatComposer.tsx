import { useRef, type KeyboardEvent } from 'react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { Box, Button, IconButton, Stack, TextField, Typography } from '@mui/material';
import { CHAT_MAX_MESSAGE_LENGTH, type ChatReplySummary } from '@krikbuzz/shared';
import { LogIn, Send } from 'lucide-react';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { getCodePointLength } from '../../utils/chatFormatters';
import { ChatEmojiPicker } from './ChatEmojiPicker';
import { ChatReplyPreview } from './ChatReplyPreview';

interface ChatComposerProps {
  isAuthenticated: boolean;
  isOffline: boolean;
  isSending: boolean;
  draft: string;
  replyTarget: ChatReplySummary | null;
  onChangeDraft: (next: string) => void;
  onCancelReply: () => void;
  onSubmit: () => Promise<boolean>;
}

export function ChatComposer({
  isAuthenticated,
  isOffline,
  isSending,
  draft,
  replyTarget,
  onChangeDraft,
  onCancelReply,
  onSubmit,
}: ChatComposerProps) {
  const location = useLocation();
  const inputRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);

  const codePointCount = getCodePointLength(draft);
  const isOverLimit = codePointCount > CHAT_MAX_MESSAGE_LENGTH;
  const trimmedNonEmpty = draft.trim().length > 0;
  const canSubmit = isAuthenticated && !isOffline && !isSending && trimmedNonEmpty && !isOverLimit;

  const insertEmojiAtCursor = (emoji: string) => {
    const el = inputRef.current;
    if (!el || typeof el.selectionStart !== 'number' || typeof el.selectionEnd !== 'number') {
      onChangeDraft(`${draft}${emoji}`);
      inputRef.current?.focus();
      return;
    }

    const start = el.selectionStart;
    const end = el.selectionEnd;
    const nextValue = `${draft.slice(0, start)}${emoji}${draft.slice(end)}`;
    onChangeDraft(nextValue);

    requestAnimationFrame(() => {
      const target = inputRef.current;
      if (target) {
        target.focus();
        const cursorPos = start + emoji.length;
        try {
          target.setSelectionRange(cursorPos, cursorPos);
        } catch {
          // Ignore selection range errors on unsupported test nodes.
        }
      }
    });
  };

  const handleSubmit = async () => {
    if (!canSubmit) {
      return;
    }
    const ok = await onSubmit();
    if (ok) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSubmit();
    }
  };

  if (!isAuthenticated) {
    const loginHref = `/login?redirect=${encodeURIComponent(location.pathname)}`;
    return (
      <Box
        sx={{
          p: 1.5,
          borderTop: `1px solid ${DESIGN_TOKENS.colors.borderSubtle}`,
          backgroundColor: DESIGN_TOKENS.colors.bgElevated,
        }}
      >
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1.5}>
          <Typography variant="body2" color="text.secondary">
            Sign in to join the conversation.
          </Typography>
          <Button
            component={RouterLink}
            to={loginHref}
            size="small"
            variant="contained"
            startIcon={<LogIn size={15} aria-hidden="true" />}
            sx={{ flexShrink: 0 }}
          >
            Sign in
          </Button>
        </Stack>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        p: 1.5,
        borderTop: `1px solid ${DESIGN_TOKENS.colors.borderSubtle}`,
        backgroundColor: DESIGN_TOKENS.colors.bgPaper,
      }}
    >
      <Stack spacing={0.75}>
        {replyTarget ? <ChatReplyPreview replyTo={replyTarget} onCancel={onCancelReply} /> : null}

        <Stack
          direction="row"
          alignItems="center"
          spacing={0.5}
          sx={{
            px: 1,
            py: 0.4,
            borderRadius: '6px',
            backgroundColor: '#081222',
            border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
            '&:focus-within': {
              borderColor: DESIGN_TOKENS.colors.primaryMain,
            },
          }}
        >
          <ChatEmojiPicker disabled={isSending || isOffline} onSelectEmoji={insertEmojiAtCursor} />

          <TextField
            inputRef={inputRef}
            multiline
            maxRows={3}
            fullWidth
            size="small"
            variant="standard"
            value={draft}
            disabled={isOffline}
            onChange={(e) => onChangeDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={isOffline ? 'Reconnect to send chat messages...' : 'Send a message'}
            InputProps={{
              disableUnderline: true,
            }}
            inputProps={{
              'aria-label': 'Chat message input',
            }}
            sx={{
              '& .MuiInputBase-root': {
                fontSize: '0.88rem',
                color: DESIGN_TOKENS.colors.textPrimary,
                py: 0.5,
              },
            }}
          />

          <IconButton
            disabled={!canSubmit}
            aria-label="Send chat message"
            onClick={() => void handleSubmit()}
            sx={{
              width: 34,
              height: 34,
              flexShrink: 0,
              borderRadius: '6px',
              color: canSubmit ? DESIGN_TOKENS.colors.primaryMain : DESIGN_TOKENS.colors.textMuted,
              '&:hover': {
                backgroundColor: 'rgba(34, 197, 94, 0.12)',
              },
            }}
          >
            <Send size={18} aria-hidden="true" />
          </IconButton>
        </Stack>

        {(isOffline || isSending || isOverLimit) && (
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            sx={{ px: 0.5 }}
          >
            <Typography variant="caption" color={isOffline ? 'warning.main' : 'text.secondary'}>
              {isOffline ? 'Offline — draft preserved' : isSending ? 'Reviewing & sending...' : ''}
            </Typography>
            {isOverLimit && (
              <Typography
                variant="caption"
                color="error.main"
                sx={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {codePointCount}/{CHAT_MAX_MESSAGE_LENGTH}
              </Typography>
            )}
          </Stack>
        )}
      </Stack>
    </Box>
  );
}

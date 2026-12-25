import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Box, Button, Chip, CircularProgress, Skeleton, Stack, Typography } from '@mui/material';
import type { ChatMessageDto, ChatReplySummary } from '@krikbuzz/shared';
import { ArrowDown, MessageSquare } from 'lucide-react';
import type { PendingPrivateMessage } from '../../stores/chatStore';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { ChatMessageItem } from './ChatMessageItem';

interface ChatMessageListProps {
  messages: ChatMessageDto[];
  pendingSends: PendingPrivateMessage[];
  currentUserId: string | null;
  hasMoreOlder: boolean;
  isLoadingInitial: boolean;
  isLoadingOlder: boolean;
  historyError: string | null;
  height?: number | string;
  onRetryInitialLoad: () => void;
  onLoadOlder: () => Promise<void>;
  onReply?: (replyTo: ChatReplySummary) => void;
}

const NEAR_BOTTOM_THRESHOLD_PX = 72;

export function ChatMessageList({
  messages,
  pendingSends,
  currentUserId,
  hasMoreOlder,
  isLoadingInitial,
  isLoadingOlder,
  historyError,
  height = 380,
  onRetryInitialLoad,
  onLoadOlder,
  onReply,
}: ChatMessageListProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const prevLastIdRef = useRef<string | null>(null);
  const prevMessageCountRef = useRef(0);
  const prependingHeightRef = useRef<number | null>(null);

  const [newMessageCount, setNewMessageCount] = useState(0);

  const scrollToBottom = (smooth = true) => {
    const el = scrollContainerRef.current;
    if (!el) {
      return;
    }
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({
        top: el.scrollHeight,
        behavior: smooth && !prefersReducedMotion ? 'smooth' : 'auto',
      });
    } else {
      el.scrollTop = el.scrollHeight;
    }
    isNearBottomRef.current = true;
    setNewMessageCount(0);
  };

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) {
      return;
    }
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom <= NEAR_BOTTOM_THRESHOLD_PX;
    isNearBottomRef.current = nearBottom;
    if (nearBottom && newMessageCount > 0) {
      setNewMessageCount(0);
    }
  };

  // Preserve visual scroll anchor when prepending older history pages.
  useLayoutEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || prependingHeightRef.current === null) {
      return;
    }
    const heightDelta = el.scrollHeight - prependingHeightRef.current;
    el.scrollTop = Math.max(0, el.scrollTop + heightDelta);
    prependingHeightRef.current = null;
  }, [messages.length]);

  // Auto-scroll when near the latest message, or increment floating unread badge when reading history.
  useEffect(() => {
    const lastId = messages[messages.length - 1]?.id ?? null;
    const prevLastId = prevLastIdRef.current;
    const prevCount = prevMessageCountRef.current;

    prevLastIdRef.current = lastId;
    prevMessageCountRef.current = messages.length;

    if (messages.length === 0) {
      return;
    }

    if (prevCount === 0) {
      scrollToBottom(false);
      return;
    }

    if (lastId && lastId !== prevLastId && messages.length > prevCount) {
      const addedAtTail = messages.length - prevCount;
      if (isNearBottomRef.current) {
        scrollToBottom(true);
      } else {
        setNewMessageCount((n) => n + Math.max(1, addedAtTail));
      }
    }
  }, [messages]);

  const handleClickLoadOlder = async () => {
    const el = scrollContainerRef.current;
    if (el) {
      prependingHeightRef.current = el.scrollHeight;
    }
    await onLoadOlder();
  };

  if (isLoadingInitial && messages.length === 0) {
    return (
      <Stack spacing={1.25} sx={{ p: 2, height }}>
        {[1, 2, 3, 4].map((idx) => (
          <Stack key={idx} direction="row" spacing={1.25} alignItems="center">
            <Skeleton variant="circular" width={28} height={28} />
            <Stack spacing={0.5} flex={1}>
              <Skeleton variant="text" width="35%" height={16} />
              <Skeleton variant="text" width="80%" height={18} />
            </Stack>
          </Stack>
        ))}
      </Stack>
    );
  }

  if (historyError && messages.length === 0) {
    return (
      <Stack
        alignItems="center"
        justifyContent="center"
        spacing={1}
        sx={{ p: 3, height, textAlign: 'center' }}
      >
        <Typography variant="body2" color="error">
          {historyError}
        </Typography>
        <Button size="small" variant="outlined" onClick={onRetryInitialLoad}>
          Retry
        </Button>
      </Stack>
    );
  }

  return (
    <Box sx={{ position: 'relative', flex: 1, minHeight: 0 }}>
      <Box
        ref={scrollContainerRef}
        onScroll={handleScroll}
        role="log"
        aria-label="Live fan chat messages"
        aria-live="off"
        sx={{
          height,
          overflowY: 'auto',
          px: 1,
          py: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: 0.5,
        }}
      >
        {hasMoreOlder ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 0.75 }}>
            <Button
              size="small"
              variant="text"
              disabled={isLoadingOlder}
              onClick={() => void handleClickLoadOlder()}
              startIcon={isLoadingOlder ? <CircularProgress size={13} /> : undefined}
              sx={{ fontSize: '0.75rem', color: DESIGN_TOKENS.colors.secondaryMain }}
            >
              {isLoadingOlder ? 'Loading earlier messages...' : 'Load earlier messages'}
            </Button>
          </Box>
        ) : null}

        {messages.length === 0 && pendingSends.length === 0 ? (
          <Stack
            alignItems="center"
            justifyContent="center"
            spacing={1}
            sx={{ flex: 1, py: 4, px: 2, textAlign: 'center' }}
          >
            <MessageSquare size={26} color={DESIGN_TOKENS.colors.textMuted} aria-hidden="true" />
            <Typography variant="body2" fontWeight={600} color="text.primary">
              No messages yet
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Kick off the conversation for this match!
            </Typography>
          </Stack>
        ) : (
          <>
            {messages.map((msg) => (
              <ChatMessageItem
                key={msg.id}
                message={msg}
                isOwnMessage={Boolean(currentUserId && msg.user.id === currentUserId)}
                onReply={onReply}
              />
            ))}

            {pendingSends.map((pending) => (
              <Box
                key={pending.clientMessageId}
                sx={{
                  px: 1.5,
                  py: 0.75,
                  borderRadius: 1.5,
                  border: `1px dashed ${DESIGN_TOKENS.colors.borderDefault}`,
                  backgroundColor: 'rgba(16, 30, 48, 0.55)',
                  opacity: 0.85,
                }}
              >
                <Stack direction="row" alignItems="center" spacing={1}>
                  <Typography variant="caption" color="text.secondary" sx={{ fontStyle: 'italic' }}>
                    Sending...
                  </Typography>
                  <Typography variant="body2" color="text.secondary" noWrap>
                    {pending.text}
                  </Typography>
                </Stack>
              </Box>
            ))}
          </>
        )}
      </Box>

      {newMessageCount > 0 ? (
        <Box
          sx={{
            position: 'absolute',
            bottom: 10,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 2,
          }}
        >
          <Chip
            clickable
            size="small"
            icon={<ArrowDown size={14} aria-hidden="true" />}
            label={`${newMessageCount} new message${newMessageCount === 1 ? '' : 's'}`}
            onClick={() => scrollToBottom(true)}
            sx={{
              backgroundColor: DESIGN_TOKENS.colors.primaryMain,
              color: '#04120A',
              fontWeight: 700,
              boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
              '&:hover': {
                backgroundColor: DESIGN_TOKENS.colors.primaryLight,
              },
            }}
          />
        </Box>
      ) : null}
    </Box>
  );
}

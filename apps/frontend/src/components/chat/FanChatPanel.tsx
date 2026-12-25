import { useState } from 'react';
import { Card, Stack } from '@mui/material';
import { useChatController } from '../../hooks/useChatController';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { ChatComposer } from './ChatComposer';
import { ChatGuidelines } from './ChatGuidelines';
import { ChatHeader } from './ChatHeader';
import { ChatMessageList } from './ChatMessageList';
import { ChatRateLimitNotice } from './ChatRateLimitNotice';

interface FanChatPanelProps {
  matchId: string;
  compact?: boolean;
  listHeight?: number | string;
}

export function FanChatPanel({ matchId, compact = false, listHeight }: FanChatPanelProps) {
  const [guidelinesOpen, setGuidelinesOpen] = useState(false);
  const controller = useChatController(matchId);

  return (
    <Card
      elevation={0}
      sx={{
        backgroundColor: DESIGN_TOKENS.colors.bgPaper,
        border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
        borderRadius: `${DESIGN_TOKENS.radii.card}px`,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <ChatHeader
        matchId={matchId}
        connectedSessions={controller.connectedSessions}
        connectionStatus={controller.connectionStatus}
        compact={compact}
        onOpenGuidelines={() => setGuidelinesOpen(true)}
      />

      <ChatMessageList
        messages={controller.messages}
        pendingSends={controller.pendingSends}
        currentUserId={controller.currentUserId}
        hasMoreOlder={controller.hasMoreOlder}
        isLoadingInitial={controller.isLoadingInitial}
        isLoadingOlder={controller.isLoadingOlder}
        historyError={controller.historyError}
        height={listHeight ?? (compact ? 255 : 480)}
        onRetryInitialLoad={() => void controller.retryInitialLoad()}
        onLoadOlder={controller.loadOlderMessages}
        onReply={controller.isAuthenticated ? controller.setReplyTarget : undefined}
      />

      {controller.feedback ? (
        <Stack sx={{ px: 1.5, pb: 1 }}>
          <ChatRateLimitNotice
            feedback={controller.feedback}
            onDismiss={controller.clearFeedback}
          />
        </Stack>
      ) : null}

      <ChatComposer
        isAuthenticated={controller.isAuthenticated}
        isOffline={
          controller.connectionStatus === 'OFFLINE' ||
          controller.connectionStatus === 'ERROR' ||
          controller.connectionStatus === 'CLOSED'
        }
        isSending={controller.isSending}
        draft={controller.draft}
        replyTarget={controller.replyTarget}
        onChangeDraft={controller.setDraft}
        onCancelReply={() => controller.setReplyTarget(null)}
        onSubmit={controller.submitMessage}
      />

      <ChatGuidelines open={guidelinesOpen} onClose={() => setGuidelinesOpen(false)} />
    </Card>
  );
}

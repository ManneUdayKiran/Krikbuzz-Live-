import { useEffect, useRef } from 'react';
import { Card, Stack } from '@mui/material';
import { useAskMatch } from '../../hooks/useAskMatch';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useSpeechSynthesis } from '../../hooks/useSpeechSynthesis';
import { useVoicePreferences } from '../../hooks/useVoicePreferences';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { AskEmptyState } from './AskEmptyState';
import { AskLoadingState } from './AskLoadingState';
import { AskMatchHeader } from './AskMatchHeader';
import { AssistantMessage } from './AssistantMessage';
import { QuestionInput } from './QuestionInput';
import { SuggestedQuestions } from './SuggestedQuestions';
import { UserQuestion } from './UserQuestion';

interface AskMatchPanelProps {
  matchId: string;
  compact?: boolean;
}

export function AskMatchPanel({ matchId, compact = false }: AskMatchPanelProps) {
  const { messages, isLoading, submitQuestion, retryLastFailed, clearConversation } =
    useAskMatch(matchId);
  const isOnline = useOnlineStatus();
  const { preferences } = useVoicePreferences();
  const tts = useSpeechSynthesis(preferences.language);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const lastSpokenMsgIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof scrollEndRef.current?.scrollIntoView === 'function') {
      scrollEndRef.current.scrollIntoView({ behavior: 'auto', block: 'end' });
    }
  }, [messages.length, isLoading]);

  // Only read verified answers aloud automatically when explicitly enabled in preferences
  useEffect(() => {
    if (!preferences.autoSpeakAnswers || !tts.isSupported || messages.length === 0) {
      return;
    }
    const latest = messages[messages.length - 1];
    if (
      latest &&
      latest.role === 'assistant' &&
      !latest.errorRetryQuestion &&
      latest.id !== lastSpokenMsgIdRef.current
    ) {
      lastSpokenMsgIdRef.current = latest.id;
      tts.speak(latest.id, latest.text);
    }
  }, [messages, preferences.autoSpeakAnswers, tts]);

  return (
    <Card
      elevation={0}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        borderRadius: '8px',
        backgroundColor: DESIGN_TOKENS.colors.bgPaper,
        border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
        overflow: 'hidden',
        minHeight: compact ? 360 : 540,
        maxHeight: compact ? 480 : 'calc(100vh - 200px)',
      }}
    >
      <AskMatchHeader
        compact={compact}
        hasMessages={messages.length > 0}
        onClear={() => {
          tts.stop();
          void clearConversation();
        }}
      />

      <Stack
        spacing={1.5}
        sx={{
          flex: 1,
          overflowY: 'auto',
          p: compact ? 1.5 : 2,
        }}
      >
        {messages.length === 0 ? (
          <AskEmptyState
            compact={compact}
            disabled={isLoading}
            onSelectSuggestion={(q) => void submitQuestion(q)}
          />
        ) : (
          <>
            {messages.map((item) =>
              item.role === 'user' ? (
                <UserQuestion key={item.id} text={item.text} />
              ) : (
                <AssistantMessage
                  key={item.id}
                  item={item}
                  disabled={isLoading || !isOnline}
                  ttsSupported={tts.isSupported}
                  isThisSpeaking={tts.speakingMessageId === item.id}
                  onSpeak={() => tts.speak(item.id, item.text)}
                  onStopSpeaking={() => tts.stop()}
                  onSelectSuggestion={(q) => void submitQuestion(q)}
                  onRetry={() => retryLastFailed()}
                />
              ),
            )}
            {!compact && !isLoading && (
              <SuggestedQuestions
                onSelect={(q) => void submitQuestion(q)}
                disabled={isLoading}
                compact
              />
            )}
            {isLoading && <AskLoadingState />}
          </>
        )}
        <div ref={scrollEndRef} />
      </Stack>

      <QuestionInput
        onSubmit={(q) => void submitQuestion(q)}
        onBeforeVoiceStart={() => tts.stop()}
        disabled={isLoading}
        isOffline={!isOnline}
      />
    </Card>
  );
}

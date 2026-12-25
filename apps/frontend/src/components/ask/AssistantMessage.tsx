import { useState } from 'react';
import { Box, Button, Chip, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import { motion, useReducedMotion } from 'framer-motion';
import { Check, Copy, RefreshCw } from 'lucide-react';
import type { AskMessageItem } from '../../hooks/useAskMatch';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { SpeakAnswerButton } from '../voice/SpeakAnswerButton';
import { AnswerEvidence } from './AnswerEvidence';

interface AssistantMessageProps {
  item: AskMessageItem;
  onSelectSuggestion: (question: string) => void;
  onRetry: (question: string) => void;
  disabled?: boolean;
  ttsSupported?: boolean;
  isThisSpeaking?: boolean;
  onSpeak?: () => void;
  onStopSpeaking?: () => void;
}

export function AssistantMessage({
  item,
  onSelectSuggestion,
  onRetry,
  disabled = false,
  ttsSupported = false,
  isThisSpeaking = false,
  onSpeak,
  onStopSpeaking,
}: AssistantMessageProps) {
  const shouldReduceMotion = useReducedMotion();
  const [copied, setCopied] = useState(false);

  const isRefusal = item.evidence?.answerType === 'refusal';
  const isError = Boolean(item.errorRetryQuestion);

  const handleCopy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(item.text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      }
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  };

  return (
    <motion.div
      initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: shouldReduceMotion ? 0 : 0.16 }}
    >
      <Box
        sx={{
          maxWidth: '92%',
          p: 1.5,
          borderRadius: '8px',
          borderTopLeftRadius: '2px',
          backgroundColor: isError
            ? 'rgba(239, 68, 68, 0.08)'
            : isRefusal
              ? DESIGN_TOKENS.colors.bgPaper
              : DESIGN_TOKENS.colors.bgElevated,
          border: `1px solid ${
            isError
              ? `${DESIGN_TOKENS.colors.error}55`
              : isRefusal
                ? DESIGN_TOKENS.colors.borderDefault
                : `${DESIGN_TOKENS.colors.secondaryMain}33`
          }`,
        }}
      >
        <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={1}>
          <Typography
            variant="body2"
            sx={{
              color: DESIGN_TOKENS.colors.textPrimary,
              lineHeight: 1.55,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {item.text}
          </Typography>

          {!isError && (
            <Stack direction="row" spacing={0.25} alignItems="center" sx={{ flexShrink: 0 }}>
              {ttsSupported && onSpeak && onStopSpeaking && (
                <SpeakAnswerButton
                  isSupported={ttsSupported}
                  isThisSpeaking={isThisSpeaking}
                  onSpeak={onSpeak}
                  onStop={onStopSpeaking}
                />
              )}
              <Tooltip title={copied ? 'Copied' : 'Copy answer'}>
                <IconButton
                  size="small"
                  onClick={() => void handleCopy()}
                  aria-label="Copy answer"
                  sx={{ color: 'text.secondary', p: 0.5, flexShrink: 0 }}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                </IconButton>
              </Tooltip>
            </Stack>
          )}
        </Stack>

        {item.errorRetryQuestion && !item.isRateLimited && (
          <Box sx={{ mt: 1 }}>
            <Button
              size="small"
              variant="outlined"
              color="secondary"
              startIcon={<RefreshCw size={14} />}
              disabled={disabled}
              onClick={() => onRetry(item.errorRetryQuestion!)}
            >
              Retry question
            </Button>
          </Box>
        )}

        {item.clarificationOptions && item.clarificationOptions.length > 0 && (
          <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
            {item.clarificationOptions.map((opt) => (
              <Chip
                key={`${opt.label}-${opt.suggestedQuestion}`}
                label={opt.label}
                size="small"
                clickable
                disabled={disabled}
                onClick={() => onSelectSuggestion(opt.suggestedQuestion)}
                sx={{
                  borderColor: `${DESIGN_TOKENS.colors.secondaryMain}55`,
                  backgroundColor: 'rgba(56, 189, 248, 0.12)',
                  color: DESIGN_TOKENS.colors.textPrimary,
                }}
              />
            ))}
          </Stack>
        )}

        {item.evidence && <AnswerEvidence evidence={item.evidence} />}
      </Box>
    </motion.div>
  );
}

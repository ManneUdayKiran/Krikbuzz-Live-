import { useEffect, useState } from 'react';
import { Box, IconButton, Popover, Stack, Tab, Tabs, Typography } from '@mui/material';
import { Smile } from 'lucide-react';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { CHAT_EMOJI_CATEGORIES } from '../../utils/chatFormatters';

interface ChatEmojiPickerProps {
  disabled?: boolean;
  onSelectEmoji: (emoji: string) => void;
}

export function ChatEmojiPicker({ disabled = false, onSelectEmoji }: ChatEmojiPickerProps) {
  const [anchorEl, setAnchorEl] = useState<HTMLButtonElement | null>(null);
  const [tabIdx, setTabIdx] = useState(0);
  const open = Boolean(anchorEl);

  useEffect(() => {
    if (disabled && open) {
      setAnchorEl(null);
    }
  }, [disabled, open]);

  const activeCategory = CHAT_EMOJI_CATEGORIES[tabIdx] ?? CHAT_EMOJI_CATEGORIES[0]!;

  return (
    <>
      <IconButton
        size="small"
        disabled={disabled}
        aria-label="Open emoji picker"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={(e) => setAnchorEl(e.currentTarget)}
        sx={{
          color: DESIGN_TOKENS.colors.textSecondary,
          minWidth: 36,
          minHeight: 36,
        }}
      >
        <Smile size={18} aria-hidden="true" />
      </IconButton>

      <Popover
        open={open}
        anchorEl={anchorEl}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        PaperProps={{
          sx: {
            width: 280,
            p: 1,
            backgroundColor: DESIGN_TOKENS.colors.bgElevated,
            border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
          },
        }}
      >
        <Box role="dialog" aria-label="Chat emoji picker">
          <Tabs
            value={tabIdx}
            onChange={(_e, next: number) => setTabIdx(next)}
            variant="scrollable"
            scrollButtons={false}
            sx={{
              minHeight: 32,
              borderBottom: `1px solid ${DESIGN_TOKENS.colors.borderSubtle}`,
              mb: 1,
            }}
          >
            {CHAT_EMOJI_CATEGORIES.map((cat) => (
              <Tab
                key={cat.id}
                label={cat.label}
                sx={{ minHeight: 30, py: 0.4, px: 1, fontSize: '0.72rem', minWidth: 0 }}
              />
            ))}
          </Tabs>

          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ px: 0.5, display: 'block', mb: 0.5 }}
          >
            {activeCategory.label}
          </Typography>

          <Stack direction="row" flexWrap="wrap" gap={0.5}>
            {activeCategory.emojis.map((item) => (
              <IconButton
                key={item.symbol}
                size="small"
                aria-label={`Insert ${item.label}`}
                onClick={() => {
                  onSelectEmoji(item.symbol);
                  setAnchorEl(null);
                }}
                sx={{
                  fontSize: '1.2rem',
                  width: 40,
                  height: 40,
                  borderRadius: 1.5,
                  '&:hover': {
                    backgroundColor: DESIGN_TOKENS.colors.bgHover,
                  },
                }}
              >
                {item.symbol}
              </IconButton>
            ))}
          </Stack>
        </Box>
      </Popover>
    </>
  );
}

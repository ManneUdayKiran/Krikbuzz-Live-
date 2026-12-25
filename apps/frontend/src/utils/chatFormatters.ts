import { countUnicodeCodePoints } from '@krikbuzz/shared';

const AVATAR_PALETTE = [
  '#22C55E',
  '#38BDF8',
  '#A855F7',
  '#F59E0B',
  '#EC4899',
  '#14B8A6',
  '#6366F1',
  '#F97316',
] as const;

export function getDeterministicAvatarColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i += 1) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length] ?? AVATAR_PALETTE[0];
}

export function getUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return 'F';
  }
  if (parts.length === 1) {
    return Array.from(parts[0]!).slice(0, 2).join('').toUpperCase();
  }
  const first = Array.from(parts[0]!)[0] ?? '';
  const last = Array.from(parts[parts.length - 1]!)[0] ?? '';
  return `${first}${last}`.toUpperCase();
}

export function formatChatTimestamp(isoTimestamp: string, nowMs = Date.now()): string {
  const parsed = Date.parse(isoTimestamp);
  if (!Number.isFinite(parsed)) {
    return '';
  }

  const diffSec = Math.floor((nowMs - parsed) / 1000);
  if (diffSec < 10) {
    return 'just now';
  }
  if (diffSec < 60) {
    return `${diffSec}s ago`;
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return `${diffMin}m ago`;
  }

  return new Date(parsed).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getCodePointLength(text: string): number {
  return countUnicodeCodePoints(text);
}

export interface EmojiCategoryGroup {
  id: string;
  label: string;
  emojis: readonly { symbol: string; label: string }[];
}

export const CHAT_EMOJI_CATEGORIES: readonly EmojiCategoryGroup[] = [
  {
    id: 'cricket',
    label: 'Cricket',
    emojis: [
      { symbol: '🏏', label: 'Cricket bat and ball' },
      { symbol: '🔥', label: 'Fire' },
      { symbol: '💥', label: 'Collision six' },
      { symbol: '⚡', label: 'Lightning fast' },
      { symbol: '🎯', label: 'Direct hit' },
    ],
  },
  {
    id: 'celebration',
    label: 'Celebration',
    emojis: [
      { symbol: '🎉', label: 'Party popper' },
      { symbol: '🏆', label: 'Trophy' },
      { symbol: '🙌', label: 'Raising hands' },
      { symbol: '👏', label: 'Clapping hands' },
      { symbol: '🥳', label: 'Partying face' },
    ],
  },
  {
    id: 'reactions',
    label: 'Reactions',
    emojis: [
      { symbol: '😮', label: 'Surprised' },
      { symbol: '😱', label: 'Shocked' },
      { symbol: '😂', label: 'Laughing' },
      { symbol: '😎', label: 'Cool' },
      { symbol: '🤩', label: 'Star struck' },
    ],
  },
  {
    id: 'support',
    label: 'Support',
    emojis: [
      { symbol: '❤️', label: 'Heart' },
      { symbol: '💪', label: 'Flexed biceps' },
      { symbol: '🇮🇳', label: 'India flag' },
      { symbol: '🇦🇺', label: 'Australia flag' },
      { symbol: '🙏', label: 'Folded hands' },
    ],
  },
  {
    id: 'expressions',
    label: 'Expressions',
    emojis: [
      { symbol: '👍', label: 'Thumbs up' },
      { symbol: '👌', label: 'OK hand' },
      { symbol: '🤝', label: 'Handshake' },
      { symbol: '💯', label: '100 points' },
      { symbol: '✨', label: 'Sparkles' },
    ],
  },
] as const;

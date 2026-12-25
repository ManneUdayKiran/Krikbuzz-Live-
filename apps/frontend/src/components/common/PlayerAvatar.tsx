import { Avatar } from '@mui/material';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface PlayerAvatarProps {
  name: string;
  highlight?: boolean;
  size?: number;
}

function getPlayerInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return 'P';
  }
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase();
  }
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export function PlayerAvatar({ name, highlight = false, size = 28 }: PlayerAvatarProps) {
  return (
    <Avatar
      aria-hidden="true"
      sx={{
        width: size,
        height: size,
        fontSize: Math.max(10, Math.round(size * 0.38)),
        fontWeight: 700,
        flexShrink: 0,
        backgroundColor: highlight ? 'rgba(34, 197, 94, 0.16)' : DESIGN_TOKENS.colors.bgElevated,
        color: highlight ? DESIGN_TOKENS.colors.primaryLight : DESIGN_TOKENS.colors.textSecondary,
        border: `1px solid ${highlight ? DESIGN_TOKENS.colors.primaryMain : DESIGN_TOKENS.colors.borderDefault}`,
      }}
    >
      {getPlayerInitials(name)}
    </Avatar>
  );
}

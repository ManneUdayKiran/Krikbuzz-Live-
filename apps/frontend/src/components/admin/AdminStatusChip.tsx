import { Chip } from '@mui/material';

interface AdminStatusChipProps {
  status: string;
  size?: 'small' | 'medium';
}

export function AdminStatusChip({ status, size = 'small' }: AdminStatusChipProps) {
  const norm = status.trim().toUpperCase();

  let bg = 'rgba(148, 163, 184, 0.14)';
  let border = 'rgba(148, 163, 184, 0.35)';
  let color = '#CBD5E1';

  if (
    norm === 'HEALTHY' ||
    norm === 'ACTIVE' ||
    norm === 'LIVE' ||
    norm === 'SCORED' ||
    norm === 'COMPLETED' ||
    norm === 'APPROVED' ||
    norm === 'VISIBLE' ||
    norm === 'SENT' ||
    norm === 'AI' ||
    norm === 'SUCCESS'
  ) {
    bg = 'rgba(34, 197, 94, 0.14)';
    border = 'rgba(34, 197, 94, 0.45)';
    color = '#4ADE80';
  } else if (
    norm === 'DEGRADED' ||
    norm === 'LOCKED' ||
    norm === 'SUBMITTED' ||
    norm === 'PENDING' ||
    norm === 'PROCESSING' ||
    norm === 'FALLBACK' ||
    norm === 'TEMPLATE' ||
    norm === 'ADMIN'
  ) {
    bg = 'rgba(245, 158, 11, 0.14)';
    border = 'rgba(245, 158, 11, 0.45)';
    color = '#FBBF24';
  } else if (
    norm === 'DOWN' ||
    norm === 'SUSPENDED' ||
    norm === 'HIDDEN' ||
    norm === 'REJECTED' ||
    norm === 'BLOCKED' ||
    norm === 'FAILED' ||
    norm === 'EXPIRED'
  ) {
    bg = 'rgba(239, 68, 68, 0.14)';
    border = 'rgba(239, 68, 68, 0.45)';
    color = '#F87171';
  } else if (norm === 'FAN' || norm === 'SCHEDULED') {
    bg = 'rgba(56, 189, 248, 0.14)';
    border = 'rgba(56, 189, 248, 0.45)';
    color = '#38BDF8';
  }

  return (
    <Chip
      size={size}
      label={status}
      sx={{
        fontWeight: 700,
        fontSize: '0.7rem',
        letterSpacing: '0.03em',
        borderRadius: 1,
        bgcolor: bg,
        border: `1px solid ${border}`,
        color,
        height: size === 'small' ? 22 : 26,
      }}
    />
  );
}

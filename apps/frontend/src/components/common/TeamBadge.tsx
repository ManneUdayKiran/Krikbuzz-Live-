import { Box, Stack, Typography } from '@mui/material';
import { resolveAccessibleTeamColor } from '../../theme/tokens';

interface TeamBadgeProps {
  shortName: string;
  name?: string;
  primaryColor?: string | null;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_MAP = {
  sm: { box: 26, font: '0.68rem' },
  md: { box: 36, font: '0.8rem' },
  lg: { box: 42, font: '0.9rem' },
} as const;

function renderNationEmblem(code: string, px: number) {
  switch (code) {
    case 'IND':
      return (
        <svg width={px} height={px} viewBox="0 0 36 36" aria-hidden="true">
          <clipPath id="ind-flag-clip">
            <circle cx="18" cy="18" r="17" />
          </clipPath>
          <g clipPath="url(#ind-flag-clip)">
            <rect x="0" y="0" width="36" height="12" fill="#FF9933" />
            <rect x="0" y="12" width="36" height="12" fill="#FFFFFF" />
            <rect x="0" y="24" width="36" height="12" fill="#138808" />
            <circle cx="18" cy="18" r="4.6" fill="none" stroke="#000080" strokeWidth="1.2" />
            <circle cx="18" cy="18" r="1.2" fill="#000080" />
          </g>
          <circle
            cx="18"
            cy="18"
            r="17"
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1.2"
          />
        </svg>
      );
    case 'AUS':
      return (
        <svg width={px} height={px} viewBox="0 0 36 36" aria-hidden="true">
          <clipPath id="aus-flag-clip">
            <circle cx="18" cy="18" r="17" />
          </clipPath>
          <g clipPath="url(#aus-flag-clip)">
            <rect x="0" y="0" width="36" height="36" fill="#012169" />
            {/* Stylized Canton Cross */}
            <rect x="0" y="0" width="18" height="16" fill="#012169" />
            <path d="M0 0L18 16M18 0L0 16" stroke="#FFFFFF" strokeWidth="2.8" />
            <path d="M0 0L18 16M18 0L0 16" stroke="#C8102E" strokeWidth="1.4" />
            <rect x="7.2" y="0" width="3.6" height="16" fill="#FFFFFF" />
            <rect x="0" y="6.2" width="18" height="3.6" fill="#FFFFFF" />
            <rect x="8" y="0" width="2" height="16" fill="#C8102E" />
            <rect x="0" y="7" width="18" height="2" fill="#C8102E" />
            {/* Commonwealth & Southern Cross Stars */}
            <circle cx="9" cy="24.5" r="2.2" fill="#FFFFFF" />
            <circle cx="26" cy="10" r="1.3" fill="#FFFFFF" />
            <circle cx="29.5" cy="17" r="1.4" fill="#FFFFFF" />
            <circle cx="24" cy="19" r="1.2" fill="#FFFFFF" />
            <circle cx="27" cy="25.5" r="1.5" fill="#FFFFFF" />
          </g>
          <circle
            cx="18"
            cy="18"
            r="17"
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1.2"
          />
        </svg>
      );
    case 'ENG':
      return (
        <svg width={px} height={px} viewBox="0 0 36 36" aria-hidden="true">
          <clipPath id="eng-flag-clip">
            <circle cx="18" cy="18" r="17" />
          </clipPath>
          <g clipPath="url(#eng-flag-clip)">
            <rect width="36" height="36" fill="#FFFFFF" />
            <rect x="15" y="0" width="6" height="36" fill="#CE1124" />
            <rect x="0" y="15" width="36" height="6" fill="#CE1124" />
          </g>
          <circle
            cx="18"
            cy="18"
            r="17"
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1.2"
          />
        </svg>
      );
    case 'NZ':
      return (
        <svg width={px} height={px} viewBox="0 0 36 36" aria-hidden="true">
          <clipPath id="nz-flag-clip">
            <circle cx="18" cy="18" r="17" />
          </clipPath>
          <g clipPath="url(#nz-flag-clip)">
            <rect width="36" height="36" fill="#00247D" />
            <circle cx="26" cy="11" r="1.6" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.6" />
            <circle cx="29" cy="18" r="1.6" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.6" />
            <circle cx="23" cy="18" r="1.4" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.6" />
            <circle cx="26" cy="25" r="1.8" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.6" />
          </g>
          <circle
            cx="18"
            cy="18"
            r="17"
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1.2"
          />
        </svg>
      );
    default:
      return null;
  }
}

export function TeamBadge({ shortName, name, primaryColor, size = 'md' }: TeamBadgeProps) {
  const accent = resolveAccessibleTeamColor(primaryColor);
  const dims = SIZE_MAP[size];
  const code = shortName.trim().toUpperCase();
  const emblem = renderNationEmblem(code, dims.box);

  return (
    <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0 }}>
      {emblem ? (
        <Box
          aria-hidden="true"
          sx={{
            width: dims.box,
            height: dims.box,
            borderRadius: '50%',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            overflow: 'hidden',
          }}
        >
          {emblem}
        </Box>
      ) : (
        <Box
          aria-hidden="true"
          sx={{
            width: dims.box,
            height: dims.box,
            borderRadius: '50%',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            fontWeight: 800,
            fontSize: dims.font,
            letterSpacing: '0.03em',
            color: '#F8FAFC',
            backgroundColor: 'rgba(17, 32, 54, 0.95)',
            border: `1.5px solid ${accent}`,
          }}
        >
          {code.slice(0, 3)}
        </Box>
      )}
      {name && (
        <Typography
          variant={size === 'md' ? 'h6' : 'subtitle2'}
          fontWeight={700}
          noWrap
          sx={{
            color: 'text.primary',
            fontSize: size === 'md' ? { xs: '1.05rem', sm: '1.2rem' } : '0.95rem',
            letterSpacing: '-0.01em',
          }}
        >
          {name}
        </Typography>
      )}
    </Stack>
  );
}

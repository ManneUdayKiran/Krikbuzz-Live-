import { useEffect, useState } from 'react';
import { IconButton, Tooltip } from '@mui/material';
import { WifiOff } from 'lucide-react';
import { DESIGN_TOKENS } from '../../theme/tokens';

export type WifiSignalLevel = 0 | 1 | 2 | 3;

interface NavigatorConnectionLike {
  effectiveType?: string;
  rtt?: number;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

function getBrowserConnection(): NavigatorConnectionLike | null {
  if (typeof navigator === 'undefined') {
    return null;
  }
  const nav = navigator as Navigator & {
    connection?: NavigatorConnectionLike;
    mozConnection?: NavigatorConnectionLike;
    webkitConnection?: NavigatorConnectionLike;
  };
  return nav.connection ?? nav.mozConnection ?? nav.webkitConnection ?? null;
}

function computeSignalLevel(params: {
  isConnected: boolean;
  isOnline: boolean;
  latencyMs: number | null;
  effectiveType?: string;
  rtt?: number;
}): WifiSignalLevel {
  if (!params.isOnline || !params.isConnected) {
    return 0;
  }

  const measuredMs =
    params.latencyMs ?? (typeof params.rtt === 'number' && params.rtt > 0 ? params.rtt : null);

  if (params.effectiveType === 'slow-2g' || params.effectiveType === '2g') {
    return 1;
  }
  if (measuredMs !== null) {
    if (measuredMs > 450) return 1;
    if (measuredMs > 180) return 2;
    return 3;
  }
  if (params.effectiveType === '3g') {
    return 2;
  }
  return 3;
}

function WifiSignalSvg({
  level,
  color,
  size = 18,
}: {
  level: 1 | 2 | 3;
  color: string;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Outer strength arc (level 3) */}
      <path
        d="M2 8.82a15 15 0 0 1 20 0"
        stroke={color}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeOpacity={level >= 3 ? 1 : 0.22}
      />
      {/* Middle strength arc (level 2+) */}
      <path
        d="M5.5 12.6a10 10 0 0 1 13 0"
        stroke={color}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeOpacity={level >= 2 ? 1 : 0.22}
      />
      {/* Inner strength arc (level 1+) */}
      <path
        d="M8.9 16.35a5 5 0 0 1 6.2 0"
        stroke={color}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeOpacity={level >= 1 ? 1 : 0.22}
      />
      {/* Base signal dot */}
      <circle cx="12" cy="19.5" r="1.4" fill={color} />
    </svg>
  );
}

interface BackendStatusBadgeProps {
  isLoading: boolean;
  isError: boolean;
  isConnected: boolean;
  isFetching: boolean;
  isOnline?: boolean;
  latencyMs?: number | null;
  onRetry: () => void;
}

export function BackendStatusBadge({
  isLoading,
  isError,
  isConnected,
  isFetching,
  isOnline = true,
  latencyMs = null,
  onRetry,
}: BackendStatusBadgeProps) {
  const [netInfo, setNetInfo] = useState<{ effectiveType?: string; rtt?: number }>(() => {
    const conn = getBrowserConnection();
    return {
      ...(conn?.effectiveType !== undefined ? { effectiveType: conn.effectiveType } : {}),
      ...(conn?.rtt !== undefined ? { rtt: conn.rtt } : {}),
    };
  });

  useEffect(() => {
    const conn = getBrowserConnection();
    if (!conn?.addEventListener) return;
    const handleChange = () => {
      setNetInfo({
        ...(conn.effectiveType !== undefined ? { effectiveType: conn.effectiveType } : {}),
        ...(conn.rtt !== undefined ? { rtt: conn.rtt } : {}),
      });
    };
    conn.addEventListener('change', handleChange);
    return () => {
      conn.removeEventListener?.('change', handleChange);
    };
  }, []);

  const effectivelyConnected = isOnline && isConnected && !isError;
  const checking = !effectivelyConnected && (isLoading || (isFetching && isOnline));

  const level: WifiSignalLevel = checking
    ? 2
    : computeSignalLevel({
        isConnected: isConnected && !isError,
        isOnline,
        latencyMs,
        ...(netInfo.effectiveType !== undefined ? { effectiveType: netInfo.effectiveType } : {}),
        ...(netInfo.rtt !== undefined ? { rtt: netInfo.rtt } : {}),
      });

  const strengthText =
    level === 3
      ? 'Strong signal'
      : level === 2
        ? 'Fair signal'
        : level === 1
          ? 'Weak signal'
          : 'Disconnected';

  const latencySuffix = effectivelyConnected && latencyMs !== null ? ` (${latencyMs} ms)` : '';

  const tooltipTitle = checking
    ? 'Checking network connection...'
    : level === 0
      ? 'Network disconnected — click to retry'
      : `Connected • ${strengthText}${latencySuffix}`;

  const iconColor = checking
    ? DESIGN_TOKENS.colors.secondaryMain
    : level === 0
      ? DESIGN_TOKENS.colors.error
      : level === 1
        ? DESIGN_TOKENS.colors.warning
        : DESIGN_TOKENS.colors.primaryMain;

  return (
    <Tooltip title={tooltipTitle}>
      <IconButton
        size="small"
        onClick={onRetry}
        disabled={isFetching && isOnline}
        aria-label={tooltipTitle}
        data-testid="network-wifi-status"
        data-signal-level={String(level)}
        data-connection-state={checking ? 'connecting' : level === 0 ? 'disconnected' : 'connected'}
        sx={{
          width: 34,
          height: 34,
          borderRadius: '6px',
          color: iconColor,
          '&:hover': {
            backgroundColor: DESIGN_TOKENS.colors.bgHover,
          },
        }}
      >
        {level === 0 ? (
          <WifiOff size={18} aria-hidden="true" />
        ) : (
          <WifiSignalSvg level={level} color={iconColor} size={18} />
        )}
      </IconButton>
    </Tooltip>
  );
}

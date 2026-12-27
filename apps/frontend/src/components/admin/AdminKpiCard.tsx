import type { ReactNode } from 'react';
import { Box, Card, CardContent, Skeleton, Stack, Typography } from '@mui/material';

interface AdminKpiCardProps {
  label: string;
  value: string | number;
  subtitle?: string;
  icon?: ReactNode;
  accentColor?: string;
  loading?: boolean;
}

export function AdminKpiCard({
  label,
  value,
  subtitle,
  icon,
  accentColor = '#22C55E',
  loading = false,
}: AdminKpiCardProps) {
  return (
    <Card
      variant="outlined"
      sx={{
        height: '100%',
        borderColor: 'divider',
        bgcolor: 'background.paper',
        borderRadius: 1.5,
        transition: 'border-color 150ms ease, background-color 150ms ease',
        '&:hover': {
          borderColor: 'rgba(148, 163, 184, 0.35)',
        },
      }}
    >
      <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}
          >
            {label}
          </Typography>
          {icon && (
            <Box
              sx={{
                color: accentColor,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {icon}
            </Box>
          )}
        </Stack>

        {loading ? (
          <Skeleton variant="text" width="60%" height={36} sx={{ mt: 0.75 }} />
        ) : (
          <Typography
            variant="h5"
            sx={{
              mt: 0.75,
              fontWeight: 800,
              fontVariantNumeric: 'tabular-nums',
              letterSpacing: '-0.02em',
            }}
          >
            {value}
          </Typography>
        )}

        {subtitle && (
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
            {subtitle}
          </Typography>
        )}
      </CardContent>
    </Card>
  );
}

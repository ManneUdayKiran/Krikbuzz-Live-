import type { ReactNode } from 'react';
import { Card, CardContent, Stack, Typography, type SxProps, type Theme } from '@mui/material';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface SectionCardProps {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  sx?: SxProps<Theme>;
  contentSx?: SxProps<Theme>;
}

export function SectionCard({
  title,
  subtitle,
  action,
  children,
  sx,
  contentSx,
}: SectionCardProps) {
  return (
    <Card
      sx={{
        borderRadius: `${DESIGN_TOKENS.radii.card}px`,
        ...sx,
      }}
    >
      <CardContent
        sx={{ p: { xs: 2, sm: 2.5 }, '&:last-child': { pb: { xs: 2, sm: 2.5 } }, ...contentSx }}
      >
        {(title || action) && (
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            spacing={1.5}
            sx={{ mb: 1.75 }}
          >
            <Stack spacing={0.25} sx={{ minWidth: 0 }}>
              {title && (
                <Typography
                  variant="h6"
                  component="h2"
                  sx={{ fontSize: '1.05rem', fontWeight: 700 }}
                >
                  {title}
                </Typography>
              )}
              {subtitle && (
                <Typography variant="caption" color="text.secondary">
                  {subtitle}
                </Typography>
              )}
            </Stack>
            {action}
          </Stack>
        )}
        {children}
      </CardContent>
    </Card>
  );
}

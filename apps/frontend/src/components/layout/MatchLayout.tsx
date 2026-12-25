import type { ReactNode } from 'react';
import { Box } from '@mui/material';

interface MatchLayoutProps {
  leftSidebar?: ReactNode;
  center: ReactNode;
  rightSidebar?: ReactNode;
}

export function MatchLayout({ leftSidebar, center, rightSidebar }: MatchLayoutProps) {
  const hasThreeCols = Boolean(leftSidebar && rightSidebar);
  const hasTwoCols = Boolean(!leftSidebar && rightSidebar) || Boolean(leftSidebar && !rightSidebar);

  return (
    <Box
      sx={{
        display: 'grid',
        gap: { xs: 2, lg: 2.5 },
        alignItems: 'start',
        gridTemplateColumns: {
          xs: 'minmax(0, 1fr)',
          md:
            hasTwoCols || hasThreeCols ? 'minmax(0, 1.75fr) minmax(300px, 1fr)' : 'minmax(0, 1fr)',
          lg: hasThreeCols
            ? 'minmax(250px, 22%) minmax(0, 52%) minmax(290px, 26%)'
            : rightSidebar
              ? 'minmax(0, 1.88fr) minmax(330px, 1fr)'
              : leftSidebar
                ? 'minmax(270px, 26%) minmax(0, 1fr)'
                : 'minmax(0, 1fr)',
        },
      }}
    >
      {leftSidebar && <Box sx={{ order: { xs: 2, lg: 1 }, minWidth: 0 }}>{leftSidebar}</Box>}
      <Box sx={{ order: { xs: 1, lg: 2 }, minWidth: 0 }}>{center}</Box>
      {rightSidebar && (
        <Box
          sx={{
            order: { xs: 3, lg: 3 },
            minWidth: 0,
            position: { md: 'sticky' },
            top: { md: 82 },
          }}
        >
          {rightSidebar}
        </Box>
      )}
    </Box>
  );
}

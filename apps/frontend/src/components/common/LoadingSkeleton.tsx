import { Box, Card, CardContent, Skeleton, Stack } from '@mui/material';

export function ScoreboardSkeleton() {
  return (
    <Card aria-label="Loading live scoreboard">
      <CardContent sx={{ p: { xs: 2.5, md: 3.5 } }}>
        <Stack spacing={2.5}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Skeleton variant="rounded" width={140} height={24} />
            <Skeleton variant="rounded" width={88} height={24} />
          </Stack>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-end" spacing={2}>
            <Stack spacing={1}>
              <Skeleton variant="text" width={160} height={32} />
              <Skeleton variant="text" width={190} height={72} />
              <Skeleton variant="text" width={120} height={24} />
            </Stack>
            <Skeleton variant="rounded" width={140} height={58} />
          </Stack>
          <Stack direction="row" spacing={1}>
            {Array.from({ length: 6 }, (_, idx) => (
              <Skeleton key={idx} variant="circular" width={36} height={36} />
            ))}
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

export function TableCardSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <Card>
      <CardContent sx={{ p: 2.5 }}>
        <Stack spacing={1.5}>
          <Skeleton variant="text" width={150} height={28} />
          {Array.from({ length: rows }, (_, idx) => (
            <Skeleton key={idx} variant="rounded" width="100%" height={36} />
          ))}
        </Stack>
      </CardContent>
    </Card>
  );
}

export function CommentarySkeleton({ items = 5 }: { items?: number }) {
  return (
    <Stack spacing={1.5} aria-label="Loading commentary feed">
      {Array.from({ length: items }, (_, idx) => (
        <Box
          key={idx}
          sx={{ p: 2, borderRadius: 0.75, border: '1px solid rgba(148,163,184,0.12)' }}
        >
          <Stack direction="row" spacing={2} alignItems="center">
            <Skeleton variant="circular" width={34} height={34} />
            <Stack spacing={0.5} sx={{ flexGrow: 1 }}>
              <Skeleton variant="text" width="45%" height={20} />
              <Skeleton variant="text" width="85%" height={18} />
            </Stack>
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}

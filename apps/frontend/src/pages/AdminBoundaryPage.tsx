import { Card, CardContent, Chip, Stack, Typography } from '@mui/material';

export function AdminBoundaryPage() {
  return (
    <Card sx={{ maxWidth: 640, mx: 'auto' }}>
      <CardContent sx={{ p: { xs: 3, md: 4 } }}>
        <Stack spacing={2}>
          <Chip
            label="Admin Boundary · Module 3"
            size="small"
            color="secondary"
            sx={{ alignSelf: 'flex-start', fontWeight: 600 }}
          />
          <Typography variant="h5" component="h1" fontWeight={700}>
            Administrator Access Verified
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Match simulation controls (`POST /api/matches/:id/simulate`) will be connected here in
            Module 4.
          </Typography>
        </Stack>
      </CardContent>
    </Card>
  );
}

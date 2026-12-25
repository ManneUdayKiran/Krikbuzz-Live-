import { Card, CardContent, Chip, Stack, Typography } from '@mui/material';
import { useAuth } from '../hooks/useAuth';

export function AccountPage() {
  const { user } = useAuth();

  if (!user) {
    return null;
  }

  return (
    <Card sx={{ maxWidth: 560, mx: 'auto' }}>
      <CardContent sx={{ p: { xs: 3, md: 4 } }}>
        <Stack spacing={2}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="h5" component="h1" fontWeight={700}>
              Account Profile
            </Typography>
            <Chip
              label={user.role}
              size="small"
              color={user.role === 'admin' ? 'secondary' : 'primary'}
              sx={{ textTransform: 'uppercase', fontWeight: 600 }}
            />
          </Stack>
          <Typography variant="body2" color="text.secondary">
            Signed in as <strong>{user.name}</strong> ({user.email}).
          </Typography>
        </Stack>
      </CardContent>
    </Card>
  );
}

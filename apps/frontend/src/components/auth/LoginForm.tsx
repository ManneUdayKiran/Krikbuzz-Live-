import { useState, type FormEvent } from 'react';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import { Alert, Box, Button, Divider, Link, Stack, TextField, Typography } from '@mui/material';
import { loginSchema } from '@krikbuzz/shared';
import { useAuth } from '../../hooks/useAuth';
import { useAuthStore } from '../../stores/authStore';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { getSafeRedirectPath } from '../../utils/authRedirect';
import { PasswordInput } from './PasswordInput';

interface FieldErrors {
  email?: string;
  password?: string;
}

export function LoginForm() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isLoading, error, clearError } = useAuth();
  const isOnline = useOnlineStatus();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const explicitFrom = (location.state as { from?: unknown } | null)?.from;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isLoading) {
      return;
    }

    clearError();

    const parsed = loginSchema.safeParse({
      email,
      password,
    });

    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'email' || key === 'password') {
          nextErrors[key] = nextErrors[key] ?? issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    const ok = await login(parsed.data);
    if (ok) {
      const signedInRole = useAuthStore.getState().user?.role;
      const defaultTarget = signedInRole === 'admin' ? '/admin' : '/';
      const redirectTo = getSafeRedirectPath(explicitFrom, defaultTarget);
      navigate(redirectTo, { replace: true });
    }
  };

  return (
    <Box component="form" onSubmit={(e) => void handleSubmit(e)} noValidate>
      <Stack spacing={2.5}>
        <Box>
          <Typography variant="h5" component="h1" fontWeight={700} gutterBottom>
            Welcome back
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Sign in to access your predictions, profile, and live fan chat.
          </Typography>
        </Box>

        {!isOnline && (
          <Alert severity="warning">
            You appear to be offline. Signing in requires an internet connection.
          </Alert>
        )}

        {error && (
          <Alert severity="error" role="alert">
            {error}
          </Alert>
        )}

        <TextField
          id="login-email"
          label="Email address"
          name="email"
          type="email"
          autoComplete="email"
          required
          fullWidth
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
          }}
          error={Boolean(fieldErrors.email)}
          helperText={fieldErrors.email}
          slotProps={{
            htmlInput: {
              'aria-describedby': fieldErrors.email ? 'login-email-helper-text' : undefined,
            },
          }}
          sx={{
            '& .MuiOutlinedInput-root': {
              backgroundColor: '#07111F',
              borderRadius: 0.75,
            },
          }}
        />

        <PasswordInput
          id="login-password"
          label="Password"
          name="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
          }}
          error={Boolean(fieldErrors.password)}
          helperText={fieldErrors.password}
        />

        <Button
          type="submit"
          variant="contained"
          color="primary"
          size="large"
          fullWidth
          disabled={isLoading || !isOnline}
          sx={{ minHeight: 46, fontWeight: 700 }}
        >
          {isLoading ? 'Signing in...' : 'Sign in'}
        </Button>

        <Divider sx={{ borderColor: 'divider' }} />

        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={1}
        >
          <Typography variant="body2" color="text.secondary">
            New to Krikbuzz Live?{' '}
            <Link component={RouterLink} to="/signup" color="secondary.main" underline="hover">
              Create account
            </Link>
          </Typography>
          <Link
            component={RouterLink}
            to="/"
            variant="body2"
            color="text.secondary"
            underline="hover"
          >
            Continue as guest
          </Link>
        </Stack>
      </Stack>
    </Box>
  );
}

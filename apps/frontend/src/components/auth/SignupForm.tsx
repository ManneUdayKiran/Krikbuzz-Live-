import { useMemo, useState, type FormEvent } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Alert, Box, Button, Divider, Link, Stack, TextField, Typography } from '@mui/material';
import { AUTH_PASSWORD_MAX_LENGTH, createSignupSchema } from '@krikbuzz/shared';
import { useAuth } from '../../hooks/useAuth';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { getFrontendEnv } from '../../utils/env';
import { PasswordInput } from './PasswordInput';

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

export function SignupForm() {
  const navigate = useNavigate();
  const { signup, isLoading, error, clearError } = useAuth();
  const isOnline = useOnlineStatus();
  const { authPasswordMinLength } = getFrontendEnv();
  const signupSchema = useMemo(
    () => createSignupSchema(authPasswordMinLength),
    [authPasswordMinLength],
  );

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isLoading) {
      return;
    }

    clearError();
    setSuccessMessage(null);

    const parsed = signupSchema.safeParse({
      name,
      email,
      password,
    });

    const nextErrors: FieldErrors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'name' || key === 'email' || key === 'password') {
          nextErrors[key] = nextErrors[key] ?? issue.message;
        }
      }
    }

    if (confirmPassword !== password) {
      nextErrors.confirmPassword = 'Passwords do not match';
    }

    if (Object.keys(nextErrors).length > 0 || !parsed.success) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    // Send strictly { name, email, password } — never confirmPassword or role.
    const ok = await signup({
      name: parsed.data.name,
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (ok) {
      setSuccessMessage('Account created! Redirecting to the match centre...');
      navigate('/', { replace: true });
    }
  };

  return (
    <Box component="form" onSubmit={(e) => void handleSubmit(e)} noValidate>
      <Stack spacing={2.5}>
        <Box>
          <Typography variant="h5" component="h1" fontWeight={700} gutterBottom>
            Join Krikbuzz Live
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Create a fan account to submit over predictions and join live match chat.
          </Typography>
        </Box>

        {error && (
          <Alert severity="error" role="alert">
            {error}
          </Alert>
        )}

        {successMessage && (
          <Alert severity="success" role="status">
            {successMessage}
          </Alert>
        )}

        <TextField
          id="signup-name"
          label="Full name"
          name="name"
          autoComplete="name"
          required
          fullWidth
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: undefined }));
          }}
          error={Boolean(fieldErrors.name)}
          helperText={fieldErrors.name}
          slotProps={{
            htmlInput: {
              'aria-describedby': fieldErrors.name ? 'signup-name-helper-text' : undefined,
            },
          }}
          sx={{
            '& .MuiOutlinedInput-root': {
              backgroundColor: '#07111F',
              borderRadius: 0.75,
            },
          }}
        />

        <TextField
          id="signup-email"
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
              'aria-describedby': fieldErrors.email ? 'signup-email-helper-text' : undefined,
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
          id="signup-password"
          label="Password"
          name="password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
          }}
          error={Boolean(fieldErrors.password)}
          helperText={
            fieldErrors.password ??
            `Use ${authPasswordMinLength}–${AUTH_PASSWORD_MAX_LENGTH} characters. Passphrases with spaces are supported.`
          }
        />

        <PasswordInput
          id="signup-confirm-password"
          label="Confirm password"
          name="confirmPassword"
          autoComplete="new-password"
          required
          value={confirmPassword}
          onChange={(e) => {
            setConfirmPassword(e.target.value);
            if (fieldErrors.confirmPassword) {
              setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
            }
          }}
          error={Boolean(fieldErrors.confirmPassword)}
          helperText={fieldErrors.confirmPassword}
        />

        {!isOnline && (
          <Alert severity="warning">
            You appear to be offline. Creating an account requires an internet connection.
          </Alert>
        )}

        <Button
          type="submit"
          variant="contained"
          color="primary"
          size="large"
          fullWidth
          disabled={isLoading || !isOnline}
          sx={{ minHeight: 46, fontWeight: 700 }}
        >
          {isLoading ? 'Creating account...' : 'Create account'}
        </Button>

        <Divider sx={{ borderColor: 'divider' }} />

        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={1}
        >
          <Typography variant="body2" color="text.secondary">
            Already have an account?{' '}
            <Link component={RouterLink} to="/login" color="secondary.main" underline="hover">
              Sign in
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

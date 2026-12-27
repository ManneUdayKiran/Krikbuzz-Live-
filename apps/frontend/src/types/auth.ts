export type {
  AuthResponse,
  CurrentUserResponse,
  LoginRequest,
  LogoutResponse,
  PublicUser,
  SignupRequest,
  UserRole,
} from '@krikbuzz/shared';
import type { PublicUser } from '@krikbuzz/shared';

export type AuthStatus = 'initializing' | 'authenticated' | 'anonymous' | 'error';

export interface AuthState {
  user: PublicUser | null;
  token: string | null;
  status: AuthStatus;
  isLoading: boolean;
  error: string | null;
  initError: string | null;
  sessionNotice: string | null;
  sessionVersion: number;
}

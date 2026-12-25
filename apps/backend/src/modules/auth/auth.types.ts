import type { PublicUser } from '@krikbuzz/shared';

export interface AuthenticatedDbUser extends PublicUser {
  isActive: boolean;
}

export interface LoginDbUser extends AuthenticatedDbUser {
  passwordHash: string;
}

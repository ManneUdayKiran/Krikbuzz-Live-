import { toApiUserRole } from '@krikbuzz/database';
import type { UserRole as PrismaUserRole } from '@prisma/client';
import type { PublicUser } from '@krikbuzz/shared';

export interface UserProjection {
  id: string;
  name: string;
  email: string;
  role: PrismaUserRole;
  createdAt: Date;
}

export function toPublicUser(user: UserProjection): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: toApiUserRole(user.role),
    createdAt: user.createdAt.toISOString(),
  };
}

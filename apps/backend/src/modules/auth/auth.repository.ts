import { prisma, toApiUserRole, type PrismaClient } from '@krikbuzz/database';
import type { PublicUser } from '@krikbuzz/shared';
import { toPublicUser } from './auth.mapper.js';
import type { AuthenticatedDbUser, LoginDbUser } from './auth.types.js';

const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  createdAt: true,
} as const;

export class AuthRepository {
  private readonly db: PrismaClient;

  constructor(db: PrismaClient = prisma) {
    this.db = db;
  }

  public async findUserForLoginByEmail(normalizedEmail: string): Promise<LoginDbUser | null> {
    const user = await this.db.user.findFirst({
      where: {
        email: {
          equals: normalizedEmail,
          mode: 'insensitive',
        },
      },
      select: {
        ...publicUserSelect,
        isActive: true,
        passwordHash: true,
      },
    });

    if (!user) {
      return null;
    }

    return {
      ...toPublicUser(user),
      isActive: user.isActive,
      passwordHash: user.passwordHash,
    };
  }

  public async findUserById(userId: string): Promise<AuthenticatedDbUser | null> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: {
        ...publicUserSelect,
        isActive: true,
      },
    });

    if (!user) {
      return null;
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: toApiUserRole(user.role),
      createdAt: user.createdAt.toISOString(),
      isActive: user.isActive,
    };
  }

  public async createFanUser(input: {
    name: string;
    email: string;
    passwordHash: string;
  }): Promise<PublicUser> {
    const created = await this.db.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash: input.passwordHash,
        role: 'FAN',
      },
      select: publicUserSelect,
    });

    return toPublicUser(created);
  }

  public async updateLastLoginAt(userId: string): Promise<void> {
    await this.db.user.update({
      where: { id: userId },
      data: { lastLoginAt: new Date() },
      select: { id: true },
    });
  }

  public async updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
    await this.db.user.update({
      where: { id: userId },
      data: { passwordHash },
      select: { id: true },
    });
  }
}

export const authRepository = new AuthRepository();

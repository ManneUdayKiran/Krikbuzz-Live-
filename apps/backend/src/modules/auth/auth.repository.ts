import crypto from 'node:crypto';
import { prisma, runInTransaction, toApiUserRole, type PrismaClient } from '@krikbuzz/database';
import type { PublicUser } from '@krikbuzz/shared';
import { toPublicUser } from './auth.mapper.js';
import type { AuthenticatedDbUser, LoginDbUser } from './auth.types.js';

export type RotateRefreshResult =
  | { status: 'ROTATED'; user: PublicUser; expiresAt: Date }
  | { status: 'NOT_FOUND' }
  | { status: 'EXPIRED' }
  | { status: 'REVOKED' }
  | { status: 'REUSED' }
  | { status: 'ACCOUNT_DISABLED' };

interface LockedSessionRow {
  id: string;
  user_id: string;
  family_id: string;
  replaced_by_id: string | null;
  revoked_reason: string | null;
  absolute_expires_at: Date;
  expires_at: Date;
  revoked_at: Date | null;
}

const CONCURRENT_ROTATION_GRACE_MS = 10_000;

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

  public async createRefreshSession(params: {
    userId: string;
    tokenHash: string;
    familyId: string;
    expiresAt: Date;
    absoluteExpiresAt: Date;
    userAgent?: string | null;
    ipAddress?: string | null;
  }): Promise<{ id: string }> {
    return this.db.refreshSession.create({
      data: {
        userId: params.userId,
        tokenHash: params.tokenHash,
        familyId: params.familyId,
        expiresAt: params.expiresAt,
        absoluteExpiresAt: params.absoluteExpiresAt,
        userAgent: params.userAgent ? params.userAgent.slice(0, 255) : null,
        ipAddress: params.ipAddress ? params.ipAddress.slice(0, 64) : null,
      },
      select: { id: true },
    });
  }

  public async rotateRefreshSession(params: {
    currentTokenHash: string;
    nextTokenHash: string;
    ttlMs: number;
    userAgent?: string | null;
    ipAddress?: string | null;
  }): Promise<RotateRefreshResult> {
    return runInTransaction(async (tx) => {
      const rows = await tx.$queryRaw<LockedSessionRow[]>`
        SELECT
          id,
          user_id,
          family_id,
          replaced_by_id,
          revoked_reason,
          absolute_expires_at,
          expires_at,
          revoked_at
        FROM refresh_sessions
        WHERE token_hash = ${params.currentTokenHash}
        FOR UPDATE
      `;

      const session = rows[0];
      if (!session) {
        return { status: 'NOT_FOUND' };
      }

      const now = new Date();
      let activeSessionToRotate = session;

      if (session.revoked_at !== null) {
        const elapsedSinceRevokedMs = now.getTime() - session.revoked_at.getTime();
        const isGraceEligible =
          session.revoked_reason === 'ROTATED' &&
          elapsedSinceRevokedMs >= 0 &&
          elapsedSinceRevokedMs <= CONCURRENT_ROTATION_GRACE_MS &&
          session.replaced_by_id !== null;

        if (!isGraceEligible) {
          await tx.refreshSession.updateMany({
            where: { familyId: session.family_id, revokedAt: null },
            data: { revokedAt: now, revokedReason: 'REUSE_DETECTED' },
          });
          return { status: session.revoked_reason === 'ROTATED' ? 'REUSED' : 'REVOKED' };
        }

        // Find the active descendant in the same session family for concurrent multi-tab requests.
        const familyLeafRows = await tx.$queryRaw<LockedSessionRow[]>`
          SELECT
            id,
            user_id,
            family_id,
            replaced_by_id,
            revoked_reason,
            absolute_expires_at,
            expires_at,
            revoked_at
          FROM refresh_sessions
          WHERE family_id = ${session.family_id}::uuid
            AND revoked_at IS NULL
          ORDER BY created_at DESC
          LIMIT 1
          FOR UPDATE
        `;

        const leaf = familyLeafRows[0];
        if (!leaf) {
          return { status: 'REVOKED' };
        }
        activeSessionToRotate = leaf;
      }

      if (
        activeSessionToRotate.expires_at.getTime() <= now.getTime() ||
        activeSessionToRotate.absolute_expires_at.getTime() <= now.getTime()
      ) {
        await tx.refreshSession.update({
          where: { id: activeSessionToRotate.id },
          data: { revokedAt: now, revokedReason: 'EXPIRED' },
        });
        return { status: 'EXPIRED' };
      }

      const dbUser = await tx.user.findUnique({
        where: { id: activeSessionToRotate.user_id },
        select: {
          ...publicUserSelect,
          isActive: true,
        },
      });

      if (!dbUser || !dbUser.isActive) {
        await tx.refreshSession.updateMany({
          where: { familyId: activeSessionToRotate.family_id, revokedAt: null },
          data: { revokedAt: now, revokedReason: 'ACCOUNT_DISABLED' },
        });
        return { status: 'ACCOUNT_DISABLED' };
      }

      const nextId = crypto.randomUUID();
      const absCapMs = activeSessionToRotate.absolute_expires_at.getTime();
      const candidateExpMs = Math.min(now.getTime() + params.ttlMs, absCapMs);
      const nextExpiresAt = new Date(candidateExpMs);

      await tx.refreshSession.update({
        where: { id: activeSessionToRotate.id },
        data: {
          revokedAt: now,
          revokedReason: 'ROTATED',
          lastUsedAt: now,
          replacedById: nextId,
        },
      });

      await tx.refreshSession.create({
        data: {
          id: nextId,
          userId: dbUser.id,
          tokenHash: params.nextTokenHash,
          familyId: activeSessionToRotate.family_id,
          absoluteExpiresAt: activeSessionToRotate.absolute_expires_at,
          expiresAt: nextExpiresAt,
          userAgent: params.userAgent ? params.userAgent.slice(0, 255) : null,
          ipAddress: params.ipAddress ? params.ipAddress.slice(0, 64) : null,
        },
      });

      return {
        status: 'ROTATED',
        user: toPublicUser(dbUser),
        expiresAt: nextExpiresAt,
      };
    }, this.db);
  }

  public async revokeRefreshSessionByHash(tokenHash: string, reason = 'LOGOUT'): Promise<boolean> {
    const existing = await this.db.refreshSession.findUnique({
      where: { tokenHash },
      select: { id: true, familyId: true, revokedAt: true },
    });
    if (!existing) {
      return false;
    }

    const now = new Date();
    const res = await this.db.refreshSession.updateMany({
      where: { familyId: existing.familyId, revokedAt: null },
      data: { revokedAt: now, revokedReason: reason },
    });
    return res.count > 0 || existing.revokedAt !== null;
  }

  public async cleanupExpiredRefreshSessions(): Promise<number> {
    const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const deleted = await this.db.refreshSession.deleteMany({
      where: {
        OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { not: null, lt: cutoff } }],
      },
    });
    return deleted.count;
  }
}

export const authRepository = new AuthRepository();

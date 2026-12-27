import crypto from 'node:crypto';
import { isUniqueConstraintError, Prisma } from '@krikbuzz/database';
import type {
  AuthResponse,
  CurrentUserResponse,
  LoginRequest,
  LogoutResponse,
  SignupRequest,
} from '@krikbuzz/shared';
import { getEnv } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { passwordService, type PasswordService } from '../../services/password.service.js';
import {
  refreshTokenService,
  type RefreshTokenService,
} from '../../services/refresh-token.service.js';
import { tokenService, type TokenService } from '../../services/token.service.js';
import {
  tokenRevocationService,
  type TokenRevocationService,
} from '../../services/token-revocation.service.js';
import { AppError } from '../../utils/AppError.js';
import { logAdminAuditAsync } from '../../utils/admin-telemetry.js';
import { authRepository, type AuthRepository } from './auth.repository.js';

export interface AuthServiceDeps {
  repository?: AuthRepository;
  passwords?: PasswordService;
  tokens?: TokenService;
  revocation?: TokenRevocationService;
  refreshTokens?: RefreshTokenService;
}

export interface SessionClientMeta {
  requestId?: string;
  userAgent?: string | null;
  ipAddress?: string | null;
}

export interface AuthSessionResult extends AuthResponse {
  refreshToken: string;
  refreshExpiresAt: Date;
}

function isDatabaseConnectivityError(error: unknown): boolean {
  if (
    error instanceof Prisma.PrismaClientInitializationError ||
    error instanceof Prisma.PrismaClientRustPanicError
  ) {
    return true;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === 'P1001' || error.code === 'P1002' || error.code === 'P1008';
  }

  if (error instanceof Error) {
    return /can't reach database server|connection refused|ECONNREFUSED|ETIMEDOUT/i.test(
      error.message,
    );
  }

  return false;
}

export class AuthService {
  private readonly repository: AuthRepository;
  private readonly passwords: PasswordService;
  private readonly tokens: TokenService;
  private readonly revocation: TokenRevocationService;
  private readonly refreshTokens: RefreshTokenService;

  constructor(deps: AuthServiceDeps = {}) {
    this.repository = deps.repository ?? authRepository;
    this.passwords = deps.passwords ?? passwordService;
    this.tokens = deps.tokens ?? tokenService;
    this.revocation = deps.revocation ?? tokenRevocationService;
    this.refreshTokens = deps.refreshTokens ?? refreshTokenService;
  }

  public getTokenService(): TokenService {
    return this.tokens;
  }

  private getRefreshTtlMs(): number {
    const days = getEnv().REFRESH_TOKEN_TTL_DAYS;
    return days * 24 * 60 * 60 * 1000;
  }

  private async issueRefreshSessionForUser(
    userId: string,
    meta?: SessionClientMeta,
  ): Promise<{ rawToken: string; expiresAt: Date }> {
    const rawToken = this.refreshTokens.generateRawToken();
    const tokenHash = this.refreshTokens.hashToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.getRefreshTtlMs());

    if (typeof this.repository.createRefreshSession === 'function') {
      await this.repository.createRefreshSession({
        userId,
        tokenHash,
        familyId: crypto.randomUUID(),
        expiresAt,
        absoluteExpiresAt: expiresAt,
        userAgent: meta?.userAgent ?? null,
        ipAddress: meta?.ipAddress ?? null,
      });

      if (
        Math.random() < 0.02 &&
        typeof this.repository.cleanupExpiredRefreshSessions === 'function'
      ) {
        void this.repository.cleanupExpiredRefreshSessions().catch(() => {});
      }
    }

    return { rawToken, expiresAt };
  }

  public async signup(input: SignupRequest, requestId?: string): Promise<AuthResponse> {
    const res = await this.signupWithSession(input, { requestId });
    return { token: res.token, user: res.user };
  }

  public async signupWithSession(
    input: SignupRequest,
    meta?: SessionClientMeta,
  ): Promise<AuthSessionResult> {
    const passwordHash = await this.passwords.hashPassword(input.password);

    let user;
    try {
      user = await this.repository.createFanUser({
        name: input.name,
        email: input.email,
        passwordHash,
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new AppError(
          409,
          'EMAIL_ALREADY_EXISTS',
          'An account with this email already exists',
        );
      }
      if (isDatabaseConnectivityError(error)) {
        throw new AppError(
          503,
          'AUTH_SERVICE_UNAVAILABLE',
          'Authentication database service is unavailable',
        );
      }
      throw error;
    }

    const { token } = this.tokens.generateAccessToken({
      userId: user.id,
      role: user.role,
    });

    let refresh;
    try {
      refresh = await this.issueRefreshSessionForUser(user.id, meta);
    } catch (error) {
      if (isDatabaseConnectivityError(error)) {
        throw new AppError(
          503,
          'AUTH_SERVICE_UNAVAILABLE',
          'Authentication database service is unavailable',
        );
      }
      throw error;
    }

    logger.info(
      { requestId: meta?.requestId, userId: user.id, role: user.role },
      'Signup completed',
    );
    return {
      token,
      user,
      refreshToken: refresh.rawToken,
      refreshExpiresAt: refresh.expiresAt,
    };
  }

  public async login(input: LoginRequest, requestId?: string): Promise<AuthResponse> {
    const res = await this.loginWithSession(input, { requestId });
    return { token: res.token, user: res.user };
  }

  public async loginWithSession(
    input: LoginRequest,
    meta?: SessionClientMeta,
  ): Promise<AuthSessionResult> {
    let foundUser;
    try {
      foundUser = await this.repository.findUserForLoginByEmail(input.email);
    } catch (error) {
      if (isDatabaseConnectivityError(error)) {
        throw new AppError(
          503,
          'AUTH_SERVICE_UNAVAILABLE',
          'Authentication database service is unavailable',
        );
      }
      throw error;
    }

    if (!foundUser) {
      await this.passwords.dummyVerify(input.password);
      logger.warn({ requestId: meta?.requestId }, 'Login failed');
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const passwordValid = await this.passwords.verifyPassword(
      foundUser.passwordHash,
      input.password,
    );
    if (!passwordValid) {
      logger.warn({ requestId: meta?.requestId, userId: foundUser.id }, 'Login failed');
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    if (!foundUser.isActive) {
      logger.warn(
        { requestId: meta?.requestId, userId: foundUser.id },
        'Login rejected for disabled account',
      );
      throw new AppError(401, 'ACCOUNT_DISABLED', 'This account has been disabled');
    }

    try {
      if (this.passwords.needsRehash(foundUser.passwordHash)) {
        const upgradedHash = await this.passwords.hashPassword(input.password);
        await this.repository.updatePasswordHash(foundUser.id, upgradedHash);
      }
      await this.repository.updateLastLoginAt(foundUser.id);
    } catch (error) {
      if (isDatabaseConnectivityError(error)) {
        throw new AppError(
          503,
          'AUTH_SERVICE_UNAVAILABLE',
          'Authentication database service is unavailable',
        );
      }
      throw error;
    }

    const { token } = this.tokens.generateAccessToken({
      userId: foundUser.id,
      role: foundUser.role,
    });

    let refresh;
    try {
      refresh = await this.issueRefreshSessionForUser(foundUser.id, meta);
    } catch (error) {
      if (isDatabaseConnectivityError(error)) {
        throw new AppError(
          503,
          'AUTH_SERVICE_UNAVAILABLE',
          'Authentication database service is unavailable',
        );
      }
      throw error;
    }

    const publicUser = {
      id: foundUser.id,
      name: foundUser.name,
      email: foundUser.email,
      role: foundUser.role,
      createdAt: foundUser.createdAt,
    };

    logger.info(
      { requestId: meta?.requestId, userId: foundUser.id, role: foundUser.role },
      'Login succeeded',
    );
    if (foundUser.role === 'admin') {
      logAdminAuditAsync({
        adminId: foundUser.id,
        action: 'ADMIN_LOGIN',
        targetType: 'AUTH_SESSION',
        targetId: foundUser.id,
        metadata: meta?.requestId ? { requestId: meta.requestId } : null,
      });
    }
    return {
      token,
      user: publicUser,
      refreshToken: refresh.rawToken,
      refreshExpiresAt: refresh.expiresAt,
    };
  }

  public async refreshSession(params: {
    rawRefreshToken: string | null;
    meta?: SessionClientMeta;
  }): Promise<AuthSessionResult> {
    if (
      !params.rawRefreshToken ||
      !this.refreshTokens.isPlausibleTokenFormat(params.rawRefreshToken)
    ) {
      throw new AppError(401, 'REFRESH_TOKEN_MISSING', 'Refresh session is missing');
    }

    const currentTokenHash = this.refreshTokens.hashToken(params.rawRefreshToken);
    const nextRawToken = this.refreshTokens.generateRawToken();
    const nextTokenHash = this.refreshTokens.hashToken(nextRawToken);

    let rotated;
    try {
      rotated = await this.repository.rotateRefreshSession({
        currentTokenHash,
        nextTokenHash,
        ttlMs: this.getRefreshTtlMs(),
        userAgent: params.meta?.userAgent ?? null,
        ipAddress: params.meta?.ipAddress ?? null,
      });
    } catch (error) {
      if (isDatabaseConnectivityError(error)) {
        throw new AppError(
          503,
          'AUTH_SERVICE_UNAVAILABLE',
          'Authentication database service is unavailable',
        );
      }
      throw error;
    }

    switch (rotated.status) {
      case 'NOT_FOUND':
        throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh session is invalid');
      case 'EXPIRED':
        throw new AppError(401, 'REFRESH_TOKEN_EXPIRED', 'Refresh session has expired');
      case 'REVOKED':
        throw new AppError(401, 'REFRESH_TOKEN_REVOKED', 'Refresh session has been revoked');
      case 'REUSED':
        logger.warn(
          { requestId: params.meta?.requestId },
          'Refresh token reuse detected; session family revoked',
        );
        throw new AppError(
          401,
          'REFRESH_TOKEN_REUSED',
          'Session security check failed. Please sign in again.',
        );
      case 'ACCOUNT_DISABLED':
        throw new AppError(401, 'ACCOUNT_DISABLED', 'This account has been disabled');
      case 'ROTATED': {
        const { token } = this.tokens.generateAccessToken({
          userId: rotated.user.id,
          role: rotated.user.role,
        });
        return {
          token,
          user: rotated.user,
          refreshToken: nextRawToken,
          refreshExpiresAt: rotated.expiresAt,
        };
      }
    }
  }

  public async getCurrentUser(userId: string): Promise<CurrentUserResponse> {
    let user;
    try {
      user = await this.repository.findUserById(userId);
    } catch (error) {
      if (isDatabaseConnectivityError(error)) {
        throw new AppError(
          503,
          'AUTH_SERVICE_UNAVAILABLE',
          'Authentication database service is unavailable',
        );
      }
      throw error;
    }

    if (!user) {
      throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authenticated user no longer exists');
    }

    if (!user.isActive) {
      throw new AppError(401, 'ACCOUNT_DISABLED', 'This account has been disabled');
    }

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
      },
    };
  }

  public async logout(
    jti: string,
    exp: number,
    userId: string,
    requestId?: string,
  ): Promise<LogoutResponse> {
    return this.logoutWithSession({ jti, exp, userId, requestId });
  }

  public async logoutWithSession(params: {
    jti?: string;
    exp?: number;
    userId?: string;
    rawRefreshToken?: string | null;
    requestId?: string;
  }): Promise<LogoutResponse> {
    if (params.jti && typeof params.exp === 'number') {
      await this.revocation.revokeToken(params.jti, params.exp);
      logger.info(
        { requestId: params.requestId, userId: params.userId, jti: params.jti },
        'Token revoked',
      );
    }

    if (
      params.rawRefreshToken &&
      this.refreshTokens.isPlausibleTokenFormat(params.rawRefreshToken) &&
      typeof this.repository.revokeRefreshSessionByHash === 'function'
    ) {
      const tokenHash = this.refreshTokens.hashToken(params.rawRefreshToken);
      try {
        await this.repository.revokeRefreshSessionByHash(tokenHash, 'LOGOUT');
      } catch (error) {
        if (isDatabaseConnectivityError(error)) {
          throw new AppError(
            503,
            'AUTH_SERVICE_UNAVAILABLE',
            'Authentication database service is unavailable',
          );
        }
        throw error;
      }
    }

    return { message: 'Logged out successfully' };
  }
}

export const authService = new AuthService();

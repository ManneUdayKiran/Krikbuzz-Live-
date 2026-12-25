import { isUniqueConstraintError, Prisma } from '@krikbuzz/database';
import type {
  AuthResponse,
  CurrentUserResponse,
  LoginRequest,
  LogoutResponse,
  SignupRequest,
} from '@krikbuzz/shared';
import { logger } from '../../config/logger.js';
import { passwordService, type PasswordService } from '../../services/password.service.js';
import { tokenService, type TokenService } from '../../services/token.service.js';
import {
  tokenRevocationService,
  type TokenRevocationService,
} from '../../services/token-revocation.service.js';
import { AppError } from '../../utils/AppError.js';
import { authRepository, type AuthRepository } from './auth.repository.js';

export interface AuthServiceDeps {
  repository?: AuthRepository;
  passwords?: PasswordService;
  tokens?: TokenService;
  revocation?: TokenRevocationService;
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

  constructor(deps: AuthServiceDeps = {}) {
    this.repository = deps.repository ?? authRepository;
    this.passwords = deps.passwords ?? passwordService;
    this.tokens = deps.tokens ?? tokenService;
    this.revocation = deps.revocation ?? tokenRevocationService;
  }

  public async signup(input: SignupRequest, requestId?: string): Promise<AuthResponse> {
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

    logger.info({ requestId, userId: user.id, role: user.role }, 'Signup completed');
    return { token, user };
  }

  public async login(input: LoginRequest, requestId?: string): Promise<AuthResponse> {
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
      logger.warn({ requestId }, 'Login failed');
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const passwordValid = await this.passwords.verifyPassword(
      foundUser.passwordHash,
      input.password,
    );
    if (!passwordValid) {
      logger.warn({ requestId, userId: foundUser.id }, 'Login failed');
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    if (!foundUser.isActive) {
      logger.warn({ requestId, userId: foundUser.id }, 'Login rejected for disabled account');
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

    const publicUser = {
      id: foundUser.id,
      name: foundUser.name,
      email: foundUser.email,
      role: foundUser.role,
      createdAt: foundUser.createdAt,
    };

    logger.info({ requestId, userId: foundUser.id, role: foundUser.role }, 'Login succeeded');
    return { token, user: publicUser };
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
    await this.revocation.revokeToken(jti, exp);
    logger.info({ requestId, userId, jti }, 'Token revoked');
    return { message: 'Logged out successfully' };
  }
}

export const authService = new AuthService();

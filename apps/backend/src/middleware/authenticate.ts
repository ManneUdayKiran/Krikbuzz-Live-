import { Prisma } from '@krikbuzz/database';
import type { NextFunction, Request, Response } from 'express';
import {
  authRepository as defaultAuthRepository,
  type AuthRepository,
} from '../modules/auth/auth.repository.js';
import {
  tokenService as defaultTokenService,
  type TokenService,
} from '../services/token.service.js';
import {
  tokenRevocationService as defaultRevocationService,
  type TokenRevocationService,
} from '../services/token-revocation.service.js';
import { AppError } from '../utils/AppError.js';

export interface AuthenticateMiddlewareDeps {
  tokens?: TokenService;
  revocation?: TokenRevocationService;
  repository?: AuthRepository;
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

export function createAuthenticateMiddleware(deps: AuthenticateMiddlewareDeps = {}) {
  const tokens = deps.tokens ?? defaultTokenService;
  const revocation = deps.revocation ?? defaultRevocationService;
  const repository = deps.repository ?? defaultAuthRepository;

  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = tokens.extractBearerToken(req.header('authorization'));
      const claims = tokens.verifyAccessToken(token);

      const revoked = await revocation.isTokenRevoked(claims.jti);
      if (revoked) {
        throw new AppError(401, 'TOKEN_REVOKED', 'Access token has been revoked');
      }

      let dbUser;
      try {
        dbUser = await repository.findUserById(claims.sub);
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

      if (!dbUser) {
        throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authenticated user no longer exists');
      }

      if (!dbUser.isActive) {
        throw new AppError(401, 'ACCOUNT_DISABLED', 'This account has been disabled');
      }

      // Always derive role from the current PostgreSQL user record, never from potentially stale JWT claims.
      req.user = {
        id: dbUser.id,
        name: dbUser.name,
        email: dbUser.email,
        role: dbUser.role,
        createdAt: dbUser.createdAt,
      };
      req.auth = {
        jti: claims.jti,
        exp: claims.exp,
      };

      next();
    } catch (error) {
      next(error);
    }
  };
}

export const authenticate = createAuthenticateMiddleware();

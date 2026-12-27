import type { NextFunction, Request, Response } from 'express';
import type { LoginRequest, SignupRequest } from '@krikbuzz/shared';
import { getEnv } from '../../config/env.js';
import type { TokenService } from '../../services/token.service.js';
import { AppError } from '../../utils/AppError.js';
import {
  clearRefreshCookie,
  parseCookieValue,
  REFRESH_COOKIE_NAME,
  setAuthNoStoreHeaders,
  setRefreshCookie,
} from '../../utils/cookies.js';
import { authService, type AuthService } from './auth.service.js';

export class AuthController {
  private readonly service: AuthService;
  private readonly tokens: TokenService;

  constructor(
    service: AuthService = authService,
    tokens: TokenService = service.getTokenService(),
  ) {
    this.service = service;
    this.tokens = tokens;
  }

  private getSessionMeta(req: Request) {
    return {
      requestId: req.requestId,
      userAgent: req.get('user-agent') ?? null,
      ipAddress: req.ip || null,
    };
  }

  public signup = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      setAuthNoStoreHeaders(res);
      const payload = req.body as SignupRequest;
      const result = await this.service.signupWithSession(payload, this.getSessionMeta(req));
      setRefreshCookie(res, result.refreshToken, getEnv(), result.refreshExpiresAt);
      res.status(201).json({ token: result.token, user: result.user });
    } catch (error) {
      next(error);
    }
  };

  public login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      setAuthNoStoreHeaders(res);
      const payload = req.body as LoginRequest;
      const result = await this.service.loginWithSession(payload, this.getSessionMeta(req));
      setRefreshCookie(res, result.refreshToken, getEnv(), result.refreshExpiresAt);
      res.status(200).json({ token: result.token, user: result.user });
    } catch (error) {
      next(error);
    }
  };

  public refresh = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const env = getEnv();
    try {
      setAuthNoStoreHeaders(res);
      const rawRefreshToken = parseCookieValue(req.headers.cookie, REFRESH_COOKIE_NAME);
      const result = await this.service.refreshSession({
        rawRefreshToken,
        meta: this.getSessionMeta(req),
      });
      setRefreshCookie(res, result.refreshToken, env, result.refreshExpiresAt);
      res.status(200).json({ token: result.token, user: result.user });
    } catch (error) {
      if (error instanceof AppError && error.statusCode === 401) {
        clearRefreshCookie(res, env);
      }
      next(error);
    }
  };

  public getCurrentUser = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      setAuthNoStoreHeaders(res);
      if (!req.user) {
        throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required');
      }
      const result = await this.service.getCurrentUser(req.user.id);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public logout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const env = getEnv();
    try {
      setAuthNoStoreHeaders(res);
      const rawRefreshToken = parseCookieValue(req.headers.cookie, REFRESH_COOKIE_NAME);

      let jti = req.auth?.jti;
      let exp = req.auth?.exp;
      let userId = req.user?.id;

      if (!jti) {
        const authHeader = req.get('authorization');
        if (authHeader && /^Bearer\s+/i.test(authHeader)) {
          const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
          if (bearerToken) {
            try {
              const claims = this.tokens.verifyAccessToken(bearerToken);
              jti = claims.jti;
              exp = claims.exp;
              userId = claims.sub;
            } catch {
              // Expired or invalid access JWT still permits cookie-based session logout
            }
          }
        }
      }

      if (!jti && !rawRefreshToken) {
        clearRefreshCookie(res, env);
        throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required');
      }

      const result = await this.service.logoutWithSession({
        jti,
        exp,
        userId,
        rawRefreshToken,
        requestId: req.requestId,
      });
      clearRefreshCookie(res, env);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };
}

export const authController = new AuthController();

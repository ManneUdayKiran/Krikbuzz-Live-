import { Router, type NextFunction, type Request, type Response } from 'express';
import { verifyTrustedAuthOrigin as defaultVerifyTrustedAuthOrigin } from '../../middleware/auth-csrf.js';
import {
  loginRateLimit as defaultLoginRateLimit,
  refreshRateLimit as defaultRefreshRateLimit,
  signupRateLimit as defaultSignupRateLimit,
} from '../../middleware/auth-rate-limit.js';
import { authenticate as defaultAuthenticate } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { authController as defaultAuthController, type AuthController } from './auth.controller.js';
import { getSignupRequestSchema, loginRequestSchema } from './auth.schemas.js';

type AsyncMiddleware = (req: Request, res: Response, next: NextFunction) => void | Promise<void>;

export interface AuthRouterDeps {
  controller?: AuthController;
  authenticateMiddleware?: AsyncMiddleware;
  loginRateLimiter?: AsyncMiddleware;
  signupRateLimiter?: AsyncMiddleware;
  refreshRateLimiter?: AsyncMiddleware;
  csrfOriginMiddleware?: AsyncMiddleware;
}

export function createAuthRouter(deps: AuthRouterDeps = {}): Router {
  const router = Router();
  const controller = deps.controller ?? defaultAuthController;
  const authMiddleware = deps.authenticateMiddleware ?? defaultAuthenticate;
  const loginLimiter = deps.loginRateLimiter ?? defaultLoginRateLimit;
  const signupLimiter = deps.signupRateLimiter ?? defaultSignupRateLimit;
  const refreshLimiter = deps.refreshRateLimiter ?? defaultRefreshRateLimit;
  const csrfOrigin = deps.csrfOriginMiddleware ?? defaultVerifyTrustedAuthOrigin;

  router.post(
    '/signup',
    csrfOrigin,
    signupLimiter,
    validateBody(getSignupRequestSchema),
    controller.signup,
  );
  router.post(
    '/login',
    csrfOrigin,
    loginLimiter,
    validateBody(loginRequestSchema),
    controller.login,
  );
  router.post('/refresh', csrfOrigin, refreshLimiter, controller.refresh);
  router.get('/me', authMiddleware, controller.getCurrentUser);
  router.post('/logout', csrfOrigin, controller.logout);

  return router;
}

export const authRouter = createAuthRouter();

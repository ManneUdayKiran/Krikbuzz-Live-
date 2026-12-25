import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  loginRateLimit as defaultLoginRateLimit,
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
}

export function createAuthRouter(deps: AuthRouterDeps = {}): Router {
  const router = Router();
  const controller = deps.controller ?? defaultAuthController;
  const authMiddleware = deps.authenticateMiddleware ?? defaultAuthenticate;
  const loginLimiter = deps.loginRateLimiter ?? defaultLoginRateLimit;
  const signupLimiter = deps.signupRateLimiter ?? defaultSignupRateLimit;

  router.post('/signup', signupLimiter, validateBody(getSignupRequestSchema), controller.signup);
  router.post('/login', loginLimiter, validateBody(loginRequestSchema), controller.login);
  router.get('/me', authMiddleware, controller.getCurrentUser);
  router.post('/logout', authMiddleware, controller.logout);

  return router;
}

export const authRouter = createAuthRouter();

import type { NextFunction, Request, Response } from 'express';
import type { LoginRequest, SignupRequest } from '@krikbuzz/shared';
import { AppError } from '../../utils/AppError.js';
import { authService, type AuthService } from './auth.service.js';

export class AuthController {
  private readonly service: AuthService;

  constructor(service: AuthService = authService) {
    this.service = service;
  }

  public signup = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const payload = req.body as SignupRequest;
      const result = await this.service.signup(payload, req.requestId);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  };

  public login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const payload = req.body as LoginRequest;
      const result = await this.service.login(payload, req.requestId);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public getCurrentUser = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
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
    try {
      if (!req.user || !req.auth) {
        throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required');
      }
      const result = await this.service.logout(
        req.auth.jti,
        req.auth.exp,
        req.user.id,
        req.requestId,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };
}

export const authController = new AuthController();

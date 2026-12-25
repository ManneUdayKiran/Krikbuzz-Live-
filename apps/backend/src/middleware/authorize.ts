import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '@krikbuzz/shared';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';

export function authorize(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required'));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      logger.warn(
        {
          requestId: req.requestId,
          userId: req.user.id,
          role: req.user.role,
          allowedRoles,
          path: req.originalUrl,
        },
        'Authorization denied',
      );
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action'));
      return;
    }

    next();
  };
}

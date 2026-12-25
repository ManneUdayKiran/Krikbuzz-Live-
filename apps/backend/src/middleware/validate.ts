import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny } from 'zod';
import { AppError } from '../utils/AppError.js';

export function validateBody(schemaOrFactory: ZodTypeAny | (() => ZodTypeAny)) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const schema = typeof schemaOrFactory === 'function' ? schemaOrFactory() : schemaOrFactory;
    const result = schema.safeParse(req.body);

    if (!result.success) {
      const fields = result.error.issues.map((issue) => ({
        path: issue.path.length > 0 ? issue.path.join('.') : 'body',
        message: issue.message,
      }));

      next(
        new AppError(400, 'VALIDATION_ERROR', 'Invalid request payload', {
          fields,
        }),
      );
      return;
    }

    req.body = result.data;
    next();
  };
}

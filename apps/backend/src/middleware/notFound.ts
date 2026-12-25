import type { NextFunction, Request, Response } from 'express';
import type { ApiErrorBody } from '@krikbuzz/shared';

export function notFoundMiddleware(req: Request, res: Response, _next: NextFunction): void {
  const body: ApiErrorBody = {
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} not found`,
    },
  };
  res.status(404).json(body);
}

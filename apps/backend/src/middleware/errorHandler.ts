import type { NextFunction, Request, Response } from 'express';
import type { ApiErrorBody } from '@krikbuzz/shared';
import { getEnv } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';

interface BodyParserError extends Error {
  status?: number;
  statusCode?: number;
  type?: string;
}

export function errorHandlerMiddleware(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const env = getEnv();
  const isProduction = env.NODE_ENV === 'production';

  if (err instanceof AppError) {
    logger.warn(
      {
        requestId: req.requestId,
        code: err.code,
        statusCode: err.statusCode,
        message: err.message,
      },
      'Operational application error',
    );

    const body: ApiErrorBody = {
      error: {
        code: err.code,
        message: err.message,
        ...(err.extraFields ?? {}),
        ...(err.details ? { details: err.details } : {}),
      },
    };
    res.status(err.statusCode).json(body);
    return;
  }

  const parserErr = err as BodyParserError;
  if (parserErr instanceof SyntaxError && parserErr.type === 'entity.parse.failed') {
    const body: ApiErrorBody = {
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON in request body',
      },
    };
    res.status(400).json(body);
    return;
  }

  if (parserErr.type === 'entity.too.large') {
    const body: ApiErrorBody = {
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeds the allowed size limit',
      },
    };
    res.status(413).json(body);
    return;
  }

  logger.error(
    {
      requestId: req.requestId,
      err: {
        name: err.name,
        message: err.message,
        ...(isProduction ? {} : { stack: err.stack }),
      },
    },
    'Unhandled application error',
  );

  const body: ApiErrorBody = {
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: isProduction
        ? 'An unexpected error occurred'
        : err.message || 'Internal server error',
    },
  };
  res.status(500).json(body);
}

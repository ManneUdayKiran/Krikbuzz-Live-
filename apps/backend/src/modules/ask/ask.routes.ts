import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import {
  createAskRateLimitMiddleware,
  createOptionalAuthenticateMiddleware,
} from '../../middleware/ask-rate-limit.js';
import { AppError } from '../../utils/AppError.js';
import { askController as defaultController, type AskController } from './ask.controller.js';
import { askQueryOptionsSchema, askQuestionRequestSchema } from './ask.schemas.js';

const validateAskInputMiddleware: RequestHandler = (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  const matchId = req.params['id'];
  if (!matchId || matchId.trim().length === 0) {
    next(new AppError(400, 'VALIDATION_ERROR', 'matchId parameter is required'));
    return;
  }
  const bodyParsed = askQuestionRequestSchema.safeParse(req.body);
  if (!bodyParsed.success) {
    next(
      new AppError(
        400,
        'VALIDATION_ERROR',
        bodyParsed.error.issues[0]?.message ?? 'Invalid Ask the Match request body',
      ),
    );
    return;
  }
  const queryParsed = askQueryOptionsSchema.safeParse(req.query);
  if (!queryParsed.success) {
    next(new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters'));
    return;
  }
  next();
};

export function createAskRouter(
  controller: AskController = defaultController,
  optionalAuth: RequestHandler = createOptionalAuthenticateMiddleware(),
  rateLimiter: RequestHandler = createAskRateLimitMiddleware(),
): Router {
  const router = Router();

  router.post(
    '/:id/ask',
    validateAskInputMiddleware,
    optionalAuth,
    rateLimiter,
    controller.postAsk,
  );
  router.delete('/:id/ask/context/:conversationId', optionalAuth, controller.deleteContext);

  return router;
}

export const askRouter = createAskRouter();

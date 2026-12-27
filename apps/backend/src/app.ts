import cors from 'cors';
import express, { type Express, type Router } from 'express';
import helmet from 'helmet';
import { getEnv } from './config/env.js';
import { buildTrustedOrigins } from './middleware/auth-csrf.js';
import { errorHandlerMiddleware } from './middleware/errorHandler.js';
import { notFoundMiddleware } from './middleware/notFound.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { requestLoggerMiddleware } from './middleware/requestLogger.js';
import { adminRealtimeRouter as defaultAdminRealtimeRouter } from './modules/admin/realtime-metrics.routes.js';
import { askRouter as defaultAskRouter } from './modules/ask/ask.routes.js';
import { authRouter as defaultAuthRouter } from './modules/auth/auth.routes.js';
import { chatRouter as defaultChatRouter } from './modules/chat/chat.routes.js';
import { commentaryRouter as defaultCommentaryRouter } from './modules/commentary/commentary.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { leaderboardRouter as defaultLeaderboardRouter } from './modules/leaderboard/leaderboard.routes.js';
import { matchesRouter as defaultMatchesRouter } from './modules/matches/matches.routes.js';
import { notificationsRouter as defaultNotificationsRouter } from './modules/notifications/notifications.routes.js';
import { predictionsRouter as defaultPredictionsRouter } from './modules/predictions/prediction.routes.js';
import { summaryRouter as defaultSummaryRouter } from './modules/summary/summary.routes.js';

export interface CreateAppOptions {
  authRouter?: Router;
  matchesRouter?: Router;
  predictionsRouter?: Router;
  leaderboardRouter?: Router;
  chatRouter?: Router;
  askRouter?: Router;
  commentaryRouter?: Router;
  summaryRouter?: Router;
  notificationsRouter?: Router;
  adminRealtimeRouter?: Router;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const env = getEnv();
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        const allowedOrigins = buildTrustedOrigins(env);
        callback(null, allowedOrigins.has(origin));
      },
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Request-Id'],
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(requestIdMiddleware);
  app.use((_req, res, next) => {
    res.setHeader('X-Instance-Id', env.INSTANCE_ID);
    next();
  });
  app.use(requestLoggerMiddleware);

  app.use('/api', healthRouter);
  app.use('/api/auth', options.authRouter ?? defaultAuthRouter);
  app.use('/api/notifications', options.notificationsRouter ?? defaultNotificationsRouter);
  app.use('/api/matches', options.predictionsRouter ?? defaultPredictionsRouter);
  app.use('/api/matches', options.leaderboardRouter ?? defaultLeaderboardRouter);
  app.use('/api/matches', options.chatRouter ?? defaultChatRouter);
  app.use('/api/matches', options.askRouter ?? defaultAskRouter);
  app.use('/api/matches', options.commentaryRouter ?? defaultCommentaryRouter);
  app.use('/api/matches', options.summaryRouter ?? defaultSummaryRouter);
  app.use('/api/matches', options.matchesRouter ?? defaultMatchesRouter);
  app.use('/api/admin', options.adminRealtimeRouter ?? defaultAdminRealtimeRouter);

  app.use(notFoundMiddleware);
  app.use(errorHandlerMiddleware);

  return app;
}

export const app = createApp();

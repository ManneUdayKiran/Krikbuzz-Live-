import type { NextFunction, Request, Response } from 'express';
import {
  adminAuditLogsQuerySchema,
  adminChatMessagesQuerySchema,
  adminHideChatMessageBodySchema,
  adminOverviewQuerySchema,
  adminPredictionsQuerySchema,
  adminUpdateUserStatusBodySchema,
  adminUsersQuerySchema,
} from '@krikbuzz/shared';
import { z } from 'zod';
import { AppError } from '../../utils/AppError.js';
import type { WebSocketMetricsCollector } from '../../websocket/websocket-metrics.js';
import { chatService } from '../chat/chat.service.js';
import { commentaryService } from '../commentary/commentary.service.js';
import { notificationsService } from '../notifications/notifications.service.js';
import { summaryService } from '../summary/summary.service.js';
import { adminService as defaultAdminService, type AdminService } from './admin.service.js';

const uuidParamSchema = z.object({ id: z.string().uuid('Invalid UUID identifier') });
const optionalMatchCycleQuerySchema = z.object({
  matchId: z.string().trim().min(1).max(64).default('demo'),
  cycle: z.coerce.number().int().min(1).optional(),
});

export class AdminController {
  private readonly service: AdminService;
  private readonly wsMetrics: WebSocketMetricsCollector;

  constructor(wsMetrics: WebSocketMetricsCollector, service: AdminService = defaultAdminService) {
    this.wsMetrics = wsMetrics;
    this.service = service;
  }

  public getOverview = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = adminOverviewQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid overview range parameter');
      }
      const result = await this.service.getOverview(parsed.data.range ?? '24h', this.wsMetrics);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  public getMatches = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.getMatches();
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  public getUsers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = adminUsersQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid user list query parameters');
      }
      const result = await this.service.getUsers(parsed.data);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  public getUserDetail = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = uuidParamSchema.safeParse(req.params);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid user ID parameter');
      }
      const result = await this.service.getUserDetail(parsed.data.id);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  public updateUserStatus = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      if (!req.user) {
        throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required');
      }
      const paramsParsed = uuidParamSchema.safeParse(req.params);
      if (!paramsParsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid user ID parameter');
      }
      const bodyParsed = adminUpdateUserStatusBodySchema.safeParse(req.body);
      if (!bodyParsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          bodyParsed.error.issues[0]?.message ?? 'Invalid status update payload',
        );
      }

      const result = await this.service.updateUserStatus({
        targetUserId: paramsParsed.data.id,
        adminId: req.user.id,
        isActive: bodyParsed.data.isActive,
        reason: bodyParsed.data.reason,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  public getChatMessages = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const parsed = adminChatMessagesQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid chat messages query parameters');
      }
      const result = await this.service.getChatMessages(parsed.data);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  public getChatModeration = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await this.service.getChatModerationOverview();
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  public hideChatMessage = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      if (!req.user) {
        throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required');
      }
      const paramsParsed = uuidParamSchema.safeParse(req.params);
      if (!paramsParsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid chat message ID parameter');
      }
      const bodyParsed = adminHideChatMessageBodySchema.safeParse(req.body);
      if (!bodyParsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          bodyParsed.error.issues[0]?.message ?? 'Moderation reason is required',
        );
      }

      const result = await this.service.hideChatMessage({
        messageId: paramsParsed.data.id,
        adminId: req.user.id,
        reason: bodyParsed.data.reason,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  public getPredictionsOverview = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const parsed = optionalMatchCycleQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid matchId or cycle parameter');
      }
      const result = await this.service.getPredictionsOverview(
        parsed.data.matchId,
        parsed.data.cycle,
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  public getPredictionsList = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const parsed = adminPredictionsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid predictions filter parameters');
      }
      const result = await this.service.getPredictionsList(parsed.data);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  public getOversList = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = optionalMatchCycleQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid matchId or cycle parameter');
      }
      const result = await this.service.getOversList(parsed.data.matchId, parsed.data.cycle);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  public getRealtimeMetrics = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const aggregated = await this.service.getRealtimeMetrics(this.wsMetrics);
      res.status(200).json({
        ...aggregated,
        moderation: chatService.getModerationMetrics(),
      });
    } catch (err) {
      next(err);
    }
  };

  public getCommentaryMetrics = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const snapshot = await commentaryService.getAdminMetrics();
      res.status(200).json(snapshot);
    } catch (err) {
      next(err);
    }
  };

  public getAskMetrics = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const snapshot = await this.service.getAskOverview();
      res.status(200).json(snapshot);
    } catch (err) {
      next(err);
    }
  };

  public getSummaryMetrics = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const snapshot = await summaryService.getAdminMetrics();
      res.status(200).json(snapshot);
    } catch (err) {
      next(err);
    }
  };

  public getPushMetrics = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const snapshot = await notificationsService.getAdminMetrics();
      res.status(200).json(snapshot);
    } catch (err) {
      next(err);
    }
  };

  public getAuditLogs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = adminAuditLogsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid audit logs query parameters');
      }
      const result = await this.service.getAuditLogs({
        page: parsed.data.page,
        limit: parsed.data.limit,
        action: parsed.data.action,
        adminId: parsed.data.adminId,
        targetType: parsed.data.targetType,
        dateFrom: parsed.data.dateFrom ? new Date(parsed.data.dateFrom) : undefined,
        dateTo: parsed.data.dateTo ? new Date(parsed.data.dateTo) : undefined,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };
}

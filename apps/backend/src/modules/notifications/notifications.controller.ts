import { pushSubscribeRequestSchema, pushTestNotificationSchema } from '@krikbuzz/shared';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../../utils/AppError.js';
import { notificationsService, type NotificationsService } from './notifications.service.js';

const uuidSchema = z.string().uuid('Invalid subscription identifier');

export class NotificationsController {
  private readonly service: NotificationsService;

  constructor(service: NotificationsService = notificationsService) {
    this.service = service;
  }

  public getPublicKey = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const data = this.service.getPublicKey();
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  };

  public subscribe = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required');
      }

      const parsed = pushSubscribeRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid push subscription payload',
        );
      }

      const result = await this.service.subscribe(req.user.id, parsed.data);
      res.status(result.created ? 201 : 200).json(result);
    } catch (err) {
      next(err);
    }
  };

  public getStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required');
      }
      const data = await this.service.getStatus(req.user.id);
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  };

  public unsubscribe = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required');
      }
      const idCheck = uuidSchema.safeParse(req.params['id']);
      if (!idCheck.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid push subscription ID');
      }

      const data = await this.service.unsubscribe(idCheck.data, req.user.id);
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  };

  public sendTest = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required');
      }
      const parsed = pushTestNotificationSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid test notification request',
        );
      }

      const result = await this.service.sendTestNotification(req.user.id, parsed.data);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };
}

export const notificationsController = new NotificationsController();

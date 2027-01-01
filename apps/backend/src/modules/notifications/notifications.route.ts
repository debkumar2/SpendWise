import {
  updateNotificationPreferencesSchema,
  type UpdateNotificationPreferencesInput,
} from '@spendwise/shared';
import { Router, type RequestHandler } from 'express';
import { getAuthContext } from '../../middleware/auth.js';
import {
  getRouteParam,
  getValidatedBody,
  validateBody,
} from '../../middleware/validate.js';
import type { NotificationsService } from './notifications.service.js';

export function createNotificationsRouter(
  notificationsService: NotificationsService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/preferences', async (_req, res) => {
    const { userId } = getAuthContext(res);
    const prefs = await notificationsService.getPreferences(userId);
    res.status(200).json(prefs);
  });

  router.patch(
    '/preferences',
    validateBody(updateNotificationPreferencesSchema),
    async (_req, res) => {
      const { userId } = getAuthContext(res);
      const input = getValidatedBody<UpdateNotificationPreferencesInput>(res);
      const prefs = await notificationsService.updatePreferences(userId, input);
      res.status(200).json(prefs);
    },
  );

  router.get('/alerts', async (_req, res) => {
    const { userId } = getAuthContext(res);
    const result = await notificationsService.listAlerts(userId);
    res.status(200).json(result);
  });

  router.post('/alerts/:id/read', async (req, res) => {
    const { userId } = getAuthContext(res);
    const alertId = getRouteParam(req, 'id');
    const updated = await notificationsService.markAlertRead(userId, alertId);
    res.status(200).json(updated);
  });

  return router;
}

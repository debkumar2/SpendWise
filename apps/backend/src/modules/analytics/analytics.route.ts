import { analyticsQuerySchema, type AnalyticsQuery } from '@spendwise/shared';
import { Router, type RequestHandler } from 'express';
import { getAuthContext } from '../../middleware/auth.js';
import { getValidatedQuery, validateQuery } from '../../middleware/validate.js';
import type { AnalyticsService } from './analytics.service.js';

export function createAnalyticsRouter(
  analyticsService: AnalyticsService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/overview', validateQuery(analyticsQuerySchema), async (_req, res) => {
    const { userId } = getAuthContext(res);
    const query = getValidatedQuery<AnalyticsQuery>(res);
    const overview = await analyticsService.getAnalyticsOverview(userId, query);
    res.status(200).json(overview);
  });

  return router;
}

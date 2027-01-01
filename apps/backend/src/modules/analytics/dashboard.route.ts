import { dashboardQuerySchema, type DashboardQuery } from '@spendwise/shared';
import { Router, type RequestHandler } from 'express';
import { getAuthContext } from '../../middleware/auth.js';
import { getValidatedQuery, validateQuery } from '../../middleware/validate.js';
import type { AnalyticsService } from './analytics.service.js';

export function createDashboardRouter(
  analyticsService: AnalyticsService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/summary', validateQuery(dashboardQuerySchema), async (_req, res) => {
    const { userId } = getAuthContext(res);
    const query = getValidatedQuery<DashboardQuery>(res);
    const summary = await analyticsService.getDashboardSummary(
      userId,
      query.month,
      query.year,
    );
    res.status(200).json(summary);
  });

  return router;
}

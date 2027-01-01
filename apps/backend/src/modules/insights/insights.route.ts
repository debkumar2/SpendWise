import { monthlyReportQuerySchema, type MonthlyReportQuery } from '@spendwise/shared';
import { Router, type RequestHandler } from 'express';
import { getAuthContext } from '../../middleware/auth.js';
import { getValidatedQuery, validateQuery } from '../../middleware/validate.js';
import type { InsightsService } from './insights.service.js';

export function createInsightsRouter(
  insightsService: InsightsService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', validateQuery(monthlyReportQuerySchema), async (_req, res) => {
    const { userId } = getAuthContext(res);
    const query = getValidatedQuery<MonthlyReportQuery>(res);
    const result = await insightsService.getMonthlyInsights(
      userId,
      query.month,
      query.year,
    );
    res.status(200).json(result);
  });

  return router;
}

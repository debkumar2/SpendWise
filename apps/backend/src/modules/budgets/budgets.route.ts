import {
  budgetQuerySchema,
  updateBudgetSchema,
  upsertBudgetSchema,
  type BudgetQuery,
  type UpdateBudgetInput,
  type UpsertBudgetInput,
} from '@spendwise/shared';
import { Router, type RequestHandler } from 'express';
import { getAuthContext } from '../../middleware/auth.js';
import {
  getRouteParam,
  getValidatedBody,
  getValidatedQuery,
  validateBody,
  validateQuery,
} from '../../middleware/validate.js';
import type { BudgetsService } from './budgets.service.js';

export function createBudgetsRouter(
  budgetsService: BudgetsService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', validateQuery(budgetQuerySchema), async (_req, res) => {
    const { userId } = getAuthContext(res);
    const query = getValidatedQuery<BudgetQuery>(res);
    const summary = await budgetsService.getBudgetsSummary(
      userId,
      query.month,
      query.year,
      query.periodType,
      query.quarter,
    );
    res.status(200).json(summary);
  });

  router.get('/history', async (_req, res) => {
    const { userId } = getAuthContext(res);
    const history = await budgetsService.getBudgetHistory(userId);
    res.status(200).json(history);
  });

  router.post('/', validateBody(upsertBudgetSchema), async (_req, res) => {
    const { userId } = getAuthContext(res);
    const input = getValidatedBody<UpsertBudgetInput>(res);
    const budget = await budgetsService.upsertBudget(userId, input);
    res.status(201).json({ budget });
  });

  router.patch('/:id', validateBody(updateBudgetSchema), async (req, res) => {
    const { userId } = getAuthContext(res);
    const budgetId = getRouteParam(req, 'id');
    const input = getValidatedBody<UpdateBudgetInput>(res);
    const budget = await budgetsService.updateBudget(userId, budgetId, input);
    res.status(200).json({ budget });
  });

  router.delete('/:id', async (req, res) => {
    const { userId } = getAuthContext(res);
    const budgetId = getRouteParam(req, 'id');
    await budgetsService.deleteBudget(userId, budgetId);
    res.status(204).send();
  });

  return router;
}

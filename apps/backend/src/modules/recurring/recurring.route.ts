import {
  createRecurringRuleSchema,
  updateRecurringRuleSchema,
  type CreateRecurringRuleInput,
  type UpdateRecurringRuleInput,
} from '@spendwise/shared';
import { Router, type RequestHandler } from 'express';
import { getAuthContext } from '../../middleware/auth.js';
import {
  getRouteParam,
  getValidatedBody,
  validateBody,
} from '../../middleware/validate.js';
import type { RecurringService } from './recurring.service.js';

export function createRecurringRouter(
  recurringService: RecurringService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (_req, res) => {
    const { userId } = getAuthContext(res);
    const result = await recurringService.listRules(userId);
    res.status(200).json(result);
  });

  router.post(
    '/',
    validateBody(createRecurringRuleSchema),
    async (_req, res) => {
      const { userId } = getAuthContext(res);
      const input = getValidatedBody<CreateRecurringRuleInput>(res);
      const rule = await recurringService.createRule(userId, input);
      res.status(201).json({ rule });
    },
  );

  router.patch(
    '/:id',
    validateBody(updateRecurringRuleSchema),
    async (req, res) => {
      const { userId } = getAuthContext(res);
      const ruleId = getRouteParam(req, 'id');
      const input = getValidatedBody<UpdateRecurringRuleInput>(res);
      const rule = await recurringService.updateRule(userId, ruleId, input);
      res.status(200).json({ rule });
    },
  );

  router.post('/:id/pause', async (req, res) => {
    const { userId } = getAuthContext(res);
    const ruleId = getRouteParam(req, 'id');
    const rule = await recurringService.setPaused(userId, ruleId, true);
    res.status(200).json({ rule });
  });

  router.post('/:id/resume', async (req, res) => {
    const { userId } = getAuthContext(res);
    const ruleId = getRouteParam(req, 'id');
    const rule = await recurringService.setPaused(userId, ruleId, false);
    res.status(200).json({ rule });
  });

  router.post('/process-due', async (_req, res) => {
    const { userId } = getAuthContext(res);
    const result = await recurringService.processDueRules(userId);
    res.status(200).json(result);
  });

  router.delete('/:id', async (req, res) => {
    const { userId } = getAuthContext(res);
    const ruleId = getRouteParam(req, 'id');
    await recurringService.deleteRule(userId, ruleId);
    res.status(204).send();
  });

  return router;
}

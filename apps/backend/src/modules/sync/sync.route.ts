import { syncBatchSchema, type SyncBatchInput } from '@spendwise/shared';
import { Router, type RequestHandler } from 'express';
import { getAuthContext } from '../../middleware/auth.js';
import { getValidatedBody, validateBody } from '../../middleware/validate.js';
import type { SyncService } from './sync.service.js';

export function createSyncRouter(
  syncService: SyncService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.post('/batch', validateBody(syncBatchSchema), async (_req, res) => {
    const { userId } = getAuthContext(res);
    const input = getValidatedBody<SyncBatchInput>(res);
    const result = await syncService.processBatch(userId, input);
    res.status(200).json(result);
  });

  return router;
}

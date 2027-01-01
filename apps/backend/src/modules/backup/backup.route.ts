import { restoreBackupSchema, type RestoreBackupInput } from '@spendwise/shared';
import { Router, type RequestHandler } from 'express';
import { getAuthContext } from '../../middleware/auth.js';
import { getValidatedBody, validateBody } from '../../middleware/validate.js';
import type { BackupService } from './backup.service.js';

export function createBackupRouter(
  backupService: BackupService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/export', async (_req, res) => {
    const { userId } = getAuthContext(res);
    const payload = await backupService.exportBackup(userId);
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="spendwise-backup.json"',
    );
    res.status(200).json(payload);
  });

  router.post(
    '/restore',
    validateBody(restoreBackupSchema),
    async (_req, res) => {
      const { userId } = getAuthContext(res);
      const input = getValidatedBody<RestoreBackupInput>(res);
      const result = await backupService.restoreBackup(userId, input);
      res.status(200).json(result);
    },
  );

  return router;
}

import {
  importConfirmSchema,
  type ImportConfirmInput,
} from '@spendwise/shared';
import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { getAuthContext } from '../../middleware/auth.js';
import { HttpError } from '../../middleware/errorHandler.js';
import { getValidatedBody, validateBody } from '../../middleware/validate.js';
import type { ImportsService } from './imports.service.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

export function createImportsRouter(
  importsService: ImportsService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.post('/preview', upload.single('file'), async (req, res) => {
    const { userId } = getAuthContext(res);
    if (!req.file) {
      throw new HttpError(400, 'FILE_REQUIRED', 'Please upload a CSV, XLSX, or PDF statement file.');
    }
    const accountId =
      typeof (req.body as { accountId?: unknown })?.accountId === 'string'
        ? (req.body as { accountId: string }).accountId
        : undefined;

    const result = await importsService.previewStatement(
      userId,
      {
        originalname: req.file.originalname,
        size: req.file.size,
        buffer: req.file.buffer,
      },
      accountId,
    );
    res.status(200).json(result);
  });

  router.post(
    '/confirm',
    validateBody(importConfirmSchema),
    async (_req, res) => {
      const { userId } = getAuthContext(res);
      const input = getValidatedBody<ImportConfirmInput>(res);
      const result = await importsService.confirmImport(userId, input);
      res.status(201).json(result);
    },
  );

  router.get('/history', async (_req, res) => {
    const { userId } = getAuthContext(res);
    const items = await importsService.getImportHistory(userId);
    res.status(200).json({ items });
  });

  return router;
}

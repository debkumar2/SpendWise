import {
  createTransactionSchema,
  createTransferSchema,
  transactionFilterSchema,
  updateTransactionSchema,
  type CreateTransactionInput,
  type CreateTransferInput,
  type TransactionFilterQuery,
  type UpdateTransactionInput,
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
import type { TransactionsService } from './transactions.service.js';

export function createTransactionsRouter(
  transactionsService: TransactionsService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', validateQuery(transactionFilterSchema), async (_req, res) => {
    const { userId } = getAuthContext(res);
    const filter = getValidatedQuery<TransactionFilterQuery>(res);
    const result = await transactionsService.listTransactions(userId, filter);
    res.status(200).json(result);
  });

  router.post('/', validateBody(createTransactionSchema), async (_req, res) => {
    const { userId } = getAuthContext(res);
    const input = getValidatedBody<CreateTransactionInput>(res);
    const transaction = await transactionsService.createTransaction(userId, input);
    res.status(201).json({ transaction });
  });

  router.post('/transfer', validateBody(createTransferSchema), async (_req, res) => {
    const { userId } = getAuthContext(res);
    const input = getValidatedBody<CreateTransferInput>(res);
    const transaction = await transactionsService.createTransfer(userId, input);
    res.status(201).json({ transaction });
  });

  router.get('/:id', async (req, res) => {
    const { userId } = getAuthContext(res);
    const transactionId = getRouteParam(req, 'id');
    const transaction = await transactionsService.getTransactionById(userId, transactionId);
    res.status(200).json({ transaction });
  });

  router.patch('/:id', validateBody(updateTransactionSchema), async (req, res) => {
    const { userId } = getAuthContext(res);
    const transactionId = getRouteParam(req, 'id');
    const input = getValidatedBody<UpdateTransactionInput>(res);
    const transaction = await transactionsService.updateTransaction(
      userId,
      transactionId,
      input,
    );
    res.status(200).json({ transaction });
  });

  router.delete('/:id', async (req, res) => {
    const { userId } = getAuthContext(res);
    const transactionId = getRouteParam(req, 'id');
    await transactionsService.deleteTransaction(userId, transactionId);
    res.status(204).send();
  });

  return router;
}

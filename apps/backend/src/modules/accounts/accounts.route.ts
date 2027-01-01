import {
  createAccountSchema,
  updateAccountSchema,
  type CreateAccountInput,
  type UpdateAccountInput,
} from '@spendwise/shared';
import { Router, type RequestHandler } from 'express';
import { getAuthContext } from '../../middleware/auth.js';
import {
  getRouteParam,
  getValidatedBody,
  validateBody,
} from '../../middleware/validate.js';
import type { AccountsService } from './accounts.service.js';

export function createAccountsRouter(
  accountsService: AccountsService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (_req, res) => {
    const { userId } = getAuthContext(res);
    const result = await accountsService.listAccounts(userId);
    res.status(200).json(result);
  });

  router.post('/', validateBody(createAccountSchema), async (_req, res) => {
    const { userId } = getAuthContext(res);
    const input = getValidatedBody<CreateAccountInput>(res);
    const account = await accountsService.createAccount(userId, input);
    res.status(201).json({ account });
  });

  router.get('/:id', async (req, res) => {
    const { userId } = getAuthContext(res);
    const accountId = getRouteParam(req, 'id');
    const account = await accountsService.getAccountById(userId, accountId);
    res.status(200).json({ account });
  });

  router.patch('/:id', validateBody(updateAccountSchema), async (req, res) => {
    const { userId } = getAuthContext(res);
    const accountId = getRouteParam(req, 'id');
    const input = getValidatedBody<UpdateAccountInput>(res);
    const account = await accountsService.updateAccount(userId, accountId, input);
    res.status(200).json({ account });
  });

  router.delete('/:id', async (req, res) => {
    const { userId } = getAuthContext(res);
    const accountId = getRouteParam(req, 'id');
    await accountsService.deleteAccount(userId, accountId);
    res.status(204).send();
  });

  return router;
}

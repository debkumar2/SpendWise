import {
  deleteAccountSchema,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  type DeleteAccountInput,
  type LoginInput,
  type RefreshTokenInput,
  type RegisterInput,
} from '@spendwise/shared';
import { Router, type RequestHandler } from 'express';
import { getAuthContext } from '../../middleware/auth.js';
import { getValidatedBody, validateBody } from '../../middleware/validate.js';
import type { AuthService } from './auth.service.js';

export function createAuthRouter(
  authService: AuthService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();

  router.post('/register', validateBody(registerSchema), async (req, res) => {
    const input = getValidatedBody<RegisterInput>(res);
    const userAgent = req.headers['user-agent'];
    const result = await authService.register(input, userAgent);
    res.status(201).json(result);
  });

  router.post('/login', validateBody(loginSchema), async (req, res) => {
    const input = getValidatedBody<LoginInput>(res);
    const userAgent = req.headers['user-agent'];
    const result = await authService.login(input, userAgent);
    res.status(200).json(result);
  });

  router.post('/refresh', validateBody(refreshTokenSchema), async (req, res) => {
    const input = getValidatedBody<RefreshTokenInput>(res);
    const userAgent = req.headers['user-agent'];
    const result = await authService.refresh(input.refreshToken, userAgent);
    res.status(200).json(result);
  });

  router.get('/me', requireAuth, async (_req, res) => {
    const { userId } = getAuthContext(res);
    const user = await authService.getCurrentUser(userId);
    res.status(200).json({ user });
  });

  router.post('/logout', requireAuth, async (req, res) => {
    const { userId } = getAuthContext(res);
    const refreshToken =
      typeof (req.body as { refreshToken?: unknown })?.refreshToken === 'string'
        ? (req.body as { refreshToken: string }).refreshToken
        : undefined;
    await authService.logout(userId, refreshToken);
    res.status(200).json({ success: true });
  });

  router.delete(
    '/account',
    requireAuth,
    validateBody(deleteAccountSchema),
    async (_req, res) => {
      const { userId } = getAuthContext(res);
      const input = getValidatedBody<DeleteAccountInput>(res);
      await authService.deleteAccount(userId, input.password);
      res.status(204).send();
    },
  );

  return router;
}

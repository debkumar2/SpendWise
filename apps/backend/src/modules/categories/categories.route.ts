import {
  categoryQuerySchema,
  createCategorySchema,
  updateCategorySchema,
  type CategoryType,
  type CreateCategoryInput,
  type UpdateCategoryInput,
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
import type { CategoriesService } from './categories.service.js';

export function createCategoriesRouter(
  categoriesService: CategoriesService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', validateQuery(categoryQuerySchema), async (_req, res) => {
    const { userId } = getAuthContext(res);
    const query = getValidatedQuery<{ type?: CategoryType }>(res);
    const result = await categoriesService.listCategories(userId, query.type);
    res.status(200).json(result);
  });

  router.post('/', validateBody(createCategorySchema), async (_req, res) => {
    const { userId } = getAuthContext(res);
    const input = getValidatedBody<CreateCategoryInput>(res);
    const category = await categoriesService.createCategory(userId, input);
    res.status(201).json({ category });
  });

  router.patch('/:id', validateBody(updateCategorySchema), async (req, res) => {
    const { userId } = getAuthContext(res);
    const categoryId = getRouteParam(req, 'id');
    const input = getValidatedBody<UpdateCategoryInput>(res);
    const category = await categoriesService.updateCategory(userId, categoryId, input);
    res.status(200).json({ category });
  });

  router.delete('/:id', async (req, res) => {
    const { userId } = getAuthContext(res);
    const categoryId = getRouteParam(req, 'id');
    await categoriesService.deleteCategory(userId, categoryId);
    res.status(204).send();
  });

  return router;
}

import { z } from 'zod';

export const categoryTypeSchema = z.enum(['INCOME', 'EXPENSE']);

export const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Color must be a valid 6-digit hex code');

export const createCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Category name is required')
    .max(40, 'Category name must be 40 characters or fewer'),
  type: categoryTypeSchema,
  icon: z
    .string()
    .trim()
    .min(1, 'Icon name is required')
    .max(40, 'Icon name is too long')
    .default('tag'),
  color: hexColorSchema.default('#0F766E'),
});

export const updateCategorySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Category name cannot be empty')
      .max(40, 'Category name must be 40 characters or fewer')
      .optional(),
    icon: z
      .string()
      .trim()
      .min(1, 'Icon name cannot be empty')
      .max(40, 'Icon name is too long')
      .optional(),
    color: hexColorSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one category field must be provided',
  });

export const categoryQuerySchema = z.object({
  type: categoryTypeSchema.optional(),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

import { z } from 'zod';
import { positiveMoneySchema } from './account.schema.js';

export const budgetPeriodTypeSchema = z.enum(['MONTHLY', 'QUARTERLY', 'YEARLY']);
export const monthSchema = z.coerce.number().int().min(1).max(12);
export const quarterSchema = z.coerce.number().int().min(1).max(4);
export const yearSchema = z.coerce.number().int().min(2000).max(2100);

export const budgetQuerySchema = z.object({
  periodType: budgetPeriodTypeSchema.default('MONTHLY'),
  month: monthSchema.optional(),
  quarter: quarterSchema.optional(),
  year: yearSchema.optional(),
});

export const upsertBudgetSchema = z.object({
  categoryId: z.uuid('Please select a valid category').nullable().optional(),
  periodType: budgetPeriodTypeSchema.default('MONTHLY'),
  month: monthSchema.optional(),
  quarter: quarterSchema.optional(),
  year: yearSchema,
  amount: positiveMoneySchema,
  rolloverEnabled: z.boolean().default(false),
});

export const updateBudgetSchema = z
  .object({
    amount: positiveMoneySchema.optional(),
    rolloverEnabled: z.boolean().optional(),
  })
  .refine((data) => data.amount !== undefined || data.rolloverEnabled !== undefined, {
    message: 'Provide amount or rolloverEnabled to update',
  });

export type UpsertBudgetInput = z.infer<typeof upsertBudgetSchema>;
export type UpdateBudgetInput = z.infer<typeof updateBudgetSchema>;
export type BudgetQuery = z.infer<typeof budgetQuerySchema>;

import { z } from 'zod';
import { positiveMoneySchema } from './account.schema.js';

export const transactionTypeSchema = z.enum(['INCOME', 'EXPENSE', 'TRANSFER']);

export const transactionSourceSchema = z.enum([
  'MANUAL',
  'UPI_NOTIFICATION',
  'STATEMENT_IMPORT',
  'RECURRING',
]);

export const paymentMethodSchema = z.enum([
  'CASH',
  'UPI',
  'BANK_TRANSFER',
  'CARD',
  'OTHER',
]);

export const isoDateStringSchema = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(Date.parse(value)), {
    message: 'Please provide a valid date',
  });

export const createTransactionSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Title is required')
      .max(120, 'Title must be 120 characters or fewer'),
    merchant: z
      .string()
      .trim()
      .max(100, 'Merchant must be 100 characters or fewer')
      .optional()
      .nullable(),
    amount: positiveMoneySchema,
    type: transactionTypeSchema,
    categoryId: z.uuid('Please select a valid category').optional().nullable(),
    transferAccountId: z.uuid('Please select a valid destination account').optional().nullable(),
    paymentMethod: paymentMethodSchema,
    accountId: z.uuid('Please select a valid account'),
    transactionDate: isoDateStringSchema,
    notes: z
      .string()
      .trim()
      .max(500, 'Notes must be 500 characters or fewer')
      .optional()
      .nullable(),
    source: transactionSourceSchema.default('MANUAL'),
    externalRef: z.string().trim().max(160).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'TRANSFER') {
      if (!data.transferAccountId) {
        ctx.addIssue({
          code: 'custom',
          path: ['transferAccountId'],
          message: 'Destination account is required for transfers',
        });
      } else if (data.transferAccountId === data.accountId) {
        ctx.addIssue({
          code: 'custom',
          path: ['transferAccountId'],
          message: 'Destination account must be different from source account',
        });
      }
    } else if (!data.categoryId) {
      ctx.addIssue({
        code: 'custom',
        path: ['categoryId'],
        message: 'Please select a valid category',
      });
    }
  });

export const createTransferSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Transfer title is required')
      .max(120)
      .default('Account Transfer'),
    amount: positiveMoneySchema,
    fromAccountId: z.uuid('Select source account'),
    toAccountId: z.uuid('Select destination account'),
    paymentMethod: paymentMethodSchema.default('BANK_TRANSFER'),
    transactionDate: isoDateStringSchema,
    notes: z.string().trim().max(500).optional().nullable(),
  })
  .refine((data) => data.fromAccountId !== data.toAccountId, {
    message: 'Source and destination accounts must be different',
    path: ['toAccountId'],
  });

export const updateTransactionSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Title cannot be empty')
      .max(120, 'Title must be 120 characters or fewer')
      .optional(),
    merchant: z.string().trim().max(100).optional().nullable(),
    amount: positiveMoneySchema.optional(),
    type: transactionTypeSchema.optional(),
    categoryId: z.uuid('Please select a valid category').optional().nullable(),
    transferAccountId: z.uuid('Please select a valid destination account').optional().nullable(),
    paymentMethod: paymentMethodSchema.optional(),
    accountId: z.uuid('Please select a valid account').optional(),
    transactionDate: isoDateStringSchema.optional(),
    notes: z
      .string()
      .trim()
      .max(500, 'Notes must be 500 characters or fewer')
      .optional()
      .nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one transaction field must be provided',
  });

export const transactionFilterSchema = z.object({
  type: transactionTypeSchema.optional(),
  accountId: z.uuid().optional(),
  categoryId: z.uuid().optional(),
  paymentMethod: paymentMethodSchema.optional(),
  startDate: isoDateStringSchema.optional(),
  endDate: isoDateStringSchema.optional(),
  search: z.string().trim().max(120).optional(),
  merchant: z.string().trim().max(100).optional(),
  minAmount: z.coerce.number().min(0).optional(),
  maxAmount: z.coerce.number().min(0).optional(),
  sortBy: z.enum(['transactionDate', 'amount']).default('transactionDate'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;
export type CreateTransferInput = z.infer<typeof createTransferSchema>;
export type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>;
export type TransactionFilterQuery = z.infer<typeof transactionFilterSchema>;

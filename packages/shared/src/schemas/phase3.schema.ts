import { z } from 'zod';
import { positiveMoneySchema } from './account.schema.js';
import { monthSchema, quarterSchema, yearSchema } from './budget.schema.js';
import { categoryTypeSchema } from './category.schema.js';
import {
  isoDateStringSchema,
  paymentMethodSchema,
  transactionSourceSchema,
  transactionTypeSchema,
} from './transaction.schema.js';

export const monthlyReportQuerySchema = z.object({
  month: monthSchema.optional(),
  year: yearSchema.optional(),
});

export const quarterlyReportQuerySchema = z.object({
  quarter: quarterSchema.optional(),
  year: yearSchema.optional(),
});

export const yearlyReportQuerySchema = z.object({
  year: yearSchema.optional(),
});

export const customReportQuerySchema = z.object({
  startDate: isoDateStringSchema.optional(),
  endDate: isoDateStringSchema.optional(),
  type: transactionTypeSchema.optional(),
  categoryId: z.uuid().optional(),
  accountId: z.uuid().optional(),
});

export const exportReportQuerySchema = z.object({
  periodType: z.enum(['monthly', 'quarterly', 'yearly', 'custom']).default('monthly'),
  month: monthSchema.optional(),
  quarter: quarterSchema.optional(),
  year: yearSchema.optional(),
  startDate: isoDateStringSchema.optional(),
  endDate: isoDateStringSchema.optional(),
  type: transactionTypeSchema.optional(),
  categoryId: z.uuid().optional(),
  accountId: z.uuid().optional(),
});

export const importConfirmRowSchema = z.object({
  transactionDate: isoDateStringSchema,
  title: z.string().trim().min(1).max(120),
  merchant: z.string().trim().max(100).optional().nullable(),
  amount: positiveMoneySchema,
  type: categoryTypeSchema,
  paymentMethod: paymentMethodSchema.default('BANK_TRANSFER'),
  categoryId: z.uuid('Please select a category for each imported row'),
  notes: z.string().trim().max(500).optional().nullable(),
  externalRef: z.string().trim().min(4).max(160),
});

export const importConfirmSchema = z.object({
  accountId: z.uuid('Select target account for import'),
  fileName: z.string().trim().min(1).max(200),
  fileType: z.enum(['CSV', 'XLSX', 'PDF']),
  totalRows: z.number().int().min(1),
  skippedDuplicateCount: z.number().int().min(0).default(0),
  errorCount: z.number().int().min(0).default(0),
  rows: z.array(importConfirmRowSchema).min(1, 'Select at least one transaction to import'),
});

export const recurringFrequencySchema = z.enum([
  'DAILY',
  'WEEKLY',
  'MONTHLY',
  'YEARLY',
]);

export const createRecurringRuleSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(120),
  merchant: z.string().trim().max(100).optional().nullable(),
  amount: positiveMoneySchema,
  type: categoryTypeSchema,
  categoryId: z.uuid('Select category'),
  accountId: z.uuid('Select account'),
  paymentMethod: paymentMethodSchema,
  frequency: recurringFrequencySchema,
  startDate: isoDateStringSchema,
  notes: z.string().trim().max(500).optional().nullable(),
});

export const updateRecurringRuleSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    merchant: z.string().trim().max(100).optional().nullable(),
    amount: positiveMoneySchema.optional(),
    type: categoryTypeSchema.optional(),
    categoryId: z.uuid().optional(),
    accountId: z.uuid().optional(),
    paymentMethod: paymentMethodSchema.optional(),
    frequency: recurringFrequencySchema.optional(),
    nextDueDate: isoDateStringSchema.optional(),
    isPaused: z.boolean().optional(),
    notes: z.string().trim().max(500).optional().nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const updateNotificationPreferencesSchema = z
  .object({
    budget80Enabled: z.boolean().optional(),
    budget100Enabled: z.boolean().optional(),
    budgetExceededEnabled: z.boolean().optional(),
    recurringReminderEnabled: z.boolean().optional(),
    largeTransactionEnabled: z.boolean().optional(),
    largeTransactionThreshold: positiveMoneySchema.optional(),
    monthlyReportEnabled: z.boolean().optional(),
    importCompleteEnabled: z.boolean().optional(),
    duplicateAlertEnabled: z.boolean().optional(),
    upiDetectionEnabled: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one preference to update',
  });

export const restoreBackupSchema = z.object({
  mode: z.enum(['MERGE', 'REPLACE']),
  confirmOverwrite: z.boolean().default(false),
  backup: z.object({
    schemaVersion: z.literal(3),
    exportedAt: isoDateStringSchema,
    timezone: z.string(),
    checksum: z.string().min(8),
    user: z.object({
      name: z.string(),
      email: z.string(),
      currency: z.string(),
    }),
    accounts: z.array(
      z.object({
        id: z.uuid(),
        name: z.string().min(1).max(60),
        type: z.enum(['CASH', 'BANK']),
        balance: z.number().finite(),
        institution: z.string().nullable().optional(),
      }),
    ),
    categories: z.array(
      z.object({
        id: z.uuid(),
        name: z.string().min(1).max(40),
        type: categoryTypeSchema,
        icon: z.string().min(1).max(40),
        color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
        isDefault: z.boolean(),
      }),
    ),
    budgets: z.array(
      z.object({
        id: z.uuid(),
        categoryId: z.uuid().nullable(),
        periodType: z.enum(['MONTHLY', 'QUARTERLY', 'YEARLY']),
        periodKey: z.string().min(4),
        month: z.number().int().min(1).max(12),
        year: z.number().int().min(2000).max(2100),
        amount: positiveMoneySchema,
        rolloverEnabled: z.boolean(),
      }),
    ),
    recurringRules: z.array(
      z.object({
        id: z.uuid(),
        accountId: z.uuid(),
        categoryId: z.uuid(),
        title: z.string().min(1).max(120),
        merchant: z.string().nullable().optional(),
        amount: positiveMoneySchema,
        type: categoryTypeSchema,
        paymentMethod: paymentMethodSchema,
        frequency: recurringFrequencySchema,
        startDate: isoDateStringSchema,
        nextDueDate: isoDateStringSchema,
        lastProcessedDate: isoDateStringSchema.nullable().optional(),
        isPaused: z.boolean(),
        notes: z.string().nullable().optional(),
      }),
    ),
    transactions: z.array(
      z.object({
        id: z.uuid(),
        accountId: z.uuid(),
        transferAccountId: z.uuid().nullable().optional(),
        categoryId: z.uuid().nullable().optional(),
        title: z.string().min(1).max(120),
        merchant: z.string().nullable().optional(),
        amount: positiveMoneySchema,
        type: transactionTypeSchema,
        source: transactionSourceSchema,
        paymentMethod: paymentMethodSchema,
        transactionDate: isoDateStringSchema,
        notes: z.string().nullable().optional(),
        externalRef: z.string().nullable().optional(),
      }),
    ),
  }),
});

export const syncBatchSchema = z.object({
  mutations: z
    .array(
      z.object({
        clientMutationId: z.string().trim().min(4).max(120),
        action: z.literal('CREATE_TRANSACTION'),
        payload: z.object({
          title: z.string().trim().min(1).max(120),
          merchant: z.string().trim().max(100).optional().nullable(),
          amount: positiveMoneySchema,
          type: transactionTypeSchema,
          categoryId: z.uuid().optional().nullable(),
          accountId: z.uuid(),
          transferAccountId: z.uuid().optional().nullable(),
          paymentMethod: paymentMethodSchema,
          transactionDate: isoDateStringSchema,
          notes: z.string().trim().max(500).optional().nullable(),
          source: transactionSourceSchema.default('MANUAL'),
          externalRef: z.string().trim().max(160).optional().nullable(),
        }),
      }),
    )
    .max(100),
});

export type MonthlyReportQuery = z.infer<typeof monthlyReportQuerySchema>;
export type QuarterlyReportQuery = z.infer<typeof quarterlyReportQuerySchema>;
export type YearlyReportQuery = z.infer<typeof yearlyReportQuerySchema>;
export type CustomReportQuery = z.infer<typeof customReportQuerySchema>;
export type ExportReportQuery = z.infer<typeof exportReportQuerySchema>;
export type ImportConfirmInput = z.infer<typeof importConfirmSchema>;
export type CreateRecurringRuleInput = z.infer<typeof createRecurringRuleSchema>;
export type UpdateRecurringRuleInput = z.infer<typeof updateRecurringRuleSchema>;
export type UpdateNotificationPreferencesInput = z.infer<
  typeof updateNotificationPreferencesSchema
>;
export type RestoreBackupInput = z.infer<typeof restoreBackupSchema>;
export type SyncBatchInput = z.infer<typeof syncBatchSchema>;

import { z } from 'zod';
import { hasAtMostTwoDecimals } from '../utils/money.js';

export const accountTypeSchema = z.enum(['CASH', 'BANK']);

export const nonNegativeMoneySchema = z
  .number({ message: 'Amount must be a valid number' })
  .finite('Amount must be finite')
  .min(0, 'Amount cannot be negative')
  .max(999999999999.99, 'Amount exceeds maximum limit')
  .refine(hasAtMostTwoDecimals, 'Amount can have at most 2 decimal places');

export const positiveMoneySchema = z
  .number({ message: 'Amount must be a valid number' })
  .finite('Amount must be finite')
  .positive('Amount must be greater than zero')
  .max(999999999999.99, 'Amount exceeds maximum limit')
  .refine(hasAtMostTwoDecimals, 'Amount can have at most 2 decimal places');

export const createAccountSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Account name is required')
    .max(60, 'Account name must be 60 characters or fewer'),
  type: accountTypeSchema,
  balance: nonNegativeMoneySchema.default(0),
  institution: z
    .string()
    .trim()
    .max(80, 'Institution name must be 80 characters or fewer')
    .optional()
    .nullable(),
});

export const updateAccountSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Account name cannot be empty')
      .max(60, 'Account name must be 60 characters or fewer')
      .optional(),
    type: accountTypeSchema.optional(),
    balance: nonNegativeMoneySchema.optional(),
    institution: z
      .string()
      .trim()
      .max(80, 'Institution name must be 80 characters or fewer')
      .optional()
      .nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one account field must be provided',
  });

export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

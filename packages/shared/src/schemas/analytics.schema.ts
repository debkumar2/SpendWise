import { z } from 'zod';
import { monthSchema, yearSchema } from './budget.schema.js';
import { isoDateStringSchema } from './transaction.schema.js';

export const reportGranularitySchema = z.enum(['day', 'month', 'quarter', 'year']);

export const dashboardQuerySchema = z.object({
  month: monthSchema.optional(),
  year: yearSchema.optional(),
});

export const analyticsQuerySchema = z.object({
  startDate: isoDateStringSchema.optional(),
  endDate: isoDateStringSchema.optional(),
  granularity: z.enum(['day', 'month']).default('month'),
});

export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;
export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;

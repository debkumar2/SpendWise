import type { QueryClient } from '@tanstack/react-query';
import type {
  AnalyticsQuery,
  BudgetPeriodType,
  CategoryType,
  CustomReportQuery,
  TransactionFilterQuery,
} from '@spendwise/shared';

export const queryKeys = {
  me: ['auth', 'me'] as const,
  accounts: ['accounts'] as const,
  account: (id: string) => ['accounts', id] as const,
  categories: (type?: CategoryType) => ['categories', type ?? 'ALL'] as const,
  transactions: (filter?: Partial<TransactionFilterQuery>) =>
    ['transactions', filter ?? {}] as const,
  transaction: (id: string) => ['transactions', 'detail', id] as const,
  budgets: (
    month?: number,
    year?: number,
    periodType: BudgetPeriodType = 'MONTHLY',
    quarter?: number,
  ) =>
    ['budgets', periodType, month ?? 'current', year ?? 'current', quarter ?? 'none'] as const,
  budgetHistory: ['budgets', 'history'] as const,
  dashboard: (month?: number, year?: number) =>
    ['dashboard', month ?? 'current', year ?? 'current'] as const,
  analytics: (query?: Partial<AnalyticsQuery>) => ['analytics', query ?? {}] as const,
  monthlyReport: (month?: number, year?: number) =>
    ['reports', 'monthly', month ?? 'current', year ?? 'current'] as const,
  quarterlyReport: (quarter?: number, year?: number) =>
    ['reports', 'quarterly', quarter ?? 'current', year ?? 'current'] as const,
  yearlyReport: (year?: number) => ['reports', 'yearly', year ?? 'current'] as const,
  customReport: (query?: CustomReportQuery) =>
    ['reports', 'custom', query ?? {}] as const,
  insights: (month?: number, year?: number) =>
    ['insights', month ?? 'current', year ?? 'current'] as const,
  importsHistory: ['imports', 'history'] as const,
  recurring: ['recurring'] as const,
  notificationPrefs: ['notifications', 'preferences'] as const,
  notificationAlerts: ['notifications', 'alerts'] as const,
};

export async function invalidateFinanceQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['accounts'] }),
    queryClient.invalidateQueries({ queryKey: ['transactions'] }),
    queryClient.invalidateQueries({ queryKey: ['budgets'] }),
    queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    queryClient.invalidateQueries({ queryKey: ['analytics'] }),
    queryClient.invalidateQueries({ queryKey: ['reports'] }),
    queryClient.invalidateQueries({ queryKey: ['insights'] }),
    queryClient.invalidateQueries({ queryKey: ['notifications'] }),
    queryClient.invalidateQueries({ queryKey: ['recurring'] }),
    queryClient.invalidateQueries({ queryKey: ['imports'] }),
  ]);
}

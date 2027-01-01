import {
  ACCOUNTS_ROUTE_PREFIX,
  ANALYTICS_ROUTE_PREFIX,
  AUTH_ROUTE_PREFIX,
  BUDGETS_ROUTE_PREFIX,
  CATEGORIES_ROUTE_PREFIX,
  DASHBOARD_ROUTE_PREFIX,
  TRANSACTIONS_ROUTE_PREFIX,
  type AccountDto,
  type AccountsListResponse,
  type AnalyticsOverviewResponse,
  type AnalyticsQuery,
  type AuthResponse,
  type BudgetDto,
  type BudgetHistoryResponse,
  type BudgetPeriodType,
  type BudgetsSummaryResponse,
  type CategoriesListResponse,
  type CategoryDto,
  type CategoryType,
  type CreateAccountInput,
  type CreateCategoryInput,
  type CreateTransactionInput,
  type CreateTransferInput,
  type DashboardSummaryResponse,
  type LoginInput,
  type RegisterInput,
  type TransactionDto,
  type TransactionFilterQuery,
  type TransactionListResponse,
  type UpdateAccountInput,
  type UpdateBudgetInput,
  type UpdateCategoryInput,
  type UpdateTransactionInput,
  type UpsertBudgetInput,
  type UserDto,
} from '@spendwise/shared';
import { apiRequest } from './client';

export function toQueryString(
  params: Record<string, string | number | undefined>,
): string {
  const entries = Object.entries(params).filter(
    ([, value]) => value !== undefined && value !== '',
  );
  if (entries.length === 0) {
    return '';
  }
  const search = entries
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('&');
  return `?${search}`;
}

export const authApi = {
  register: (input: RegisterInput) =>
    apiRequest<AuthResponse>(`${AUTH_ROUTE_PREFIX}/register`, {
      method: 'POST',
      body: input,
      authenticated: false,
    }),
  login: (input: LoginInput) =>
    apiRequest<AuthResponse>(`${AUTH_ROUTE_PREFIX}/login`, {
      method: 'POST',
      body: input,
      authenticated: false,
    }),
  refresh: (refreshToken: string) =>
    apiRequest<AuthResponse>(`${AUTH_ROUTE_PREFIX}/refresh`, {
      method: 'POST',
      body: { refreshToken },
      authenticated: false,
    }),
  me: () => apiRequest<{ user: UserDto }>(`${AUTH_ROUTE_PREFIX}/me`),
  logout: (refreshToken?: string | null) =>
    apiRequest<{ success: boolean }>(`${AUTH_ROUTE_PREFIX}/logout`, {
      method: 'POST',
      body: refreshToken ? { refreshToken } : {},
    }),
  deleteAccount: (password: string) =>
    apiRequest<null>(`${AUTH_ROUTE_PREFIX}/account`, {
      method: 'DELETE',
      body: { password },
    }),
};

export const accountsApi = {
  list: () => apiRequest<AccountsListResponse>(ACCOUNTS_ROUTE_PREFIX),
  getById: (id: string) => apiRequest<{ account: AccountDto }>(`${ACCOUNTS_ROUTE_PREFIX}/${id}`),
  create: (input: CreateAccountInput) =>
    apiRequest<{ account: AccountDto }>(ACCOUNTS_ROUTE_PREFIX, {
      method: 'POST',
      body: input,
    }),
  update: (id: string, input: UpdateAccountInput) =>
    apiRequest<{ account: AccountDto }>(`${ACCOUNTS_ROUTE_PREFIX}/${id}`, {
      method: 'PATCH',
      body: input,
    }),
  remove: (id: string) =>
    apiRequest<null>(`${ACCOUNTS_ROUTE_PREFIX}/${id}`, {
      method: 'DELETE',
    }),
};

export const categoriesApi = {
  list: (type?: CategoryType) =>
    apiRequest<CategoriesListResponse>(
      `${CATEGORIES_ROUTE_PREFIX}${toQueryString({ type })}`,
    ),
  create: (input: CreateCategoryInput) =>
    apiRequest<{ category: CategoryDto }>(CATEGORIES_ROUTE_PREFIX, {
      method: 'POST',
      body: input,
    }),
  update: (id: string, input: UpdateCategoryInput) =>
    apiRequest<{ category: CategoryDto }>(`${CATEGORIES_ROUTE_PREFIX}/${id}`, {
      method: 'PATCH',
      body: input,
    }),
  remove: (id: string) =>
    apiRequest<null>(`${CATEGORIES_ROUTE_PREFIX}/${id}`, {
      method: 'DELETE',
    }),
};

export const transactionsApi = {
  list: (filter: Partial<TransactionFilterQuery> = {}) =>
    apiRequest<TransactionListResponse>(
      `${TRANSACTIONS_ROUTE_PREFIX}${toQueryString({
        type: filter.type,
        accountId: filter.accountId,
        categoryId: filter.categoryId,
        paymentMethod: filter.paymentMethod,
        merchant: filter.merchant,
        minAmount: filter.minAmount,
        maxAmount: filter.maxAmount,
        sortBy: filter.sortBy,
        sortOrder: filter.sortOrder,
        startDate: filter.startDate,
        endDate: filter.endDate,
        search: filter.search,
        page: filter.page,
        limit: filter.limit,
      })}`,
    ),
  getById: (id: string) =>
    apiRequest<{ transaction: TransactionDto }>(`${TRANSACTIONS_ROUTE_PREFIX}/${id}`),
  create: (input: CreateTransactionInput) =>
    apiRequest<{ transaction: TransactionDto }>(TRANSACTIONS_ROUTE_PREFIX, {
      method: 'POST',
      body: input,
    }),
  createTransfer: (input: CreateTransferInput) =>
    apiRequest<{ transaction: TransactionDto }>(`${TRANSACTIONS_ROUTE_PREFIX}/transfer`, {
      method: 'POST',
      body: input,
    }),
  update: (id: string, input: UpdateTransactionInput) =>
    apiRequest<{ transaction: TransactionDto }>(`${TRANSACTIONS_ROUTE_PREFIX}/${id}`, {
      method: 'PATCH',
      body: input,
    }),
  remove: (id: string) =>
    apiRequest<null>(`${TRANSACTIONS_ROUTE_PREFIX}/${id}`, {
      method: 'DELETE',
    }),
};

export const budgetsApi = {
  summary: (
    month?: number,
    year?: number,
    periodType: BudgetPeriodType = 'MONTHLY',
    quarter?: number,
  ) =>
    apiRequest<BudgetsSummaryResponse>(
      `${BUDGETS_ROUTE_PREFIX}${toQueryString({ periodType, month, year, quarter })}`,
    ),
  history: () =>
    apiRequest<BudgetHistoryResponse>(`${BUDGETS_ROUTE_PREFIX}/history`),
  upsert: (input: UpsertBudgetInput) =>
    apiRequest<{ budget: BudgetDto }>(BUDGETS_ROUTE_PREFIX, {
      method: 'POST',
      body: input,
    }),
  update: (id: string, input: UpdateBudgetInput) =>
    apiRequest<{ budget: BudgetDto }>(`${BUDGETS_ROUTE_PREFIX}/${id}`, {
      method: 'PATCH',
      body: input,
    }),
  remove: (id: string) =>
    apiRequest<null>(`${BUDGETS_ROUTE_PREFIX}/${id}`, {
      method: 'DELETE',
    }),
};

export const dashboardApi = {
  summary: (month?: number, year?: number) =>
    apiRequest<DashboardSummaryResponse>(
      `${DASHBOARD_ROUTE_PREFIX}/summary${toQueryString({ month, year })}`,
    ),
};

export const analyticsApi = {
  overview: (query: Partial<AnalyticsQuery> = {}) =>
    apiRequest<AnalyticsOverviewResponse>(
      `${ANALYTICS_ROUTE_PREFIX}/overview${toQueryString({
        startDate: query.startDate,
        endDate: query.endDate,
        granularity: query.granularity,
      })}`,
    ),
};

export type AccountType = 'CASH' | 'BANK';

export type CategoryType = 'INCOME' | 'EXPENSE';

export type TransactionType = 'INCOME' | 'EXPENSE' | 'TRANSFER';

export type TransactionSource =
  | 'MANUAL'
  | 'UPI_NOTIFICATION'
  | 'STATEMENT_IMPORT'
  | 'RECURRING';

export type PaymentMethod = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CARD' | 'OTHER';

export type BudgetAlertLevel = 'OK' | 'APPROACHING' | 'EXCEEDED';

export type BudgetPeriodType = 'MONTHLY' | 'QUARTERLY' | 'YEARLY';

export type RecurringFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export type ReportGranularity = 'day' | 'month' | 'quarter' | 'year';

export interface AccountDto {
  id: string;
  name: string;
  type: AccountType;
  balance: number;
  institution: string | null;
  transactionCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface AccountsListResponse {
  items: AccountDto[];
  totalAvailableBalance: number;
}

export interface CategoryDto {
  id: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CategoriesListResponse {
  items: CategoryDto[];
}

export interface TransactionSummaryAccount {
  id: string;
  name: string;
  type: AccountType;
}

export interface TransactionSummaryCategory {
  id: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
}

export interface TransactionDto {
  id: string;
  title: string;
  merchant: string | null;
  amount: number;
  type: TransactionType;
  source: TransactionSource;
  paymentMethod: PaymentMethod;
  transactionDate: string;
  notes: string | null;
  accountId: string;
  transferAccountId: string | null;
  categoryId: string | null;
  recurringRuleId: string | null;
  importBatchId: string | null;
  externalRef: string | null;
  account: TransactionSummaryAccount;
  transferAccount: TransactionSummaryAccount | null;
  category: TransactionSummaryCategory | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface TransactionListResponse {
  items: TransactionDto[];
  pagination: PaginationMeta;
  summary: {
    totalIncome: number;
    totalExpense: number;
  };
}

export interface BudgetDto {
  id: string;
  categoryId: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  periodType: BudgetPeriodType;
  periodKey: string;
  month: number;
  year: number;
  limitAmount: number;
  rolloverEnabled: boolean;
  rolloverAmount: number;
  effectiveLimitAmount: number;
  spentAmount: number;
  remainingAmount: number;
  utilizationPercent: number;
  alertLevel: BudgetAlertLevel;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetsSummaryResponse {
  periodType: BudgetPeriodType;
  periodKey: string;
  month: number;
  year: number;
  quarter?: number;
  overallBudget: BudgetDto | null;
  categoryBudgets: BudgetDto[];
  totalPeriodExpenses: number;
  totalMonthExpenses: number;
  alerts: BudgetDto[];
}

export interface IncomeExpensePoint {
  label: string;
  periodKey: string;
  income: number;
  expense: number;
}

export interface CategorySpendingPoint {
  categoryId: string;
  categoryName: string;
  color: string;
  icon: string;
  amount: number;
  percentage: number;
}

export interface CounterpartySummaryPoint {
  label: string;
  amount: number;
  count: number;
  percentage: number;
}

export interface DashboardSummaryResponse {
  month: number;
  year: number;
  totalAvailableBalance: number;
  monthlyIncome: number;
  monthlyExpenses: number;
  netSavings: number;
  remainingMonthlyBudget: number | null;
  overallBudget: BudgetDto | null;
  incomeVsExpenseSeries: IncomeExpensePoint[];
  categoryBreakdown: CategorySpendingPoint[];
  incomeSources?: CounterpartySummaryPoint[];
  expenseMerchants?: CounterpartySummaryPoint[];
  recentTransactions: TransactionDto[];
  accountCount: number;
}

export interface MonthlySpendingSummary {
  monthKey: string;
  label: string;
  income: number;
  expense: number;
  net: number;
}

export interface AnalyticsOverviewResponse {
  startDate: string;
  endDate: string;
  granularity: ReportGranularity;
  totals: {
    income: number;
    expense: number;
    net: number;
    savingsRatePercent: number;
    transactionCount: number;
  };
  incomeVsExpenseSeries: IncomeExpensePoint[];
  categorySpending: CategorySpendingPoint[];
  monthlySummary: MonthlySpendingSummary[];
}

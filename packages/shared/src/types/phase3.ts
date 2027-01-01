import type {
  AccountType,
  BudgetDto,
  BudgetPeriodType,
  CategorySpendingPoint,
  CategoryType,
  IncomeExpensePoint,
  MonthlySpendingSummary,
  PaymentMethod,
  RecurringFrequency,
  TransactionDto,
  TransactionSource,
  TransactionType,
} from './finance.js';

export interface DailySpendingPoint {
  date: string;
  label: string;
  income: number;
  expense: number;
}

export interface PeriodComparisonDelta {
  previousIncome: number;
  previousExpenses: number;
  previousSavings: number;
  incomeChangePercent: number | null;
  expenseChangePercent: number | null;
  savingsChangePercent: number | null;
}

export interface MonthlyReportResponse {
  month: number;
  year: number;
  periodLabel: string;
  timezone: string;
  generatedAt: string;
  totals: {
    income: number;
    expenses: number;
    savings: number;
    openingBalance: number;
    closingBalance: number;
    transactionCount: number;
  };
  previousMonthComparison: PeriodComparisonDelta;
  categoryBreakdown: CategorySpendingPoint[];
  dailyTrends: DailySpendingPoint[];
  incomeVsExpenseSeries: IncomeExpensePoint[];
  transactions: TransactionDto[];
}

export interface QuarterlyReportResponse {
  quarter: 1 | 2 | 3 | 4;
  year: number;
  periodLabel: string;
  timezone: string;
  generatedAt: string;
  totals: {
    income: number;
    expenses: number;
    savings: number;
    transactionCount: number;
  };
  previousQuarterComparison: PeriodComparisonDelta;
  monthlyComparison: MonthlySpendingSummary[];
  categoryBreakdown: CategorySpendingPoint[];
  transactions: TransactionDto[];
}

export interface YearlyReportResponse {
  year: number;
  periodLabel: string;
  timezone: string;
  generatedAt: string;
  totals: {
    income: number;
    expenses: number;
    savings: number;
    transactionCount: number;
  };
  previousYearComparison: PeriodComparisonDelta;
  monthlyComparison: MonthlySpendingSummary[];
  highestSpendingMonth: MonthlySpendingSummary | null;
  lowestSpendingMonth: MonthlySpendingSummary | null;
  topSpendingCategories: CategorySpendingPoint[];
}

export interface CustomReportResponse {
  startDate: string;
  endDate: string;
  timezone: string;
  generatedAt: string;
  filters: {
    type?: TransactionType;
    categoryId?: string;
    accountId?: string;
  };
  totals: {
    income: number;
    expenses: number;
    savings: number;
    transactionCount: number;
  };
  categoryBreakdown: CategorySpendingPoint[];
  dailyTrends: DailySpendingPoint[];
  transactions: TransactionDto[];
}

export type InsightSeverity = 'info' | 'positive' | 'warning' | 'alert';

export type InsightCategoryKind =
  | 'SPENDING_TREND'
  | 'CATEGORY_SPIKE'
  | 'TOP_CATEGORY'
  | 'SAVINGS_TREND'
  | 'BUDGET_ALERT'
  | 'ANOMALY'
  | 'INSUFFICIENT_DATA';

export interface FinancialInsightDto {
  id: string;
  kind: InsightCategoryKind;
  severity: InsightSeverity;
  title: string;
  message: string;
  calculationExplanation: string;
  metrics: Record<string, number | string | null>;
}

export interface InsightsResponse {
  month: number;
  year: number;
  timezone: string;
  generatedAt: string;
  hasSufficientHistory: boolean;
  insights: FinancialInsightDto[];
}

export interface BudgetHistoryResponse {
  items: BudgetDto[];
}

export interface ImportPreviewRow {
  rowIndex: number;
  transactionDate: string;
  title: string;
  merchant: string | null;
  amount: number;
  type: CategoryType;
  paymentMethod: PaymentMethod;
  suggestedCategoryId: string | null;
  suggestedCategoryName: string | null;
  isDuplicate: boolean;
  duplicateReason: string | null;
  externalRef: string;
  error: string | null;
}

export interface ImportPreviewResponse {
  fileName: string;
  fileType: 'CSV' | 'XLSX' | 'PDF';
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  errorRows: number;
  rows: ImportPreviewRow[];
}

export interface ImportBatchDto {
  id: string;
  accountId: string;
  accountName: string;
  fileName: string;
  fileType: 'CSV' | 'XLSX' | 'PDF';
  status: 'PREVIEW' | 'COMPLETED' | 'FAILED';
  totalRows: number;
  importedCount: number;
  skippedDuplicateCount: number;
  errorCount: number;
  createdAt: string;
}

export interface ImportConfirmResponse {
  batch: ImportBatchDto;
  importedTransactions: TransactionDto[];
  skippedDuplicates: number;
}

export interface RecurringRuleDto {
  id: string;
  title: string;
  merchant: string | null;
  amount: number;
  type: CategoryType;
  paymentMethod: PaymentMethod;
  frequency: RecurringFrequency;
  startDate: string;
  nextDueDate: string;
  lastProcessedDate: string | null;
  isPaused: boolean;
  notes: string | null;
  accountId: string;
  categoryId: string;
  accountName: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecurringListResponse {
  items: RecurringRuleDto[];
}

export interface NotificationPreferenceDto {
  budget80Enabled: boolean;
  budget100Enabled: boolean;
  budgetExceededEnabled: boolean;
  recurringReminderEnabled: boolean;
  largeTransactionEnabled: boolean;
  largeTransactionThreshold: number;
  monthlyReportEnabled: boolean;
  importCompleteEnabled: boolean;
  duplicateAlertEnabled: boolean;
  upiDetectionEnabled: boolean;
}

export interface NotificationAlertDto {
  id: string;
  eventKey: string;
  type: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsListResponse {
  items: NotificationAlertDto[];
  unreadCount: number;
}

export interface BackupPayload {
  schemaVersion: 3;
  exportedAt: string;
  timezone: string;
  checksum: string;
  user: {
    name: string;
    email: string;
    currency: string;
  };
  accounts: Array<{
    id: string;
    name: string;
    type: AccountType;
    balance: number;
    institution: string | null;
  }>;
  categories: Array<{
    id: string;
    name: string;
    type: CategoryType;
    icon: string;
    color: string;
    isDefault: boolean;
  }>;
  budgets: Array<{
    id: string;
    categoryId: string | null;
    periodType: BudgetPeriodType;
    periodKey: string;
    month: number;
    year: number;
    amount: number;
    rolloverEnabled: boolean;
  }>;
  recurringRules: Array<{
    id: string;
    accountId: string;
    categoryId: string;
    title: string;
    merchant: string | null;
    amount: number;
    type: CategoryType;
    paymentMethod: PaymentMethod;
    frequency: RecurringFrequency;
    startDate: string;
    nextDueDate: string;
    lastProcessedDate: string | null;
    isPaused: boolean;
    notes: string | null;
  }>;
  transactions: Array<{
    id: string;
    accountId: string;
    transferAccountId: string | null;
    categoryId: string | null;
    title: string;
    merchant: string | null;
    amount: number;
    type: TransactionType;
    source: TransactionSource;
    paymentMethod: PaymentMethod;
    transactionDate: string;
    notes: string | null;
    externalRef: string | null;
  }>;
}

export interface RestoreResult {
  mode: 'MERGE' | 'REPLACE';
  accountsRestored: number;
  categoriesRestored: number;
  transactionsRestored: number;
  transactionsSkipped: number;
  budgetsRestored: number;
  recurringRestored: number;
}

export interface SyncMutationItem {
  clientMutationId: string;
  action: 'CREATE_TRANSACTION';
  payload: {
    title: string;
    merchant?: string | null;
    amount: number;
    type: TransactionType;
    categoryId?: string | null;
    accountId: string;
    transferAccountId?: string | null;
    paymentMethod: PaymentMethod;
    transactionDate: string;
    notes?: string | null;
    source?: TransactionSource;
    externalRef?: string | null;
  };
}

export interface SyncBatchItemResult {
  clientMutationId: string;
  status: 'APPLIED' | 'DUPLICATE_SKIPPED' | 'CONFLICT' | 'ERROR';
  transaction?: TransactionDto;
  message?: string;
}

export interface SyncBatchResponse {
  results: SyncBatchItemResult[];
}

export interface UpiParsedDraft {
  id: string;
  appPackage: string;
  appName: string;
  amount: number;
  type: CategoryType;
  merchant: string;
  suggestedCategoryName: string;
  detectedAt: string;
  fingerprintHash: string;
}

export {
  ACCOUNTS_ROUTE_PREFIX,
  ANALYTICS_ROUTE_PREFIX,
  API_V1_PREFIX,
  API_VERSION,
  APP_NAME,
  AUTH_ROUTE_PREFIX,
  BACKUP_ROUTE_PREFIX,
  BUDGETS_ROUTE_PREFIX,
  CATEGORIES_ROUTE_PREFIX,
  CURRENCY_SYMBOL,
  DASHBOARD_ROUTE_PREFIX,
  DEFAULT_CURRENCY,
  DOCS_ROUTE_PREFIX,
  HEALTH_ENDPOINT,
  HEALTH_ROUTE_PATH,
  IMPORTS_ROUTE_PREFIX,
  INSIGHTS_ROUTE_PREFIX,
  NOTIFICATIONS_ROUTE_PREFIX,
  RECURRING_ROUTE_PREFIX,
  REPORTS_ROUTE_PREFIX,
  SYNC_ROUTE_PREFIX,
  TIMEZONE_KOLKATA,
  TRANSACTIONS_ROUTE_PREFIX,
} from './constants/app.js';

export {
  BUDGET_EXCEEDED_THRESHOLD_PERCENT,
  BUDGET_WARNING_THRESHOLD_PERCENT,
  DEFAULT_CATEGORIES,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  INITIAL_MONTHLY_BUDGETS,
} from './constants/defaults.js';
export type {
  DefaultBudgetSeed,
  DefaultCategorySeed,
} from './constants/defaults.js';

export type {
  ApiErrorResponse,
  HealthCheckResponse,
  RuntimeEnvironment,
  ServiceStatus,
} from './types/health.js';

export type {
  AuthResponse,
  AuthTokenPayload,
  UserDto,
} from './types/auth.js';

export type {
  AccountDto,
  AccountsListResponse,
  AccountType,
  AnalyticsOverviewResponse,
  BudgetAlertLevel,
  BudgetDto,
  BudgetPeriodType,
  BudgetsSummaryResponse,
  CategoriesListResponse,
  CategoryDto,
  CategorySpendingPoint,
  CategoryType,
  CounterpartySummaryPoint,
  DashboardSummaryResponse,
  IncomeExpensePoint,
  MonthlySpendingSummary,
  PaginationMeta,
  PaymentMethod,
  RecurringFrequency,
  ReportGranularity,
  TransactionDto,
  TransactionListResponse,
  TransactionSource,
  TransactionSummaryAccount,
  TransactionSummaryCategory,
  TransactionType,
} from './types/finance.js';

export type {
  BackupPayload,
  BudgetHistoryResponse,
  CustomReportResponse,
  DailySpendingPoint,
  FinancialInsightDto,
  ImportBatchDto,
  ImportConfirmResponse,
  ImportPreviewResponse,
  ImportPreviewRow,
  InsightCategoryKind,
  InsightSeverity,
  InsightsResponse,
  MonthlyReportResponse,
  NotificationAlertDto,
  NotificationPreferenceDto,
  NotificationsListResponse,
  PeriodComparisonDelta,
  QuarterlyReportResponse,
  RecurringListResponse,
  RecurringRuleDto,
  RestoreResult,
  SyncBatchItemResult,
  SyncBatchResponse,
  SyncMutationItem,
  UpiParsedDraft,
  YearlyReportResponse,
} from './types/phase3.js';

export {
  addMoney,
  calculateUtilizationPercent,
  formatINR,
  fromPaise,
  getBudgetAlertLevel,
  hasAtMostTwoDecimals,
  roundMoney,
  subtractMoney,
  sumMoney,
  toPaise,
} from './utils/money.js';
export type { FormatInrOptions } from './utils/money.js';

export {
  buildPeriodKey,
  computeNextRecurringDate,
  getDaysInUtcMonth,
  getKolkataMonthRange,
  getKolkataParts,
  getKolkataQuarterRange,
  getKolkataYearRange,
  KOLKATA_OFFSET_MINUTES,
  KOLKATA_OFFSET_MS,
  kolkataLocalToUtc,
  parseKolkataEndDate,
  parseKolkataStartDate,
} from './utils/kolkataDate.js';
export type { KolkataDateParts } from './utils/kolkataDate.js';

export {
  parseUpiNotificationText,
  suggestCategoryForText,
  SUPPORTED_UPI_APPS,
} from './utils/upiParser.js';
export type {
  ParsedUpiNotificationResult,
  SupportedUpiApp,
} from './utils/upiParser.js';

export {
  deleteAccountSchema,
  emailSchema,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
} from './schemas/auth.schema.js';
export type {
  DeleteAccountInput,
  LoginInput,
  RefreshTokenInput,
  RegisterInput,
} from './schemas/auth.schema.js';

export {
  accountTypeSchema,
  createAccountSchema,
  nonNegativeMoneySchema,
  positiveMoneySchema,
  updateAccountSchema,
} from './schemas/account.schema.js';
export type {
  CreateAccountInput,
  UpdateAccountInput,
} from './schemas/account.schema.js';

export {
  categoryQuerySchema,
  categoryTypeSchema,
  createCategorySchema,
  hexColorSchema,
  updateCategorySchema,
} from './schemas/category.schema.js';
export type {
  CreateCategoryInput,
  UpdateCategoryInput,
} from './schemas/category.schema.js';

export {
  createTransactionSchema,
  createTransferSchema,
  isoDateStringSchema,
  paymentMethodSchema,
  transactionFilterSchema,
  transactionSourceSchema,
  transactionTypeSchema,
  updateTransactionSchema,
} from './schemas/transaction.schema.js';
export type {
  CreateTransactionInput,
  CreateTransferInput,
  TransactionFilterQuery,
  UpdateTransactionInput,
} from './schemas/transaction.schema.js';

export {
  budgetPeriodTypeSchema,
  budgetQuerySchema,
  monthSchema,
  quarterSchema,
  updateBudgetSchema,
  upsertBudgetSchema,
  yearSchema,
} from './schemas/budget.schema.js';
export type {
  BudgetQuery,
  UpdateBudgetInput,
  UpsertBudgetInput,
} from './schemas/budget.schema.js';

export {
  analyticsQuerySchema,
  dashboardQuerySchema,
  reportGranularitySchema,
} from './schemas/analytics.schema.js';
export type {
  AnalyticsQuery,
  DashboardQuery,
} from './schemas/analytics.schema.js';

export {
  createRecurringRuleSchema,
  customReportQuerySchema,
  exportReportQuerySchema,
  importConfirmRowSchema,
  importConfirmSchema,
  monthlyReportQuerySchema,
  quarterlyReportQuerySchema,
  recurringFrequencySchema,
  restoreBackupSchema,
  syncBatchSchema,
  updateNotificationPreferencesSchema,
  updateRecurringRuleSchema,
  yearlyReportQuerySchema,
} from './schemas/phase3.schema.js';
export type {
  CreateRecurringRuleInput,
  CustomReportQuery,
  ExportReportQuery,
  ImportConfirmInput,
  MonthlyReportQuery,
  QuarterlyReportQuery,
  RestoreBackupInput,
  SyncBatchInput,
  UpdateNotificationPreferencesInput,
  UpdateRecurringRuleInput,
  YearlyReportQuery,
} from './schemas/phase3.schema.js';

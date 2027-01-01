import type { NavigatorScreenParams } from '@react-navigation/native';
import type {
  BudgetPeriodType,
  CategoryType,
  TransactionSource,
  TransactionType,
} from '@spendwise/shared';

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
};

export type MainTabParamList = {
  DashboardTab: undefined;
  TransactionsTab: undefined;
  BudgetsTab: undefined;
  AccountsTab: undefined;
  AnalyticsTab: undefined;
};

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList>;
  TransactionForm: {
    transactionId?: string;
    initialType?: TransactionType;
    prefillTitle?: string;
    prefillMerchant?: string;
    prefillAmount?: number;
    prefillCategoryName?: string;
    prefillDate?: string;
    prefillSource?: TransactionSource;
    prefillExternalRef?: string;
    upiDraftId?: string;
  };
  TransactionDetail: {
    transactionId: string;
  };
  AccountForm: {
    accountId?: string;
  };
  AccountDetail: {
    accountId: string;
  };
  CategoryManager: undefined;
  BudgetForm: {
    budgetId?: string;
    categoryId?: string | null;
    categoryName?: string | null;
    periodType?: BudgetPeriodType;
    month: number;
    year: number;
    quarter?: number;
    initialAmount?: number;
    initialRollover?: boolean;
  };
  MoreHub: undefined;
  Reports: undefined;
  Insights: undefined;
  UpiReview: undefined;
  StatementImport: undefined;
  RecurringTransactions: undefined;
  RecurringForm: {
    ruleId?: string;
    initialType?: CategoryType;
  };
  NotificationSettings: undefined;
  BackupRestore: undefined;
};

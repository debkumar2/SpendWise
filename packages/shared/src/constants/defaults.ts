import type { CategoryType } from '../types/finance.js';

export interface DefaultCategorySeed {
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
}

export interface DefaultBudgetSeed {
  categoryName: string | null;
  amount: number;
}

export const DEFAULT_EXPENSE_CATEGORIES: readonly DefaultCategorySeed[] = [
  { name: 'Food', type: 'EXPENSE', icon: 'utensils', color: '#D97706' },
  { name: 'Travel', type: 'EXPENSE', icon: 'car', color: '#0284C7' },
  { name: 'Personal', type: 'EXPENSE', icon: 'user', color: '#7C3AED' },
  { name: 'Shopping', type: 'EXPENSE', icon: 'shopping-bag', color: '#DB2777' },
  { name: 'Bills', type: 'EXPENSE', icon: 'receipt', color: '#DC2626' },
  { name: 'Entertainment', type: 'EXPENSE', icon: 'film', color: '#9333EA' },
  { name: 'Health', type: 'EXPENSE', icon: 'heart-pulse', color: '#059669' },
  { name: 'Education', type: 'EXPENSE', icon: 'graduation-cap', color: '#2563EB' },
  { name: 'Others', type: 'EXPENSE', icon: 'layers', color: '#475569' },
];

export const DEFAULT_INCOME_CATEGORIES: readonly DefaultCategorySeed[] = [
  { name: 'Salary', type: 'INCOME', icon: 'briefcase', color: '#0F766E' },
  { name: 'Freelance', type: 'INCOME', icon: 'laptop', color: '#0D9488' },
  { name: 'Business', type: 'INCOME', icon: 'building-2', color: '#15803D' },
  { name: 'Investment', type: 'INCOME', icon: 'trending-up', color: '#2563EB' },
  { name: 'Other Income', type: 'INCOME', icon: 'wallet', color: '#4F46E5' },
];

export const DEFAULT_CATEGORIES: readonly DefaultCategorySeed[] = [
  ...DEFAULT_EXPENSE_CATEGORIES,
  ...DEFAULT_INCOME_CATEGORIES,
];

export const INITIAL_MONTHLY_BUDGETS: readonly DefaultBudgetSeed[] = [
  { categoryName: null, amount: 10000 },
  { categoryName: 'Travel', amount: 2000 },
  { categoryName: 'Personal', amount: 3000 },
  { categoryName: 'Others', amount: 5000 },
];

export const BUDGET_WARNING_THRESHOLD_PERCENT = 80;
export const BUDGET_EXCEEDED_THRESHOLD_PERCENT = 100;

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { Alert } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { budgetsApi, categoriesApi } from '../src/api/endpoints';
import { BudgetFormScreen } from '../src/screens/budgets/BudgetFormScreen';
import { BudgetsScreen } from '../src/screens/budgets/BudgetsScreen';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockSetOptions = jest.fn();

jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AccessibleAfterFirstUnlockThisDeviceOnly',
  },
  setGenericPassword: jest.fn().mockResolvedValue(true),
  getGenericPassword: jest.fn().mockResolvedValue(false),
  resetGenericPassword: jest.fn().mockResolvedValue(true),
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
    setOptions: mockSetOptions,
  }),
}));

jest.mock('lucide-react-native', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === '__esModule') return true;
        return () => ReactLib.createElement(View, null);
      },
    },
  );
});

async function flushUi(ms = 30): Promise<void> {
  await ReactTestRenderer.act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, ms));
    await Promise.resolve();
  });
}

describe('SpendWise overall and category budget modification & deletion', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    jest.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: Infinity },
        mutations: { retry: false, gcTime: Infinity },
      },
    });
  });

  afterEach(() => {
    queryClient.clear();
    jest.restoreAllMocks();
  });

  test('BudgetsScreen shows Edit Limit and Delete button for overall budget and deletes after confirmation', async () => {
    jest.spyOn(budgetsApi, 'summary').mockResolvedValue({
      periodType: 'MONTHLY',
      periodKey: '2027-01',
      month: 1,
      year: 2027,
      overallBudget: {
        id: 'budget-overall-jan',
        categoryId: null,
        categoryName: null,
        categoryIcon: null,
        categoryColor: null,
        periodType: 'MONTHLY',
        periodKey: '2027-01',
        month: 1,
        year: 2027,
        limitAmount: 10000,
        rolloverEnabled: false,
        rolloverAmount: 0,
        effectiveLimitAmount: 10000,
        spentAmount: 0,
        remainingAmount: 10000,
        utilizationPercent: 0,
        alertLevel: 'OK',
        createdAt: '2027-01-01T00:00:00.000Z',
        updatedAt: '2027-01-01T00:00:00.000Z',
      },
      categoryBudgets: [],
      totalPeriodExpenses: 0,
      totalMonthExpenses: 0,
      alerts: [],
    });
    const removeSpy = jest.spyOn(budgetsApi, 'remove').mockResolvedValue(null);
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      const destructive = buttons?.find((b) => b.style === 'destructive');
      destructive?.onPress?.();
    });

    let tree: ReactTestRenderer.ReactTestRenderer | undefined;
    try {
      await ReactTestRenderer.act(async () => {
        tree = ReactTestRenderer.create(
          <QueryClientProvider client={queryClient}>
            <BudgetsScreen />
          </QueryClientProvider>,
        );
      });
      await flushUi();

      const editLink = tree!.root.find(
        (node) => node.children?.includes?.('Edit Limit') === true,
      );
      expect(editLink).toBeDefined();

      const deleteBtn = tree!.root.find(
        (node) =>
          typeof node.props?.accessibilityLabel === 'string' &&
          node.props.accessibilityLabel.startsWith('Delete overall '),
      );

      await ReactTestRenderer.act(async () => {
        deleteBtn.props.onPress();
      });
      await flushUi();

      expect(alertSpy).toHaveBeenCalledTimes(1);
      expect(removeSpy).toHaveBeenCalledWith('budget-overall-jan');
    } finally {
      await ReactTestRenderer.act(async () => {
        tree?.unmount();
      });
      await flushUi();
    }
  });

  test('BudgetFormScreen exposes Delete Budget button in edit mode and deletes on confirm', async () => {
    jest.spyOn(categoriesApi, 'list').mockResolvedValue({ items: [] });
    const removeSpy = jest.spyOn(budgetsApi, 'remove').mockResolvedValue(null);
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      const destructive = buttons?.find((b) => b.style === 'destructive');
      destructive?.onPress?.();
    });

    let tree: ReactTestRenderer.ReactTestRenderer | undefined;
    try {
      await ReactTestRenderer.act(async () => {
        tree = ReactTestRenderer.create(
          <QueryClientProvider client={queryClient}>
            <BudgetFormScreen
              navigation={
                {
                  goBack: mockGoBack,
                  setOptions: mockSetOptions,
                  navigate: mockNavigate,
                } as never
              }
              route={
                {
                  key: 'BudgetForm-1',
                  name: 'BudgetForm',
                  params: {
                    budgetId: 'budget-overall-jan',
                    categoryId: null,
                    categoryName: 'Overall (January 2027)',
                    periodType: 'MONTHLY',
                    month: 1,
                    year: 2027,
                    initialAmount: 10000,
                  },
                } as never
              }
            />
          </QueryClientProvider>,
        );
      });
      await flushUi();

      const deleteBtn = tree!.root.find(
        (node) =>
          node.props?.accessibilityRole === 'button' &&
          node.props?.accessibilityLabel === 'Delete Budget',
      );

      await ReactTestRenderer.act(async () => {
        deleteBtn.props.onPress();
      });
      await flushUi();

      expect(alertSpy).toHaveBeenCalledTimes(1);
      expect(removeSpy).toHaveBeenCalledWith('budget-overall-jan');
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    } finally {
      await ReactTestRenderer.act(async () => {
        tree?.unmount();
      });
      await flushUi();
    }
  });
});

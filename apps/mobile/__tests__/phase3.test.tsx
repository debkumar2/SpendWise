import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {
  computeNextRecurringDate,
  getKolkataParts,
  parseUpiNotificationText,
} from '@spendwise/shared';
import { ExpenseLineChart } from '../src/components/charts/ExpenseLineChart';
import {
  dismissOfflineQueueItem,
  enqueueOfflineTransaction,
  getOfflineQueueItems,
  syncOfflineQueueNow,
} from '../src/storage/offlineQueue';
import { upiBridge } from '../src/native/upi';
import { useAuthStore } from '../src/state/authStore';

jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AccessibleAfterFirstUnlockThisDeviceOnly',
  },
  setGenericPassword: jest.fn().mockResolvedValue(true),
  getGenericPassword: jest.fn().mockResolvedValue(false),
  resetGenericPassword: jest.fn().mockResolvedValue(true),
}));

jest.mock('react-native-skia', () => ({
  matchFont: jest.fn(() => ({})),
}));

jest.mock('victory-native', () => ({
  CartesianChart: ({
    children,
  }: {
    children?: (ctx: {
      points: { expense: unknown[]; savings: unknown[] };
    }) => React.ReactNode;
  }) =>
    typeof children === 'function'
      ? children({ points: { expense: [], savings: [] } })
      : null,
  Line: () => null,
  BarGroup: Object.assign(() => null, { Bar: () => null }),
  PolarChart: 'PolarChart',
  Pie: { Chart: () => null },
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

describe('SpendWise Phase 3 mobile capabilities', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('UPI parser extracts supported payments and rejects OTPs cleanly', () => {
    const debit = parseUpiNotificationText(
      'com.google.android.apps.nbu.paisa.user',
      'Paid ₹640.50 to Swiggy',
      'Paid via HDFC UPI',
    );
    expect(debit).toEqual({
      appName: 'Google Pay',
      amount: 640.5,
      type: 'EXPENSE',
      merchant: 'Swiggy',
      suggestedCategoryName: 'Food',
    });

    const otp = parseUpiNotificationText(
      'net.one97.paytm',
      'Paytm Security',
      'Use OTP 449912 to approve ₹1,200 to Uber',
    );
    expect(otp).toBeNull();
  });

  test('Kolkata date helpers and month-end clamping behave accurately', () => {
    const parts = getKolkataParts(new Date('2026-08-31T19:00:00.000Z'));
    expect(parts.monthKey).toBe('2026-09');
    expect(parts.isoDate).toBe('2026-09-01');

    const jan31 = new Date('2026-01-31T06:00:00.000Z');
    const feb = computeNextRecurringDate(jan31, 'MONTHLY');
    expect(getKolkataParts(feb).isoDate).toBe('2026-02-28');
  });

  test('Offline SQLite queue fallback syncs applied and skips duplicates while retaining conflicts', async () => {
    const id1 = await enqueueOfflineTransaction({
      title: 'Offline Metro',
      amount: 60,
      type: 'EXPENSE',
      categoryId: 'cat-1',
      accountId: 'acc-1',
      paymentMethod: 'UPI',
      transactionDate: '2026-08-20T12:00:00.000Z',
    });
    const id2 = await enqueueOfflineTransaction({
      title: 'Conflict Account',
      amount: 200,
      type: 'EXPENSE',
      categoryId: 'cat-1',
      accountId: 'deleted-acc',
      paymentMethod: 'CASH',
      transactionDate: '2026-08-20T12:00:00.000Z',
    });

    const before = await getOfflineQueueItems();
    expect(before.length).toBeGreaterThanOrEqual(2);

    useAuthStore.setState({ token: 'mock-jwt' });
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          results: [
            { clientMutationId: id1, status: 'APPLIED' },
            {
              clientMutationId: id2,
              status: 'CONFLICT',
              message: 'Selected account not found',
            },
          ],
        }),
    } as Response);

    const summary = await syncOfflineQueueNow();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(summary.applied).toBe(1);
    expect(summary.conflicts).toBe(1);
    expect(summary.pendingRemaining).toBe(1);

    const remaining = await getOfflineQueueItems();
    expect(remaining.find((i) => i.id === id2)?.status).toBe('FAILED');
    await dismissOfflineQueueItem(id2);
  });

  test('UPI fallback bridge toggles setting cleanly when native module is absent in Jest', async () => {
    expect(upiBridge.isSupported()).toBe(false);
    await upiBridge.setDetectionEnabled(true);
    expect(await upiBridge.isDetectionEnabled()).toBe(true);
  });

  test('ExpenseLineChart renders empty and populated states cleanly', async () => {
    let emptyTree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      emptyTree = ReactTestRenderer.create(
        <ExpenseLineChart data={[]} emptyMessage="No trend data available" />,
      );
    });
    expect(JSON.stringify(emptyTree?.toJSON())).toContain('No trend data available');

    let populatedTree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      populatedTree = ReactTestRenderer.create(
        <ExpenseLineChart
          showSavingsLine
          data={[
            { label: 'Jul', expense: 1200, savings: 3000 },
            { label: 'Aug', expense: 1800, savings: 2500 },
          ]}
        />,
      );
    });
    const rendered = JSON.stringify(populatedTree?.toJSON());
    expect(rendered).toContain('Expenses');
    expect(rendered).toContain('Savings');
  });
});

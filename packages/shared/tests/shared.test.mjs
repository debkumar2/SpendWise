import assert from 'node:assert/strict';
import test from 'node:test';
import shared from '../dist/index.js';

test('shared exports Phase 1, 2 & 3 constants and default categories', () => {
  assert.equal(shared.APP_NAME, 'SpendWise');
  assert.equal(shared.API_VERSION, 'v1');
  assert.equal(shared.API_V1_PREFIX, '/api/v1');
  assert.equal(shared.HEALTH_ENDPOINT, '/api/v1/health');
  assert.equal(shared.TIMEZONE_KOLKATA, 'Asia/Kolkata');
  assert.equal(shared.DEFAULT_EXPENSE_CATEGORIES.length, 9);
  assert.equal(shared.DEFAULT_INCOME_CATEGORIES.length, 5);
  assert.equal(shared.INITIAL_MONTHLY_BUDGETS.length, 4);
});

test('money helpers avoid floating-point drift and format INR correctly', () => {
  assert.equal(shared.addMoney(0.1, 0.2), 0.3);
  assert.equal(shared.subtractMoney(1000.5, 250.25), 750.25);
  assert.equal(shared.sumMoney([19.99, 20.01, 100.5]), 140.5);
  assert.equal(shared.hasAtMostTwoDecimals(19.99), true);
  assert.equal(shared.hasAtMostTwoDecimals(19.999), false);
  assert.equal(shared.formatINR(10000, { showDecimals: false }), '₹10,000');
  assert.equal(shared.formatINR(125450.5), '₹1,25,450.50');
  assert.equal(shared.formatINR(-450.25), '-₹450.25');
  assert.equal(shared.getBudgetAlertLevel(7999, 10000), 'OK');
  assert.equal(shared.getBudgetAlertLevel(8000, 10000), 'APPROACHING');
  assert.equal(shared.getBudgetAlertLevel(10000, 10000), 'EXCEEDED');
});

test('Asia/Kolkata date helpers compute exact IST boundaries and month-end recurring dates', () => {
  const { startUtc, endExclusiveUtc, daysInMonth } = shared.getKolkataMonthRange(2026, 12);
  assert.equal(startUtc.toISOString(), '2026-11-30T18:30:00.000Z');
  assert.equal(endExclusiveUtc.toISOString(), '2026-12-31T18:30:00.000Z');
  assert.equal(daysInMonth, 31);

  const q4 = shared.getKolkataQuarterRange(2026, 4);
  assert.deepEqual(q4.months, [10, 11, 12]);
  assert.equal(q4.startUtc.toISOString(), '2026-09-30T18:30:00.000Z');

  // Jan 31 IST + 1 month clamps safely to Feb 28 (non-leap year 2026)
  const jan31Ist = shared.kolkataLocalToUtc(2026, 1, 31, 9, 0, 0);
  const febClamped = shared.computeNextRecurringDate(jan31Ist, 'MONTHLY');
  const febParts = shared.getKolkataParts(febClamped);
  assert.equal(febParts.isoDate, '2026-02-28');
});

test('UPI notification parser extracts payments safely and rejects OTPs', () => {
  const parsedExpense = shared.parseUpiNotificationText(
    'com.google.android.apps.nbu.paisa.user',
    'Paid ₹450.50 to Swiggy',
    'Your UPI transaction is successful',
  );
  assert.ok(parsedExpense);
  assert.equal(parsedExpense.amount, 450.5);
  assert.equal(parsedExpense.type, 'EXPENSE');
  assert.equal(parsedExpense.merchant, 'Swiggy');
  assert.equal(parsedExpense.suggestedCategoryName, 'Food');

  const parsedIncome = shared.parseUpiNotificationText(
    'com.phonepe.app',
    'Received Rs. 2,500 from Rahul Sharma',
    'Credited to your bank account',
  );
  assert.ok(parsedIncome);
  assert.equal(parsedIncome.amount, 2500);
  assert.equal(parsedIncome.type, 'INCOME');
  assert.equal(parsedIncome.merchant, 'Rahul Sharma');

  const gpayPaidYou = shared.parseUpiNotificationText(
    'com.google.android.apps.nbu.paisa.user',
    'Rahul Sharma',
    'Paid you ₹500.00',
  );
  assert.ok(gpayPaidYou);
  assert.equal(gpayPaidYou.amount, 500);
  assert.equal(gpayPaidYou.type, 'INCOME');
  assert.equal(gpayPaidYou.merchant, 'Rahul Sharma');

  const collectIgnored = shared.parseUpiNotificationText(
    'com.google.android.apps.nbu.paisa.user',
    'Amit Kumar',
    'Requested ₹500 from you',
  );
  assert.equal(collectIgnored, null);

  const smsSalary = shared.parseUpiNotificationText(
    'com.google.android.apps.messaging',
    'HDFCBK',
    'Salary of Rs. 20,000.00 credited to HDFC A/c XX1234',
  );
  assert.ok(smsSalary);
  assert.equal(smsSalary.amount, 20000);
  assert.equal(smsSalary.type, 'INCOME');
  assert.equal(smsSalary.merchant, 'Salary');
  assert.equal(smsSalary.suggestedCategoryName, 'Salary');

  const smsDebit = shared.parseUpiNotificationText(
    'com.samsung.android.messaging',
    'HDFCBK',
    'Rs. 450.00 debited from A/c XX1234 to UPI/ZOMATO',
  );
  assert.ok(smsDebit);
  assert.equal(smsDebit.amount, 450);
  assert.equal(smsDebit.type, 'EXPENSE');
  assert.equal(smsDebit.merchant, 'ZOMATO');
  assert.equal(smsDebit.suggestedCategoryName, 'Food');

  const casualSms = shared.parseUpiNotificationText(
    'com.google.android.apps.messaging',
    'Friend',
    'Hey I paid Rs 500 for lunch today',
  );
  assert.equal(casualSms, null);

  const balanceOnlySms = shared.parseUpiNotificationText(
    'com.google.android.apps.messaging',
    'HDFCBK',
    'Available balance in A/c XX1234 is Rs. 20,000.00',
  );
  assert.equal(balanceOnlySms, null);

  const otpRejected = shared.parseUpiNotificationText(
    'com.phonepe.app',
    'Your OTP is 492811',
    'Do not share OTP for Rs. 500 transaction',
  );
  assert.equal(otpRejected, null);
});

test('shared Zod schemas validate transactions, transfers, and precision strictly', () => {
  const txValid = shared.createTransactionSchema.safeParse({
    title: 'Metro Card Topup',
    amount: 250.5,
    type: 'EXPENSE',
    categoryId: '550e8400-e29b-41d4-a716-446655440000',
    paymentMethod: 'UPI',
    accountId: '550e8400-e29b-41d4-a716-446655440001',
    transactionDate: '2026-12-31T08:00:00.000Z',
  });
  assert.equal(txValid.success, true);

  const txBadDecimals = shared.createTransactionSchema.safeParse({
    title: 'Bad decimals',
    amount: 10.123,
    type: 'EXPENSE',
    categoryId: '550e8400-e29b-41d4-a716-446655440000',
    paymentMethod: 'CASH',
    accountId: '550e8400-e29b-41d4-a716-446655440001',
    transactionDate: '2026-12-31',
  });
  assert.equal(txBadDecimals.success, false);

  const transferSameAcc = shared.createTransferSchema.safeParse({
    title: 'Self transfer',
    amount: 500,
    fromAccountId: '550e8400-e29b-41d4-a716-446655440001',
    toAccountId: '550e8400-e29b-41d4-a716-446655440001',
    transactionDate: '2026-12-31',
  });
  assert.equal(transferSameAcc.success, false);
});

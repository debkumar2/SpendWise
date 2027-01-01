import { by, device, element, expect } from 'detox';

describe('SpendWise Android E2E Suite', () => {
  beforeAll(async () => {
    await device.launchApp({ newInstance: true });
  });

  it('displays welcome login screen and registration navigation', async () => {
    await expect(element(by.text('Welcome back'))).toBeVisible();
    await expect(element(by.text('Create an account'))).toBeVisible();
  });

  it('registers a user, creates an account, records a transaction, and opens reports', async () => {
    const email = `e2e-${Date.now()}@spendwise.dev`;

    await element(by.text('Create an account')).tap();
    await element(by.label('Full Name')).typeText('E2E Tester');
    await element(by.label('Email Address')).typeText(email);
    await element(by.label('Password')).typeText('StrongPass123');
    await element(by.text('Create Account')).tap();

    await expect(element(by.text('Total Available Balance'))).toBeVisible();

    await element(by.text('Accounts')).tap();
    await element(by.label('Add Account')).tap();
    await element(by.label('Account Name')).typeText('HDFC Savings');
    await element(by.label('Opening Balance (₹)')).typeText('25000');
    await element(by.text('Create Account')).tap();

    await element(by.text('Home')).tap();
    await element(by.text('Quick Add Expense')).tap();
    await element(by.label('Title')).typeText('Airport Cab');
    await element(by.label('Amount (₹)')).typeText('850');
    await element(by.text('Save Transaction')).tap();

    await element(by.text('Reports')).tap();
    await expect(element(by.text('Monthly'))).toBeVisible();
    await expect(element(by.text('Export PDF'))).toBeVisible();
  });
});

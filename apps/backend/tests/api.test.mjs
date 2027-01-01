import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../dist/app.js';
import { loadEnvConfig } from '../dist/config/env.js';
import { createInMemoryPrisma } from './helpers/inMemoryPrisma.mjs';

async function startTestServer() {
  const { prisma, getRawState } = createInMemoryPrisma();
  const config = loadEnvConfig({
    NODE_ENV: 'test',
    PORT: '4000',
    JWT_SECRET: 'test-jwt-secret-key-at-least-32-chars-long',
  });
  const app = createApp(config, { prisma });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

  return {
    baseUrl,
    getRawState,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

async function apiJson(baseUrl, path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  return { status: res.status, data };
}

test('Authentication flow hashes passwords, seeds defaults, and protects routes', async () => {
  const srv = await startTestServer();
  try {
    const unauth = await apiJson(srv.baseUrl, '/accounts');
    assert.equal(unauth.status, 401);

    const reg = await apiJson(srv.baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        name: 'Debkumar',
        email: 'Deb@Example.com',
        password: 'StrongPassword123',
      },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.user.email, 'deb@example.com');
    assert.ok(reg.data.token);

    // Ensure password is never stored in plaintext
    const storedUser = srv.getRawState().users[0];
    assert.notEqual(storedUser.passwordHash, 'StrongPassword123');
    assert.ok(storedUser.passwordHash.startsWith('$2'));

    // Duplicate email rejected
    const dup = await apiJson(srv.baseUrl, '/auth/register', {
      method: 'POST',
      body: { name: 'Dup', email: 'deb@example.com', password: 'StrongPassword123' },
    });
    assert.equal(dup.status, 409);

    // Wrong password rejected
    const badLogin = await apiJson(srv.baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'deb@example.com', password: 'WrongPassword' },
    });
    assert.equal(badLogin.status, 401);

    // Valid login & /me
    const login = await apiJson(srv.baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'deb@example.com', password: 'StrongPassword123' },
    });
    assert.equal(login.status, 200);
    const me = await apiJson(srv.baseUrl, '/auth/me', { token: login.data.token });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.email, 'deb@example.com');

    // Default categories (9 expense + 5 income) and initial budgets seeded
    const cats = await apiJson(srv.baseUrl, '/categories', { token: reg.data.token });
    assert.equal(cats.status, 200);
    assert.equal(cats.data.items.filter((c) => c.type === 'EXPENSE').length, 9);
    assert.equal(cats.data.items.filter((c) => c.type === 'INCOME').length, 5);

    const budgets = await apiJson(srv.baseUrl, '/budgets', { token: reg.data.token });
    assert.equal(budgets.status, 200);
    assert.equal(budgets.data.overallBudget.limitAmount, 10000);
    assert.equal(budgets.data.categoryBudgets.length, 3);
  } finally {
    await srv.close();
  }
});

test('Accounts, Transactions atomic balance integrity, Budgets, Dashboard, Analytics, and Isolation', async () => {
  const srv = await startTestServer();
  try {
    const userA = await apiJson(srv.baseUrl, '/auth/register', {
      method: 'POST',
      body: { name: 'User A', email: 'a@spendwise.dev', password: 'Password1234' },
    });
    const userB = await apiJson(srv.baseUrl, '/auth/register', {
      method: 'POST',
      body: { name: 'User B', email: 'b@spendwise.dev', password: 'Password1234' },
    });
    const tokenA = userA.data.token;
    const tokenB = userB.data.token;

    // Create Cash & Bank accounts for User A
    const cashRes = await apiJson(srv.baseUrl, '/accounts', {
      method: 'POST',
      token: tokenA,
      body: { name: 'Wallet Cash', type: 'CASH', balance: 2500.5 },
    });
    assert.equal(cashRes.status, 201);
    const bankRes = await apiJson(srv.baseUrl, '/accounts', {
      method: 'POST',
      token: tokenA,
      body: { name: 'HDFC Savings', type: 'BANK', balance: 15000, institution: 'HDFC' },
    });
    assert.equal(bankRes.status, 201);
    const cashId = cashRes.data.account.id;
    const bankId = bankRes.data.account.id;

    // Fetch User A categories
    const catsRes = await apiJson(srv.baseUrl, '/categories', { token: tokenA });
    const travelCat = catsRes.data.items.find((c) => c.name === 'Travel');
    const salaryCat = catsRes.data.items.find((c) => c.name === 'Salary');
    const foodCat = catsRes.data.items.find((c) => c.name === 'Food');

    // Reject category/type mismatch
    const mismatch = await apiJson(srv.baseUrl, '/transactions', {
      method: 'POST',
      token: tokenA,
      body: {
        title: 'Mismatch test',
        amount: 100,
        type: 'EXPENSE',
        categoryId: salaryCat.id,
        paymentMethod: 'UPI',
        accountId: bankId,
        transactionDate: new Date().toISOString(),
      },
    });
    assert.equal(mismatch.status, 400);

    // Add Income (+5000.25 to Bank -> 20000.25)
    const nowIso = new Date().toISOString();
    const incTx = await apiJson(srv.baseUrl, '/transactions', {
      method: 'POST',
      token: tokenA,
      body: {
        title: 'Freelance Bonus',
        amount: 5000.25,
        type: 'INCOME',
        categoryId: salaryCat.id,
        paymentMethod: 'BANK_TRANSFER',
        accountId: bankId,
        transactionDate: nowIso,
      },
    });
    assert.equal(incTx.status, 201);

    // Add Expense (-1650.75 from Travel on Cash -> 2500.50 - 1650.75 = 849.75; Travel 82.5% of 2000 -> APPROACHING)
    const expTx = await apiJson(srv.baseUrl, '/transactions', {
      method: 'POST',
      token: tokenA,
      body: {
        title: 'Flight Ticket',
        amount: 1650.75,
        type: 'EXPENSE',
        categoryId: travelCat.id,
        paymentMethod: 'UPI',
        accountId: cashId,
        transactionDate: nowIso,
        notes: 'Delhi return booking',
      },
    });
    assert.equal(expTx.status, 201);

    // Verify account balances
    const accsAfterCreate = await apiJson(srv.baseUrl, '/accounts', { token: tokenA });
    const cashAfter = accsAfterCreate.data.items.find((a) => a.id === cashId);
    const bankAfter = accsAfterCreate.data.items.find((a) => a.id === bankId);
    assert.equal(cashAfter.balance, 849.75);
    assert.equal(bankAfter.balance, 20000.25);
    assert.equal(accsAfterCreate.data.totalAvailableBalance, 20850);

    // Verify budget utilization & alert
    const budgetCheck1 = await apiJson(srv.baseUrl, '/budgets', { token: tokenA });
    const travelBudget1 = budgetCheck1.data.categoryBudgets.find(
      (b) => b.categoryId === travelCat.id,
    );
    assert.equal(travelBudget1.spentAmount, 1650.75);
    assert.equal(travelBudget1.remainingAmount, 349.25);
    assert.equal(travelBudget1.alertLevel, 'APPROACHING');

    // Edit expense: change amount to 2200 and move from Cash to Bank -> Cash restored to 2500.50, Bank becomes 20000.25 - 2200 = 17800.25
    const editedTx = await apiJson(srv.baseUrl, `/transactions/${expTx.data.transaction.id}`, {
      method: 'PATCH',
      token: tokenA,
      body: { amount: 2200, accountId: bankId },
    });
    assert.equal(editedTx.status, 200);

    const accsAfterEdit = await apiJson(srv.baseUrl, '/accounts', { token: tokenA });
    assert.equal(accsAfterEdit.data.items.find((a) => a.id === cashId).balance, 2500.5);
    assert.equal(accsAfterEdit.data.items.find((a) => a.id === bankId).balance, 17800.25);

    // Budget should now be EXCEEDED (2200 / 2000)
    const budgetCheck2 = await apiJson(srv.baseUrl, '/budgets', { token: tokenA });
    const travelBudget2 = budgetCheck2.data.categoryBudgets.find(
      (b) => b.categoryId === travelCat.id,
    );
    assert.equal(travelBudget2.alertLevel, 'EXCEEDED');
    assert.equal(travelBudget2.remainingAmount, -200);

    // Dashboard summary check
    const dash = await apiJson(srv.baseUrl, '/dashboard/summary', { token: tokenA });
    assert.equal(dash.status, 200);
    assert.equal(dash.data.totalAvailableBalance, 20300.75);
    assert.equal(dash.data.monthlyIncome, 5000.25);
    assert.equal(dash.data.monthlyExpenses, 2200);
    assert.equal(dash.data.netSavings, 2800.25);
    assert.equal(dash.data.remainingMonthlyBudget, 7800);
    assert.equal(dash.data.categoryBreakdown[0].categoryName, 'Travel');
    assert.equal(dash.data.incomeSources[0].label, 'Freelance Bonus');
    assert.equal(dash.data.incomeSources[0].amount, 5000.25);
    assert.equal(dash.data.expenseMerchants[0].label, 'Flight Ticket');
    assert.equal(dash.data.expenseMerchants[0].amount, 2200);

    // Analytics overview check
    const analytics = await apiJson(srv.baseUrl, '/analytics/overview', { token: tokenA });
    assert.equal(analytics.status, 200);
    assert.equal(analytics.data.totals.income, 5000.25);
    assert.equal(analytics.data.totals.expense, 2200);
    assert.equal(analytics.data.totals.net, 2800.25);

    // Filter & search transactions
    const filtered = await apiJson(srv.baseUrl, '/transactions?type=EXPENSE&search=booking', {
      token: tokenA,
    });
    assert.equal(filtered.status, 200);
    assert.equal(filtered.data.items.length, 1);

    // Account deletion blocked while transactions exist
    const blockedDeleteAcc = await apiJson(srv.baseUrl, `/accounts/${bankId}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(blockedDeleteAcc.status, 409);

    // User data isolation: User B cannot read/update/delete User A's account or transaction
    const isoAcc = await apiJson(srv.baseUrl, `/accounts/${bankId}`, { token: tokenB });
    assert.equal(isoAcc.status, 404);
    const isoTx = await apiJson(srv.baseUrl, `/transactions/${expTx.data.transaction.id}`, {
      method: 'DELETE',
      token: tokenB,
    });
    assert.equal(isoTx.status, 404);

    // Concurrent delete protection: two parallel DELETE requests -> only one succeeds (204), other gets 404, balance restored once!
    const [del1, del2] = await Promise.all([
      apiJson(srv.baseUrl, `/transactions/${expTx.data.transaction.id}`, {
        method: 'DELETE',
        token: tokenA,
      }),
      apiJson(srv.baseUrl, `/transactions/${expTx.data.transaction.id}`, {
        method: 'DELETE',
        token: tokenA,
      }),
    ]);
    const statuses = [del1.status, del2.status].sort();
    assert.deepEqual(statuses, [204, 404]);

    const accsAfterDelete = await apiJson(srv.baseUrl, '/accounts', { token: tokenA });
    assert.equal(accsAfterDelete.data.items.find((a) => a.id === bankId).balance, 20000.25);

    // Empty Cash account can now be deleted cleanly
    const delEmptyCash = await apiJson(srv.baseUrl, `/accounts/${cashId}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(delEmptyCash.status, 204);

    // Custom category CRUD
    const newCat = await apiJson(srv.baseUrl, '/categories', {
      method: 'POST',
      token: tokenA,
      body: { name: 'Pets', type: 'EXPENSE', icon: 'heart', color: '#0EA5E9' },
    });
    assert.equal(newCat.status, 201);
    const delCat = await apiJson(srv.baseUrl, `/categories/${newCat.data.category.id}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(delCat.status, 204);

    // Also verify default category in use check doesn't fail on unused foodCat delete vs used salaryCat
    const blockedCat = await apiJson(srv.baseUrl, `/categories/${salaryCat.id}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(blockedCat.status, 409);
    assert.ok(foodCat.id);

    // Budget update & delete
    const updatedTravelBudget = await apiJson(srv.baseUrl, `/budgets/${travelBudget2.id}`, {
      method: 'PATCH',
      token: tokenA,
      body: { amount: 4000 },
    });
    assert.equal(updatedTravelBudget.status, 200);
    assert.equal(updatedTravelBudget.data.budget.limitAmount, 4000);
    const deletedTravelBudget = await apiJson(srv.baseUrl, `/budgets/${travelBudget2.id}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(deletedTravelBudget.status, 204);

    // Edit transaction flipping type INCOME -> EXPENSE on Bank account
    // Bank currently 20000.25 with incTx (+5000.25 INCOME). Flipping incTx to 1000.25 EXPENSE
    // removes +5000.25 and subtracts 1000.25 -> net -6000.50 -> 13999.75
    const flippedTx = await apiJson(srv.baseUrl, `/transactions/${incTx.data.transaction.id}`, {
      method: 'PATCH',
      token: tokenA,
      body: { type: 'EXPENSE', categoryId: foodCat.id, amount: 1000.25 },
    });
    assert.equal(flippedTx.status, 200);
    const accsAfterFlip = await apiJson(srv.baseUrl, '/accounts', { token: tokenA });
    assert.equal(accsAfterFlip.data.items.find((a) => a.id === bankId).balance, 13999.75);

    // Pagination & date range boundaries + invalid range
    const addFood = await apiJson(srv.baseUrl, '/transactions', {
      method: 'POST',
      token: tokenA,
      body: {
        title: 'Dinner',
        amount: 450,
        type: 'EXPENSE',
        categoryId: foodCat.id,
        paymentMethod: 'CARD',
        accountId: bankId,
        transactionDate: nowIso,
      },
    });
    assert.equal(addFood.status, 201);

    const page1 = await apiJson(srv.baseUrl, '/transactions?page=1&limit=1', { token: tokenA });
    assert.equal(page1.status, 200);
    assert.equal(page1.data.items.length, 1);
    assert.equal(page1.data.pagination.totalItems, 2);
    assert.equal(page1.data.pagination.totalPages, 2);
    assert.equal(page1.data.pagination.hasNextPage, true);

    const badDateRange = await apiJson(
      srv.baseUrl,
      '/transactions?startDate=2026-12-31&endDate=2026-12-01',
      { token: tokenA },
    );
    assert.equal(badDateRange.status, 400);

    const dailyAnalytics = await apiJson(srv.baseUrl, '/analytics/overview?granularity=day', {
      token: tokenA,
    });
    assert.equal(dailyAnalytics.status, 200);
    assert.ok(dailyAnalytics.data.incomeVsExpenseSeries.length >= 1);
  } finally {
    await srv.close();
  }
});

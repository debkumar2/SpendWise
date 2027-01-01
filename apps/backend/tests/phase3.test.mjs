import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import request from 'supertest';
import { createApp } from '../dist/app.js';
import { loadEnvConfig } from '../dist/config/env.js';
import { createInMemoryPrisma } from './helpers/inMemoryPrisma.mjs';

function createTestHarness() {
  const { prisma, getRawState } = createInMemoryPrisma();
  const config = loadEnvConfig({
    NODE_ENV: 'test',
    PORT: '4000',
    JWT_SECRET: 'test-jwt-secret-key-at-least-32-chars-long',
    JWT_EXPIRES_IN: '15m',
    JWT_REFRESH_EXPIRES_DAYS: '30',
  });
  const app = createApp(config, { prisma });
  return { app, getRawState };
}

async function buildSampleXlsxBuffer() {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet('Statement');
  sheet.addRow(['Date', 'Narration', 'Debit', 'Credit']);
  sheet.addRow(['2026-08-12', 'Swiggy Dinner Order', 420.5, null]);
  sheet.addRow(['2026-08-13', 'Uber Airport Ride', 680, null]);
  sheet.addRow(['2026-08-14', 'Consulting Payout', null, 3500]);
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

async function buildSamplePdfStatementBuffer() {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.font('Helvetica').fontSize(11);
    doc.text('2026-08-15 Metro Card Recharge DR 250.00');
    doc.text('2026-08-16 Freelance Client CR 1200.00');
    doc.end();
  });
}

test('Phase 3: Auth refresh rotation, reuse detection, and account deletion', async () => {
  const { app, getRawState } = createTestHarness();
  const agent = request(app);

  const reg = await agent.post('/api/v1/auth/register').send({
    name: 'Aarav',
    email: 'aarav@spendwise.dev',
    password: 'StrongPassword123',
  });
  assert.equal(reg.status, 201);
  assert.ok(reg.body.token);
  assert.ok(reg.body.refreshToken);

  // Rotate refresh token
  const rotated = await agent
    .post('/api/v1/auth/refresh')
    .send({ refreshToken: reg.body.refreshToken });
  assert.equal(rotated.status, 200);
  assert.ok(rotated.body.token);
  assert.ok(rotated.body.refreshToken);
  assert.notEqual(rotated.body.refreshToken, reg.body.refreshToken);

  // Reusing old refresh token triggers security revocation
  const reused = await agent
    .post('/api/v1/auth/refresh')
    .send({ refreshToken: reg.body.refreshToken });
  assert.equal(reused.status, 401);
  assert.equal(reused.body.error.code, 'REFRESH_TOKEN_REUSED');

  // Re-login after revocation
  const login = await agent.post('/api/v1/auth/login').send({
    email: 'aarav@spendwise.dev',
    password: 'StrongPassword123',
  });
  assert.equal(login.status, 200);

  // Account deletion rejects wrong password and succeeds on valid password
  const wrongDel = await agent
    .delete('/api/v1/auth/account')
    .set('Authorization', `Bearer ${login.body.token}`)
    .send({ password: 'WrongPassword99' });
  assert.equal(wrongDel.status, 401);

  const okDel = await agent
    .delete('/api/v1/auth/account')
    .set('Authorization', `Bearer ${login.body.token}`)
    .send({ password: 'StrongPassword123' });
  assert.equal(okDel.status, 204);
  assert.equal(getRawState().users.length, 0);
});

test('Phase 3: IST boundaries, Transfers excluded from income/expense, Monthly/Quarterly/Yearly/Custom reports & Exports (PDF + 5-sheet XLSX)', async () => {
  const { app } = createTestHarness();
  const agent = request(app);

  const reg = await agent.post('/api/v1/auth/register').send({
    name: 'Priya',
    email: 'priya@spendwise.dev',
    password: 'StrongPassword123',
  });
  const token = reg.body.token;
  const auth = { Authorization: `Bearer ${token}` };

  const bank = await agent
    .post('/api/v1/accounts')
    .set(auth)
    .send({ name: 'SBI Main', type: 'BANK', balance: 10000 });
  const cash = await agent
    .post('/api/v1/accounts')
    .set(auth)
    .send({ name: 'Cash Wallet', type: 'CASH', balance: 1000 });
  const bankId = bank.body.account.id;
  const cashId = cash.body.account.id;

  const cats = await agent.get('/api/v1/categories').set(auth);
  const salaryCat = cats.body.items.find((c) => c.name === 'Salary');
  const travelCat = cats.body.items.find((c) => c.name === 'Travel');
  const foodCat = cats.body.items.find((c) => c.name === 'Food');

  // Opening balance anchor transaction in July 2026
  await agent.post('/api/v1/transactions').set(auth).send({
    title: 'July Salary',
    amount: 5000,
    type: 'INCOME',
    categoryId: salaryCat.id,
    accountId: bankId,
    paymentMethod: 'BANK_TRANSFER',
    transactionDate: '2026-07-15T10:00:00.000Z',
  });

  // August 2026 transactions
  await agent.post('/api/v1/transactions').set(auth).send({
    title: 'August Salary',
    merchant: 'Acme Corp',
    amount: 20000,
    type: 'INCOME',
    categoryId: salaryCat.id,
    accountId: bankId,
    paymentMethod: 'BANK_TRANSFER',
    transactionDate: '2026-08-05T08:00:00.000Z',
  });
  await agent.post('/api/v1/transactions').set(auth).send({
    title: 'Delhi Flight',
    merchant: 'IndiGo',
    amount: 3200.5,
    type: 'EXPENSE',
    categoryId: travelCat.id,
    accountId: bankId,
    paymentMethod: 'CARD',
    transactionDate: '2026-08-10T10:00:00.000Z',
  });

  // IST boundary test: 2026-08-31T19:00:00Z is 2026-09-01 00:30 IST -> must belong to September, NOT August!
  await agent.post('/api/v1/transactions').set(auth).send({
    title: 'Midnight Biryani',
    merchant: 'Zomato',
    amount: 500,
    type: 'EXPENSE',
    categoryId: foodCat.id,
    accountId: cashId,
    paymentMethod: 'UPI',
    transactionDate: '2026-08-31T19:00:00.000Z',
  });

  // Account-to-account transfer: Bank -> Cash Rs 2000 must adjust balances cleanly and NOT inflate income/expense
  const transferRes = await agent.post('/api/v1/transactions/transfer').set(auth).send({
    title: 'ATM Cash Withdrawal',
    amount: 2000,
    fromAccountId: bankId,
    toAccountId: cashId,
    paymentMethod: 'CASH',
    transactionDate: '2026-08-15T12:00:00.000Z',
  });
  assert.equal(transferRes.status, 201);
  assert.equal(transferRes.body.transaction.type, 'TRANSFER');

  const accs = await agent.get('/api/v1/accounts').set(auth);
  // Bank: 10000 + 5000 + 20000 - 3200.50 - 2000 = 29799.50
  assert.equal(accs.body.items.find((a) => a.id === bankId).balance, 29799.5);
  // Cash: 1000 - 500 + 2000 = 2500
  assert.equal(accs.body.items.find((a) => a.id === cashId).balance, 2500);

  // August Monthly Report: excludes Transfer & excludes Sep 01 00:30 IST transaction
  const augReport = await agent.get('/api/v1/reports/monthly?month=8&year=2026').set(auth);
  assert.equal(augReport.status, 200);
  assert.equal(augReport.body.timezone, 'Asia/Kolkata');
  assert.equal(augReport.body.totals.income, 20000);
  assert.equal(augReport.body.totals.expenses, 3200.5);
  assert.equal(augReport.body.totals.savings, 16799.5);
  // Current total across accounts (32299.50) - future post-Aug delta (-500 Sep) = 32799.50 closing; opening = 32799.50 - 16799.50 = 16000 (initial 11000 + July 5000)
  assert.equal(augReport.body.totals.openingBalance, 16000);
  assert.equal(augReport.body.totals.closingBalance, 32799.5);

  // Q3 Report (Jul-Sep 2026): income = 5000 + 20000 = 25000, expenses = 3200.50 + 500 = 3700.50
  const q3Report = await agent.get('/api/v1/reports/quarterly?quarter=3&year=2026').set(auth);
  assert.equal(q3Report.status, 200);
  assert.equal(q3Report.body.quarter, 3);
  assert.equal(q3Report.body.totals.income, 25000);
  assert.equal(q3Report.body.totals.expenses, 3700.5);
  assert.equal(q3Report.body.monthlyComparison.length, 3);

  // Yearly Report
  const yearReport = await agent.get('/api/v1/reports/yearly?year=2026').set(auth);
  assert.equal(yearReport.status, 200);
  assert.equal(yearReport.body.totals.income, 25000);
  assert.equal(yearReport.body.totals.expenses, 3700.5);
  assert.equal(yearReport.body.highestSpendingMonth.monthKey, '2026-08');

  // Custom Report filtered by category = Food
  const customFood = await agent
    .get(`/api/v1/reports/custom?startDate=2026-08-01&endDate=2026-09-02&categoryId=${foodCat.id}`)
    .set(auth);
  assert.equal(customFood.status, 200);
  assert.equal(customFood.body.totals.expenses, 500);
  assert.equal(customFood.body.transactions.length, 1);

  // Advanced Transaction search/filter/sort (excludes nothing unless filtered; verify merchant + minAmount + sort)
  const searchRes = await agent
    .get('/api/v1/transactions?search=Zomato&minAmount=400&sortBy=amount&sortOrder=asc')
    .set(auth);
  assert.equal(searchRes.status, 200);
  assert.equal(searchRes.body.items.length, 1);
  assert.equal(searchRes.body.items[0].merchant, 'Zomato');

  // PDF Export check
  const pdfRes = await agent
    .get('/api/v1/reports/export/pdf?periodType=monthly&month=8&year=2026')
    .set(auth);
  assert.equal(pdfRes.status, 200);
  assert.match(pdfRes.headers['content-type'], /application\/pdf/);
  assert.equal(Buffer.from(pdfRes.body).subarray(0, 5).toString('ascii'), '%PDF-');

  // 5-sheet Excel Export check
  const xlsxRes = await agent
    .get('/api/v1/reports/export/xlsx?periodType=quarterly&quarter=3&year=2026')
    .set(auth)
    .buffer(true)
    .parse((res, cb) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
  assert.equal(xlsxRes.status, 200);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(xlsxRes.body);
  assert.deepEqual(
    workbook.worksheets.map((w) => w.name),
    [
      'Financial Summary',
      'Transactions',
      'Category Breakdown',
      'Monthly Analysis',
      'Budget Summary',
    ],
  );
  assert.ok(workbook.getWorksheet('Transactions').rowCount >= 4);

  // OpenAPI spec & Swagger UI endpoint check
  const specRes = await agent.get('/api/v1/openapi.json');
  assert.equal(specRes.status, 200);
  assert.equal(specRes.body.openapi, '3.0.3');
});

test('Phase 3: Advanced Budgets (Rollover, Quarterly/Yearly), Deduplicated Threshold Alerts, and Insights', async () => {
  const { app } = createTestHarness();
  const agent = request(app);

  const reg = await agent.post('/api/v1/auth/register').send({
    name: 'Kiran',
    email: 'kiran@spendwise.dev',
    password: 'StrongPassword123',
  });
  const auth = { Authorization: `Bearer ${reg.body.token}` };

  const bank = await agent
    .post('/api/v1/accounts')
    .set(auth)
    .send({ name: 'ICICI', type: 'BANK', balance: 50000 });
  const bankId = bank.body.account.id;
  const cats = await agent.get('/api/v1/categories').set(auth);
  const travelCat = cats.body.items.find((c) => c.name === 'Travel');
  const personalCat = cats.body.items.find((c) => c.name === 'Personal');
  const foodCat = cats.body.items.find((c) => c.name === 'Food');

  // Seed July Travel budget = 2000 with spend = 1200 -> 800 rollover
  await agent.post('/api/v1/budgets').set(auth).send({
    categoryId: travelCat.id,
    periodType: 'MONTHLY',
    month: 7,
    year: 2026,
    amount: 2000,
    rolloverEnabled: false,
  });
  await agent.post('/api/v1/transactions').set(auth).send({
    title: 'July Cab',
    amount: 1200,
    type: 'EXPENSE',
    categoryId: travelCat.id,
    accountId: bankId,
    paymentMethod: 'UPI',
    transactionDate: '2026-07-10T10:00:00.000Z',
  });

  // August Travel budget = 2000 with rolloverEnabled = true -> effectiveLimit = 2800
  await agent.post('/api/v1/budgets').set(auth).send({
    categoryId: travelCat.id,
    periodType: 'MONTHLY',
    month: 8,
    year: 2026,
    amount: 2000,
    rolloverEnabled: true,
  });
  await agent.post('/api/v1/budgets').set(auth).send({
    categoryId: null,
    periodType: 'MONTHLY',
    month: 8,
    year: 2026,
    amount: 10000,
  });

  // Quarterly budget check
  const qBudget = await agent.post('/api/v1/budgets').set(auth).send({
    categoryId: null,
    periodType: 'QUARTERLY',
    quarter: 3,
    year: 2026,
    amount: 25000,
  });
  assert.equal(qBudget.status, 201);
  assert.equal(qBudget.body.budget.periodKey, '2026-Q3');

  // Spend 2400 on Travel in August (85.7% of 2800 -> APPROACHING; triggers 80% alert!)
  await agent.post('/api/v1/transactions').set(auth).send({
    title: 'Aug Train Pass',
    amount: 2400,
    type: 'EXPENSE',
    categoryId: travelCat.id,
    accountId: bankId,
    paymentMethod: 'UPI',
    transactionDate: '2026-08-05T10:00:00.000Z',
  });

  // Spend another 5500 on Personal (exceeds overall/large tx threshold 5000, never blocked!)
  const largeTx = await agent.post('/api/v1/transactions').set(auth).send({
    title: 'Luxury Spa & Shopping',
    amount: 5500,
    type: 'EXPENSE',
    categoryId: personalCat.id,
    accountId: bankId,
    paymentMethod: 'CARD',
    transactionDate: '2026-08-09T10:00:00.000Z',
  });
  assert.equal(largeTx.status, 201);

  // Spend another 300 on Food twice -> still shouldn't duplicate Travel 80% or Overall 80% alert!
  await agent.post('/api/v1/transactions').set(auth).send({
    title: 'Snacks 1',
    amount: 300,
    type: 'EXPENSE',
    categoryId: foodCat.id,
    accountId: bankId,
    paymentMethod: 'UPI',
    transactionDate: '2026-08-12T10:00:00.000Z',
  });

  const augBudgetSummary = await agent
    .get('/api/v1/budgets?periodType=MONTHLY&month=8&year=2026')
    .set(auth);
  const augTravel = augBudgetSummary.body.categoryBudgets.find(
    (b) => b.categoryId === travelCat.id,
  );
  assert.equal(augTravel.rolloverAmount, 800);
  assert.equal(augTravel.effectiveLimitAmount, 2800);
  assert.equal(augTravel.alertLevel, 'APPROACHING');

  const history = await agent.get('/api/v1/budgets/history').set(auth);
  assert.equal(history.status, 200);
  assert.ok(history.body.items.length >= 4);

  // Notification alerts deduplication check
  const alertsRes = await agent.get('/api/v1/notifications/alerts').set(auth);
  assert.equal(alertsRes.status, 200);
  const travel80Alerts = alertsRes.body.items.filter((a) =>
    a.eventKey.endsWith(':80') && a.title.includes('Travel'),
  );
  assert.equal(travel80Alerts.length, 1);
  assert.ok(alertsRes.body.items.some((a) => a.type === 'LARGE_TRANSACTION'));

  const markRead = await agent
    .post(`/api/v1/notifications/alerts/${alertsRes.body.items[0].id}/read`)
    .set(auth);
  assert.equal(markRead.status, 200);
  assert.ok(markRead.body.readAt);

  // Deterministic Insights check
  const insightsRes = await agent
    .get('/api/v1/insights?month=8&year=2026')
    .set(auth);
  assert.equal(insightsRes.status, 200);
  assert.equal(insightsRes.body.hasSufficientHistory, true);
  assert.ok(insightsRes.body.insights.some((i) => i.kind === 'SPENDING_TREND'));
  assert.ok(
    insightsRes.body.insights.some(
      (i) => i.kind === 'CATEGORY_SPIKE' && i.title.includes('Travel'),
    ),
  );
  assert.ok(insightsRes.body.insights.every((i) => i.calculationExplanation.length > 5));

  // Empty month insufficient data handling
  const emptyInsights = await agent.get('/api/v1/insights?month=1&year=2025').set(auth);
  assert.equal(emptyInsights.body.hasSufficientHistory, false);
  assert.equal(emptyInsights.body.insights[0].kind, 'INSUFFICIENT_DATA');
});

test('Phase 3: Statement Imports (CSV/XLSX/PDF), Recurring Scheduler Idempotency, Backup/Restore, Sync & Isolation', async () => {
  const { app } = createTestHarness();
  const agent = request(app);

  const userA = await agent.post('/api/v1/auth/register').send({
    name: 'Dev User',
    email: 'dev@spendwise.dev',
    password: 'StrongPassword123',
  });
  const userB = await agent.post('/api/v1/auth/register').send({
    name: 'Other User',
    email: 'other@spendwise.dev',
    password: 'StrongPassword123',
  });
  const authA = { Authorization: `Bearer ${userA.body.token}` };
  const authB = { Authorization: `Bearer ${userB.body.token}` };

  const accRes = await agent
    .post('/api/v1/accounts')
    .set(authA)
    .send({ name: 'HDFC', type: 'BANK', balance: 10000 });
  const accountId = accRes.body.account.id;
  const cats = await agent.get('/api/v1/categories').set(authA);
  const foodCat = cats.body.items.find((c) => c.name === 'Food');
  const billsCat = cats.body.items.find((c) => c.name === 'Bills');
  const salaryCat = cats.body.items.find((c) => c.name === 'Salary');

  // 1. CSV Import Preview + Confirm + Re-preview Duplicate Detection
  const csvContent =
    'Transaction Date,Description,Debit,Credit\n2026-08-02,Zomato Order,350,0\n2026-08-03,Monthly Salary,0,25000\n';
  const csvPreview = await agent
    .post('/api/v1/imports/preview')
    .set(authA)
    .field('accountId', accountId)
    .attach('file', Buffer.from(csvContent, 'utf8'), 'statement.csv');
  assert.equal(csvPreview.status, 200);
  assert.equal(csvPreview.body.totalRows, 2);
  assert.equal(csvPreview.body.rows[0].suggestedCategoryName, 'Food');
  assert.equal(csvPreview.body.rows[1].suggestedCategoryName, 'Salary');

  const confirmCsv = await agent
    .post('/api/v1/imports/confirm')
    .set(authA)
    .send({
      accountId,
      fileName: csvPreview.body.fileName,
      fileType: 'CSV',
      totalRows: csvPreview.body.totalRows,
      skippedDuplicateCount: 0,
      errorCount: 0,
      rows: csvPreview.body.rows.map((r) => ({
        transactionDate: r.transactionDate,
        title: r.title,
        merchant: r.merchant,
        amount: r.amount,
        type: r.type,
        paymentMethod: r.paymentMethod,
        categoryId: r.suggestedCategoryId,
        externalRef: r.externalRef,
      })),
    });
  assert.equal(confirmCsv.status, 201);
  assert.equal(confirmCsv.body.batch.importedCount, 2);

  // Re-previewing same CSV detects 2 duplicates
  const csvRePreview = await agent
    .post('/api/v1/imports/preview')
    .set(authA)
    .field('accountId', accountId)
    .attach('file', Buffer.from(csvContent, 'utf8'), 'statement.csv');
  assert.equal(csvRePreview.status, 200);
  assert.equal(csvRePreview.body.duplicateRows, 2);

  // XLSX & PDF Statement Preview check
  const xlsxBuf = await buildSampleXlsxBuffer();
  const xlsxPreview = await agent
    .post('/api/v1/imports/preview')
    .set(authA)
    .attach('file', xlsxBuf, 'aug.xlsx');
  assert.equal(xlsxPreview.status, 200);
  assert.equal(xlsxPreview.body.totalRows, 3);

  const pdfBuf = await buildSamplePdfStatementBuffer();
  const pdfPreview = await agent
    .post('/api/v1/imports/preview')
    .set(authA)
    .attach('file', pdfBuf, 'aug.pdf');
  assert.equal(pdfPreview.status, 200);
  assert.equal(pdfPreview.body.totalRows, 2);

  const importHist = await agent.get('/api/v1/imports/history').set(authA);
  assert.equal(importHist.status, 200);
  assert.equal(importHist.body.items.length, 1);

  // 2. Recurring Transaction CRUD + Idempotent Processing + Pause/Resume
  const recCreate = await agent
    .post('/api/v1/recurring')
    .set(authA)
    .send({
      title: 'Broadband Bill',
      merchant: 'JioFiber',
      amount: 999,
      type: 'EXPENSE',
      categoryId: billsCat.id,
      accountId,
      paymentMethod: 'UPI',
      frequency: 'MONTHLY',
      startDate: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    });
  assert.equal(recCreate.status, 201);
  const ruleId = recCreate.body.rule.id;

  const proc1 = await agent.post('/api/v1/recurring/process-due').set(authA);
  assert.equal(proc1.status, 200);
  assert.equal(proc1.body.processedCount, 1);

  // Second run in same day is idempotent (0 new tx)
  const proc2 = await agent.post('/api/v1/recurring/process-due').set(authA);
  assert.equal(proc2.status, 200);
  assert.equal(proc2.body.processedCount, 0);

  const pauseRes = await agent.post(`/api/v1/recurring/${ruleId}/pause`).set(authA);
  assert.equal(pauseRes.body.rule.isPaused, true);
  const resumeRes = await agent.post(`/api/v1/recurring/${ruleId}/resume`).set(authA);
  assert.equal(resumeRes.body.rule.isPaused, false);

  // Check current balance: 10000 - 350 + 25000 - 999 = 33651
  const accCheck1 = await agent.get('/api/v1/accounts').set(authA);
  assert.equal(accCheck1.body.totalAvailableBalance, 33651);

  // 3. Offline Sync Batch + Idempotency + Conflict Handling
  const syncRes = await agent
    .post('/api/v1/sync/batch')
    .set(authA)
    .send({
      mutations: [
        {
          clientMutationId: 'mut-offline-1001',
          action: 'CREATE_TRANSACTION',
          payload: {
            title: 'Offline Auto Rickshaw',
            amount: 120,
            type: 'EXPENSE',
            categoryId: foodCat.id,
            accountId,
            paymentMethod: 'CASH',
            transactionDate: '2026-08-20T09:00:00.000Z',
          },
        },
        {
          clientMutationId: 'mut-offline-missing-acc',
          action: 'CREATE_TRANSACTION',
          payload: {
            title: 'Stale Account Tx',
            amount: 50,
            type: 'EXPENSE',
            categoryId: foodCat.id,
            accountId: '00000000-0000-4000-8000-000000000000',
            paymentMethod: 'CASH',
            transactionDate: '2026-08-20T09:00:00.000Z',
          },
        },
      ],
    });
  assert.equal(syncRes.status, 200);
  assert.equal(syncRes.body.results[0].status, 'APPLIED');
  assert.equal(syncRes.body.results[1].status, 'CONFLICT');

  // Replaying same clientMutationId skips safely
  const syncReplay = await agent
    .post('/api/v1/sync/batch')
    .set(authA)
    .send({
      mutations: [
        {
          clientMutationId: 'mut-offline-1001',
          action: 'CREATE_TRANSACTION',
          payload: {
            title: 'Offline Auto Rickshaw',
            amount: 120,
            type: 'EXPENSE',
            categoryId: foodCat.id,
            accountId,
            paymentMethod: 'CASH',
            transactionDate: '2026-08-20T09:00:00.000Z',
          },
        },
      ],
    });
  assert.equal(syncReplay.body.results[0].status, 'DUPLICATE_SKIPPED');

  // 4. Backup Export, Tamper Detection, Confirmation Enforcement & Restore
  const backupRes = await agent.get('/api/v1/backup/export').set(authA);
  assert.equal(backupRes.status, 200);
  assert.equal(backupRes.body.schemaVersion, 3);
  assert.equal(backupRes.body.transactions.length, 4);

  // Tampered checksum rejected
  const badBackup = {
    ...backupRes.body,
    checksum: '0000000000000000',
  };
  const badRestore = await agent
    .post('/api/v1/backup/restore')
    .set(authA)
    .send({ mode: 'MERGE', confirmOverwrite: false, backup: badBackup });
  assert.equal(badRestore.status, 400);
  assert.equal(badRestore.body.error.code, 'INVALID_BACKUP_CHECKSUM');

  // REPLACE without confirmOverwrite blocked
  const unconfirmedReplace = await agent
    .post('/api/v1/backup/restore')
    .set(authA)
    .send({ mode: 'REPLACE', confirmOverwrite: false, backup: backupRes.body });
  assert.equal(unconfirmedReplace.status, 400);

  // Delete one transaction (350 expense -> balance goes up by 350), then MERGE restore puts it back!
  const txToDelete = backupRes.body.transactions.find((t) => t.title === 'Zomato Order');
  await agent.delete(`/api/v1/transactions/${txToDelete.id}`).set(authA);
  const accBeforeMerge = await agent.get('/api/v1/accounts').set(authA);
  assert.equal(accBeforeMerge.body.totalAvailableBalance, 33651 - 120 + 350);

  const mergeRestore = await agent
    .post('/api/v1/backup/restore')
    .set(authA)
    .send({ mode: 'MERGE', confirmOverwrite: false, backup: backupRes.body });
  assert.equal(mergeRestore.status, 200);
  assert.equal(mergeRestore.body.transactionsRestored, 1);
  assert.equal(mergeRestore.body.transactionsSkipped, 3);

  const accAfterMerge = await agent.get('/api/v1/accounts').set(authA);
  assert.equal(accAfterMerge.body.totalAvailableBalance, 33651 - 120);

  // Multi-user isolation: User B gets empty recurring/import/alerts & cannot pause User A rule
  const bRec = await agent.get('/api/v1/recurring').set(authB);
  assert.equal(bRec.body.items.length, 0);
  const bPauseA = await agent.post(`/api/v1/recurring/${ruleId}/pause`).set(authB);
  assert.equal(bPauseA.status, 404);
  assert.ok(salaryCat.id);
});

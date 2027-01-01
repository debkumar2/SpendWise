import {
  ACCOUNTS_ROUTE_PREFIX,
  ANALYTICS_ROUTE_PREFIX,
  AUTH_ROUTE_PREFIX,
  BACKUP_ROUTE_PREFIX,
  BUDGETS_ROUTE_PREFIX,
  CATEGORIES_ROUTE_PREFIX,
  DASHBOARD_ROUTE_PREFIX,
  DOCS_ROUTE_PREFIX,
  HEALTH_ROUTE_PATH,
  IMPORTS_ROUTE_PREFIX,
  INSIGHTS_ROUTE_PREFIX,
  NOTIFICATIONS_ROUTE_PREFIX,
  RECURRING_ROUTE_PREFIX,
  REPORTS_ROUTE_PREFIX,
  SYNC_ROUTE_PREFIX,
  TRANSACTIONS_ROUTE_PREFIX,
} from '@spendwise/shared';
import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import type { AppConfig } from '../config/env.js';
import type { SpendWisePrismaClient } from '../db/prisma.js';
import { openApiSpec } from '../docs/openapi.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import { AccountsService } from '../modules/accounts/accounts.service.js';
import { createAccountsRouter } from '../modules/accounts/accounts.route.js';
import { AnalyticsService } from '../modules/analytics/analytics.service.js';
import { createAnalyticsRouter } from '../modules/analytics/analytics.route.js';
import { createDashboardRouter } from '../modules/analytics/dashboard.route.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { createAuthRouter } from '../modules/auth/auth.route.js';
import { BackupService } from '../modules/backup/backup.service.js';
import { createBackupRouter } from '../modules/backup/backup.route.js';
import { BudgetsService } from '../modules/budgets/budgets.service.js';
import { createBudgetsRouter } from '../modules/budgets/budgets.route.js';
import { CategoriesService } from '../modules/categories/categories.service.js';
import { createCategoriesRouter } from '../modules/categories/categories.route.js';
import { ImportsService } from '../modules/imports/imports.service.js';
import { createImportsRouter } from '../modules/imports/imports.route.js';
import { InsightsService } from '../modules/insights/insights.service.js';
import { createInsightsRouter } from '../modules/insights/insights.route.js';
import { NotificationsService } from '../modules/notifications/notifications.service.js';
import { createNotificationsRouter } from '../modules/notifications/notifications.route.js';
import { RecurringService } from '../modules/recurring/recurring.service.js';
import { createRecurringRouter } from '../modules/recurring/recurring.route.js';
import { ReportsService } from '../modules/reports/reports.service.js';
import { createReportsRouter } from '../modules/reports/reports.route.js';
import { SyncService } from '../modules/sync/sync.service.js';
import { createSyncRouter } from '../modules/sync/sync.route.js';
import { TransactionsService } from '../modules/transactions/transactions.service.js';
import { createTransactionsRouter } from '../modules/transactions/transactions.route.js';
import { createHealthRouter } from './health.route.js';

export function createApiV1Router(
  config: AppConfig,
  prisma?: SpendWisePrismaClient,
): Router {
  const router = Router();

  router.use(HEALTH_ROUTE_PATH, createHealthRouter(config));
  router.get('/openapi.json', (_req, res) => {
    res.status(200).json(openApiSpec);
  });
  router.use(DOCS_ROUTE_PREFIX, swaggerUi.serve, swaggerUi.setup(openApiSpec));

  if (prisma) {
    const requireAuth = createAuthMiddleware(config);
    const authService = new AuthService(prisma, config);
    const accountsService = new AccountsService(prisma);
    const categoriesService = new CategoriesService(prisma);
    const transactionsService = new TransactionsService(prisma);
    const budgetsService = new BudgetsService(prisma);
    const notificationsService = new NotificationsService(prisma, budgetsService);
    transactionsService.setPostCreateHook(notificationsService);

    const analyticsService = new AnalyticsService(prisma, budgetsService);
    const reportsService = new ReportsService(prisma);
    const insightsService = new InsightsService(
      prisma,
      reportsService,
      budgetsService,
    );
    const importsService = new ImportsService(prisma, notificationsService);
    const recurringService = new RecurringService(prisma, notificationsService);
    const backupService = new BackupService(prisma);
    const syncService = new SyncService(prisma, transactionsService);

    router.use(AUTH_ROUTE_PREFIX, createAuthRouter(authService, requireAuth));
    router.use(ACCOUNTS_ROUTE_PREFIX, createAccountsRouter(accountsService, requireAuth));
    router.use(
      CATEGORIES_ROUTE_PREFIX,
      createCategoriesRouter(categoriesService, requireAuth),
    );
    router.use(
      TRANSACTIONS_ROUTE_PREFIX,
      createTransactionsRouter(transactionsService, requireAuth),
    );
    router.use(BUDGETS_ROUTE_PREFIX, createBudgetsRouter(budgetsService, requireAuth));
    router.use(
      DASHBOARD_ROUTE_PREFIX,
      createDashboardRouter(analyticsService, requireAuth),
    );
    router.use(
      ANALYTICS_ROUTE_PREFIX,
      createAnalyticsRouter(analyticsService, requireAuth),
    );
    router.use(
      REPORTS_ROUTE_PREFIX,
      createReportsRouter(reportsService, budgetsService, authService, requireAuth),
    );
    router.use(
      INSIGHTS_ROUTE_PREFIX,
      createInsightsRouter(insightsService, requireAuth),
    );
    router.use(
      IMPORTS_ROUTE_PREFIX,
      createImportsRouter(importsService, requireAuth),
    );
    router.use(
      RECURRING_ROUTE_PREFIX,
      createRecurringRouter(recurringService, requireAuth),
    );
    router.use(
      NOTIFICATIONS_ROUTE_PREFIX,
      createNotificationsRouter(notificationsService, requireAuth),
    );
    router.use(BACKUP_ROUTE_PREFIX, createBackupRouter(backupService, requireAuth));
    router.use(SYNC_ROUTE_PREFIX, createSyncRouter(syncService, requireAuth));
  }

  return router;
}

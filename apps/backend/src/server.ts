import { API_V1_PREFIX, HEALTH_ENDPOINT } from '@spendwise/shared';
import { createApp } from './app.js';
import { loadDotEnvFiles, loadEnvConfig } from './config/env.js';
import { createDatabaseConnection } from './db/prisma.js';
import { BudgetsService } from './modules/budgets/budgets.service.js';
import { NotificationsService } from './modules/notifications/notifications.service.js';
import { RecurringService } from './modules/recurring/recurring.service.js';

function startServer(): void {
  loadDotEnvFiles();
  const config = loadEnvConfig();

  if (!config.databaseUrl) {
    throw new Error(
      'DATABASE_URL must be configured in .env or the environment before starting the backend server.',
    );
  }

  const db = createDatabaseConnection(config.databaseUrl);
  const app = createApp(config, { prisma: db.prisma });

  const budgetsService = new BudgetsService(db.prisma);
  const notificationsService = new NotificationsService(db.prisma, budgetsService);
  const recurringService = new RecurringService(db.prisma, notificationsService);
  recurringService.startScheduler(config.recurringSchedulerIntervalMs);

  const server = app.listen(config.port, () => {
    console.log(
      `[spendwise-backend] listening on http://localhost:${config.port} (${config.nodeEnv})`,
    );
    console.log(`[spendwise-backend] API prefix: ${API_V1_PREFIX} | Health: ${HEALTH_ENDPOINT}`);
  });

  const shutdown = (signal: string) => {
    console.log(`[spendwise-backend] received ${signal}, shutting down gracefully...`);
    recurringService.stopScheduler();
    server.close(async (err) => {
      try {
        await db.disconnect();
      } catch (disconnectError) {
        console.error('[spendwise-backend] error closing database connection:', disconnectError);
      }

      if (err) {
        console.error('[spendwise-backend] error during shutdown:', err);
        process.exit(1);
      }
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer();

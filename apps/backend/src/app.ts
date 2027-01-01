import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { API_V1_PREFIX } from '@spendwise/shared';
import type { AppConfig } from './config/env.js';
import type { SpendWisePrismaClient } from './db/prisma.js';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createApiV1Router } from './routes/index.js';

export interface AppDependencies {
  prisma?: SpendWisePrismaClient;
}

export function createApp(config: AppConfig, deps: AppDependencies = {}): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(
    cors({
      origin: config.corsOrigins,
    }),
  );
  app.use(express.json({ limit: '5mb' }));

  app.use(API_V1_PREFIX, createApiV1Router(config, deps.prisma));

  app.use(notFoundHandler);
  app.use(createErrorHandler(config.nodeEnv));

  return app;
}

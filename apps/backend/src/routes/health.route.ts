import { Router } from 'express';
import { API_VERSION, type HealthCheckResponse } from '@spendwise/shared';
import type { AppConfig } from '../config/env.js';

export function createHealthRouter(config: AppConfig): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const payload: HealthCheckResponse = {
      status: 'ok',
      service: 'spendwise-backend',
      version: config.appVersion,
      apiVersion: API_VERSION,
      environment: config.nodeEnv,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    };

    res.status(200).json(payload);
  });

  return router;
}

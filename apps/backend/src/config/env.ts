import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import type { RuntimeEnvironment } from '@spendwise/shared';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface AppConfig {
  nodeEnv: RuntimeEnvironment;
  port: number;
  appVersion: string;
  logLevel: LogLevel;
  corsOrigins: string[] | '*';
  databaseUrl?: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  jwtRefreshExpiresDays: number;
  recurringSchedulerIntervalMs: number;
}

const VALID_ENVIRONMENTS: readonly RuntimeEnvironment[] = [
  'development',
  'test',
  'production',
];

const VALID_LOG_LEVELS: readonly LogLevel[] = ['debug', 'info', 'warn', 'error'];

const DEV_FALLBACK_JWT_SECRET = 'spendwise-local-dev-jwt-secret-change-in-production';

/**
 * Loads optional local `.env` files (backend-specific first, then monorepo root)
 * without overwriting environment variables already set by the host process.
 */
export function loadDotEnvFiles(): void {
  const candidatePaths = [
    path.resolve(__dirname, '../../.env'),
    path.resolve(__dirname, '../../../../.env'),
  ];

  for (const envPath of candidatePaths) {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath, override: false, quiet: true });
    }
  }
}

function parseNodeEnv(value: string | undefined): RuntimeEnvironment {
  const normalized = (value ?? 'development').trim();
  if (VALID_ENVIRONMENTS.includes(normalized as RuntimeEnvironment)) {
    return normalized as RuntimeEnvironment;
  }
  throw new Error(
    `Invalid NODE_ENV "${normalized}". Expected one of: ${VALID_ENVIRONMENTS.join(', ')}.`,
  );
}

function parsePort(value: string | undefined): number {
  if (!value || value.trim() === '') {
    return 4000;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`Invalid PORT "${value}". Expected an integer between 1 and 65535.`);
  }
  return parsed;
}

function parseLogLevel(value: string | undefined): LogLevel {
  const normalized = (value ?? 'info').trim();
  if (VALID_LOG_LEVELS.includes(normalized as LogLevel)) {
    return normalized as LogLevel;
  }
  throw new Error(
    `Invalid LOG_LEVEL "${normalized}". Expected one of: ${VALID_LOG_LEVELS.join(', ')}.`,
  );
}

function parseCorsOrigins(value: string | undefined): string[] | '*' {
  if (!value || value.trim() === '' || value.trim() === '*') {
    return '*';
  }
  const origins = value
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  return origins.length > 0 ? origins : '*';
}

function parseJwtSecret(value: string | undefined, nodeEnv: RuntimeEnvironment): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    if (nodeEnv === 'production') {
      throw new Error('JWT_SECRET must be configured in production.');
    }
    return DEV_FALLBACK_JWT_SECRET;
  }
  if (trimmed.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters long.');
  }
  return trimmed;
}

function parsePositiveInt(value: string | undefined, fallback: number, name: string): number {
  if (!value || value.trim() === '') {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid ${name} "${value}". Expected a positive integer.`);
  }
  return parsed;
}

export function loadEnvConfig(rawEnv: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = parseNodeEnv(rawEnv.NODE_ENV);
  return {
    nodeEnv,
    port: parsePort(rawEnv.PORT),
    appVersion: rawEnv.APP_VERSION?.trim() || '0.1.0',
    logLevel: parseLogLevel(rawEnv.LOG_LEVEL),
    corsOrigins: parseCorsOrigins(rawEnv.CORS_ORIGIN),
    databaseUrl: rawEnv.DATABASE_URL?.trim() || undefined,
    jwtSecret: parseJwtSecret(rawEnv.JWT_SECRET, nodeEnv),
    jwtExpiresIn: rawEnv.JWT_EXPIRES_IN?.trim() || '15m',
    jwtRefreshExpiresDays: parsePositiveInt(
      rawEnv.JWT_REFRESH_EXPIRES_DAYS,
      30,
      'JWT_REFRESH_EXPIRES_DAYS',
    ),
    recurringSchedulerIntervalMs: parsePositiveInt(
      rawEnv.RECURRING_SCHEDULER_INTERVAL_MS,
      300000,
      'RECURRING_SCHEDULER_INTERVAL_MS',
    ),
  };
}

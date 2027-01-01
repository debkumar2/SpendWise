import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { ApiErrorResponse, RuntimeEnvironment } from '@spendwise/shared';
import { ZodError } from 'zod';
import { getPrismaErrorCode } from '../db/prisma.js';

export class HttpError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function buildErrorBody(
  statusCode: number,
  code: string,
  message: string,
): ApiErrorResponse {
  return {
    error: {
      code,
      message,
      statusCode,
      timestamp: new Date().toISOString(),
    },
  };
}

export const notFoundHandler: RequestHandler = (req, res) => {
  res
    .status(404)
    .json(
      buildErrorBody(404, 'NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found`),
    );
};

export function createErrorHandler(environment: RuntimeEnvironment): ErrorRequestHandler {
  return (err, _req, res, _next) => {
    if (err instanceof HttpError) {
      res.status(err.statusCode).json(buildErrorBody(err.statusCode, err.code, err.message));
      return;
    }

    if (err instanceof Error && err.name === 'MulterError') {
      res.status(400).json(buildErrorBody(400, 'UPLOAD_ERROR', err.message));
      return;
    }

    if (err instanceof ZodError) {
      const firstIssue = err.issues[0];
      const message = firstIssue
        ? firstIssue.path.length > 0
          ? `${firstIssue.path.join('.')}: ${firstIssue.message}`
          : firstIssue.message
        : 'Invalid request payload';
      res.status(400).json(buildErrorBody(400, 'VALIDATION_ERROR', message));
      return;
    }

    const prismaCode = getPrismaErrorCode(err);
    if (prismaCode === 'P2002') {
      res
        .status(409)
        .json(buildErrorBody(409, 'CONFLICT', 'A record with these values already exists'));
      return;
    }
    if (prismaCode === 'P2025') {
      res.status(404).json(buildErrorBody(404, 'NOT_FOUND', 'Requested record was not found'));
      return;
    }

    const statusCode =
      typeof (err as { statusCode?: unknown })?.statusCode === 'number'
        ? (err as { statusCode: number }).statusCode
        : 500;

    const message =
      environment === 'production' && statusCode >= 500
        ? 'Internal server error'
        : err instanceof Error
          ? err.message
          : 'Internal server error';

    res
      .status(statusCode)
      .json(buildErrorBody(statusCode, 'INTERNAL_ERROR', message));
  };
}

import type { Request, RequestHandler, Response } from 'express';
import type { ZodType } from 'zod';
import { HttpError } from './errorHandler.js';

export function validateBody<T>(schema: ZodType<T>): RequestHandler {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      next(parsed.error);
      return;
    }
    res.locals.validatedBody = parsed.data;
    next();
  };
}

export function validateQuery<T>(schema: ZodType<T>): RequestHandler {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      next(parsed.error);
      return;
    }
    res.locals.validatedQuery = parsed.data;
    next();
  };
}

export function getValidatedBody<T>(res: Response): T {
  if (res.locals.validatedBody === undefined) {
    throw new HttpError(500, 'VALIDATION_MISSING', 'Validated request body is unavailable');
  }
  return res.locals.validatedBody as T;
}

export function getValidatedQuery<T>(res: Response): T {
  if (res.locals.validatedQuery === undefined) {
    throw new HttpError(500, 'VALIDATION_MISSING', 'Validated query parameters are unavailable');
  }
  return res.locals.validatedQuery as T;
}

export function getRouteParam(req: Request, paramName: string): string {
  const raw = req.params[paramName];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new HttpError(400, 'INVALID_ID', `Invalid ${paramName} parameter`);
  }
  return value;
}

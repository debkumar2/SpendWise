import type { RequestHandler, Response } from 'express';
import type { AuthTokenPayload } from '@spendwise/shared';
import jwt from 'jsonwebtoken';
import type { AppConfig } from '../config/env.js';
import { HttpError } from './errorHandler.js';

export interface AuthContext {
  userId: string;
  email: string;
}

export function signAuthToken(payload: AuthTokenPayload, config: AppConfig): string {
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAuthToken(token: string, config: AppConfig): AuthTokenPayload {
  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    if (
      typeof decoded === 'object' &&
      decoded !== null &&
      typeof decoded.sub === 'string' &&
      typeof (decoded as { email?: unknown }).email === 'string'
    ) {
      return {
        sub: decoded.sub,
        email: (decoded as { email: string }).email,
      };
    }
    throw new HttpError(401, 'UNAUTHORIZED', 'Invalid authentication token');
  } catch (error) {
    if (error instanceof HttpError) {
      throw error;
    }
    throw new HttpError(401, 'UNAUTHORIZED', 'Authentication token is invalid or expired');
  }
}

export function createAuthMiddleware(config: AppConfig): RequestHandler {
  return (req, res, next) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      next(new HttpError(401, 'UNAUTHORIZED', 'Missing Bearer authorization token'));
      return;
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      next(new HttpError(401, 'UNAUTHORIZED', 'Missing authentication token'));
      return;
    }

    try {
      const payload = verifyAuthToken(token, config);
      res.locals.auth = {
        userId: payload.sub,
        email: payload.email,
      } satisfies AuthContext;
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function getAuthContext(res: Response): AuthContext {
  const auth = res.locals.auth as AuthContext | undefined;
  if (!auth?.userId) {
    throw new HttpError(401, 'UNAUTHORIZED', 'Authentication context is missing');
  }
  return auth;
}

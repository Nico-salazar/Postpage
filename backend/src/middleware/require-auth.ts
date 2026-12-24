import type { NextFunction, Request, Response } from 'express';
import { verifyAccessToken } from '../services/auth.js';

declare global {
  namespace Express {
    interface Request {
      userId?: number;
    }
  }
}

export function requireAuth(request: Request, response: Response, next: NextFunction): void {
  const authorization = request.header('authorization');
  const match = authorization?.match(/^Bearer\s+(.+)$/i);
  const userId = match ? verifyAccessToken(match[1] ?? '') : null;
  if (!userId) {
    response.status(401).json({ error: 'A valid access token is required' });
    return;
  }
  request.userId = userId;
  next();
}
